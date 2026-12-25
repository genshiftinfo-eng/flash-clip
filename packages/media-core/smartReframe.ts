import { clamp } from '../shared/model'
import type { SubjectSegmenterEngine } from '../caption-engine'

export type SmartFocusPoint = {
  /** Normalized horizontal subject center in source video [0..1] */
  focusX: number
  /** Normalized vertical subject center in source video [0..1] */
  focusY: number
  /** Detection confidence [0..1] */
  confidence: number
  /** Which detector produced the focal point */
  method: 'person' | 'saliency' | 'center'
}

let sharedAnalysisCanvas: HTMLCanvasElement | null = null
let sharedAnalysisCtx: CanvasRenderingContext2D | null = null

function getAnalysisCtx(w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null
  if (!sharedAnalysisCanvas) {
    sharedAnalysisCanvas = document.createElement('canvas')
  }
  if (sharedAnalysisCanvas.width !== w || sharedAnalysisCanvas.height !== h) {
    sharedAnalysisCanvas.width = w
    sharedAnalysisCanvas.height = h
  }
  if (!sharedAnalysisCtx) {
    sharedAnalysisCtx = sharedAnalysisCanvas.getContext('2d', { willReadFrequently: true })
  }
  return sharedAnalysisCtx
}

/**
 * Computes a 2D subject focal point from a compact RGBA frame buffer using:
 * - YCbCr skin-tone likelihood (detects human faces/subjects across skin tones)
 * - Sobel edge energy (highlights crisp foreground subjects vs blurred bokeh background)
 * - Local contrast against border/background luma
 * - Subtle upper-middle composition prior (prevents floor/corner drift)
 */
export function computeSaliencyFocusFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): SmartFocusPoint {
  if (width < 6 || height < 6 || rgba.length < width * height * 4) {
    return { focusX: 0.5, focusY: 0.5, confidence: 0, method: 'center' }
  }

  const total = width * height
  const luma = new Float32Array(total)
  for (let i = 0; i < total; i++) {
    const off = i * 4
    luma[i] = (rgba[off] * 0.299 + rgba[off + 1] * 0.587 + rgba[off + 2] * 0.114) / 255
  }

  // Estimate border background luma for foreground separation
  let borderSum = 0
  let borderN = 0
  for (let x = 0; x < width; x++) {
    borderSum += luma[x] + luma[(height - 1) * width + x]
    borderN += 2
  }
  for (let y = 1; y < height - 1; y++) {
    borderSum += luma[y * width] + luma[y * width + width - 1]
    borderN += 2
  }
  const bgLuma = borderSum / Math.max(1, borderN)

  let sumX = 0
  let sumY = 0
  let sumW = 0
  let skinPixels = 0

  for (let y = 1; y < height - 1; y++) {
    const ny = y / (height - 1)
    // Gentle upper-middle prior (faces/subjects typically sit in y: 0.22..0.68)
    const yPrior = Math.exp(-Math.pow((ny - 0.42) / 0.48, 2))
    const row = y * width
    const rowUp = (y - 1) * width
    const rowDn = (y + 1) * width

    for (let x = 1; x < width - 1; x++) {
      const nx = x / (width - 1)
      const xPrior = 0.65 + 0.35 * Math.exp(-Math.pow((nx - 0.5) / 0.52, 2))
      const idx = row + x
      const off = idx * 4
      const r = rgba[off]
      const g = rgba[off + 1]
      const b = rgba[off + 2]

      // Fast Sobel-like edge magnitude
      const gx =
        Math.abs(luma[rowUp + x + 1] + 2 * luma[row + x + 1] + luma[rowDn + x + 1] -
          (luma[rowUp + x - 1] + 2 * luma[row + x - 1] + luma[rowDn + x - 1]))
      const gy =
        Math.abs(luma[rowDn + x - 1] + 2 * luma[rowDn + x] + luma[rowDn + x + 1] -
          (luma[rowUp + x - 1] + 2 * luma[rowUp + x] + luma[rowUp + x + 1]))
      const edge = Math.min(1.5, gx + gy)

      // Foreground luma contrast vs border
      const contrast = Math.abs(luma[idx] - bgLuma)

      // Broad YCbCr skin-tone likelihood (inclusive across light to deep skin tones)
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
      const isSkin =
        r > 45 &&
        g > 28 &&
        b > 16 &&
        r > b &&
        cb >= 74 &&
        cb <= 130 &&
        cr >= 131 &&
        cr <= 178
      if (isSkin) skinPixels++

      // Favor upper-half skin pixels (faces) strongly over lower-half skin (hands)
      const skinBoost = isSkin ? (ny < 0.65 ? 2.8 : 1.1) : 0
      const weight = (edge * 1.35 + contrast * 0.7 + skinBoost) * xPrior * yPrior

      if (weight > 0.05) {
        sumX += nx * weight
        sumY += ny * weight
        sumW += weight
      }
    }
  }

  if (sumW <= 1e-4) {
    return { focusX: 0.5, focusY: 0.5, confidence: 0.1, method: 'center' }
  }

  const focusX = clamp(sumX / sumW, 0.12, 0.88)
  const focusY = clamp(sumY / sumW, 0.14, 0.86)
  const skinRatio = skinPixels / total
  const confidence = clamp(0.45 + Math.min(0.45, skinRatio * 4.5), 0.35, 0.9)

  return { focusX, focusY, confidence, method: 'saliency' }
}

/**
 * Converts a normalized subject focal point `(focusX, focusY)` inside the source frame
 * into normalized pan coordinates `(x, y)` in `[0..1]` for `place()` so the subject lands
 * dead-center inside the cropped target viewport `(outW x outH)` without exposing empty edges.
 */
export function focusToPanCoords(
  focusX: number,
  focusY: number,
  srcW: number,
  srcH: number,
  outW: number,
  outH: number,
  zoom = 1,
): { x: number; y: number } {
  const safeZoom = Math.max(1, zoom)
  const scale = Math.max(outW / Math.max(1, srcW), outH / Math.max(1, srcH)) * safeZoom
  const dw = srcW * scale
  const dh = srcH * scale

  const panX = dw > outW + 0.5 ? clamp((focusX * dw - outW * 0.5) / (dw - outW), 0, 1) : 0.5
  const panY = dh > outH + 0.5 ? clamp((focusY * dh - outH * 0.5) / (dh - outH), 0, 1) : 0.5

  return {
    x: Math.round(panX * 1000) / 1000,
    y: Math.round(panY * 1000) / 1000,
  }
}

/**
 * Intelligently detects the best 2D subject focal point from a live `<video>` or canvas frame.
 * Uses MediaPipe person matte upper-body/head centroid when ready, falling back seamlessly to
 * our instant (<2ms) 2D skin + edge + contrast saliency analyzer.
 */
export function detectSmartFrameFocus(
  source: HTMLVideoElement | HTMLCanvasElement | null,
  options?: {
    segmenter?: SubjectSegmenterEngine | null
    namespace?: string
    timeSec?: number
  },
): SmartFocusPoint {
  if (!source) return { focusX: 0.5, focusY: 0.5, confidence: 0, method: 'center' }

  const isVideo = typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement
  const sw = isVideo ? source.videoWidth : source.width
  const sh = isVideo ? source.videoHeight : source.height
  if (!sw || !sh || (isVideo && source.readyState < 2)) {
    return { focusX: 0.5, focusY: 0.5, confidence: 0, method: 'center' }
  }

  // Tier 1: MediaPipe person matte focal point (if already loaded)
  if (options?.segmenter?.isReady) {
    const segFocus = options.segmenter.detectSubjectFocusSync(
      source,
      options.namespace || 'smart-reframe',
      options.timeSec ?? (isVideo ? source.currentTime : 0),
    )
    if (segFocus && segFocus.confidence >= 0.35) {
      return {
        focusX: segFocus.x,
        focusY: segFocus.y,
        confidence: segFocus.confidence,
        method: 'person',
      }
    }
  }

  // Tier 2: Instant 64x36 2D visual saliency + skin-tone + edge-energy analysis
  const maxDim = 64
  const aspect = sw / Math.max(1, sh)
  const aw = aspect >= 1 ? maxDim : Math.max(24, Math.round(maxDim * aspect))
  const ah = aspect >= 1 ? Math.max(24, Math.round(maxDim / aspect)) : maxDim
  const ctx = getAnalysisCtx(aw, ah)
  if (!ctx) return { focusX: 0.5, focusY: 0.5, confidence: 0, method: 'center' }

  try {
    ctx.clearRect(0, 0, aw, ah)
    ctx.drawImage(source, 0, 0, aw, ah)
    const { data } = ctx.getImageData(0, 0, aw, ah)
    return computeSaliencyFocusFromRgba(data, aw, ah)
  } catch {
    return { focusX: 0.5, focusY: 0.5, confidence: 0, method: 'center' }
  }
}
