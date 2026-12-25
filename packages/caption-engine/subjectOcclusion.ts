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
const MASK_CACHE_MAX_ENTRIES = 32
const MASK_FEATHER_PX = 1.25
const SEGMENT_MAX_DIM = 384
const TEMPORAL_MAX_DT_SEC = 0.16
const TEMPORAL_BLEND_CUR = 0.72
const RETRY_COOLDOWN_MS = 8000

export type SubjectFocusResult = {
  x: number
  y: number
  area: number
  confidence: number
}

type MaskCacheEntry = {
  canvas: PooledCanvas
  width: number
  height: number
  focus: SubjectFocusResult | null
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

function releaseCanvas(canvas: PooledCanvas | null | undefined) {
  if (!canvas) return
  try {
    canvas.width = 0
    canvas.height = 0
  } catch {
    /* ignore */
  }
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

function resolveSourceDimensions(source: VideoInputSource): { sw: number; sh: number; ready: boolean } {
  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    const ready = source.readyState >= 2 && source.videoWidth > 0 && source.videoHeight > 0
    return { sw: source.videoWidth, sh: source.videoHeight, ready }
  }
  const sw = source.width
  const sh = source.height
  return { sw, sh, ready: sw > 0 && sh > 0 }
}

/**
 * Studio-grade confidence matte refinement:
 * 1) Edge-preserving 3x3 spatial despeckle & hole-fill (removes isolated background noise & interior pinholes)
 * 2) Optional temporal EMA stabilization against previous frame (eliminates hair/shoulder flicker)
 * 3) Subtle inward edge choke + smooth alpha ramp (0.42 -> 0.78) to eliminate background halos
 * 4) Fast 1px separable edge feather directly on the compact alpha buffer (consistent across all browsers & workers)
 * Returns refined alpha bytes (0..255), active pixel count, and upper-body/head focal point.
 */
export function refineSubjectConfidenceMask(
  floats: Float32Array,
  maskW: number,
  maskH: number,
  prevStabilized?: Float32Array | null,
  outStabilized?: Float32Array | null,
): {
  alphaBytes: Uint8ClampedArray
  stabilized: Float32Array
  activePixels: number
  focus: SubjectFocusResult | null
} {
  const total = maskW * maskH
  const spatial = new Float32Array(total)
  const stabilized =
    outStabilized && outStabilized.length === total ? outStabilized : new Float32Array(total)

  // Pass 1: 3x3 weighted despeckle + interior pinhole fill
  for (let y = 0; y < maskH; y++) {
    const yUp = y > 0 ? y - 1 : 0
    const yDn = y < maskH - 1 ? y + 1 : maskH - 1
    const row = y * maskW
    const rowUp = yUp * maskW
    const rowDn = yDn * maskW
    for (let x = 0; x < maskW; x++) {
      const xLt = x > 0 ? x - 1 : 0
      const xRt = x < maskW - 1 ? x + 1 : maskW - 1
      const c = floats[row + x]
      const nSum =
        floats[rowUp + xLt] +
        floats[rowUp + x] * 2 +
        floats[rowUp + xRt] +
        floats[row + xLt] * 2 +
        floats[row + xRt] * 2 +
        floats[rowDn + xLt] +
        floats[rowDn + x] * 2 +
        floats[rowDn + xRt]
      const nAvg = nSum / 12

      // Reject isolated speckles (high center with very low neighborhood) & fill tiny holes
      if (c > 0.55 && nAvg < 0.24) {
        spatial[row + x] = nAvg
      } else if (c < 0.35 && nAvg > 0.76) {
        spatial[row + x] = nAvg
      } else {
        // Gentle edge-preserving blend
        spatial[row + x] = c * 0.68 + nAvg * 0.32
      }
    }
  }

  // Pass 2: Temporal EMA stabilization (prevents edge shimmer between consecutive frames)
  const hasPrev = Boolean(prevStabilized && prevStabilized.length === total)
  for (let i = 0; i < total; i++) {
    const cur = spatial[i]
    if (hasPrev) {
      const prev = prevStabilized![i]
      // Fast adaptation on big real motion (|delta| > 0.35), smooth lock on edge jitter
      const diff = Math.abs(cur - prev)
      const wCur = diff > 0.35 ? 0.9 : TEMPORAL_BLEND_CUR
      stabilized[i] = cur * wCur + prev * (1 - wCur)
    } else {
      stabilized[i] = cur
    }
  }

  // Pass 3: Inward edge choke smoothstep (0.42..0.78) to eliminate background fringe halos
  const choked = new Float32Array(total)
  for (let i = 0; i < total; i++) {
    choked[i] = smoothstep(0.42, 0.78, stabilized[i])
  }

  // Pass 4: Fast 1px separable soft feather ONLY on boundary pixels (keeps core opaque 100%, background 0%)
  const alphaBytes = new Uint8ClampedArray(total)
  let activePixels = 0
  let sumX = 0
  let sumY = 0
  let weightSum = 0
  let minY = maskH
  let maxY = 0

  for (let y = 0; y < maskH; y++) {
    const yUp = y > 0 ? y - 1 : 0
    const yDn = y < maskH - 1 ? y + 1 : maskH - 1
    const row = y * maskW
    const rowUp = yUp * maskW
    const rowDn = yDn * maskW
    for (let x = 0; x < maskW; x++) {
      const xLt = x > 0 ? x - 1 : 0
      const xRt = x < maskW - 1 ? x + 1 : maskW - 1
      const c = choked[row + x]
      let finalA = c
      // Soften boundary transition pixels smoothly
      if (c > 0.01 && c < 0.99) {
        finalA =
          (c * 4 +
            choked[row + xLt] +
            choked[row + xRt] +
            choked[rowUp + x] +
            choked[rowDn + x]) /
          8
      }
      const byte = Math.round(clamp(finalA, 0, 1) * 255)
      alphaBytes[row + x] = byte
      if (byte > 32) {
        activePixels++
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  // Compute upper-body/head biased subject focal point for intelligent auto-reframing
  let focus: SubjectFocusResult | null = null
  const area = activePixels / Math.max(1, total)
  if (area > 0.008) {
    const spanY = Math.max(1, maxY - minY)
    for (let y = minY; y <= maxY; y++) {
      const relY = (y - minY) / spanY
      // Weight head & upper torso (top 45% of silhouette) higher so faces stay framed cleanly
      const headWeight = relY < 0.45 ? 1.85 : 0.75
      const row = y * maskW
      for (let x = 0; x < maskW; x++) {
        const a = alphaBytes[row + x]
        if (a > 64) {
          const w = (a / 255) * headWeight
          sumX += (x / Math.max(1, maskW - 1)) * w
          sumY += (y / Math.max(1, maskH - 1)) * w
          weightSum += w
        }
      }
    }
    if (weightSum > 0) {
      focus = {
        x: clamp(sumX / weightSum, 0.14, 0.86),
        y: clamp(sumY / weightSum, 0.16, 0.84),
        area,
        confidence: clamp(area * 4.5, 0.35, 0.98),
      }
    }
  }

  return { alphaBytes, stabilized, activePixels, focus }
}

/**
 * Lazy-initialized client-side MediaPipe ImageSegmenter wrapper with:
 * - Zero overhead until a depth-enabled preset or behind-subject word is active
 * - GPU delegate with automatic CPU fallback + cooldown retry on transient failures
 * - 3x3 despeckle + temporal EMA stabilization + halo-free inward choke matte
 * - Strictly bounded LRU mask cache with explicit GPU texture release on eviction
 */
export class SubjectSegmenterEngine {
  private segmenter: import('@mediapipe/tasks-vision').ImageSegmenter | null = null
  private initPromise: Promise<boolean> | null = null
  private lastFailAt = 0
  private delegate: 'GPU' | 'CPU' = 'GPU'

  private maskCache = new Map<string, MaskCacheEntry>()
  private inputCanvas: PooledCanvas | null = null
  private fgMatteCanvas: PooledCanvas | null = null

  // Temporal stabilization state
  private prevNamespace = ''
  private prevTimeSec = -1
  private prevW = 0
  private prevH = 0
  private prevStabilized: Float32Array | null = null

  get isReady(): boolean {
    return this.segmenter !== null
  }

  get activeDelegate(): 'GPU' | 'CPU' {
    return this.delegate
  }

  /** Lazily loads MediaPipe Vision WASM + float16 selfie_segmenter.tflite on GPU delegate */
  async ensureReady(wasmRoot = MEDIAPIPE_WASM_ROOT): Promise<boolean> {
    if (this.segmenter) return true
    if (this.lastFailAt && Date.now() - this.lastFailAt < RETRY_COOLDOWN_MS) return false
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
          this.lastFailAt = 0
          return true
        } catch {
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
          this.lastFailAt = 0
          return true
        }
      } catch {
        this.lastFailAt = Date.now()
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
    this.maskCache.delete(key)
    this.maskCache.set(key, entry)
    return entry.canvas
  }

  getCachedFocus(namespace: string, timeSec: number): SubjectFocusResult | null {
    const key = this.quantizeKey(namespace, timeSec)
    return this.maskCache.get(key)?.focus ?? null
  }

  clearCache() {
    for (const entry of this.maskCache.values()) {
      releaseCanvas(entry.canvas)
    }
    this.maskCache.clear()
    this.prevStabilized = null
    this.prevTimeSec = -1
  }

  /**
   * Synchronously segments a frame (if initialized) or returns the cached quantized mask.
   * Applies despeckling, temporal EMA smoothing, and inward halo choke.
   */
  segmentFrameSync(
    source: VideoInputSource,
    namespace: string,
    timeSec: number,
  ): PooledCanvas | null {
    if (!Number.isFinite(timeSec)) return null
    const key = this.quantizeKey(namespace, timeSec)
    const cached = this.maskCache.get(key)
    if (cached) {
      this.maskCache.delete(key)
      this.maskCache.set(key, cached)
      return cached.canvas
    }

    if (!this.segmenter) return null
    const { sw, sh, ready } = resolveSourceDimensions(source)
    if (!ready || sw <= 0 || sh <= 0) return null

    const scale = Math.min(1, SEGMENT_MAX_DIM / Math.max(sw, sh))
    const mw = Math.max(16, Math.round(sw * scale))
    const mh = Math.max(16, Math.round(sh * scale))
    this.inputCanvas = ensureCanvasSize(this.inputCanvas, mw, mh)
    const inCtx = get2DContext(this.inputCanvas)
    if (!inCtx) return null

    try {
      inCtx.clearRect(0, 0, mw, mh)
      inCtx.imageSmoothingEnabled = true
      inCtx.drawImage(source as CanvasImageSource, 0, 0, mw, mh)
    } catch {
      return null
    }

    let extracted: PooledCanvas | null = null
    let extractedFocus: SubjectFocusResult | null = null
    try {
      this.segmenter.segment(this.inputCanvas as unknown as HTMLCanvasElement, (result) => {
        const masks = result.confidenceMasks
        if (!masks || !masks.length) return
        const personMask = masks.length > 1 ? masks[1] : masks[0]
        const maskW = personMask.width
        const maskH = personMask.height
        const floats = personMask.getAsFloat32Array()
        if (!floats || floats.length < maskW * maskH) return

        const dt = Math.abs(timeSec - this.prevTimeSec)
        const canTemporal =
          this.prevStabilized !== null &&
          this.prevNamespace === namespace &&
          this.prevW === maskW &&
          this.prevH === maskH &&
          dt > 0 &&
          dt <= TEMPORAL_MAX_DT_SEC

        const { alphaBytes, stabilized, activePixels, focus } = refineSubjectConfidenceMask(
          floats,
          maskW,
          maskH,
          canTemporal ? this.prevStabilized : null,
        )

        this.prevNamespace = namespace
        this.prevTimeSec = timeSec
        this.prevW = maskW
        this.prevH = maskH
        this.prevStabilized = stabilized

        if (activePixels > maskW * maskH * 0.008) {
          const maskCanvas = createPooledCanvas(maskW, maskH)
          const mCtx = get2DContext(maskCanvas)
          if (!mCtx) {
            releaseCanvas(maskCanvas)
            return
          }
          const imgData = mCtx.createImageData(maskW, maskH)
          const rgba = imgData.data
          for (let i = 0, n = maskW * maskH; i < n; i++) {
            const off = i * 4
            rgba[off] = 255
            rgba[off + 1] = 255
            rgba[off + 2] = 255
            rgba[off + 3] = alphaBytes[i]
          }
          mCtx.putImageData(imgData, 0, 0)
          extracted = maskCanvas
          extractedFocus = focus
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
        focus: extractedFocus,
      }
      this.maskCache.set(key, entry)
      while (this.maskCache.size > MASK_CACHE_MAX_ENTRIES) {
        const oldestKey = this.maskCache.keys().next().value
        if (oldestKey === undefined) break
        const evicted = this.maskCache.get(oldestKey)
        this.maskCache.delete(oldestKey)
        releaseCanvas(evicted?.canvas)
      }
    }
    return extracted
  }

  /**
   * Detects the 2D subject focal point using MediaPipe (if ready) on a raw source frame.
   */
  detectSubjectFocusSync(
    source: VideoInputSource,
    namespace: string,
    timeSec: number,
  ): SubjectFocusResult | null {
    if (!this.segmenter) return null
    const cached = this.getCachedFocus(namespace, timeSec)
    if (cached) return cached
    this.segmentFrameSync(source, namespace, timeSec)
    return this.getCachedFocus(namespace, timeSec)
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
   * Uses high-quality bilinear upscaling of the pre-feathered, halo-choked mask canvas
   * (zero slow full-res CSS blur stalls) and composites the extracted person via `source-in`
   * cleanly on top of Pass 2 typography.
   */
  compositeForegroundSubject(
    targetCtx: Canvas2D,
    videoSource: VideoInputSource,
    maskCanvas: PooledCanvas,
    placement: { x: number; y: number; dw: number; dh: number },
    _featherPx = MASK_FEATHER_PX,
  ) {
    const w = targetCtx.canvas.width
    const h = targetCtx.canvas.height
    if (w <= 0 || h <= 0) return

    this.fgMatteCanvas = ensureCanvasSize(this.fgMatteCanvas, w, h)
    const fgCtx = get2DContext(this.fgMatteCanvas)
    if (!fgCtx) return

    try {
      fgCtx.save()
      fgCtx.clearRect(0, 0, w, h)
      fgCtx.imageSmoothingEnabled = true
      if ('imageSmoothingQuality' in fgCtx) {
        ;(fgCtx as CanvasRenderingContext2D).imageSmoothingQuality = 'high'
      }
      // Step A: Draw pre-refined, halo-choked soft alpha matte at exact placement
      fgCtx.globalCompositeOperation = 'source-over'
      fgCtx.drawImage(
        maskCanvas as CanvasImageSource,
        placement.x,
        placement.y,
        placement.dw,
        placement.dh,
      )
      // Step B: Extract crisp foreground person pixels via `source-in`
      fgCtx.globalCompositeOperation = 'source-in'
      fgCtx.drawImage(
        videoSource as CanvasImageSource,
        placement.x,
        placement.y,
        placement.dw,
        placement.dh,
      )
      fgCtx.restore()

      // Step C: Paint extracted subject cleanly over Pass 2 typography
      targetCtx.save()
      targetCtx.globalCompositeOperation = 'source-over'
      targetCtx.drawImage(this.fgMatteCanvas as CanvasImageSource, 0, 0, w, h)
      targetCtx.restore()
    } catch {
      /* ignore transient frame draw errors */
    }
  }

  dispose() {
    this.clearCache()
    try {
      this.segmenter?.close()
    } catch {
      /* ignore */
    }
    this.segmenter = null
    releaseCanvas(this.inputCanvas)
    releaseCanvas(this.fgMatteCanvas)
    this.inputCanvas = null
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

  // In 'behind-subject' (All Behind) mode, render clean studio typography behind the person
  // without chaotic 110ms font strobing unless user explicitly opted into Vocal Echo (or pinned a word).
  const vocalEchoExplicit = edit.motionPresetOverrides?.vocalEcho
  const vocalEchoAllowed =
    occlusionMode === 'behind-subject'
      ? vocalEchoExplicit === true
      : vocalEchoExplicit !== false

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
    suppressForeground: renderBehindSubject,
  }
}

/**
 * Pass 2 (Depth Typography Layer):
 * Renders either Vocal Echo 110ms Rapid Font Cycling (when explicitly active)
 * or crisp studio editorial typography positioned cleanly behind the foreground person.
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
      horizonYFraction: 0.34,
      giantScale: 2.65,
    })
    return
  }

  // Respect user's vertical position when they've moved it above the lower third;
  // otherwise elevate gently into the upper-chest horizon (42%) so the person visibly occludes the text.
  const depthPosition = edit.position > 68 ? 42 : edit.position
  const preset = getMotionPresetById(edit.motionPresetId)
  if (preset) {
    const depthEdit: Edit = {
      ...edit,
      position: depthPosition,
      size: clamp(edit.size * 1.24, 0.9, 2.2),
      motionPresetOverrides: {
        ...edit.motionPresetOverrides,
        layoutEngine:
          edit.motionPresetOverrides?.layoutEngine ??
          (preset.layoutEngine === 'vocal-behind-subject' ? 'vocal-behind-subject' : preset.layoutEngine),
      },
    }
    renderMotionCaption(ctx, depthEdit, timeSec, preset, evalState.activeWordIndex)
    return
  }

  if (fallbackForeground) {
    const depthEdit: Edit = {
      ...edit,
      position: depthPosition,
      size: clamp(edit.size * 1.32, 0.95, 2.3),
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
 *   Pass 2 (Depth Typography Layer): Studio typography positioned behind the subject
 *   Pass 3 (Subject Foreground Matte): Despeckled, temporally stabilized, halo-choked person matte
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
    paintForegroundCaption(ctx, edit, timeSec)
    return evalState
  }

  // Pass 2: Depth Typography Layer
  renderDepthTypographyLayer(ctx, edit, timeSec, evalState, paintForegroundCaption)

  // Pass 3: Studio Foreground Person Matte on top of Pass 2 typography
  const mask =
    precomputedMask !== undefined
      ? precomputedMask
      : segmenter.segmentFrameSync(videoSource, cacheNamespace, timeSec)
  if (mask) {
    segmenter.compositeForegroundSubject(ctx, videoSource, mask, placement, MASK_FEATHER_PX)
  }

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
