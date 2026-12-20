import { openDB, type IDBPDatabase, type DBSchema } from 'idb'
import type { Project, Range, Render } from '../shared/model'
export type Plan = Omit<Render, 'asset'>
export type Job = {
  video?: boolean
  batch?: string
  range?: Range
  id: string
  name: string
  status: string
  when: number
  size?: number
  source: string
  error?: string
}
interface DB extends DBSchema {
  plans: { key: string; value: Plan }
  projects: { key: string; value: Project }
  files: { key: string; value: Blob }
  jobs: { key: string; value: Job }
}
let connection: Promise<IDBPDatabase<DB>> | undefined
export function data(): Promise<IDBPDatabase<DB>> {
  return (connection ??= openDB<DB>('flash-clip', 2, {
    upgrade(db, version) {
      if (version < 1) {
        db.createObjectStore('projects')
        db.createObjectStore('files')
        db.createObjectStore('jobs')
      }
      db.createObjectStore('plans')
    },
    terminated() {
      connection = undefined
    },
    blocking() {
      void connection?.then((db) => db.close())
      connection = undefined
    },
  }).catch((err) => {
    connection = undefined
    throw err
  }))
}
export async function directory() {
  return navigator.storage?.getDirectory?.().catch(() => undefined)
}
export async function store(id: string, source: Blob | ReadableStream<Uint8Array>, signal?: AbortSignal) {
  const dir = await directory()
  if (dir) {
    const h = await dir.getFileHandle(id, { create: true })
    const stream = await h.createWritable()
    await (source instanceof Blob ? source.stream() : source).pipeTo(stream, { signal })
    return h.getFile()
  }
  const file = source instanceof Blob ? source : await new Response(source).blob()
  signal?.throwIfAborted()
  await (await data()).put('files', file, id)
  return file
}
export async function read(id: string) {
  const dir = await directory()
  const f =
    (await dir
      ?.getFileHandle(id)
      .then((h) => h.getFile())
      .catch(() => undefined)) ?? (await (await data()).get('files', id))
  if (!f) throw Error('Local media is missing. Please import the source again.')
  return f
}
export async function remove(id: string) {
  const dir = await directory()
  await dir?.removeEntry(id).catch(() => {})
  await (await data()).delete('files', id)
}
export async function projectList() {
  return (await (await data()).getAll('projects')).sort((a, b) => b.modified - a.modified)
}
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
