import type { Info, Render } from '../shared/model'
export type ProgressDetail = {
  phase?: 'prepare' | 'setup' | 'transcribe' | 'finalize'
  fileKey?: string
  loadedBytes?: number
  totalBytes?: number
  sublabel?: string
}
export type Progress = (status: string, fraction?: number, detail?: ProgressDetail) => void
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
        progress?.(data.status, data.fraction, data.detail)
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
