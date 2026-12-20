import { downloadZip } from 'client-zip'
import { data, read, remove, download, type Job } from './index'
import { safeName, validMediaUrl } from '../shared/model'
import { task, importUrl, type Progress } from '../media-core/client'
export function parseLinks(raw: string) {
  const links = new Set<string>()
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue
    const u = new URL(validMediaUrl(line.trim()))
    u.hash = ''
    links.add(u.href)
  }
  return [...links]
}
export async function saveMedia(url: string, signal: AbortSignal, progress: Progress, local = false) {
  const id = crypto.randomUUID()
  try {
    const file = await importUrl(url, id, signal, progress, local)
    progress('Validating media')
    const { video, extension } = await task<{ video: boolean; extension: string }>(
      { op: 'validate', file },
      signal,
      progress,
    )
    const source = new URL(url)
    let name = source.searchParams.get('filename') || source.pathname.split('/').pop() || 'Media'
    try {
      name = decodeURIComponent(name)
    } catch {
      /* keep the encoded name */
    }
    name = safeName(name.replace(/\.[a-z0-9]{1,6}$/i, '')).replace(/[. ]+$/, '') || 'Media'
    signal.throwIfAborted()
    const j: Job = {
      id,
      name: name + '.' + extension,
      status: 'Ready',
      size: file.size,
      source: 'download',
      video,
      when: Date.now(),
    }
    await (await data()).put('jobs', j, id)
    return j
  } catch (e) {
    await remove(id)
    throw e
  }
}
type Picker = typeof globalThis & {
  showSaveFilePicker?: (opts: { suggestedName: string }) => Promise<FileSystemFileHandle>
}
export async function saveZip(jobs: Job[], signal: AbortSignal, progress: Progress) {
  const name = 'Flash Clip media.zip'
  const dest = await (globalThis as Picker).showSaveFilePicker?.({ suggestedName: name })
  async function* entries() {
    for (const [i, j] of jobs.entries()) {
      signal.throwIfAborted()
      progress('Packing ' + (i + 1) + ' of ' + jobs.length, i / jobs.length)
      yield { name: String(i + 1).padStart(2, '0') + ' - ' + safeName(j.name), input: await read(j.id) }
    }
  }
  const zip = downloadZip(entries())
  if (dest) {
    await zip.body!.pipeTo(await dest.createWritable(), { signal })
    return
  }
  const blob = await zip.blob()
  signal.throwIfAborted()
  download(blob, name)
}
