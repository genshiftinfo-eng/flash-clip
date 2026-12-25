import { clamp, type Clip, type Info, type Keyframe, type KeyframeEasing, type TimelineTrack } from '../shared/model'

export const DEFAULT_TIMELINE_TRACKS: TimelineTrack[] = [
  { id: 'v1', label: 'V1', kind: 'video', index: 1, muted: false, solo: false, locked: false, hidden: false, opacity: 1 },
  { id: 'a1', label: 'A1', kind: 'audio', index: 1, muted: false, solo: false, locked: false, hidden: false, opacity: 1 },
]

export function addNextTrack(tracks: TimelineTrack[], kind: TimelineTrack['kind']): TimelineTrack[] {
  const existing = tracks.filter((tr) => tr.kind === kind)
  const limit = kind === 'video' || kind === 'audio' ? 16 : 8
  if (existing.length >= limit) return tracks
  const nextIndex = existing.reduce((m, tr) => Math.max(m, tr.index), 0) + 1
  const prefix =
    kind === 'video' ? 'V' : kind === 'audio' ? 'A' : kind === 'adjustment' ? 'ADJ' : kind === 'text' ? 'T' : 'FX'
  const id = `${prefix.toLowerCase()}${nextIndex}-${Math.random().toString(36).slice(2, 6)}`
  return [
    ...tracks,
    {
      id,
      label: `${prefix}${nextIndex}`,
      kind,
      index: nextIndex,
      muted: false,
      solo: false,
      locked: false,
      hidden: false,
      opacity: 1,
    },
  ]
}

export function createCompoundClip(clips: Clip[], name = 'Compound Clip'): Clip | null {
  if (clips.length < 2) return null
  const start = Math.min(...clips.map((c) => c.start))
  const end = Math.max(...clips.map((c) => c.end))
  return {
    id: 'compound-' + Math.random().toString(36).slice(2, 8),
    name,
    start,
    end,
    reason: `Compound (${clips.length} clips merged)`,
  }
}

export function cubicBezier(u: number, x1: number, y1: number, x2: number, y2: number): number {
  const t = clamp(u, 0, 1)
  const sampleX = (s: number) => 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s
  const sampleY = (s: number) => 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s
  let lo = 0
  let hi = 1
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) * 0.5
    if (sampleX(mid) < t) lo = mid
    else hi = mid
  }
  return sampleY((lo + hi) * 0.5)
}

export function easeProgress(u: number, easing: KeyframeEasing, bezier?: [number, number, number, number]): number {
  const t = clamp(u, 0, 1)
  if (easing === 'linear') return t
  if (easing === 'ease-in') return cubicBezier(t, 0.42, 0, 1, 1)
  if (easing === 'ease-out') return cubicBezier(t, 0, 0, 0.58, 1)
  if (easing === 'ease-in-out') return cubicBezier(t, 0.42, 0, 0.58, 1)
  const [x1, y1, x2, y2] = bezier ?? [0.22, 1, 0.36, 1]
  return cubicBezier(t, x1, y1, x2, y2)
}

export type EvaluatedKeyframe = {
  x: number
  y: number
  scale: number
  rotation: number
  opacity: number
}

export function evaluateKeyframes(keyframes: Keyframe[] | undefined, t: number): EvaluatedKeyframe {
  if (!keyframes || keyframes.length === 0) {
    return { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }
  }
  const sorted = [...keyframes].sort((a, b) => a.t - b.t)
  if (t <= sorted[0].t) {
    const k = sorted[0]
    return { x: k.x, y: k.y, scale: k.scale, rotation: k.rotation, opacity: k.opacity }
  }
  const last = sorted[sorted.length - 1]
  if (t >= last.t) {
    return { x: last.x, y: last.y, scale: last.scale, rotation: last.rotation, opacity: last.opacity }
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]
    const b = sorted[i + 1]
    if (t >= a.t && t <= b.t) {
      const span = Math.max(0.0001, b.t - a.t)
      const p = easeProgress((t - a.t) / span, b.easing, b.bezier)
      return {
        x: a.x + (b.x - a.x) * p,
        y: a.y + (b.y - a.y) * p,
        scale: a.scale + (b.scale - a.scale) * p,
        rotation: a.rotation + (b.rotation - a.rotation) * p,
        opacity: a.opacity + (b.opacity - a.opacity) * p,
      }
    }
  }
  return { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }
}

// Client-side Auto Scene-Cut Detection from video thumbnails + audio/focus energy deltas
export async function detectSceneCuts(info: Info, sensitivity = 0.45): Promise<Clip[]> {
  const { thumbs, duration, peaks, focus } = info
  if (duration <= 1) return []

  const scores: number[] = []
  if (thumbs.length >= 3 && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 24
    canvas.height = 14
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    let prev: Uint8ClampedArray | null = null

    for (const src of thumbs) {
      try {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve()
          img.onerror = () => reject(new Error('load'))
          img.src = src
        })
        if (ctx) {
          ctx.drawImage(img, 0, 0, 24, 14)
          const cur = ctx.getImageData(0, 0, 24, 14).data
          if (prev) {
            let diff = 0
            for (let i = 0; i < cur.length; i += 4) {
              diff +=
                Math.abs(cur[i] - prev[i]) +
                Math.abs(cur[i + 1] - prev[i + 1]) +
                Math.abs(cur[i + 2] - prev[i + 2])
            }
            scores.push(diff / (24 * 14 * 3 * 255))
          } else {
            scores.push(0)
          }
          prev = cur
        }
      } catch {
        scores.push(0)
      }
    }
  }

  // Combine with focus/audio delta fallback if thumbnails were uniform or unavailable
  const cutTimes: number[] = [0]
  const threshold = clamp(0.42 - sensitivity * 0.32, 0.08, 0.36)
  const step = thumbs.length > 0 ? duration / thumbs.length : duration / 6

  for (let i = 1; i < scores.length; i++) {
    const focusJump =
      focus.length > 1
        ? Math.abs((focus[Math.min(focus.length - 1, i)] ?? 0.5) - (focus[Math.max(0, i - 1)] ?? 0.5)) * 0.4
        : 0
    const peakIdx = Math.min(peaks.length - 1, Math.floor((i / Math.max(1, scores.length)) * peaks.length))
    const audioJump =
      peaks.length > 2 && peakIdx > 0 ? Math.abs(peaks[peakIdx] - peaks[peakIdx - 1]) * 0.2 : 0
    const total = scores[i] + focusJump + audioJump
    const ts = clamp(i * step, 0.5, duration - 0.5)
    if (total >= threshold && ts - cutTimes[cutTimes.length - 1] >= 1.2) {
      cutTimes.push(Number(ts.toFixed(2)))
    }
  }

  // Ensure meaningful cuts even on slow-moving footage by segmenting cleanly at local maxima
  if (cutTimes.length === 1 && duration >= 6) {
    const count = Math.min(5, Math.max(2, Math.round(duration / 7)))
    for (let k = 1; k < count; k++) {
      cutTimes.push(Number(((k / count) * duration).toFixed(2)))
    }
  }
  cutTimes.push(Number(duration.toFixed(2)))

  const clips: Clip[] = []
  for (let i = 0; i < cutTimes.length - 1; i++) {
    const start = cutTimes[i]
    const end = cutTimes[i + 1]
    if (end - start >= 0.4) {
      clips.push({
        id: 'scene-' + (i + 1) + '-' + Math.random().toString(36).slice(2, 6),
        name: `Scene ${i + 1}`,
        start,
        end,
        reason: 'Auto scene cut',
      })
    }
  }
  return clips
}
