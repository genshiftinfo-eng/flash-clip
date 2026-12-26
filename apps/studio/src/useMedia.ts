import { saveProject, requireSpace, EditConflict } from '../../../packages/storage/safety'
import { useState, useRef, useEffect, useCallback } from 'react'
import { data, projectList, read, remove, store, type Job } from '../../../packages/storage'
import { inspect, type Progress } from '../../../packages/media-core/client'
import {
  newEdit,
  safeName,
  type Edit,
  type Project,
} from '../../../packages/shared/model'
export type Work = (
  status: string,
  run: (abort: AbortSignal, progress: Progress) => Promise<void>,
) => Promise<void>
import { exportJobs, recover, deleteExport, type ExportSettings } from '../../../packages/storage/jobs'
import { hasMultiTrackAudioClips, renderMultiTrackMixdownWav } from './lib/audio/audio-exporter'
export type { ExportSettings }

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

function safeRemoveStorage(key: string) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key)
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

export function useMedia(toast: (s: string) => void) {
  const [project, setProject] = useState<Project | undefined>(undefined),
    [projects, list] = useState<Project[]>([]),
    [url, setUrl] = useState(''),
    [jobs, queue] = useState<Job[]>([])
  const [busy, busySet] = useState<{ status: string; fraction?: number }>()
  const [saveError, saveWarning] = useState('')
  const revisions = useRef(new Map<string, string>())
  const writes = useRef(Promise.resolve())
  const controller = useRef<AbortController | null>(null)
  const [undoStack, undoSet] = useState<Edit[]>([]),
    [redoStack, redoSet] = useState<Edit[]>([])
  const source = useRef<Blob | null>(null),
    stack = useRef(false),
    touched = useRef(false)
  const last = useRef<Project | undefined>(undefined)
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
    list((await projectList()).filter((p) => p.asset.id !== 'sample'))
    queue((await (await data()).getAll('jobs')).sort((a, b) => b.when - a.when))
  }
  const persist = useCallback(async (p: Project) => {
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
  async function renameProject(id: string, nextBase: string) {
    const cleaned = safeName(nextBase.trim())
    if (!cleaned) return
    if (last.current?.asset.id === id) {
      rename(cleaned)
      return
    }
    const existing = await (await data()).get('projects', id)
    if (!existing) return
    const extMatch = existing.asset.name.match(/(\.[^.]+)$/)
    const ext = extMatch ? extMatch[1] : ''
    const nextName = cleaned.endsWith(ext) ? cleaned : cleaned + ext
    const updated: Project = {
      ...existing,
      modified: Date.now(),
      asset: { ...existing.asset, name: nextName },
    }
    await persist(updated)
    await refresh()
  }
  async function duplicateProject(id: string) {
    const existing =
      last.current?.asset.id === id
        ? last.current
        : await (await data()).get('projects', id)
    if (!existing) return
    const blob = await read(id)
    if (!blob) {
      toast('Source video unavailable for duplication.')
      return
    }
    const newId = crypto.randomUUID()
    const extMatch = existing.asset.name.match(/(\.[^.]+)$/)
    const ext = extMatch ? extMatch[1] : '.mp4'
    const base = existing.asset.name.replace(/\.[^.]+$/, '')
    await store(newId, blob)
    const copy: Project = {
      ...existing,
      modified: Date.now(),
      revision: undefined,
      asset: { ...existing.asset, id: newId, name: `${base} Copy${ext}` },
      edit: structuredClone(existing.edit),
    }
    await persist(copy)
    await refresh()
    toast(`Duplicated ${base}.`)
  }
  function history(isUndo: boolean) {
    const from = isUndo ? undoStack : redoStack
    if (!project || !from.length) return
    ;(isUndo ? undoSet : redoSet)(from.slice(0, -1))
    ;(isUndo ? redoSet : undoSet)((prev) => [...prev, project.edit])
    commit({ ...project, modified: Date.now(), edit: from.at(-1)! })
  }
  async function open(id: string, discard = false) {
    if (!id || id === 'sample') return
    if (!discard && last.current && touched.current) await persist(last.current)
    const p = await (await data()).get('projects', id)
    if (!p || !p.asset || !p.edit) throw Error('Cannot open this project.')
    const blob = await read(id)
    if (!blob) throw Error('Source video is missing from local storage.')
    revisions.current.set(id, p.revision ?? String(p.modified))
    saveWarning('')
    source.current = blob
    setUrl(URL.createObjectURL(blob))
    touched.current = false
    last.current = p
    setProject(p)
    undoSet([])
    redoSet([])
    safeSetStorage('flash-current', id)
  }
  useEffect(
    () => () => {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url)
    },
    [url],
  )
  const getFile = async () => {
    if (source.current) return source.current
    throw Error('No video loaded.')
  }
  async function addMedia(item: File, signal: AbortSignal, progress: Progress) {
    const id = crypto.randomUUID()
    try {
      progress('Saving source on device')
      await requireSpace(item.size)
      signal.throwIfAborted()
      const blob = await store(id, item, signal)
      const info = await inspect(blob, signal, progress)
      signal.throwIfAborted()
      const p: Project = {
        asset: { name: item.name, id, bytes: blob.size, info },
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
  function importMedia(items: File[]) {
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
          failures.push(item.name)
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
      const savedKey = safeGetStorage('flash-current')
      if (savedKey === 'sample') safeRemoveStorage('flash-current')
      if (savedKey && savedKey !== 'sample' && !touched.current && !controller.current) {
        await withTimeout(open(savedKey), 2500, 'Saved project timed out').catch(() => {})
      }
      if (!live) return
      await withTimeout(recover(), 2500, 'Recovery timed out').catch(() => {})
      await withTimeout(refresh(), 2500, 'Library refresh timed out').catch(() => {})
      if (!live || last.current || touched.current || controller.current) return
      const existing = (await projectList()).filter((p) => p.asset.id !== 'sample')
      if (existing.length > 0) {
        await withTimeout(open(existing[0].asset.id), 2500, 'Project load timed out').catch(() => {})
      }
    })().catch((e) => toast(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
      window.removeEventListener('pointerup', release)
    }
  }, [])
  async function erase(id: string) {
    if (project?.asset.id === id) {
      const next = projects.find((p) => p.asset.id !== id)?.asset.id
      if (next) await open(next)
      else {
        last.current = undefined
        touched.current = false
        source.current = null
        setProject(undefined)
        setUrl('')
        safeRemoveStorage('flash-current')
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
          await exportJobs(request, signal, progress, async (file, config, jobProgress) => {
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
  return {
    project,
    saveError,
    discardChanges: () =>
      work('Loading saved version', async () => {
        const id = last.current?.asset.id
        if (!id) return
        if (await (await data()).getKey('projects', id)) await open(id, true)
        else throw Error('The original source was deleted. Save an edit list before closing this tab.')
        await refresh()
      }),
    url,
    projects,
    open,
    patch,
    rename,
    renameProject,
    duplicateProject,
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
