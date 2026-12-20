import { bytes, validMediaUrl } from '../shared/model'
import type { Progress } from './client'

export async function fetchMedia(url: string, signal: AbortSignal, headers?: HeadersInit) {
  const response = await fetch(validMediaUrl(url), {
    credentials: 'omit',
    signal,
    headers,
    referrerPolicy: 'no-referrer',
  })
  if (!response.ok || !response.body) throw Error('Media unavailable (HTTP ' + response.status + ').')
  validMediaUrl(response.url)
  return response
}

// Resume a dropped connection only when a strong validator and the returned byte
// range prove that no bytes from a different version will be appended.
export function monitoredStream(first: Response, signal: AbortSignal, progress: Progress) {
  const total = first.headers.get('Content-Encoding') ? 0 : Number(first.headers.get('Content-Length'))
  const tag = first.headers.get('ETag')
  const canResume = tag && tag.startsWith('"') && total > 0 && first.headers.get('Accept-Ranges') === 'bytes'
  let stream = first.body!.getReader(),
    received = 0,
    last = performance.now(),
    lastBytes = 0,
    attempts = 0
  return new ReadableStream<Uint8Array>({
    async pull(c) {
      while (true) {
        signal.throwIfAborted()
        try {
          const result = await stream.read()
          if (result.done) {
            if (total && received !== total) throw Error('Incomplete file. Retry the transfer.')
            c.close()
            return
          }
          received += result.value.byteLength
          if (total && received > total) throw Error('Media size changed. Retry the transfer.')
          const now = performance.now()
          if (now - last > 240 || received === total) {
            const speed = ((received - lastBytes) * 1000) / Math.max(1, now - last)
            progress(
              bytes(received) + (total ? ' / ' + bytes(total) : '') + ' · ' + bytes(speed) + '/s',
              total ? received / total : undefined,
            )
            last = now
            lastBytes = received
          }
          c.enqueue(result.value)
          return
        } catch (error) {
          if (signal.aborted || !canResume || received >= total || ++attempts > 3) throw error
          await stream.cancel().catch(() => {})
          progress('Reconnecting at ' + bytes(received), received / total)
          await new Promise((resolve) => setTimeout(resolve, attempts * 500))
          const next = await fetchMedia(first.url, signal, {
            Range: 'bytes=' + received + '-',
            'If-Range': tag,
          })
          if (
            next.status !== 206 ||
            next.headers.get('ETag') !== tag ||
            next.headers.get('Content-Range') !== 'bytes ' + received + '-' + (total - 1) + '/' + total
          ) {
            await next.body?.cancel()
            throw Error('The source changed or could not resume. Restart the download.', { cause: error })
          }
          stream = next.body!.getReader()
        }
      }
    },
    cancel(reason) {
      return stream.cancel(reason)
    },
  })
}

export function variants(text: string, base: string) {
  const url = new URL(validMediaUrl(base))
  if (!text.trimStart().startsWith('#EXTM3U')) throw Error('Expected an HLS playlist.')
  if (/#EXT-X-(?:SESSION-)?KEY:/i.test(text)) throw Error('Encrypted streams are unsupported.')
  const lines = text
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
  const found: Record<string, string> = {}
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i],
      part = lines[i + 1]
    if (!line.startsWith('#EXT-X-STREAM-INF:') || !part || part.startsWith('#') || /\bAUDIO=/.test(line))
      continue
    const href = new URL(part, url)
    if (href.origin !== url.origin) continue
    const px = line.match(/RESOLUTION=(\d+x\d+)/)?.[1]?.replace('x', ' × ')
    const bits = Number(line.match(/\bBANDWIDTH=(\d+)/)?.[1] || 0)
    found[validMediaUrl(href.href)] =
      [px, bits ? Math.round(bits / 1000) + ' kb/s' : ''].filter(Boolean).join(' · ') || 'Variant ' + (i + 1)
  }
  return found
}
export async function inspectVariants(link: string, signal: AbortSignal) {
  const response = await fetchMedia(link, signal)
  const reader = response.body!.getReader(),
    decoder = new TextDecoder()
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      text += decoder.decode(value, { stream: true })
      if (text.length > 2 * 1024 * 1024)
        throw Error('Playlist is too large to inspect. Use automatic quality.')
    }
    return variants(text + decoder.decode(), response.url)
  } finally {
    await reader.cancel().catch(() => {})
  }
}
