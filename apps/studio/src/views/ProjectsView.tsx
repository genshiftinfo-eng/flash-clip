'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Check,
  Copy,
  DownloadSimple,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react'
import { basename, type Project } from '../../../../packages/shared/model'
import { data, projectList, read, remove, store, type Job } from '../../../../packages/storage'
import { deleteExport } from '../../../../packages/storage/jobs'
import { SiteFooter, SiteHeader } from '../components/SiteChrome'
import { setPendingIntent } from '../lib/pendingMedia'
import { sanitizeEditForExport } from '../lib/api-keys/store'

function formatDuration(seconds: number) {
  const total = Math.max(0, Math.round(seconds || 0))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function formatBytes(bytes: number) {
  if (!bytes) return '0 MB'
  const mb = bytes / (1024 * 1024)
  return mb >= 1000 ? `${(mb / 1024).toFixed(1)} GB` : `${mb.toFixed(1)} MB`
}

export function ProjectsView() {
  const router = useRouter()
  const importRef = useRef<HTMLInputElement>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [tab, setTab] = useState<'projects' | 'exports'>('projects')
  const [query, setQuery] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [notice, setNotice] = useState('')

  async function refresh() {
    try {
      const list = await projectList()
      setProjects(list)
      const db = await data()
      const allJobs = (await db.getAll('jobs')).sort((a, b) => b.when - a.when)
      setJobs(allJobs)
    } catch {
      /* Storage unavailable */
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  function showNotice(msg: string) {
    setNotice(msg)
    window.setTimeout(() => setNotice((curr) => (curr === msg ? '' : curr)), 2800)
  }

  async function handleRename(project: Project) {
    const clean = draftName.trim()
    setEditingId(null)
    if (!clean) return
    const ext = project.asset.name.includes('.')
      ? project.asset.name.slice(project.asset.name.lastIndexOf('.'))
      : ''
    const nextName = clean.endsWith(ext) ? clean : `${clean}${ext}`
    const updated: Project = {
      ...project,
      asset: { ...project.asset, name: nextName },
      modified: Date.now(),
      revision: crypto.randomUUID(),
    }
    await (await data()).put('projects', updated, updated.asset.id)
    await refresh()
    showNotice('Project renamed.')
  }

  async function handleDuplicate(project: Project) {
    try {
      const file = await read(project.asset.id)
      const id = crypto.randomUUID()
      if (file) await store(id, file)
      const copy: Project = {
        ...project,
        asset: {
          ...project.asset,
          id,
          name: `${basename(project.asset.name)} copy${
            project.asset.name.includes('.')
              ? project.asset.name.slice(project.asset.name.lastIndexOf('.'))
              : '.mp4'
          }`,
        },
        modified: Date.now(),
        revision: crypto.randomUUID(),
      }
      await (await data()).put('projects', copy, copy.asset.id)
      await refresh()
      showNotice('Project duplicated.')
    } catch {
      showNotice('Could not duplicate project.')
    }
  }

  async function handleDelete(id: string) {
    try {
      await (await data()).delete('projects', id)
      await remove(id)
      await refresh()
      showNotice('Project removed.')
    } catch {
      showNotice('Could not delete project.')
    }
  }

  function handleBackup(project: Project) {
    const payload = JSON.stringify(
      {
        version: 1,
        app: 'Qlipix',
        exportedAt: new Date().toISOString(),
        project: sanitizeEditForExport(project),
      },
      null,
      2,
    )
    const blob = new Blob([payload], { type: 'application/json' })
    const href = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = href
    a.download = `${basename(project.asset.name)}.qlipix.json`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(href), 1000)
    showNotice('Saved .qlipix.json backup.')
  }

  async function handleRestore(file: File) {
    try {
      const raw = JSON.parse(await file.text()) as { project?: Project } & Partial<Project>
      const restored = raw.project ?? (raw.asset && raw.edit ? (raw as Project) : null)
      if (!restored?.asset?.id || !restored.edit) {
        showNotice('Invalid Qlipix backup file.')
        return
      }
      const nextProject: Project = {
        ...restored,
        modified: Date.now(),
        revision: crypto.randomUUID(),
      }
      await (await data()).put('projects', nextProject, nextProject.asset.id)
      await refresh()
      showNotice(`Restored ${basename(restored.asset.name)}.`)
    } catch {
      showNotice('Could not read backup file.')
    }
  }

  async function handleDownloadExport(job: Job) {
    const file = await read(job.id)
    if (!file) {
      showNotice('Export file is no longer in local storage.')
      return
    }
    const href = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = href
    a.download = job.name
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(href), 1000)
  }

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase()
    const local = projects.filter((p) => p.asset.id !== 'sample')
    if (!q) return local
    return local.filter((p) => basename(p.asset.name).toLowerCase().includes(q))
  }, [projects, query])

  const filteredJobs = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return jobs
    return jobs.filter((j) => j.name.toLowerCase().includes(q))
  }, [jobs, query])

  const showSample = !query.trim() || 'lunar orbit'.includes(query.trim().toLowerCase())

  return (
    <div className="ql-page-shell">
      <input
        ref={importRef}
        type="file"
        accept=".json,.qlipix.json,.flash.json"
        hidden
        onChange={(ev) => {
          const f = ev.target.files?.[0]
          ev.target.value = ''
          if (f) void handleRestore(f)
        }}
      />

      <div className="ql-wave-top">
        <SiteHeader />

        <div className="ql-container">
          <header className="ql-subpage-head">
            <h1>Projects</h1>
            <p>Stored locally in your browser. Zero cloud upload required.</p>
          </header>
        </div>
      </div>

      <main className="ql-container">
        <div className="ql-toolbar-row">
          <label className="ql-search-box">
            <MagnifyingGlass size={16} weight="regular" />
            <input
              type="search"
              placeholder="Search projects"
              aria-label="Search projects"
              value={query}
              onChange={(ev) => setQuery(ev.target.value)}
            />
          </label>

          <div className="ql-filter-row">
            <button
              type="button"
              className={`ql-filter-btn${tab === 'projects' ? ' is-active' : ''}`}
              onClick={() => setTab('projects')}
            >
              Projects
            </button>
            <button
              type="button"
              className={`ql-filter-btn${tab === 'exports' ? ' is-active' : ''}`}
              onClick={() => setTab('exports')}
            >
              Exports ({jobs.length})
            </button>
            <button
              type="button"
              className="ql-pill-ghost"
              onClick={() => importRef.current?.click()}
            >
              <UploadSimple size={15} weight="regular" />
              <span>Restore backup</span>
            </button>
            <Link href="/editor" className="ql-pill-cta">
              <Plus size={15} weight="regular" />
              <span>New clip</span>
            </Link>
          </div>
        </div>

        {notice && (
          <p className="ql-waitlist-msg" style={{ marginBottom: 20 }} role="status">
            {notice}
          </p>
        )}

        {tab === 'projects' ? (
          <div className="ql-projects-grid">
            {showSample && (
              <article className="ql-project-card">
                <button
                  type="button"
                  className="ql-project-thumb"
                  onClick={() => {
                    setPendingIntent({ kind: 'project', projectId: 'sample' })
                    router.push('/editor?project=sample')
                  }}
                >
                  <img src="/lunar.jpg" alt="Lunar Orbit sample clip" loading="lazy" />
                  <span className="ql-project-duration">0:30</span>
                </button>
                <div className="ql-project-row">
                  <span className="ql-project-title">Lunar Orbit (Sample)</span>
                </div>
              </article>
            )}

            {filteredProjects.map((project) => {
              const id = project.asset.id
              const title = basename(project.asset.name)
              const isEditing = editingId === id
              return (
                <article className="ql-project-card" key={id}>
                  <button
                    type="button"
                    className="ql-project-thumb"
                    onClick={() => {
                      setPendingIntent({ kind: 'project', projectId: id })
                      router.push(`/editor?project=${encodeURIComponent(id)}`)
                    }}
                  >
                    <img
                      src={project.asset.info.thumbs[0] || '/lunar.jpg'}
                      alt={title}
                      loading="lazy"
                    />
                    <span className="ql-project-duration">
                      {formatDuration(project.asset.info.duration)}
                    </span>
                  </button>

                  <div className="ql-project-row">
                    {isEditing ? (
                      <form
                        style={{ display: 'flex', gap: 6, flex: 1 }}
                        onSubmit={(ev) => {
                          ev.preventDefault()
                          void handleRename(project)
                        }}
                      >
                        <input
                          className="ql-project-rename"
                          value={draftName}
                          autoFocus
                          onChange={(ev) => setDraftName(ev.target.value)}
                        />
                        <button
                          type="submit"
                          className="ql-icon-btn-light"
                          aria-label="Save name"
                        >
                          <Check size={15} weight="regular" />
                        </button>
                        <button
                          type="button"
                          className="ql-icon-btn-light"
                          aria-label="Cancel rename"
                          onClick={() => setEditingId(null)}
                        >
                          <X size={15} weight="regular" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <span className="ql-project-title">{title}</span>
                        <div className="ql-project-actions">
                          <button
                            type="button"
                            className="ql-icon-btn-light"
                            title="Rename"
                            aria-label={`Rename ${title}`}
                            onClick={() => {
                              setEditingId(id)
                              setDraftName(title)
                            }}
                          >
                            <PencilSimple size={15} weight="regular" />
                          </button>
                          <button
                            type="button"
                            className="ql-icon-btn-light"
                            title="Duplicate"
                            aria-label={`Duplicate ${title}`}
                            onClick={() => void handleDuplicate(project)}
                          >
                            <Copy size={15} weight="regular" />
                          </button>
                          <button
                            type="button"
                            className="ql-icon-btn-light"
                            title="Download .qlipix.json backup"
                            aria-label={`Backup ${title}`}
                            onClick={() => handleBackup(project)}
                          >
                            <DownloadSimple size={15} weight="regular" />
                          </button>
                          <button
                            type="button"
                            className="ql-icon-btn-light"
                            title="Delete"
                            aria-label={`Delete ${title}`}
                            onClick={() => void handleDelete(id)}
                          >
                            <Trash size={15} weight="regular" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        ) : filteredJobs.length === 0 ? (
          <div className="ql-empty-state">
            <p>No local exports yet. Export any clip in Qlipix to see it here.</p>
            <Link href="/editor" className="ql-pill-cta">
              Open Editor
            </Link>
          </div>
        ) : (
          <div className="ql-table-wrap">
            <table className="ql-compare-table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Status</th>
                  <th>Size</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredJobs.map((job) => (
                  <tr key={job.id}>
                    <td>{job.name}</td>
                    <td>{job.status}</td>
                    <td className="tabular">{formatBytes(job.size ?? 0)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div
                        className="ql-project-actions"
                        style={{ justifyContent: 'flex-end' }}
                      >
                        {job.status === 'ready' && (
                          <button
                            type="button"
                            className="ql-icon-btn-light"
                            aria-label={`Download ${job.name}`}
                            onClick={() => void handleDownloadExport(job)}
                          >
                            <DownloadSimple size={16} weight="regular" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="ql-icon-btn-light"
                          aria-label={`Delete ${job.name}`}
                          onClick={async () => {
                            await deleteExport(job)
                            await refresh()
                          }}
                        >
                          <Trash size={16} weight="regular" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  )
}
