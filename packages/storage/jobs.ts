import { available } from './safety'
import { data, read, remove, type Job, type Plan } from './index'
import { basename, safeName, type Project, type Render } from '../shared/model'
import { render, type Progress } from '../media-core/client'

export type ExportSettings = Pick<
  Render,
  'quality' | 'format' | 'resolution' | 'fps' | 'bitrateMbps' | 'codec' | 'alpha' | 'alphaOverlayOnly' | 'hardwareAcceleration'
> & {
  scope: 'Selection' | 'All clips' | 'Entire video' | 'Joined clips'
}

const key = (batch: string) => 'flash-clip-export-' + batch
const pending = (j: Job) => j.status === 'Started' || j.status === 'Queued'
export async function recover() {
  const db = await data()
  const jobs = await db.getAll('jobs')
  for (const job of jobs) {
    if (job.status !== 'Ready' || (await available(job.id))) continue
    const tx = db.transaction('jobs', 'readwrite')
    const fresh = await tx.store.get(job.id)
    if (fresh?.status === 'Ready')
      await tx.store.put(
        {
          ...fresh,
          status: 'Missing',
          size: undefined,
          error: 'This file is no longer on the device. Export the source again.',
        },
        job.id,
      )
    await tx.done
  }
  const batches = new Set(jobs.filter(pending).map((j) => j.batch || j.id))
  for (const batch of batches)
    await navigator.locks.request(key(batch), { ifAvailable: true }, async (lock) => {
      if (!lock) return
      for (const j of await db.getAll('jobs')) {
        if (!pending(j) || (j.batch || j.id) !== batch) continue
        await remove(j.id)
        await db.put(
          'jobs',
          {
            ...j,
            status: 'Interrupted',
            error: j.batch
              ? 'Rendering stopped before validation. Retry from the saved edit.'
              : 'Re-export this older project to create a new file.',
          },
          j.id,
        )
      }
    })
}
export async function deleteExport(job: Job) {
  const db = await data()
  return navigator.locks.request(key(job.batch || job.id), { ifAvailable: true }, async (lock) => {
    if (!lock) throw Error('Wait for the export to finish first.')
    const tx = db.transaction(['jobs', 'plans'], 'readwrite')
    await tx.objectStore('jobs').delete(job.id)
    if (
      job.batch &&
      !(await tx.objectStore('jobs').getAll()).some(
        (j) => j.batch === job.batch && !j.size && j.status !== 'Missing',
      )
    )
      await tx.objectStore('plans').delete(job.batch)
    await tx.done
    await remove(job.id)
  })
}
export async function exportJobs(
  request: { project: Project; settings: ExportSettings } | { job: Job },
  sample: Project | null,
  signal: AbortSignal,
  progress: Progress,
  prepareMixdown?: (file: Blob, config: Render, progress: Progress) => Promise<Blob | undefined>,
) {
  const db = await data()
  const batch = 'project' in request ? crypto.randomUUID() : request.job.batch
  if (!batch) throw Error('Re-export this older project to create a new file.')
  return navigator.locks.request(key(batch), { ifAvailable: true }, async (lock) => {
    if (!lock) throw Error('This batch is already running in another tab.')
    let plan: Plan
    let jobs: Job[]
    if ('project' in request) {
      const { asset, edit } = request.project
      const { scope, ...settings } = request.settings
      const joined = scope === 'Joined clips'
      const ranges =
        scope === 'All clips'
          ? edit.clips
          : scope === 'Entire video'
            ? [{ start: 0, end: asset.info.duration }]
            : [edit.range]
      if (!ranges.length || (joined && edit.clips.length < 2))
        throw Error('Save clips before exporting this sequence.')
      plan = { ...settings, edit, joined }
      const now = Date.now()
      jobs = ranges.map((range, i) => {
        const ext =
          settings.format === 'Copy'
            ? 'mp4'
            : settings.format === 'WebMAlpha'
              ? 'webm'
              : settings.format.toLowerCase()
        const tag = settings.format === 'WebMAlpha' ? ' - alpha' : ''
        const suffix = joined
          ? ' - sequence' + tag
          : ('name' in range ? ' - ' + (i + 1) + ' ' + range.name : '') + tag
        const name = safeName(basename(asset.name).slice(0, 95) + suffix) + '.' + ext
        return {
          id: crypto.randomUUID(),
          source: asset.id,
          name,
          batch,
          range,
          when: now + i,
          status: 'Queued',
        }
      })
      const tx = db.transaction(['jobs', 'plans'], 'readwrite')
      await Promise.all([
        tx.objectStore('plans').put(plan, batch),
        ...jobs.map((j) => tx.objectStore('jobs').put(j, j.id)),
        tx.done,
      ])
    } else {
      const previous = await db.get('plans', batch)
      const j = await db.get('jobs', request.job.id)
      if (!previous || !j || j.size) throw Error('Export has changed. Reload your library.')
      jobs = [{ ...j, when: Date.now(), error: undefined }]
      plan = previous
    }
    let failed = 0
    const source = jobs[0].source
    let file: Blob | undefined
    for (const [i, j] of jobs.entries()) {
      try {
        signal.throwIfAborted()
        await db.put('jobs', { ...j, status: 'Started' }, j.id)
        const project = source === 'sample' ? sample : await db.get('projects', source)
        if (!project)
          throw Error('The original project was removed. Reimport your video to create a new export.')
        if (!file) {
          if (source === 'sample') {
            const response = await fetch('/lunar-orbit.mp4', { signal })
            if (!response.ok) throw Error('Sample unavailable.')
            file = await response.blob()
          } else file = await read(source)
        }
        const config = {
          ...plan,
          asset: project.asset,
          edit: { ...plan.edit, range: j.range || plan.edit.range },
        }
        const jobProgress: Progress = (s, f) =>
          progress((jobs.length > 1 ? i + 1 + ' / ' + jobs.length + ' · ' : '') + s, f)
        const mixdownAudio = prepareMixdown ? await prepareMixdown(file, config, jobProgress) : undefined
        const blob = await render(file, config, j.id, signal, jobProgress, mixdownAudio)
        await db.put('jobs', { ...j, status: 'Ready', size: blob.size }, j.id)
      } catch (err) {
        failed++
        await remove(j.id)
        await db.put(
          'jobs',
          {
            ...j,
            status: signal.aborted ? 'Canceled' : 'Failed',
            error: signal.aborted ? undefined : err instanceof Error ? err.message : String(err),
          },
          j.id,
        )
      }
    }
    if (!(await db.getAll('jobs')).some((j) => j.batch === batch && !j.size && j.status !== 'Missing'))
      await db.delete('plans', batch)
    signal.throwIfAborted()
    if (failed) throw Error(failed + ' of ' + jobs.length + ' exports failed. Review details in Exports.')
    return jobs.length === 1
      ? 'Export verified. Ready to download.'
      : 'Batch verified. Download your clips from Exports.'
  })
}
