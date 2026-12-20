import { detect } from '@audio/beat'
import { clamp, type AudioPro, type BeatDensity, type DuckingConfig, type Word } from '../shared/model'

export const DEFAULT_DUCKING: DuckingConfig = {
  enabled: false,
  thresholdDb: -22,
  reductionDb: -12,
  attackMs: 45,
  releaseMs: 320,
  useTranscript: true,
}

export const DEFAULT_AUDIO_PRO: AudioPro = {
  bpm: 0,
  confidence: 0,
  beats: [],
  bars: [],
  onsets: [],
  snapToBeats: true,
  beatDensity: 'beats',
  ducking: DEFAULT_DUCKING,
}

export type BeatDetectionResult = {
  bpm: number
  confidence: number
  beats: number[]
  bars: number[]
  onsets: number[]
}

export function dbToLinear(db: number): number {
  return Math.pow(10, db / 20)
}

export function linearToDb(lin: number): number {
  return 20 * Math.log10(Math.max(1e-6, lin))
}

function roundTime(t: number): number {
  return Math.round(t * 10000) / 10000
}

function cleanTimestamps(list: ArrayLike<number>, duration: number, minGapSec = 0.04): number[] {
  const out: number[] = []
  let prev = -Infinity
  for (let i = 0; i < list.length; i++) {
    const raw = Number(list[i])
    if (!Number.isFinite(raw) || raw < 0 || raw > duration) continue
    const t = roundTime(raw)
    if (t - prev >= minGapSec) {
      out.push(t)
      prev = t
    }
  }
  return out
}

function localRmsAround(pcm: Float32Array, fs: number, timeSec: number, windowSec = 0.06): number {
  const center = Math.floor(timeSec * fs)
  const half = Math.max(8, Math.floor((windowSec * fs) / 2))
  const start = Math.max(0, center - half)
  const end = Math.min(pcm.length, center + half)
  if (end <= start) return 0
  let sum = 0
  for (let i = start; i < end; i++) {
    const v = pcm[i]
    sum += v * v
  }
  return Math.sqrt(sum / (end - start))
}

function pickDownbeatBars(beats: number[], pcm: Float32Array, fs: number): number[] {
  if (!beats.length) return []
  if (beats.length < 4) return [beats[0]]
  let bestOffset = 0
  let bestScore = -1
  for (let offset = 0; offset < 4; offset++) {
    let score = 0
    let count = 0
    for (let i = offset; i < beats.length; i += 4) {
      score += localRmsAround(pcm, fs, beats[i])
      count++
    }
    const avg = count ? score / count : 0
    if (avg > bestScore) {
      bestScore = avg
      bestOffset = offset
    }
  }
  const bars: number[] = []
  for (let i = bestOffset; i < beats.length; i += 4) bars.push(beats[i])
  return bars
}

// Pure off-thread beat, bar, and onset tracker built on @audio/beat spectral-flux + comb-tempo DSP.
export function detectBeatsFromMonoPcm(
  pcm: Float32Array,
  sampleRate: number,
  duration: number,
): BeatDetectionResult {
  if (!pcm.length || !Number.isFinite(sampleRate) || sampleRate <= 0 || !Number.isFinite(duration) || duration <= 0) {
    return { bpm: 0, confidence: 0, beats: [], bars: [], onsets: [] }
  }

  // Box-filter downsample to ~22050 Hz for fast, low-memory off-thread spectral flux
  let mono = pcm
  let fs = sampleRate
  if (sampleRate > 26000) {
    const stride = Math.max(2, Math.floor(sampleRate / 22050))
    const len = Math.floor(pcm.length / stride)
    const down = new Float32Array(len)
    for (let i = 0; i < len; i++) {
      let sum = 0
      const base = i * stride
      for (let k = 0; k < stride; k++) sum += pcm[base + k]
      down[i] = sum / stride
    }
    mono = down
    fs = sampleRate / stride
  }

  // Normalize peak to prevent quiet tracks from missing onset thresholds
  let peak = 0
  for (let i = 0; i < mono.length; i++) {
    const a = Math.abs(mono[i])
    if (a > peak) peak = a
  }
  if (peak < 1e-5) {
    return { bpm: 0, confidence: 0, beats: [], bars: [], onsets: [] }
  }
  if (peak < 0.85) {
    const gain = 0.95 / peak
    const norm = new Float32Array(mono.length)
    for (let i = 0; i < mono.length; i++) norm[i] = mono[i] * gain
    mono = norm
  }

  const detected = detect(mono, { fs })
  let bpm = Number.isFinite(detected.bpm) ? Math.round(detected.bpm * 10) / 10 : 0
  const confidence = clamp(Number.isFinite(detected.confidence) ? detected.confidence : 0, 0, 1)
  const onsets = cleanTimestamps(detected.onsets || [], duration, 0.05)
  let beats = cleanTimestamps(detected.beats || [], duration, 0.14)

  // If beat grid stopped slightly before duration or fell back on ambient tracks, extend cleanly
  if (bpm > 0 && beats.length >= 2) {
    const interval = 60 / bpm
    while (beats[beats.length - 1] + interval < duration - 0.05 && beats.length < 3600) {
      beats.push(roundTime(beats[beats.length - 1] + interval))
    }
  } else if (onsets.length >= 2) {
    // Fallback BPM estimation from median onset spacing when track is sparse percussion
    const diffs: number[] = []
    for (let i = 1; i < onsets.length; i++) {
      const gap = onsets[i] - onsets[i - 1]
      if (gap >= 0.2 && gap <= 1.5) diffs.push(gap)
    }
    if (diffs.length) {
      diffs.sort((a, b) => a - b)
      const med = diffs[Math.floor(diffs.length / 2)]
      bpm = Math.round((60 / med) * 10) / 10
      beats = onsets
    }
  }

  const bars = pickDownbeatBars(beats, mono, fs)
  return {
    bpm: clamp(bpm, 0, 300),
    confidence,
    beats,
    bars,
    onsets,
  }
}

export function getBeatTargets(audioPro?: AudioPro, densityOverride?: BeatDensity): number[] {
  if (!audioPro) return []
  const density = densityOverride ?? audioPro.beatDensity
  if (density === 'bars') return audioPro.bars
  if (density === 'beats') return audioPro.beats
  // 'all': merge beats + onsets in sorted order deduplicated within 30ms
  const merged = [...audioPro.beats, ...audioPro.onsets].sort((a, b) => a - b)
  const out: number[] = []
  for (const t of merged) {
    if (!out.length || t - out[out.length - 1] >= 0.03) out.push(t)
  }
  return out
}

export function snapTimeToBeats(
  t: number,
  audioPro: AudioPro | undefined,
  thresholdSec = 0.14,
): { time: number; snapped: boolean; beatTime?: number } {
  if (!audioPro?.snapToBeats) return { time: t, snapped: false }
  const targets = getBeatTargets(audioPro)
  if (!targets.length) return { time: t, snapped: false }

  // Binary search insertion point
  let lo = 0
  let hi = targets.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (targets[mid] < t) lo = mid + 1
    else hi = mid
  }

  let best = -1
  let bestDist = Infinity
  for (const idx of [lo - 1, lo]) {
    if (idx >= 0 && idx < targets.length) {
      const dist = Math.abs(targets[idx] - t)
      if (dist < bestDist) {
        bestDist = dist
        best = targets[idx]
      }
    }
  }

  if (best >= 0 && bestDist <= thresholdSec) {
    return { time: best, snapped: true, beatTime: best }
  }
  return { time: t, snapped: false }
}

export function nextBeatAfter(t: number, audioPro?: AudioPro): number | null {
  const targets = getBeatTargets(audioPro)
  for (const b of targets) {
    if (b > t + 0.025) return b
  }
  return targets[0] ?? null
}

// Compute smooth attack/release sidechain ducking gain envelope (0..1 per bin across duration).
export function computeDuckingEnvelope(
  peaks: number[],
  duration: number,
  ducking: DuckingConfig | undefined,
  words?: Word[],
  bins = 512,
): Float32Array {
  const out = new Float32Array(bins)
  out.fill(1)
  if (!ducking?.enabled || duration <= 0) return out

  const targetGain = clamp(dbToLinear(ducking.reductionDb), 0.03, 1)
  const thresholdLin = clamp(dbToLinear(ducking.thresholdDb), 0.004, 0.95)
  const useWords = Boolean(ducking.useTranscript && words && words.length > 0)

  const dt = duration / bins
  const attackCoeff = Math.exp(-dt / Math.max(0.005, ducking.attackMs / 1000))
  const releaseCoeff = Math.exp(-dt / Math.max(0.02, ducking.releaseMs / 1000))

  // Build binary/soft voice activity gate per bin
  const trigger = new Float32Array(bins)
  if (useWords && words) {
    const padSec = 0.12
    for (const w of words) {
      const a = clamp(Math.floor(((w.start - padSec) / duration) * bins), 0, bins - 1)
      const b = clamp(Math.ceil(((w.end + padSec) / duration) * bins), 0, bins - 1)
      for (let i = a; i <= b; i++) trigger[i] = 1
    }
  } else if (peaks.length) {
    for (let i = 0; i < bins; i++) {
      const pStart = Math.floor((i / bins) * peaks.length)
      const pEnd = Math.max(pStart + 1, Math.ceil(((i + 1) / bins) * peaks.length))
      let maxP = 0
      for (let k = pStart; k < Math.min(peaks.length, pEnd); k++) {
        if (peaks[k] > maxP) maxP = peaks[k]
      }
      if (maxP >= thresholdLin) {
        const excess = clamp((maxP - thresholdLin) / Math.max(0.05, 1 - thresholdLin), 0, 1)
        trigger[i] = clamp(0.45 + excess * 0.55, 0, 1)
      }
    }
  }

  let gain = 1
  for (let i = 0; i < bins; i++) {
    const desired = 1 - trigger[i] * (1 - targetGain)
    const coeff = desired < gain ? attackCoeff : releaseCoeff
    gain = desired + (gain - desired) * coeff
    out[i] = clamp(gain, targetGain, 1)
  }

  return out
}

export function gainAtTime(envelope: Float32Array, duration: number, t: number): number {
  if (!envelope.length || duration <= 0) return 1
  const pos = clamp((t / duration) * (envelope.length - 1), 0, envelope.length - 1)
  const i0 = Math.floor(pos)
  const i1 = Math.min(envelope.length - 1, i0 + 1)
  const frac = pos - i0
  const val = envelope[i0] + (envelope[i1] - envelope[i0]) * frac
  return Number.isFinite(val) ? clamp(val, 0.03, 1) : 1
}

export function applySidechainDuckingToPcm(
  interleaved: Float32Array,
  channels: number,
  sampleRate: number,
  chunkStartSec: number,
  duration: number,
  envelope: Float32Array,
): Float32Array {
  const out = new Float32Array(interleaved.length)
  if (!channels || !sampleRate || !envelope.length || duration <= 0) {
    out.set(interleaved)
    return out
  }
  const frames = Math.floor(interleaved.length / channels)
  for (let f = 0; f < frames; f++) {
    const t = chunkStartSec + f / sampleRate
    const g = gainAtTime(envelope, duration, t)
    const base = f * channels
    for (let ch = 0; ch < channels; ch++) {
      const sample = interleaved[base + ch] * g
      out[base + ch] = Number.isFinite(sample) ? clamp(sample, -1, 1) : 0
    }
  }
  return out
}
