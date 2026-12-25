/**
 * Local media file validation and display formatting utilities.
 * Strictly client-side — Qlipix only opens local media files on device.
 */

const MEDIA_EXT_RE = /\.(mp4|mov|mkv|webm|m4v|avi|mp3|wav|m4a|aac|ogg|flac)$/i

export function isSupportedMediaFile(file: Pick<File, 'name' | 'type'>): boolean {
  if (file.type?.startsWith('video/') || file.type?.startsWith('audio/')) {
    return true
  }
  return MEDIA_EXT_RE.test(file.name || '')
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let val = bytes
  let idx = 0
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx++
  }
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`
}
