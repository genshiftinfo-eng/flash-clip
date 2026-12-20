import { data, directory } from './index'
import { bytes, type Project } from '../shared/model'

export async function requireSpace(size: number) {
  if (!size || !navigator.storage?.estimate) return
  const { quota, usage } = await navigator.storage
    .estimate()
    .catch(() => ({ quota: undefined, usage: undefined }))
  if (quota !== undefined && usage !== undefined && size > quota - usage) {
    throw new DOMException(
      'This file needs ' + bytes(size) + '. Free browser storage and retry.',
      'QuotaExceededError',
    )
  }
}

export class EditConflict extends Error {}
// Keep the compare and write in the same transaction. An older editor cannot
// recreate a deleted project or replace a newer version with stale edits.
export async function saveProject(p: Project, known: Map<string, string>) {
  const db = await data(),
    id = p.asset.id
  const tx = db.transaction('projects', 'readwrite')
  const old = await tx.store.get(id)
  const rev = old ? (old.revision ?? String(old.modified)) : undefined
  if (known.get(id) !== rev) {
    await tx.done
    throw new EditConflict('This project changed in another tab.')
  }
  const revision = crypto.randomUUID()
  await tx.store.put({ ...p, revision }, id)
  await tx.done
  known.set(id, revision)
}
export async function available(id: string) {
  const dir = await directory()
  if (dir) {
    try {
      await dir.getFileHandle(id)
      return true
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotFoundError')) return true
    }
  }
  return !!(await (await data()).getKey('files', id))
}
