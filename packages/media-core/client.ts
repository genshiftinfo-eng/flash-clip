import { fetchMedia, monitoredStream } from './transfer'
import { requireSpace } from '../storage/safety'
import { validMediaUrl, type Info, type Render } from '../shared/model'
import { store } from '../storage'
export type Progress = (status: string, fraction?: number) => void
export function task<T>(body: object, signal?: AbortSignal, progress?: Progress, url = '/runtime/media.js') {
  return new Promise<T>((resolve, reject) => {
    signal?.throwIfAborted()
    const w = new Worker(url, { type: url.includes('whisper') ? 'module' : 'classic' })
    const close = () => {
      w.terminate()
      signal?.removeEventListener('abort', abort)
    }
    const abort = () => {
      close()
      reject(new DOMException('Canceled', 'AbortError'))
    }
    signal?.addEventListener('abort', abort)
    w.onmessage = ({ data }) => {
      if (data.status) {
        progress?.(data.status, data.fraction)
        return
      }
      close()
      if (data.error) reject(Error(data.error))
      else resolve(data.result)
    }
    w.onerror = (event) => {
      close()
      reject(Error(event.message || 'Media worker could not start. Reload and retry.'))
    }
    w.onmessageerror = () => {
      close()
      reject(Error('Media could not be read. Check browser storage and reimport the source.'))
    }
    try {
      w.postMessage(body)
    } catch (e) {
      close()
      reject(e)
    }
  })
}
export const inspect = (file: Blob, signal?: AbortSignal, progress?: Progress) =>
  task<Info>({ op: 'inspect', file }, signal, progress)
export const render = (
  file: Blob,
  config: Render,
  id: string,
  signal?: AbortSignal,
  progress?: Progress,
  mixdownAudio?: Blob,
) => task<Blob>({ op: 'render', file, config, id, mixdownAudio }, signal, progress)
export async function importUrl(
  raw: string,
  id: string,
  signal: AbortSignal,
  progress: Progress,
  local = false,
) {
  const url = validMediaUrl(raw)
  progress('Connecting to media')
  if (/\.m3u8$/i.test(new URL(url).pathname)) return task<Blob>({ op: 'hls', url, id }, signal, progress)
  const response = local
    ? await fetch('/_local/media', {
        method: 'POST',
        body: url,
        credentials: 'omit',
        headers: { 'X-Flash-Clip': 'direct' },
        signal,
      })
    : await fetchMedia(url, signal)
  if (!response.ok || !response.body)
    throw Error(
      'Local transfer failed (HTTP ' +
        response.status +
        '). Use the final HTTPS file URL on an allowed host.',
    )
  if (response.status === 206) {
    await response.body.cancel()
    throw Error('The host returned only part of the file. Use the full file link.')
  }
  const mime = response.headers.get('Content-Type') || ''
  if (/mpegurl/i.test(mime)) {
    await response.body?.cancel()
    return task<Blob>({ op: 'hls', url: response.url, id }, signal, progress)
  }
  if (/html|json|xml/i.test(mime)) {
    await response.body.cancel()
    throw Error('This URL points to a page. Use Scan page or feed to find direct links.')
  }
  const total = Number(response.headers.get('Content-Length'))
  try {
    await requireSpace(total)
  } catch (e) {
    await response.body?.cancel()
    throw e
  }
  return store(id, monitoredStream(response, signal, progress), signal)
}
