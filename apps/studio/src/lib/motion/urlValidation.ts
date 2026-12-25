export type DetectedPlatform =
  | 'direct'
  | 'youtube'
  | 'tiktok'
  | 'instagram'
  | 'vimeo'
  | 'x'
  | 'loom'
  | 'generic'

export interface UrlValidationResult {
  status: 'empty' | 'valid-direct' | 'valid-platform' | 'invalid'
  normalizedUrl?: string
  platform?: DetectedPlatform
  platformLabel?: string
  message?: string
}

const DIRECT_MEDIA_EXT_RE = /\.(mp4|mov|webm|mkv|m4v|ogv|mp3|wav|m4a|aac)(\?.*|#.*)?$/i

const PLATFORM_RULES: readonly {
  id: DetectedPlatform
  label: string
  hostRe: RegExp
}[] = [
  { id: 'youtube', label: 'YouTube', hostRe: /(^|\.)(youtube\.com|youtu\.be)$/i },
  { id: 'tiktok', label: 'TikTok', hostRe: /(^|\.)tiktok\.com$/i },
  { id: 'instagram', label: 'Instagram', hostRe: /(^|\.)instagram\.com$/i },
  { id: 'vimeo', label: 'Vimeo', hostRe: /(^|\.)vimeo\.com$/i },
  { id: 'x', label: 'X / Twitter', hostRe: /(^|\.)(x\.com|twitter\.com)$/i },
  { id: 'loom', label: 'Loom', hostRe: /(^|\.)loom\.com$/i },
]

export function validateVideoUrl(raw: string): UrlValidationResult {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { status: 'empty' }
  }

  let candidate = trimmed
  if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(candidate)) {
    // Allow users pasting domain/path without scheme like "youtube.com/watch?v=..."
    if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(\/.*)?$/.test(candidate)) {
      candidate = `https://${candidate}`
    } else {
      return {
        status: 'invalid',
        message: 'Enter a valid https:// video link or drop a local video file.',
      }
    }
  }

  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return {
      status: 'invalid',
      message: 'That does not look like a valid URL. Check the link or drop a video file.',
    }
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:' && parsed.protocol !== 'blob:') {
    return {
      status: 'invalid',
      message: 'Only http:// or https:// video URLs are supported.',
    }
  }

  if (parsed.protocol !== 'blob:' && !parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
    return {
      status: 'invalid',
      message: 'Enter a complete domain URL (for example https://example.com/clip.mp4).',
    }
  }

  if (parsed.protocol === 'blob:' || DIRECT_MEDIA_EXT_RE.test(parsed.pathname + parsed.search)) {
    return {
      status: 'valid-direct',
      normalizedUrl: parsed.href,
      platform: 'direct',
      platformLabel: 'Direct media',
      message: 'Direct media link ready to load locally.',
    }
  }

  for (const rule of PLATFORM_RULES) {
    if (rule.hostRe.test(parsed.hostname)) {
      return {
        status: 'valid-platform',
        normalizedUrl: parsed.href,
        platform: rule.id,
        platformLabel: rule.label,
        message: `${rule.label} link recognized — browsers block direct cross-origin video downloads; drop the local file or paste a direct .mp4 / .webm URL.`,
      }
    }
  }

  return {
    status: 'valid-direct',
    normalizedUrl: parsed.href,
    platform: 'generic',
    platformLabel: 'Web link',
    message: 'Press Open to load media directly into your browser.',
  }
}

export function isSupportedMediaFile(file: File): boolean {
  if (file.type.startsWith('video/') || file.type.startsWith('audio/')) return true
  return /\.(mp4|mov|mkv|webm|m4v|ts|m4a|mp3|wav|aac|ogg|flac)$/i.test(file.name)
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let idx = 0
  let val = bytes
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx++
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`
}
