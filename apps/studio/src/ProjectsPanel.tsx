'use client'
import { useState } from 'react'
import { Check, Copy, FilmStrip, PencilSimple, Plus, Trash, X } from '@phosphor-icons/react'
import { basename, time, type Project } from '../../../packages/shared/model'

type Props = {
  projects: Project[]
  currentId: string
  onOpen: (id: string) => void
  onNewProject: () => void
  onRename: (id: string, nextBase: string) => Promise<void> | void
  onDuplicate: (id: string) => Promise<void> | void
  onDelete: (id: string) => void
}

function formatDateShort(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  } catch {
    return ''
  }
}

export function ProjectsPanel({
  projects,
  currentId,
  onOpen,
  onNewProject,
  onRename,
  onDuplicate,
  onDelete,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  const startRename = (p: Project) => {
    setEditingId(p.asset.id)
    setDraft(basename(p.asset.name))
  }

  const commitRename = async () => {
    if (!editingId) return
    const next = draft.trim()
    const target = editingId
    setEditingId(null)
    if (next) await onRename(target, next)
  }

  return (
    <div className="projects-panel">
      <button type="button" className="primary wide" onClick={onNewProject}>
        <Plus size={15} weight="bold" />
        New project
      </button>

      {projects.length === 0 ? (
        <p className="media-empty-hint">No saved projects yet. Import a video to start a project.</p>
      ) : (
        <div className="projects-list" role="list" aria-label="Saved projects">
          {projects.map((p) => {
            const isActive = p.asset.id === currentId
            const isEditing = editingId === p.asset.id
            const thumb = p.asset.info.thumbs[0]
            return (
              <div
                key={p.asset.id}
                role="listitem"
                className={'project-row' + (isActive ? ' is-active' : '')}
                onClick={() => {
                  if (!isEditing && !isActive) onOpen(p.asset.id)
                }}
              >
                <div className="project-row-main">
                  <div className="project-thumb">
                    {thumb ? <img src={thumb} alt="" /> : <FilmStrip size={15} weight="regular" />}
                  </div>
                  <div className="project-info">
                    {isEditing ? (
                      <input
                        type="text"
                        aria-label="Project name"
                        value={draft}
                        autoFocus
                        onClick={(ev) => ev.stopPropagation()}
                        onChange={(ev) => setDraft(ev.target.value)}
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter') {
                            ev.preventDefault()
                            void commitRename()
                          } else if (ev.key === 'Escape') {
                            setEditingId(null)
                          }
                        }}
                      />
                    ) : (
                      <>
                        <span className="project-name" title={p.asset.name}>
                          {basename(p.asset.name)}
                        </span>
                        <span className="project-meta">
                          {time(p.asset.info.duration).slice(3, -4)} · {formatDateShort(p.modified)}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="project-actions" onClick={(ev) => ev.stopPropagation()}>
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        className="ghost-icon-btn"
                        aria-label="Save name"
                        onClick={() => void commitRename()}
                      >
                        <Check size={14} weight="bold" />
                      </button>
                      <button
                        type="button"
                        className="ghost-icon-btn"
                        aria-label="Cancel rename"
                        onClick={() => setEditingId(null)}
                      >
                        <X size={14} weight="bold" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="ghost-icon-btn"
                        aria-label="Rename project"
                        title="Rename"
                        onClick={() => startRename(p)}
                      >
                        <PencilSimple size={14} weight="regular" />
                      </button>
                      <button
                        type="button"
                        className="ghost-icon-btn"
                        aria-label="Duplicate project"
                        title="Duplicate"
                        onClick={() => void onDuplicate(p.asset.id)}
                      >
                        <Copy size={14} weight="regular" />
                      </button>
                      <button
                        type="button"
                        className="ghost-icon-btn"
                        aria-label="Delete project"
                        title="Delete"
                        onClick={() => onDelete(p.asset.id)}
                      >
                        <Trash size={14} weight="regular" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
