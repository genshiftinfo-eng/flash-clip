import { clamp, type Edit, type OcclusionMode } from '../shared/model'
import {
  getCachedEnrichedTranscript,
  type EnrichedPhrase,
  type EnrichedWord,
} from './enricher'
import {
  getMotionPresetById,
  resolveOcclusionMode,
} from './presetEngine'
import { renderMotionCaption } from './motionRenderer'
import { renderVocalEchoWord } from './vocalEcho'

type Canvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type PooledCanvas = HTMLCanvasElement | OffscreenCanvas
type VideoInputSource =
  | HTMLVideoElement
  | HTMLCanvasElement
  | OffscreenCanvas
  | ImageBitmap

/** Lightweight float16 MediaPipe Selfie Segmenter model (GPU-accelerated, ~250KB) */
export const SELFIE_SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite'

/** Bundled local MediaPipe Vision WASM directory (copied by scripts/assets.mjs) */
export const MEDIAPIPE_WASM_ROOT = '/runtime/mediapipe'

const MASK_CACHE_QUANT_HZ = 30
const MASK_CACHE_MAX_ENTRIES = 180
const MASK_FEATHER_PX = 1.5
const SEGMENT_MAX_DIM = 384

type MaskCacheEntry = {
  canvas: PooledCanvas
  width: number
  height: number
}

function createPooledCanvas(w: number, h: number): PooledCanvas {
  const safeW = Math.max(2, Math.round(w))
  const safeH = Math.max(2, Math.round(h))
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(safeW, safeH)
  }
  const el = document.createElement('canvas')
  el.width = safeW
  el.height = safeH
  return el
}

function get2DContext(
  canvas: PooledCanvas,
  willReadFrequently = false,
): Canvas2D | null {
  return canvas.getContext('2d', { willReadFrequently }) as Canvas2D | null
}

function ensureCanvasSize(canvas: PooledCanvas | null, w: number, h: number): PooledCanvas {
  const safeW = Math.max(2, Math.round(w))
  const safeH = Math.max(2, Math.round(h))
  if (!canvas) return createPooledCanvas(safeW, safeH)
  if (canvas.width !== safeW || canvas.height !== safeH) {
    canvas.width = safeW
    canvas.height = safeH
  }
  return canvas
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function resolveSourceDimensions(source: VideoInputSource): { sw: number; sh: number } {
  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    return { sw: source.videoWidth, sh: source.videoHeight }
  }
  return { sw: source.width, sh: source.height }
}

/**
 * Lazy-initialized client-side MediaPipe ImageSegmenter wrapper with:
 * - Zero overhead until a depth-enabled preset or behind-subject word is active
 * - GPU delegate with automatic CPU fallback
 * - Quantized frame-timestamp LRU mask cache for 60fps timeline scrubbing
 * - Pooled offscreen canvases with 1.5px soft hair-edge feathering
 */
export class SubjectSegmenterEngine {
  private segmenter: import('@mediapipe/tasks-vision').ImageSegmenter | null = null
  private initPromise: Promise<boolean> | null = null
  private failed = false
  private delegate: 'GPU' | 'CPU' = 'GPU'

  private maskCache = new Map<string, MaskCacheEntry>()
  private inputCanvas: PooledCanvas | null = null
  private featherCanvas: PooledCanvas | null = null
  private fgMatteCanvas: PooledCanvas | null = null

  get isReady(): boolean {
    return this.segmenter !== null
  }

  get activeDelegate(): 'GPU' | 'CPU' {
    return this.delegate
  }

  /** Lazily loads MediaPipe Vision WASM + float16 selfie_segmenter.tflite on GPU delegate */
  async ensureReady(wasmRoot = MEDIAPIPE_WASM_ROOT): Promise<boolean> {
    if (this.segmenter) return true
    if (this.failed) return false
    if (this.initPromise) return this.initPromise

    this.initPromise = (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision')
        const resolvedWasm =
          typeof location !== 'undefined' && wasmRoot.startsWith('/')
            ? new URL(wasmRoot, location.href).href.replace(/\/$/, '')
            : wasmRoot
        const fileset = await vision.FilesetResolver.forVisionTasks(resolvedWasm)

        try {
          this.segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: SELFIE_SEGMENTER_MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          })
          this.delegate = 'GPU'
          return true
        } catch {
          // Graceful fallback to CPU delegate (e.g. restricted WebGL worker environments)
          this.segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: SELFIE_SEGMENTER_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          })
          this.delegate = 'CPU'
          return true
        }
      } catch {
        this.failed = true
        return false
      } finally {
        this.initPromise = null
      }
    })()

    return this.initPromise
  }

  quantizeKey(namespace: string, timeSec: number): string {
    return `${namespace}:${Math.round(timeSec * MASK_CACHE_QUANT_HZ)}`
  }

  getCachedMask(namespace: string, timeSec: number): PooledCanvas | null {
    const key = this.quantizeKey(namespace, timeSec)
    const entry = this.maskCache.get(key)
    if (!entry) return null
    // Refresh LRU order
    this.maskCache.delete(key)
    this.maskCache.set(key, entry)
    return entry.canvas
  }

  clearCache() {
    this.maskCache.clear()
  }

  /**
   * Synchronously segments a frame (if initialized) or returns the cached quantized mask.
   * Writes the alpha matte into a compact pooled canvas for fast 1.5px-feathered compositing.
   */
  segmentFrameSync(
    source: VideoInputSource,
    namespace: string,
    timeSec: number,
  ): PooledCanvas | null {
    const key = this.quantizeKey(namespace, timeSec)
    const cached = this.maskCache.get(key)
    if (cached) {
      this.maskCache.delete(key)
      this.maskCache.set(key, cached)
      return cached.canvas
    }

    if (!this.segmenter) return null
    const { sw, sh } = resolveSourceDimensions(source)
    if (sw <= 0 || sh <= 0) return null

    // Downscale input to <= 384px max edge for ultra-fast <4ms GPU selfie segmentation
    const scale = Math.min(1, SEGMENT_MAX_DIM / Math.max(sw, sh))
    const mw = Math.max(16, Math.round(sw * scale))
    const mh = Math.max(16, Math.round(sh * scale))
    this.inputCanvas = ensureCanvasSize(this.inputCanvas, mw, mh)
    const inCtx = get2DContext(this.inputCanvas)
    if (!inCtx) return null

    try {
      inCtx.clearRect(0, 0, mw, mh)
      inCtx.drawImage(source as CanvasImageSource, 0, 0, mw, mh)
    } catch {
      return null
    }

    let extracted: PooledCanvas | null = null
    try {
      this.segmenter.segment(this.inputCanvas as unknown as HTMLCanvasElement, (result) => {
        const masks = result.confidenceMasks
        if (!masks || !masks.length) return
        // Single-output selfie segmenter puts person in [0]; 2-class puts person in [1]
        const personMask = masks.length > 1 ? masks[1] : masks[0]
        const maskW = personMask.width
        const maskH = personMask.height
        const floats = personMask.getAsFloat32Array()
        if (!floats || floats.length < maskW * maskH) return

        const maskCanvas = createPooledCanvas(maskW, maskH)
        const mCtx = get2DContext(maskCanvas)
        if (!mCtx) return
        const imgData = mCtx.createImageData(maskW, maskH)
        const rgba = imgData.data
        let activePixels = 0
        for (let i = 0, n = maskW * maskH; i < n; i++) {
          const alpha = smoothstep(0.32, 0.72, floats[i])
          const aByte = Math.round(alpha * 255)
          const off = i * 4
          rgba[off] = 255
          rgba[off + 1] = 255
          rgba[off + 2] = 255
          rgba[off + 3] = aByte
          if (aByte > 24) activePixels++
        }
        // Only store matte if a real foreground subject (> 0.6% frame area) was detected
        if (activePixels > maskW * maskH * 0.006) {
          mCtx.putImageData(imgData, 0, 0)
          extracted = maskCanvas
        }
      })
    } catch {
      return null
    }

    if (extracted) {
      const entry: MaskCacheEntry = {
        canvas: extracted,
        width: (extracted as PooledCanvas).width,
        height: (extracted as PooledCanvas).height,
      }
      this.maskCache.set(key, entry)
      if (this.maskCache.size > MASK_CACHE_MAX_ENTRIES) {
        const oldest = this.maskCache.keys().next().value
        if (oldest !== undefined) this.maskCache.delete(oldest)
      }
    }
    return extracted
  }

  /**
   * Async variant used by deterministic WebCodecs export workers: ensures model is loaded
   * before running segmentation on the frame.
   */
  async segmentFrameAsync(
    source: VideoInputSource,
    namespace: string,
    timeSec: number,
  ): Promise<PooledCanvas | null> {
    const ok = await this.ensureReady()
    if (!ok) return null
    return this.segmentFrameSync(source, namespace, timeSec)
  }

  /**
   * Pass 3 (Subject Foreground Matte):
   * Feathers the MediaPipe confidence mask by 1.5px on a pooled offscreen canvas,
   * composites the raw video frame with `globalCompositeOperation = 'source-in'`,
   * and paints the extracted person cleanly on top of Pass 2 typography.
   */
  compositeForegroundSubject(
    targetCtx: Canvas2D,
    videoSource: VideoInputSource,
    maskCanvas: PooledCanvas,
    placement: { x: number; y: number; dw: number; dh: number },
    featherPx = MASK_FEATHER_PX,
  ) {
    const w = targetCtx.canvas.width
    const h = targetCtx.canvas.height

    // Step A: Feather confidence alpha mask by 1.5px (eliminates harsh pixelated hair edges)
    this.featherCanvas = ensureCanvasSize(this.featherCanvas, w, h)
    const fCtx = get2DContext(this.featherCanvas)
    if (!fCtx) return
    fCtx.save()
    fCtx.clearRect(0, 0, w, h)
    fCtx.globalCompositeOperation = 'source-over'
    if ('filter' in fCtx) {
      ;(fCtx as CanvasRenderingContext2D).filter = `blur(${featherPx}px)`
    }
    fCtx.drawImage(
      maskCanvas as CanvasImageSource,
      placement.x,
      placement.y,
      placement.dw,
      placement.dh,
    )
    if ('filter' in fCtx) {
      ;(fCtx as CanvasRenderingContext2D).filter = 'none'
    }
    fCtx.restore()

    // Step B: Extract person pixels via `globalCompositeOperation = 'source-in'`
    this.fgMatteCanvas = ensureCanvasSize(this.fgMatteCanvas, w, h)
    const fgCtx = get2DContext(this.fgMatteCanvas)
    if (!fgCtx) return
    fgCtx.save()
    fgCtx.clearRect(0, 0, w, h)
    fgCtx.globalCompositeOperation = 'source-over'
    fgCtx.drawImage(this.featherCanvas as CanvasImageSource, 0, 0, w, h)
    fgCtx.globalCompositeOperation = 'source-in'
    fgCtx.drawImage(
      videoSource as CanvasImageSource,
      placement.x,
      placement.y,
      placement.dw,
      placement.dh,
    )
    fgCtx.restore()

    // Step C: Draw extracted subject cleanly over Pass 2 typography
    targetCtx.save()
    targetCtx.globalCompositeOperation = 'source-over'
    targetCtx.drawImage(this.fgMatteCanvas as CanvasImageSource, 0, 0, w, h)
    targetCtx.restore()
  }

  dispose() {
    this.maskCache.clear()
    try {
      this.segmenter?.close()
    } catch {
      /* ignore */
    }
    this.segmenter = null
    this.inputCanvas = null
    this.featherCanvas = null
    this.fgMatteCanvas = null
  }
}

let sharedBrowserSegmenter: SubjectSegmenterEngine | null = null

export function getSharedSubjectSegmenter(): SubjectSegmenterEngine {
  if (!sharedBrowserSegmenter) {
    sharedBrowserSegmenter = new SubjectSegmenterEngine()
  }
  return sharedBrowserSegmenter
}

export type DepthCaptionEvaluation = {
  occlusionMode: OcclusionMode
  depthEnabled: boolean
  activeWordIndex: number
  activeWord: EnrichedWord | null
  activePhrase: EnrichedPhrase | null
  /** True when the current word should jump behind the person in Vocal Echo 110ms cycling mode */
  isVocalEchoActive: boolean
  /** True when Pass 2 + Pass 3 behind-subject occlusion should execute for this frame */
  renderBehindSubject: boolean
  /** True when foreground lower-third caption must be suppressed so the word is never duplicated */
  suppressForeground: boolean
}

function findActiveWordIndex(words: readonly { start: number; end: number }[], t: number): number {
  let l = 0
  let r = words.length
  while (l < r) {
    const m = (l + r) >> 1
    if (words[m].start <= t) l = m + 1
    else r = m
  }
  return l && words[l - 1].end > t ? l - 1 : -1
}

/**
 * Returns true if the current Edit needs lazy MediaPipe subject segmentation initialized.
 */
export function isDepthModeActive(edit: Edit): boolean {
  if (!edit.captions || !edit.words.length) return false
  const preset = getMotionPresetById(edit.motionPresetId)
  const mode = resolveOcclusionMode(edit, preset)
  return mode === 'behind-subject' || mode === 'auto-hero-behind'
}

/**
 * Pure deterministic evaluator deciding whether the frame at `timeSec` renders
 * behind the subject, triggers 110ms Vocal Echo cycling, and suppresses lower-third foreground text.
 */
export function evaluateDepthCaptionState(edit: Edit, timeSec: number): DepthCaptionEvaluation {
  const preset = getMotionPresetById(edit.motionPresetId)
  const occlusionMode = resolveOcclusionMode(edit, preset)
  const depthEnabled =
    edit.captions &&
    edit.words.length > 0 &&
    (occlusionMode === 'behind-subject' || occlusionMode === 'auto-hero-behind')

  if (!edit.captions || !edit.words.length) {
    return {
      occlusionMode,
      depthEnabled: false,
      activeWordIndex: -1,
      activeWord: null,
      activePhrase: null,
      isVocalEchoActive: false,
      renderBehindSubject: false,
      suppressForeground: false,
    }
  }

  const activeIdx = findActiveWordIndex(edit.words, timeSec)
  if (activeIdx < 0) {
    return {
      occlusionMode,
      depthEnabled,
      activeWordIndex: -1,
      activeWord: null,
      activePhrase: null,
      isVocalEchoActive: false,
      renderBehindSubject: false,
      suppressForeground: false,
    }
  }

  const maxWords = clamp(edit.phraseLength ?? 4, 2, 5)
  const enriched = getCachedEnrichedTranscript(edit.words, maxWords, edit.range)
  const activeWord = enriched.words[activeIdx] ?? null
  const activePhrase = activeWord ? enriched.phrases[activeWord.phraseIndex] ?? null : null

  if (!activeWord) {
    return {
      occlusionMode,
      depthEnabled,
      activeWordIndex: -1,
      activeWord: null,
      activePhrase: null,
      isVocalEchoActive: false,
      renderBehindSubject: false,
      suppressForeground: false,
    }
  }

  const vocalEchoAllowed = edit.motionPresetOverrides?.vocalEcho !== false
  const wordTriggersVocalEcho =
    vocalEchoAllowed &&
    (activeWord.behindSubject || (depthEnabled && activeWord.isVocalStretch))

  const renderBehindSubject =
    occlusionMode === 'behind-subject' ||
    (occlusionMode === 'auto-hero-behind' && (activeWord.isVocalStretch || activeWord.behindSubject)) ||
    activeWord.behindSubject

  return {
    occlusionMode,
    depthEnabled: depthEnabled || activeWord.behindSubject,
    activeWordIndex: activeIdx,
    activeWord,
    activePhrase,
    isVocalEchoActive: wordTriggersVocalEcho,
    renderBehindSubject,
    // Foreground continuity: never duplicate the same word in the lower third when rendered behind subject
    suppressForeground: renderBehindSubject,
  }
}

/**
 * Pass 2 (Depth Typography Layer):
 * Renders either Vocal Echo 110ms Rapid Font Cycling (on stretched/pinned words)
 * or monumental horizon-positioned depth typography (y: 26%–38%, huge editorial scale 14%–24% width).
 */
export function renderDepthTypographyLayer(
  ctx: Canvas2D,
  edit: Edit,
  timeSec: number,
  evalState: DepthCaptionEvaluation,
  fallbackForeground?: (ctx: Canvas2D, edit: Edit, t: number) => void,
) {
  if (!evalState.activeWord || !evalState.renderBehindSubject) return

  if (evalState.isVocalEchoActive) {
    renderVocalEchoWord(ctx, evalState.activeWord, timeSec, {
      userSize: edit.size,
      horizonYFraction: 0.32,
      giantScale: 2.8,
    })
    return
  }

  // Full behind-subject depth mode on non-stretched words: monumental editorial horizon (y: 33%, 14%–24% width)
  const preset = getMotionPresetById(edit.motionPresetId)
  if (preset) {
    const depthEdit: Edit = {
      ...edit,
      position: 33,
      size: clamp(edit.size * 1.48, 1.15, 2.4),
      motionPresetOverrides: {
        ...edit.motionPresetOverrides,
        layoutEngine: 'vocal-behind-subject',
      },
    }
    renderMotionCaption(ctx, depthEdit, timeSec, preset, evalState.activeWordIndex)
    return
  }

  if (fallbackForeground) {
    const depthEdit: Edit = {
      ...edit,
      position: 33,
      size: clamp(edit.size * 1.65, 1.25, 2.5),
    }
    fallbackForeground(ctx, depthEdit, timeSec)
  }
}

export type OccludedFrameParams = {
  ctx: Canvas2D
  videoSource: VideoInputSource
  placement: { x: number; y: number; dw: number; dh: number }
  edit: Edit
  timeSec: number
  segmenter: SubjectSegmenterEngine
  cacheNamespace: string
  /** Set true if caller already rendered graded Pass 1 background video onto ctx */
  skipBackgroundPass?: boolean
  /** Optional pre-fetched mask canvas (for synchronous 60fps preview loop) */
  precomputedMask?: PooledCanvas | null
  /** Foreground caption painter invoked when active word sits in front of subject */
  paintForegroundCaption: (ctx: Canvas2D, edit: Edit, timeSec: number) => void
}

/**
 * Exact 3-Pass Frame Compositor (`renderOccludedCaptionFrame`) shared identically by
 * live 60fps preview and deterministic WebCodecs MP4/WebM export:
 *   Pass 1 (Background Video): Raw video frame drawn onto render canvas
 *   Pass 2 (Depth Typography Layer): Huge editorial / Vocal Echo typography at upper-chest horizon (26%–38%)
 *   Pass 3 (Subject Foreground Matte): 1.5px-feathered MediaPipe mask + `source-in` extracted person on top
 */
export function renderOccludedCaptionFrame(params: OccludedFrameParams): DepthCaptionEvaluation {
  const {
    ctx,
    videoSource,
    placement,
    edit,
    timeSec,
    segmenter,
    cacheNamespace,
    skipBackgroundPass = false,
    precomputedMask,
    paintForegroundCaption,
  } = params

  const evalState = evaluateDepthCaptionState(edit, timeSec)

  // Pass 1: Background Video
  if (!skipBackgroundPass) {
    ctx.save()
    ctx.globalCompositeOperation = 'source-over'
    ctx.drawImage(
      videoSource as CanvasImageSource,
      placement.x,
      placement.y,
      placement.dw,
      placement.dh,
    )
    ctx.restore()
  }

  if (!evalState.renderBehindSubject) {
    // Normal foreground continuity: draw clean lower-third captions on top of the subject
    paintForegroundCaption(ctx, edit, timeSec)
    return evalState
  }

  // Pass 2: Depth Typography Layer (Upper-chest/head horizon 26%–38%, huge editorial or 110ms Vocal Echo)
  renderDepthTypographyLayer(ctx, edit, timeSec, evalState, paintForegroundCaption)

  // Pass 3: Subject Foreground Matte (1.5px feathered hair edges + `source-in` cutout on top of Pass 2)
  const mask =
    precomputedMask !== undefined
      ? precomputedMask
      : segmenter.segmentFrameSync(videoSource, cacheNamespace, timeSec)
  if (mask) {
    segmenter.compositeForegroundSubject(ctx, videoSource, mask, placement, MASK_FEATHER_PX)
  }

  // Foreground Continuity: lower-third subtitle line is suppressed while behind-subject / Vocal Echo is active
  return evalState
}

/**
 * Async wrapper for deterministic frame-by-frame WebCodecs export workers:
 * lazily initializes MediaPipe ImageSegmenter, computes/caches the frame mask,
 * and executes the exact 3-pass `renderOccludedCaptionFrame` compositor.
 */
export async function renderOccludedCaptionFrameAsync(
  params: Omit<OccludedFrameParams, 'precomputedMask'>,
): Promise<DepthCaptionEvaluation> {
  const evalState = evaluateDepthCaptionState(params.edit, params.timeSec)
  const mask = evalState.renderBehindSubject
    ? await params.segmenter.segmentFrameAsync(
        params.videoSource,
        params.cacheNamespace,
        params.timeSec,
      )
    : null
  return renderOccludedCaptionFrame({
    ...params,
    precomputedMask: mask,
  })
}
