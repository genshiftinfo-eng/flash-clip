'use client'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { clamp, type Asset, type ColorPresetId } from '../../../../packages/shared/model'
import {
  COLOR_PRESETS,
  evaluateLut3DCpu,
  generatePresetLut3D,
} from '../../../../packages/media-core/colorStudio'
import { getFilterCss } from '../../../../packages/media-core/visualEffects'

const SNAP_W = 144
const SNAP_H = 90
const FALLBACK_PHOTO = '/lunar.jpg'

export type FrameSnapshot = {
  frameUrl: string
  frameKey: string
  imageData: ImageData | null
  width: number
  height: number
  refresh: () => void
}

// In-memory LRU-like caches keyed by `${frameKey}::${effectId}` so scrolling stays 60fps
const lookThumbCache = new Map<string, string>()
const filterThumbCache = new Map<string, string>()
const MAX_CACHE_ENTRIES = 260

function trimCache(map: Map<string, string>) {
  if (map.size <= MAX_CACHE_ENTRIES) return
  const excess = map.size - MAX_CACHE_ENTRIES
  let i = 0
  for (const key of map.keys()) {
    map.delete(key)
    i++
    if (i >= excess) break
  }
}

function drawCoverToCanvas(
  source: HTMLVideoElement | HTMLImageElement,
  srcW: number,
  srcH: number,
  canvas: HTMLCanvasElement,
): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx || srcW <= 0 || srcH <= 0) return false
  const targetRatio = canvas.width / canvas.height
  const srcRatio = srcW / srcH
  let sx = 0
  let sy = 0
  let sw = srcW
  let sh = srcH
  if (srcRatio > targetRatio) {
    sw = srcH * targetRatio
    sx = (srcW - sw) * 0.5
  } else {
    sh = srcW / targetRatio
    sy = (srcH - sh) * 0.5
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  try {
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
    return true
  } catch {
    return false
  }
}

/**
 * Captures a lightweight 144×90 (16:10) bitmap from the active video frame,
 * falling back to the clip's extracted thumbnail or the bundled high-contrast photo (/lunar.jpg).
 */
export function useVideoFrameSnapshot(
  videoRef: RefObject<HTMLVideoElement | null> | undefined,
  asset: Asset,
  t: number,
): FrameSnapshot {
  const fallbackSrc = asset.id === 'sample' ? FALLBACK_PHOTO : asset.info.thumbs[0] || FALLBACK_PHOTO
  const [snap, setSnap] = useState<{
    frameUrl: string
    frameKey: string
    imageData: ImageData | null
  }>({
    frameUrl: fallbackSrc,
    frameKey: `${asset.id}:init`,
    imageData: null,
  })

  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const lastCaptureAtRef = useRef<number>(0)
  const captureSeqRef = useRef<number>(0)

  const getScratch = () => {
    if (!scratchCanvasRef.current && typeof document !== 'undefined') {
      const c = document.createElement('canvas')
      c.width = SNAP_W
      c.height = SNAP_H
      scratchCanvasRef.current = c
    }
    return scratchCanvasRef.current
  }

  const captureFromImageUrl = useCallback(
    (src: string, keyTag: string) => {
      if (typeof Image === 'undefined') return
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        const c = getScratch()
        if (!c) return
        if (!drawCoverToCanvas(img, img.naturalWidth, img.naturalHeight, c)) return
        const ctx = c.getContext('2d', { willReadFrequently: true })
        if (!ctx) return
        try {
          const data = ctx.getImageData(0, 0, SNAP_W, SNAP_H)
          const url = c.toDataURL('image/jpeg', 0.82)
          setSnap({
            frameUrl: url,
            frameKey: `${asset.id}:${keyTag}`,
            imageData: data,
          })
        } catch {
          setSnap({
            frameUrl: src,
            frameKey: `${asset.id}:${keyTag}:raw`,
            imageData: null,
          })
        }
      }
      img.src = src
    },
    [asset.id],
  )

  const captureLive = useCallback(
    (force = false) => {
      const now = performance.now()
      if (!force && now - lastCaptureAtRef.current < 420) return
      const v = videoRef?.current
      const c = getScratch()
      if (v && c && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
        if (drawCoverToCanvas(v, v.videoWidth, v.videoHeight, c)) {
          const ctx = c.getContext('2d', { willReadFrequently: true })
          if (ctx) {
            try {
              const data = ctx.getImageData(0, 0, SNAP_W, SNAP_H)
              const url = c.toDataURL('image/jpeg', 0.82)
              lastCaptureAtRef.current = now
              captureSeqRef.current += 1
              const bucket = Math.round((v.currentTime || 0) * 4) / 4
              setSnap({
                frameUrl: url,
                frameKey: `${asset.id}:t${bucket}:${captureSeqRef.current}`,
                imageData: data,
              })
              return
            } catch {
              /* fall through to poster fallback */
            }
          }
        }
      }
      captureFromImageUrl(fallbackSrc, 'poster')
    },
    [asset.id, captureFromImageUrl, fallbackSrc, videoRef],
  )

  // Initial capture on mount or when asset changes, plus listen for video loaded/seeked
  useEffect(() => {
    captureLive(true)
    const v = videoRef?.current
    if (!v) return
    const onReady = () => captureLive(true)
    const onSeeked = () => {
      if (v.paused) captureLive(false)
    }
    v.addEventListener('loadeddata', onReady)
    v.addEventListener('seeked', onSeeked)
    return () => {
      v.removeEventListener('loadeddata', onReady)
      v.removeEventListener('seeked', onSeeked)
    }
  }, [asset.id, captureLive, videoRef])

  // Refresh gently when scrubbing while paused
  const lastTimeRef = useRef<number>(t)
  useEffect(() => {
    const v = videoRef?.current
    if (!v || !v.paused) return
    if (Math.abs(t - lastTimeRef.current) >= 0.75) {
      lastTimeRef.current = t
      captureLive(false)
    }
  }, [t, captureLive, videoRef])

  return {
    frameUrl: snap.frameUrl,
    frameKey: snap.frameKey,
    imageData: snap.imageData,
    width: SNAP_W,
    height: SNAP_H,
    refresh: () => captureLive(true),
  }
}

let sharedBakeCanvas: HTMLCanvasElement | null = null
function getBakeCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  if (!sharedBakeCanvas) {
    sharedBakeCanvas = document.createElement('canvas')
  }
  if (sharedBakeCanvas.width !== w || sharedBakeCanvas.height !== h) {
    sharedBakeCanvas.width = w
    sharedBakeCanvas.height = h
  }
  return sharedBakeCanvas
}

/**
 * Bakes a real 3D LUT + primary grade thumbnail matching packages/media-core/compositor.ts
 * directly on the user's captured frame bitmap and caches the result in memory.
 */
export function bakeColorLookThumbnail(
  sourceData: ImageData | null,
  presetId: ColorPresetId,
  frameKey: string,
): string | null {
  if (!sourceData) return null
  const cacheKey = `${frameKey}::look::${presetId}`
  const hit = lookThumbCache.get(cacheKey)
  if (hit) return hit

  const canvas = getBakeCanvas(sourceData.width, sourceData.height)
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return null

  const meta = COLOR_PRESETS.find((p) => p.id === presetId)
  const d = meta?.defaults ?? {}
  const exposure = d.exposure ?? 0
  const contrast = d.contrast ?? 0
  const saturation = d.saturation ?? 0
  const temperature = d.temperature ?? 0
  const vignette = d.vignette ?? 0
  const lutIntensity = presetId === 'none' ? 0 : d.lutIntensity ?? 0.85
  const lut = presetId !== 'none' && lutIntensity > 0.001 ? generatePresetLut3D(presetId, 17) : null

  const w = sourceData.width
  const h = sourceData.height
  const src = sourceData.data
  const out = ctx.createImageData(w, h)
  const dst = out.data

  const expMul = Math.pow(2, exposure)
  const contMul = 1 + contrast * 1.45
  const satMul = 1 + saturation
  const rTemp = 1 + temperature * 0.14
  const gTemp = 1 + temperature * 0.03
  const bTemp = 1 - temperature * 0.14
  const aspect = w / Math.max(1, h)

  for (let y = 0; y < h; y++) {
    const vy = y / h - 0.5
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4
      let r = (src[idx] / 255) * expMul
      let g = (src[idx + 1] / 255) * expMul
      let b = (src[idx + 2] / 255) * expMul

      // Match compositor.ts applyPrimaryAndLut()
      r = (r - 0.5) * contMul + 0.5
      g = (g - 0.5) * contMul + 0.5
      b = (b - 0.5) * contMul + 0.5

      r *= rTemp
      g *= gTemp
      b *= bTemp

      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
      r = clamp(luma + (r - luma) * satMul, 0, 1)
      g = clamp(luma + (g - luma) * satMul, 0, 1)
      b = clamp(luma + (b - luma) * satMul, 0, 1)

      if (lut) {
        const [lr, lg, lb] = evaluateLut3DCpu(lut, r, g, b)
        r = r + (lr - r) * lutIntensity
        g = g + (lg - g) * lutIntensity
        b = b + (lb - b) * lutIntensity
      }

      if (vignette > 0.005) {
        const vx = (x / w - 0.5) * aspect
        const dist = Math.hypot(vx, vy)
        const tVig = clamp((dist - 0.32) / (1.08 - 0.32), 0, 1)
        const vig = tVig * tVig * (3 - 2 * tVig)
        const mul = 1 - vig * vignette * 0.68
        r *= mul
        g *= mul
        b *= mul
      }

      dst[idx] = Math.round(clamp(r, 0, 1) * 255)
      dst[idx + 1] = Math.round(clamp(g, 0, 1) * 255)
      dst[idx + 2] = Math.round(clamp(b, 0, 1) * 255)
      dst[idx + 3] = 255
    }
  }

  ctx.putImageData(out, 0, 0)
  const url = canvas.toDataURL('image/jpeg', 0.82)
  lookThumbCache.set(cacheKey, url)
  trimCache(lookThumbCache)
  return url
}

/**
 * Bakes a CSS filter preview onto a 144×90 offscreen 2D canvas and caches it,
 * keeping scroll locked at 60fps with zero per-frame filter repaint overhead.
 */
export function bakeFilterThumbnail(
  sourceData: ImageData | null,
  filterId: string,
  frameKey: string,
): string | null {
  if (!sourceData || filterId === 'none') return null
  const cacheKey = `${frameKey}::filter::${filterId}`
  const hit = filterThumbCache.get(cacheKey)
  if (hit) return hit

  const canvas = getBakeCanvas(sourceData.width, sourceData.height)
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx || typeof ctx.filter !== 'string') return null

  // Draw raw imageData onto a tiny source canvas so ctx.filter applies on drawImage
  const srcCanvas = document.createElement('canvas')
  srcCanvas.width = sourceData.width
  srcCanvas.height = sourceData.height
  const sCtx = srcCanvas.getContext('2d')
  if (!sCtx) return null
  sCtx.putImageData(sourceData, 0, 0)

  const cssFilter = getFilterCss(filterId, 0.88)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.filter = cssFilter || 'none'
  ctx.drawImage(srcCanvas, 0, 0)
  ctx.filter = 'none'

  const url = canvas.toDataURL('image/jpeg', 0.82)
  filterThumbCache.set(cacheKey, url)
  trimCache(filterThumbCache)
  return url
}
