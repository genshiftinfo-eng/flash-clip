import { splitWords } from '../../../packages/caption-engine'
import { saveMedia } from '../../../packages/storage/downloads'
import { saveProject, requireSpace, EditConflict } from '../../../packages/storage/safety'
import { sitePattern } from '../../extension/detect'
import { useState, useRef, useEffect, useCallback } from 'react'
import { data, projectList, read, remove, store, type Job } from '../../../packages/storage'
import { inspect, importUrl, type Progress } from '../../../packages/media-core/client'
import {
  bound,
  newEdit,
  safeName,
  validMediaUrl,
  type Edit,
  type Project,
  type Range,
  type Info,
} from '../../../packages/shared/model'
export type Work = (
  status: string,
  run: (abort: AbortSignal, progress: Progress) => Promise<void>,
) => Promise<void>
import { exportJobs, recover, deleteExport, type ExportSettings } from '../../../packages/storage/jobs'
import { hasMultiTrackAudioClips, renderMultiTrackMixdownWav } from './lib/audio/audio-exporter'
export type { ExportSettings }
export const extension = typeof chrome !== 'undefined' && !!chrome.runtime?.id

const FALLBACK_SAMPLE_INFO: Info & { bytes: number } = {
  bytes: 8897422,
  duration: 30,
  width: 1920,
  height: 1080,
  audio: true,
  fps: 30,
  codec: 'AVC1',
  thumbs: Array.from({ length: 16 }, () => '/lunar.jpg'),
  peaks: [],
  focus: Array.from({ length: 16 }, () => 0.5),
}

function createSampleProject(info: Info & { bytes: number }, withCaptions = false): Project {
  return {
    asset: { id: 'sample', name: 'Lunar Orbit.mp4', bytes: info.bytes, info },
    edit: withCaptions
      ? {
          ...newEdit(info.duration),
          range: { start: 5, end: 13 },
          style: 61,
          phraseLength: 3,
          position: 72,
          size: 1.18,
          words: splitWords('Above the horizon. Chase the light. Across the moon. Into the dark.', {
            start: 5,
            end: 13,
          }),
        }
      : { ...newEdit(info.duration), range: { start: 3, end: 24 } },
    modified: 0,
  }
}

function safeGetStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
  } catch {
    return null
  }
}

function safeSetStorage(key: string, value: string) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
  } catch {
    /* Storage may be restricted in cross-origin iframes or private mode. */
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label = 'Timed out'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(label)), ms)
    promise.then(
      (v) => {
        clearTimeout(id)
        resolve(v)
      },
      (err) => {
        clearTimeout(id)
        reject(err)
      },
    )
  })
}

async function fetchSampleInfo(): Promise<(Info & { bytes: number }) | null> {
  try {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null
    try {
      const res = await fetch('/sample.json', {
        credentials: 'same-origin',
        ...(ctrl ? { signal: ctrl.signal } : {}),
      })
      if (!res.ok) return null
      const json = (await res.json()) as Info & { bytes: number }
      return json && typeof json.duration === 'number' && json.duration > 0 ? json : null
    } finally {
      if (timer) clearTimeout(timer)
    }
  } catch {
    return null
  }
}

export function useMedia(toast: (s: string) => void) {
  const initialSample = useRef<Project | null>(null)
  if (!initialSample.current) initialSample.current = createSampleProject(FALLBACK_SAMPLE_INFO)
  const [project, setProject] = useState<Project | undefined>(() => initialSample.current!),
    [projects, list] = useState<Project[]>([]),
    [url, setUrl] = useState('/lunar-orbit.mp4'),
    [jobs, queue] = useState<Job[]>([])
  const [busy, busySet] = useState<{ status: string; fraction?: number }>()
  const [saveError, saveWarning] = useState('')
  const revisions = useRef(new Map<string, string>())
  const writes = useRef(Promise.resolve())
  const controller = useRef<AbortController | null>(null)
  const [undoStack, undoSet] = useState<Edit[]>([]),
    [redoStack, redoSet] = useState<Edit[]>([])
  const source = useRef<Blob | null>(null),
    sample = useRef<Project | null>(initialSample.current),
    stack = useRef(false),
    touched = useRef(false)
  const last = useRef<Project | undefined>(initialSample.current)
  const cancel = () => controller.current?.abort()
  const work: Work = async (status, run) => {
    if (controller.current) return
    const abort = new AbortController()
    controller.current = abort
    busySet({ status })
    try {
      await run(abort.signal, (status, fraction) => busySet({ status, fraction }))
    } catch (e) {
      toast(
        abort.signal.aborted
          ? 'Canceled'
          : e instanceof TypeError && e.message.includes('fetch')
            ? 'Source unavailable. Check the link, browser permissions and CORS support.'
            : e instanceof Error
              ? e.message
              : 'Operation could not finish.',
      )
    } finally {
      busySet(undefined)
      controller.current = null
    }
  }
  async function refresh() {
    list(await projectList())
    queue((await (await data()).getAll('jobs')).sort((a, b) => b.when - a.when))
  }
  const persist = useCallback(async (p: Project) => {
    if (p.asset.id === 'sample') {
      sample.current = p
      return
    }
    const result = writes.current.then(() => saveProject(p, revisions.current))
    writes.current = result.catch(() => {})
    try {
      await result
      if (last.current === p) {
        touched.current = false
        saveWarning('')
      }
    } catch (e) {
      if (last.current?.asset.id === p.asset.id)
        saveWarning(
          e instanceof EditConflict
            ? 'This project changed in another tab. Your edits are still here.'
            : 'Edits could not be saved. Check available storage.',
        )
      throw e
    }
    list((prev) => [p, ...prev.filter((x) => x.asset.id !== p.asset.id)])
  }, [])
  function commit(p: Project) {
    last.current = p
    setProject(p)
    touched.current = true
  }
  useEffect(() => {
    if (!project || !touched.current) return
    const flush = () => {
      if (touched.current && last.current === project) void persist(project).catch(() => {})
    }
    const timer = setTimeout(flush, 100)
    window.addEventListener('pagehide', flush)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pagehide', flush)
    }
  }, [project, persist, toast])
  function patch(p: Partial<Edit>, transient = false) {
    if (!last.current) return
    const proj = last.current
    if (!stack.current || !transient) undoSet((prev) => [...prev.slice(-99), proj.edit])
    stack.current = transient
    redoSet([])
    commit({ ...proj, modified: Date.now(), edit: { ...proj.edit, ...p } })
  }
  function rename(nextBase: string) {
    if (!last.current) return
    const cleaned = safeName(nextBase.trim())
    if (!cleaned) return
    const proj = last.current
    const extMatch = proj.asset.name.match(/(\.[^.]+)$/)
    const ext = extMatch ? extMatch[1] : ''
    const nextName = cleaned.endsWith(ext) ? cleaned : cleaned + ext
    if (nextName === proj.asset.name) return
    commit({ ...proj, modified: Date.now(), asset: { ...proj.asset, name: nextName } })
  }
  function history(isUndo: boolean) {
    const from = isUndo ? undoStack : redoStack
    if (!project || !from.length) return
    ;(isUndo ? undoSet : redoSet)(from.slice(0, -1))
    ;(isUndo ? redoSet : undoSet)((prev) => [...prev, project.edit])
    commit({ ...project, modified: Date.now(), edit: from.at(-1)! })
  }
  async function open(id: string, discard = false) {
    if (!discard && last.current && touched.current) await persist(last.current)
    const p = id === 'sample' ? sample.current : await (await data()).get('projects', id)
    if (!p || !p.asset || !p.edit) throw Error('Cannot open this project.')
    const blob = id === 'sample' ? null : await read(id)
    if (id !== 'sample') revisions.current.set(id, p.revision ?? String(p.modified))
    saveWarning('')
    source.current = blob
    setUrl(blob ? URL.createObjectURL(blob) : '/lunar-orbit.mp4')
    touched.current = false
    last.current = p
    setProject(p)
    undoSet([])
    redoSet([])
    if (!extension && (id !== 'sample' || location.hash !== '#captions')) safeSetStorage('flash-current', id)
  }
  useEffect(
    () => () => {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url)
    },
    [url],
  )
  const getFile = async () => {
    if (source.current) return source.current
    const response = await fetch('/lunar-orbit.mp4')
    if (!response.ok) throw Error('Sample unavailable.')
    return response.blob()
  }
  async function addMedia(item: File | string, signal: AbortSignal, progress: Progress) {
    const id = crypto.randomUUID()
    try {
      const remote = typeof item === 'string'
      progress('Saving source on device')
      if (!remote) await requireSpace(item.size)
      signal.throwIfAborted()
      const blob = remote ? await importUrl(item, id, signal, progress) : await store(id, item, signal)
      const name = remote
        ? safeName(decodeURIComponent(new URL(item).pathname.split('/').pop() || 'Video')).replace(
            /\.m3u8$/i,
            '.mp4',
          )
        : item.name
      const info = await inspect(blob, signal, progress)
      signal.throwIfAborted()
      const p: Project = {
        asset: { name, id, bytes: blob.size, info },
        edit: newEdit(info.duration),
        modified: Date.now(),
      }
      await persist(p)
      return id
    } catch (err) {
      await remove(id)
      throw err
    }
  }
  function importMedia(items: (File | string)[]) {
    return work('Opening media', async (signal, progress) => {
      let id = ''
      const failures: string[] = []
      for (const [i, item] of items.entries()) {
        signal.throwIfAborted()
        try {
          id = await addMedia(item, signal, (s, f) =>
            progress((items.length > 1 ? i + 1 + ' / ' + items.length + ' · ' : '') + s, f),
          )
        } catch (e) {
          if (signal.aborted || items.length === 1) throw e
          failures.push(typeof item === 'string' ? 'Remote media' : item.name)
        }
      }
      if (id) await open(id)
      if (failures.length)
        toast(
          'Could not import ' +
            failures.length +
            ' of ' +
            items.length +
            ' files, including ' +
            failures[0] +
            '. Check codecs and storage.',
        )
    })
  }
  useEffect(() => {
    let live = true
    const release = () => {
      stack.current = false
    }
    window.addEventListener('pointerup', release)
    ;(async () => {
      const captionDemo = location.hash === '#captions'
      const savedKey = extension || captionDemo ? 'sample' : safeGetStorage('flash-current') || 'sample'
      const info = await fetchSampleInfo()
      if (!live) return
      if (info) {
        const enriched = createSampleProject(info, captionDemo)
        sample.current = enriched
        if (last.current?.asset.id === 'sample' && !controller.current) {
          const nextSample: Project = {
            ...enriched,
            edit: touched.current ? last.current.edit : enriched.edit,
          }
          sample.current = nextSample
          last.current = nextSample
          setProject(nextSample)
        }
      } else if (captionDemo && last.current?.asset.id === 'sample' && !touched.current) {
        const capSample = createSampleProject(FALLBACK_SAMPLE_INFO, true)
        sample.current = capSample
        last.current = capSample
        setProject(capSample)
      }
      if (savedKey && savedKey !== 'sample' && !touched.current && !controller.current) {
        await withTimeout(open(savedKey), 2500, 'Saved project timed out').catch(() => {})
      }
      await withTimeout(recover(), 2500, 'Recovery timed out').catch(() => {})
      await withTimeout(refresh(), 2500, 'Library refresh timed out').catch(() => {})
      if (extension) {
        const token = location.hash.slice(1)
        if (/^[a-f0-9-]{36}$/.test(token)) {
          const payload = (await chrome.storage.session.get(token))[token] as
            | { url: string; download?: boolean; audio?: boolean; range?: Range; expires: number }
            | undefined
          if (!payload)
            throw Error('This transfer is no longer available. Reopen the media from the extension.')
          if (payload) {
            await chrome.storage.session.remove(token)
            window.history.replaceState(null, '', location.pathname)
            if (!(payload.expires > Date.now()))
              throw Error('This link expired. Open the video from the extension again.')
            const original = validMediaUrl(payload.url)
            if (!(await chrome.permissions.contains({ origins: [sitePattern(original)] })))
              throw Error('Allow access to this media host from the extension first.')
            if (payload.download) {
              await work('Opening detected audio', async (signal, progress) => {
                await saveMedia(original, signal, progress)
                await refresh()
                location.hash = 'downloads'
              })
              return
            }
            await work('Opening detected video', async (signal, progress) => {
              const id = await addMedia(original, signal, progress)
              if (payload.range) {
                const db = await data()
                const project = await db.get('projects', id)
                if (!project) throw Error('Project is missing')
                const info = project.asset.info
                project.edit.range = bound(payload.range, info.duration, 1 / info.fps)
                await persist(project)
              }
              await open(id)
              if (payload.audio && last.current?.asset.info.audio)
                window.dispatchEvent(new Event('extract-audio'))
            })
          }
        }
      }
    })().catch((e) => toast(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
      window.removeEventListener('pointerup', release)
    }
  }, [])
  async function erase(id: string) {
    if (project?.asset.id === id) {
      const next = sample.current ? 'sample' : projects.find((p) => p.asset.id !== id)?.asset.id
      if (next) await open(next)
      else {
        last.current = undefined
        touched.current = false
        source.current = null
        setProject(undefined)
        setUrl('')
      }
    }
    await (await data()).delete('projects', id)
    await remove(id)
    await refresh()
  }
  function runExport(request: { project: Project; settings: ExportSettings } | { job: Job }) {
    return work('Preparing export', async (signal, progress) => {
      try {
        toast(
          await exportJobs(request, sample.current, signal, progress, async (file, config, jobProgress) => {
            if (!hasMultiTrackAudioClips(config.edit)) return undefined
            return renderMultiTrackMixdownWav({
              sourceVideoBlob: file,
              config,
              onProgress: jobProgress,
            })
          }),
        )
      } finally {
        await refresh()
      }
    })
  }
  async function loadSample(withCaptions = false) {
    if (!sample.current) {
      const info = (await fetchSampleInfo()) ?? FALLBACK_SAMPLE_INFO
      sample.current = createSampleProject(info, withCaptions)
    }
    if (withCaptions && !sample.current.edit.words.length) {
      const info = sample.current.asset.info
      sample.current = {
        ...sample.current,
        edit: {
          ...newEdit(info.duration),
          range: { start: 5, end: 13 },
          style: 61,
          phraseLength: 3,
          position: 72,
          size: 1.18,
          words: splitWords('Above the horizon. Chase the light. Across the moon. Into the dark.', {
            start: 5,
            end: 13,
          }),
        },
      }
    }
    await open('sample', true)
  }
  return {
    project,
    saveError,
    discardChanges: () =>
      work('Loading saved version', async () => {
        const id = last.current?.asset.id
        if (!id) return
        if (await (await data()).getKey('projects', id)) await open(id, true)
        else if (sample.current) await open('sample', true)
        else throw Error('The original source was deleted. Save an edit list before closing this tab.')
        await refresh()
      }),
    url,
    projects,
    open,
    loadSample,
    patch,
    rename,
    history,
    canUndo: !!undoStack.length,
    canRedo: !!redoStack.length,
    getFile,
    erase: (id: string) => work('Deleting project', () => erase(id)),
    importMedia,
    work,
    busy,
    cancel,
    output: (settings: ExportSettings) => project && runExport({ project, settings }),
    retry: (job: Job) => runExport({ job }),
    jobs,
    refresh,
    removeJob: (job: Job) =>
      work('Removing export', async () => {
        await deleteExport(job)
        await refresh()
      }),
  }
}
