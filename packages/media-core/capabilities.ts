import { clamp, dimensions, type Format, type Framing, type Info, type Render } from '../shared/model'

export type ExportCodec = 'avc' | 'hevc' | 'vp9' | 'av1'
export type ExportPresetId = '4k60' | '1080p60' | 'alpha-overlay' | 'stream-copy'

export type ExportPreset = {
  id: ExportPresetId
  label: string
  meta: string
  format: Format
  resolution: number
  fps: number
  quality: Render['quality']
  codec?: ExportCodec
  bitrateMbps?: number
  alpha?: boolean
  alphaOverlayOnly?: boolean
}

export const EXPORT_PRESETS: readonly ExportPreset[] = [
  {
    id: '4k60',
    label: '4K 60fps',
    meta: '2160p · MP4',
    format: 'MP4',
    resolution: 2160,
    fps: 60,
    quality: 'Very high',
    codec: 'avc',
    bitrateMbps: 42,
  },
  {
    id: '1080p60',
    label: '1080p 60fps',
    meta: '1080p · MP4',
    format: 'MP4',
    resolution: 1080,
    fps: 60,
    quality: 'High',
    codec: 'avc',
    bitrateMbps: 16,
  },
  {
    id: 'alpha-overlay',
    label: 'VP9 Alpha',
    meta: 'Transparent · WebM',
    format: 'WebMAlpha',
    resolution: 0,
    fps: 30,
    quality: 'High',
    codec: 'vp9',
    bitrateMbps: 14,
    alpha: true,
    alphaOverlayOnly: true,
  },
  {
    id: 'stream-copy',
    label: 'Lossless Copy',
    meta: 'Instant · MP4',
    format: 'Copy',
    resolution: 0,
    fps: 0,
    quality: 'High',
  },
] as const

export type CodecCandidate = {
  codec: ExportCodec
  fullCodecString: string
  label: string
}

export function resolveCodecCandidates(
  format: Format,
  width: number,
  height: number,
  fps: number,
  preferred?: ExportCodec,
): CodecCandidate[] {
  const pixels = width * height
  const is4k = pixels >= 3840 * 1900 || Math.max(width, height) >= 3000
  const isHighRate = fps >= 50

  // H.264 High Profile: Level 5.1 (0x33) for 4K30/5.2 (0x34) for 4K60, Level 4.2 (0x2a) for 1080p60
  const avcString = is4k
    ? isHighRate
      ? 'avc1.640034'
      : 'avc1.640033'
    : isHighRate
      ? 'avc1.64002a'
      : 'avc1.640028'

  const hevcString = is4k ? 'hvc1.1.6.L153.B0' : 'hvc1.1.6.L123.B0'
  const vp9String = is4k ? 'vp09.00.51.08' : 'vp09.00.41.08'
  const av1String = is4k ? 'av01.0.12M.08' : 'av01.0.08M.08'

  const byCodec: Record<ExportCodec, CodecCandidate> = {
    avc: { codec: 'avc', fullCodecString: avcString, label: 'H.264 / AVC' },
    hevc: { codec: 'hevc', fullCodecString: hevcString, label: 'H.265 / HEVC' },
    vp9: { codec: 'vp9', fullCodecString: vp9String, label: 'VP9' },
    av1: { codec: 'av1', fullCodecString: av1String, label: 'AV1' },
  }

  let allowed: ExportCodec[]
  if (format === 'WebMAlpha') {
    allowed = ['vp9']
  } else if (format === 'WebM') {
    allowed = ['vp9', 'av1']
  } else {
    allowed = ['avc', 'hevc', 'av1']
  }

  const ordered =
    preferred && allowed.includes(preferred)
      ? [preferred, ...allowed.filter((c) => c !== preferred)]
      : allowed

  return ordered.map((c) => byCodec[c])
}

export function recommendedBitrateMbps(
  width: number,
  height: number,
  fps: number,
  quality: Render['quality'],
): number {
  const safeFps = clamp(fps || 30, 12, 120)
  const pixels = Math.max(2, width) * Math.max(2, height)
  // Baseline calibrated to 1080p30 @ 8 Mbps (High) -> 4K60 @ ~42 Mbps (Very high)
  const pixelFactor = pixels / (1920 * 1080)
  const fpsFactor = Math.pow(safeFps / 30, 0.72)
  const qualityFactor = quality === 'Very high' ? 1.45 : quality === 'High' ? 1 : 0.62
  const raw = 8.5 * pixelFactor * fpsFactor * qualityFactor
  return Math.round(clamp(raw, 2, 65) * 2) / 2
}

export function estimateOutputBytes(
  durationSec: number,
  videoMbps: number,
  includeAudio: boolean,
  audioKbps = 192,
): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0
  const videoBytesPerSec = (Math.max(0, videoMbps) * 1_000_000) / 8
  const audioBytesPerSec = includeAudio ? (audioKbps * 1000) / 8 : 0
  // Include ~2% container muxing overhead
  return Math.round(durationSec * (videoBytesPerSec + audioBytesPerSec) * 1.02)
}

export function resolveExportDimensions(info: Info, frame: Framing, resolution: number) {
  return dimensions(info, frame, resolution)
}

export type EncoderProbeResult = {
  supported: boolean
  codec: ExportCodec
  fullCodecString: string
  codecLabel: string
  hardwareAccelerated: boolean
  accelerationMode: 'prefer-hardware' | 'no-preference' | 'prefer-software'
  accelerationLabel: string
  alphaSupported: boolean
  fallbackNote?: string
}

export async function probeEncoderSupport(options: {
  format: Format
  width: number
  height: number
  fps: number
  bitrateMbps: number
  preferredCodec?: ExportCodec
  alpha?: boolean
}): Promise<EncoderProbeResult> {
  const { format, width, height, fps, bitrateMbps, preferredCodec, alpha } = options
  const isAlpha = format === 'WebMAlpha' || Boolean(alpha)
  const candidates = resolveCodecCandidates(format, width, height, fps, preferredCodec)
  const fallbackCandidate = candidates[0]

  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return {
      supported: false,
      codec: fallbackCandidate.codec,
      fullCodecString: fallbackCandidate.fullCodecString,
      codecLabel: fallbackCandidate.label,
      hardwareAccelerated: false,
      accelerationMode: 'no-preference',
      accelerationLabel: 'FFmpeg WASM Fallback',
      alphaSupported: isAlpha,
      fallbackNote: 'WebCodecs VideoEncoder unavailable in this browser.',
    }
  }

  const bitrate = Math.round(clamp(bitrateMbps, 1, 80) * 1_000_000)
  const safeFps = clamp(fps || 30, 12, 120)
  const modes: readonly ('prefer-hardware' | 'no-preference')[] = ['prefer-hardware', 'no-preference']

  for (const candidate of candidates) {
    for (const hardwareAcceleration of modes) {
      const cfg: VideoEncoderConfig = {
        codec: candidate.fullCodecString,
        width,
        height,
        framerate: safeFps,
        bitrate,
        hardwareAcceleration,
        latencyMode: 'quality',
        ...(isAlpha ? { alpha: 'keep' as const } : {}),
      }
      try {
        const res = await VideoEncoder.isConfigSupported(cfg)
        if (res.supported) {
          const hw = hardwareAcceleration === 'prefer-hardware'
          const switched = preferredCodec && candidate.codec !== preferredCodec
          return {
            supported: true,
            codec: candidate.codec,
            fullCodecString: candidate.fullCodecString,
            codecLabel: candidate.label,
            hardwareAccelerated: hw,
            accelerationMode: hardwareAcceleration,
            accelerationLabel: hw ? 'Hardware GPU WebCodecs' : 'WebCodecs Adaptive',
            alphaSupported: isAlpha,
            fallbackNote: switched
              ? `${preferredCodec.toUpperCase()} unsupported at ${width}×${height}; switched to ${candidate.label}.`
              : undefined,
          }
        }
      } catch {
        // Continue probing next candidate or acceleration mode.
      }
    }
  }

  // Last-resort probe at default H.264/VP9 level without explicit alpha flag
  const safeFallback = format === 'WebM' || format === 'WebMAlpha' ? 'vp09.00.41.08' : 'avc1.640028'
  const safeCodec: ExportCodec = format === 'WebM' || format === 'WebMAlpha' ? 'vp9' : 'avc'
  try {
    const res = await VideoEncoder.isConfigSupported({
      codec: safeFallback,
      width: Math.min(width, 1920),
      height: Math.min(height, 1080),
      framerate: Math.min(safeFps, 60),
      bitrate: Math.min(bitrate, 20_000_000),
      hardwareAcceleration: 'no-preference',
    })
    if (res.supported) {
      return {
        supported: true,
        codec: safeCodec,
        fullCodecString: safeFallback,
        codecLabel: safeCodec === 'vp9' ? 'VP9' : 'H.264 / AVC',
        hardwareAccelerated: false,
        accelerationMode: 'no-preference',
        accelerationLabel: 'WebCodecs Compatibility',
        alphaSupported: isAlpha,
        fallbackNote: `Encoder at ${width}×${height} @ ${safeFps}fps may drop to adaptive profile on this GPU.`,
      }
    }
  } catch {
    // Ignore probe exception.
  }

  return {
    supported: false,
    codec: fallbackCandidate.codec,
    fullCodecString: fallbackCandidate.fullCodecString,
    codecLabel: fallbackCandidate.label,
    hardwareAccelerated: false,
    accelerationMode: 'no-preference',
    accelerationLabel: 'Compatibility Mode',
    alphaSupported: false,
    fallbackNote: 'Current device did not confirm hardware WebCodecs for this resolution/FPS.',
  }
}

export async function probeStudioHardwareSummary(): Promise<{
  webCodecs: boolean
  supports4k60: boolean
  supportsAlphaWebM: boolean
  opfsStreaming: boolean
  label: string
}> {
  const webCodecs =
    typeof VideoEncoder !== 'undefined' && typeof VideoEncoder.isConfigSupported === 'function'
  const opfsStreaming =
    typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function'

  if (!webCodecs) {
    return {
      webCodecs: false,
      supports4k60: false,
      supportsAlphaWebM: false,
      opfsStreaming,
      label: 'CPU Compatibility',
    }
  }

  const [p4k, pAlpha] = await Promise.all([
    probeEncoderSupport({
      format: 'MP4',
      width: 3840,
      height: 2160,
      fps: 60,
      bitrateMbps: 42,
      preferredCodec: 'avc',
    }),
    probeEncoderSupport({
      format: 'WebMAlpha',
      width: 1920,
      height: 1080,
      fps: 30,
      bitrateMbps: 14,
      preferredCodec: 'vp9',
      alpha: true,
    }),
  ])

  return {
    webCodecs: true,
    supports4k60: p4k.supported,
    supportsAlphaWebM: pAlpha.supported,
    opfsStreaming,
    label: p4k.hardwareAccelerated ? 'Hardware GPU' : 'WebCodecs Ready',
  }
}

export type AacLcAudioConfig = {
  codec: 'aac'
  fullCodecString: 'mp4a.40.2'
  sampleRate: 48000 | 44100
  numberOfChannels: 2
  bitrate: number
  nativeWebCodecs: boolean
}

/**
 * Probes WebCodecs AudioEncoder for universal AAC-LC (mp4a.40.2) at 48 kHz or 44.1 kHz
 * so exported MP4/M4A files play cleanly across iOS, macOS, and Windows.
 */
export async function resolveAacLcAudioConfig(preferredSampleRate = 48000): Promise<AacLcAudioConfig> {
  const rates: readonly (48000 | 44100)[] =
    preferredSampleRate === 44100 ? [44100, 48000] : [48000, 44100]
  const bitrate = 192000

  if (typeof AudioEncoder !== 'undefined' && typeof AudioEncoder.isConfigSupported === 'function') {
    for (const sampleRate of rates) {
      try {
        const res = await AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          sampleRate,
          numberOfChannels: 2,
          bitrate,
        })
        if (res.supported) {
          return {
            codec: 'aac',
            fullCodecString: 'mp4a.40.2',
            sampleRate,
            numberOfChannels: 2,
            bitrate,
            nativeWebCodecs: true,
          }
        }
      } catch {
        // Probe next sample rate or fall back to WASM AAC-LC encoder
      }
    }
  }

  return {
    codec: 'aac',
    fullCodecString: 'mp4a.40.2',
    sampleRate: preferredSampleRate === 44100 ? 44100 : 48000,
    numberOfChannels: 2,
    bitrate,
    nativeWebCodecs: false,
  }
}

export type LocalExportRiskResult = {
  constrainedDevice: boolean
  exceeds1080p: boolean
  exceeds5Minutes: boolean
  warning: string | null
}

/**
 * Detects mobile browsers or low-RAM tabs attempting >1080p or >5-minute local exports
 * and returns a clear, non-blocking stability warning.
 */
export function evaluateLocalExportRisk(params: {
  width: number
  height: number
  durationSec: number
  deviceMemoryGb?: number
  isMobileDevice?: boolean
  isAudioOnly?: boolean
  isStreamCopy?: boolean
}): LocalExportRiskResult {
  if (params.isAudioOnly || params.isStreamCopy) {
    return { constrainedDevice: false, exceeds1080p: false, exceeds5Minutes: false, warning: null }
  }
  const lowRam = typeof params.deviceMemoryGb === 'number' && params.deviceMemoryGb > 0 && params.deviceMemoryGb <= 4
  const constrainedDevice = Boolean(params.isMobileDevice || lowRam)
  const exceeds1080p = Math.max(params.width, params.height) > 1920 || Math.min(params.width, params.height) > 1080
  const exceeds5Minutes = Number.isFinite(params.durationSec) && params.durationSec > 300

  if (!constrainedDevice || (!exceeds1080p && !exceeds5Minutes)) {
    return { constrainedDevice, exceeds1080p, exceeds5Minutes, warning: null }
  }

  const reasons: string[] = []
  if (exceeds1080p) reasons.push(`above 1080p (${params.width}×${params.height})`)
  if (exceeds5Minutes) reasons.push('longer than 5 minutes')
  const deviceLabel = params.isMobileDevice ? 'Mobile browsers' : 'Low-memory tabs (≤4 GB RAM)'

  return {
    constrainedDevice,
    exceeds1080p,
    exceeds5Minutes,
    warning: `${deviceLabel} may run out of memory during local exports ${reasons.join(' and ')}. For fastest stability, try 1080p or shorter clips — or keep this tab in focus while rendering.`,
  }
}

