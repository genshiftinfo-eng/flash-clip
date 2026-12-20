import BezierEasing from 'bezier-easing'
import { SimpleFilter, SoundTouch } from 'soundtouchjs'
import { clamp, type Range, type SpeedRamp, type SpeedRampPoint, type SpeedRampPresetId } from '../shared/model'

export const MIN_SPEED = 0.1
export const MAX_SPEED = 8.0

export type SpeedRampPresetMeta = {
  id: Exclude<SpeedRampPresetId, 'none' | 'custom'>
  name: string
  tag: string
  shutterAngle: number
  curveTension: number
  points: SpeedRampPoint[]
}

export const SPEED_RAMP_PRESETS: readonly SpeedRampPresetMeta[] = [
  {
    id: 'montage',
    name: 'Montage',
    tag: '2.6x -> 0.5x',
    shutterAngle: 180,
    curveTension: 0.72,
    points: [
      { x: 0, speed: 2.6 },
      { x: 0.28, speed: 0.55 },
      { x: 0.68, speed: 0.6 },
      { x: 1, speed: 2.4 },
    ],
  },
  {
    id: 'hero-slowmo',
    name: 'Hero Slow-Mo',
    tag: '3.5x -> 0.35x',
    shutterAngle: 210,
    curveTension: 0.8,
    points: [
      { x: 0, speed: 1.4 },
      { x: 0.22, speed: 3.5 },
      { x: 0.45, speed: 0.35 },
      { x: 0.78, speed: 0.4 },
      { x: 1, speed: 1.8 },
    ],
  },
  {
    id: 'bullet-time',
    name: 'Bullet Time',
    tag: '4.0x -> 0.25x',
    shutterAngle: 240,
    curveTension: 0.76,
    points: [
      { x: 0, speed: 3.8 },
      { x: 0.32, speed: 0.25 },
      { x: 0.66, speed: 0.25 },
      { x: 1, speed: 4.0 },
    ],
  },
  {
    id: 'flash-whip',
    name: 'Flash Whip',
    tag: 'Peak 6.0x',
    shutterAngle: 300,
    curveTension: 0.68,
    points: [
      { x: 0, speed: 0.8 },
      { x: 0.35, speed: 1.0 },
      { x: 0.52, speed: 6.0 },
      { x: 0.72, speed: 0.75 },
      { x: 1, speed: 1.0 },
    ],
  },
] as const

export const DEFAULT_SPEED_RAMP: SpeedRamp = {
  enabled: false,
  preset: 'none',
  points: [
    { x: 0, speed: 1 },
    { x: 0.5, speed: 1 },
    { x: 1, speed: 1 },
  ],
  curveTension: 0.72,
  shutterAngle: 180,
  preservePitch: true,
}

export function createSpeedRampPreset(
  presetId: Exclude<SpeedRampPresetId, 'none' | 'custom'>,
  base?: Partial<SpeedRamp>,
): SpeedRamp {
  const meta = SPEED_RAMP_PRESETS.find((p) => p.id === presetId) ?? SPEED_RAMP_PRESETS[0]
  return {
    enabled: true,
    preset: meta.id,
    points: meta.points.map((p) => ({ ...p })),
    curveTension: meta.curveTension,
    shutterAngle: meta.shutterAngle,
    preservePitch: base?.preservePitch ?? true,
  }
}

export function normalizeRampPoints(points: SpeedRampPoint[]): SpeedRampPoint[] {
  const sorted = [...points]
    .map((p) => ({
      x: clamp(p.x, 0, 1),
      speed: clamp(p.speed, MIN_SPEED, MAX_SPEED),
    }))
    .sort((a, b) => a.x - b.x)
  if (!sorted.length) {
    return [
      { x: 0, speed: 1 },
      { x: 1, speed: 1 },
    ]
  }
  sorted[0].x = 0
  if (sorted.length === 1) {
    sorted.push({ x: 1, speed: sorted[0].speed })
  } else {
    sorted[sorted.length - 1].x = 1
  }
  return sorted
}

export function isSpeedRampActive(ramp?: SpeedRamp): boolean {
  if (!ramp || !ramp.enabled || ramp.points.length < 2) return false
  const hasVelocityChange = ramp.points.some((p) => Math.abs(p.speed - 1) > 0.015)
  return hasVelocityChange || ramp.shutterAngle > 0
}

export function evaluateSpeedAtNormalized(ramp: SpeedRamp, u: number): number {
  const pts = normalizeRampPoints(ramp.points)
  const x = clamp(u, 0, 1)
  if (x <= pts[0].x) return pts[0].speed
  if (x >= pts[pts.length - 1].x) return pts[pts.length - 1].speed

  let seg = 0
  for (let i = 0; i < pts.length - 1; i++) {
    if (x >= pts[i].x && x <= pts[i + 1].x) {
      seg = i
      break
    }
  }
  const p0 = pts[seg]
  const p1 = pts[seg + 1]
  const dx = Math.max(1e-5, p1.x - p0.x)
  const localU = clamp((x - p0.x) / dx, 0, 1)

  const tension = clamp(ramp.curveTension, 0, 1)
  if (tension < 0.02) {
    return clamp(p0.speed + (p1.speed - p0.speed) * localU, MIN_SPEED, MAX_SPEED)
  }
  // Smooth cubic-Bezier S-curve using bezier-easing
  const cp = clamp(0.18 + tension * 0.62, 0.18, 0.8)
  const ease = BezierEasing(cp, 0, 1 - cp, 1)
  const eased = ease(localU)
  return clamp(p0.speed + (p1.speed - p0.speed) * eased, MIN_SPEED, MAX_SPEED)
}

export function speedAtSourceTime(ramp: SpeedRamp | undefined, range: Range, t: number): number {
  if (!ramp || !ramp.enabled) return 1
  const dur = Math.max(1e-4, range.end - range.start)
  const u = clamp((t - range.start) / dur, 0, 1)
  return evaluateSpeedAtNormalized(ramp, u)
}

export function computeShutterBlur(ramp: SpeedRamp | undefined, speed: number): number {
  if (!ramp || !ramp.enabled || ramp.shutterAngle <= 0) return 0
  const angleNorm = clamp(ramp.shutterAngle / 180, 0, 2)
  // Cinema optical blur kicks in noticeably above 1.08x speed, scaling smoothly with velocity and shutter angle
  if (speed <= 1.08) return 0
  const velocityFactor = Math.log2(speed) / 2.2 // 2x -> 0.45, 4x -> 0.91, 8x -> 1.36
  return clamp(velocityFactor * angleNorm * 0.72, 0, 1.5)
}

export type TimeRemapLUT = {
  sourceDuration: number
  outputDuration: number
  samples: number
  srcTimes: Float64Array
  outTimes: Float64Array
  speeds: Float64Array
  sourceTimeAtOutput: (outSec: number) => { sourceOffset: number; speed: number; blur: number }
  outputTimeAtSource: (srcOffset: number) => number
}

// Strictly monotonic cumulative time-remapping integrator (dt_out = dt_src / speed(src))
export function buildTimeRemapLUT(ramp: SpeedRamp, sourceDuration: number, samples = 512): TimeRemapLUT {
  const dur = Math.max(0.01, sourceDuration)
  const n = Math.max(16, Math.round(samples))
  const srcTimes = new Float64Array(n + 1)
  const outTimes = new Float64Array(n + 1)
  const speeds = new Float64Array(n + 1)

  const ds = dur / n
  srcTimes[0] = 0
  outTimes[0] = 0
  speeds[0] = ramp.enabled ? evaluateSpeedAtNormalized(ramp, 0) : 1

  let accumOut = 0
  for (let i = 1; i <= n; i++) {
    const u = i / n
    const vPrev = speeds[i - 1]
    const vMid = ramp.enabled ? evaluateSpeedAtNormalized(ramp, (i - 0.5) / n) : 1
    const vCurr = ramp.enabled ? evaluateSpeedAtNormalized(ramp, u) : 1
    // Simpson's rule integration of 1 / v(t) over [t_{i-1}, t_i]
    const dtOut = (ds / 6) * (1 / vPrev + 4 / vMid + 1 / vCurr)
    accumOut += Math.max(1e-7, dtOut)
    srcTimes[i] = i * ds
    outTimes[i] = accumOut
    speeds[i] = vCurr
  }

  const outputDuration = accumOut

  const sourceTimeAtOutput = (outSec: number) => {
    const target = clamp(outSec, 0, outputDuration)
    let lo = 0
    let hi = n
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1
      if (outTimes[mid] <= target) lo = mid
      else hi = mid
    }
    const span = Math.max(1e-9, outTimes[hi] - outTimes[lo])
    const frac = clamp((target - outTimes[lo]) / span, 0, 1)
    const sourceOffset = srcTimes[lo] + (srcTimes[hi] - srcTimes[lo]) * frac
    const speed = speeds[lo] + (speeds[hi] - speeds[lo]) * frac
    return {
      sourceOffset,
      speed,
      blur: computeShutterBlur(ramp, speed),
    }
  }

  const outputTimeAtSource = (srcOffset: number) => {
    const clamped = clamp(srcOffset, 0, dur)
    const exact = (clamped / dur) * n
    const lo = Math.min(n - 1, Math.floor(exact))
    const frac = exact - lo
    return outTimes[lo] + (outTimes[lo + 1] - outTimes[lo]) * frac
  }

  return {
    sourceDuration: dur,
    outputDuration,
    samples: n,
    srcTimes,
    outTimes,
    speeds,
    sourceTimeAtOutput,
    outputTimeAtSource,
  }
}

// Convert speed [0.1..8] <-> normalized Y [0..1] in log2 space so slow-mo (0.1x-1x) and fast-mo (1x-8x) both have ergonomic precision
export function speedToGraphY(speed: number): number {
  const minLog = Math.log2(MIN_SPEED)
  const maxLog = Math.log2(MAX_SPEED)
  const val = Math.log2(clamp(speed, MIN_SPEED, MAX_SPEED))
  return 1 - (val - minLog) / (maxLog - minLog)
}

export function graphYToSpeed(yNorm: number): number {
  const minLog = Math.log2(MIN_SPEED)
  const maxLog = Math.log2(MAX_SPEED)
  const logVal = minLog + (1 - clamp(yNorm, 0, 1)) * (maxLog - minLog)
  return clamp(Math.round(Math.pow(2, logVal) * 100) / 100, MIN_SPEED, MAX_SPEED)
}

// Time-stretch an interleaved Float32Array audio buffer (1 or 2 channels) using WSOLA (soundtouchjs) or varispeed resampling
export function timeStretchAudioChunk(
  interleaved: Float32Array,
  channels: number,
  tempo: number,
  preservePitch: boolean,
): Float32Array {
  const ch = Math.max(1, Math.min(2, channels))
  const inFrames = Math.floor(interleaved.length / ch)
  const clampedTempo = clamp(tempo, MIN_SPEED, MAX_SPEED)
  if (inFrames === 0) return new Float32Array(0)
  if (Math.abs(clampedTempo - 1) < 0.015) return interleaved.slice()

  const expectedOutFrames = Math.max(1, Math.round(inFrames / clampedTempo))

  if (!preservePitch || inFrames < 512) {
    // Clean linear varispeed resampling (changes pitch proportionally to speed)
    const out = new Float32Array(expectedOutFrames * ch)
    for (let i = 0; i < expectedOutFrames; i++) {
      const srcPos = Math.min(inFrames - 1, i * clampedTempo)
      const i0 = Math.floor(srcPos)
      const i1 = Math.min(inFrames - 1, i0 + 1)
      const frac = srcPos - i0
      for (let c = 0; c < ch; c++) {
        out[i * ch + c] = interleaved[i0 * ch + c] * (1 - frac) + interleaved[i1 * ch + c] * frac
      }
    }
    return out
  }

  // WSOLA pitch-preserving time-stretch via soundtouchjs (operates on stereo interleaved frames)
  const stereoIn =
    ch === 2
      ? interleaved
      : (() => {
          const buf = new Float32Array(inFrames * 2)
          for (let i = 0; i < inFrames; i++) {
            buf[i * 2] = interleaved[i]
            buf[i * 2 + 1] = interleaved[i]
          }
          return buf
        })()

  const st = new SoundTouch()
  st.tempo = clampedTempo
  st.pitch = 1.0

  const source = {
    extract(target: Float32Array, numFrames: number, position: number): number {
      const available = Math.max(0, inFrames - position)
      const toCopy = Math.min(numFrames, available)
      if (toCopy <= 0) return 0
      const start = position * 2
      target.set(stereoIn.subarray(start, start + toCopy * 2))
      return toCopy
    },
  }

  const filter = new SimpleFilter(source, st)
  const chunks: Float32Array[] = []
  let totalFrames = 0
  const blockFrames = 2048
  const maxFrames = Math.max(expectedOutFrames * 2 + 4096, 8192)

  while (totalFrames < maxFrames) {
    const buf = new Float32Array(blockFrames * 2)
    const extracted = filter.extract(buf, blockFrames)
    if (extracted <= 0) break
    chunks.push(buf.subarray(0, extracted * 2))
    totalFrames += extracted
  }

  if (totalFrames === 0) {
    return timeStretchAudioChunk(interleaved, ch, clampedTempo, false)
  }

  const outFrames = Math.min(totalFrames, expectedOutFrames)
  const out = new Float32Array(outFrames * ch)
  let written = 0
  for (const chunk of chunks) {
    const framesInChunk = chunk.length / 2
    for (let i = 0; i < framesInChunk && written < outFrames; i++) {
      if (ch === 2) {
        out[written * 2] = chunk[i * 2]
        out[written * 2 + 1] = chunk[i * 2 + 1]
      } else {
        out[written] = chunk[i * 2]
      }
      written++
    }
    if (written >= outFrames) break
  }
  return out
}
