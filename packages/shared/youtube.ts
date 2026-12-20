// Public YouTube navigation only. Never forward tracking params or extract playback URLs.
export function youtubePage(input: string) {
  try {
    const u = new URL(input)
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return
    const host = u.hostname.toLowerCase().replace(/\.+$/, '')
    if (!/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(host)) return
    const path = u.pathname.split('/')
    const id = host.endsWith('youtu.be')
      ? path[1]
      : ['shorts', 'live', 'embed'].includes(path[1])
        ? path[2]
        : path[1] === 'watch'
          ? u.searchParams.get('v')
          : null
    return { watch: id && /^[\w-]{11}$/.test(id) ? 'https://www.youtube.com/watch?v=' + id : undefined }
  } catch {
    return
  }
}
