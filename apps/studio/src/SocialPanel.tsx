'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowsLeftRight,
  Check,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Trash,
  UploadSimple,
  UserCircle,
  X,
} from '@phosphor-icons/react'
import { clamp, time } from '../../../packages/shared/model'
import {
  SOCIAL_FONT_OPTIONS,
  SOCIAL_TEMPLATES,
  buildInitialOverlayProps,
  getSafeZoneBounds,
  getSocialTemplateById,
  renderSocialTemplateSnapshot,
  saveLocalSocialImage,
  serializeSocialClip,
  socialBrandKitStore,
  socialOverlayStore,
  swapTemplateProps,
  type CommentItem,
  type FieldSchema,
  type SocialBrandKit,
  type SocialOverlayClip,
  type SocialOverlayProps,
  type SocialTemplate,
} from '../../../packages/social-overlays'
import { Select, Slider, type Controls } from './common'

type FilterId = 'all' | 'instagram' | 'youtube' | 'tiktok' | 'twitch' | 'kick' | 'comments' | 'milestones'

const FILTER_TABS: readonly { id: FilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'twitch', label: 'Twitch' },
  { id: 'kick', label: 'Kick' },
  { id: 'comments', label: 'Comments' },
  { id: 'milestones', label: 'Milestones' },
]

function matchesFilter(tpl: SocialTemplate, filter: FilterId, query: string): boolean {
  if (filter === 'comments') {
    if (tpl.category !== 'comment') return false
  } else if (filter === 'milestones') {
    if (tpl.category !== 'milestone' && tpl.category !== 'interaction') return false
  } else if (filter !== 'all') {
    if (tpl.platform !== filter) return false
  }

  const q = query.trim().toLowerCase()
  if (!q) return true
  return (
    tpl.name.toLowerCase().includes(q) ||
    tpl.platform.toLowerCase().includes(q) ||
    tpl.category.toLowerCase().includes(q)
  )
}

const PLATFORM_LABELS: Record<SocialTemplate['platform'], string> = {
  instagram: 'Instagram',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  twitch: 'Twitch',
  kick: 'Kick',
  x: 'X',
  reddit: 'Reddit',
  generic: 'Creator',
}

function TemplatePreviewCard({
  template,
  brandKit,
  onDrop,
}: {
  template: SocialTemplate
  brandKit: SocialBrandKit
  onDrop: (tpl: SocialTemplate) => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rafRef = useRef<number>(0)
  const [stageW, setStageW] = useState(280)
  const initialProps = useMemo(
    () => buildInitialOverlayProps(template, brandKit),
    [template, brandKit],
  )
  const propsRef = useRef<SocialOverlayProps>(initialProps)
  propsRef.current = initialProps

  const isLightTemplate = initialProps.theme === 'light'

  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let raf = 0
    const measure = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const node = stageRef.current
        if (!node) return
        const nextW = Math.max(160, Math.round(node.clientWidth))
        setStageW((prev) => (Math.abs(prev - nextW) > 2 ? nextW : prev))
      })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  const paintAt = useCallback(
    (timeSec: number) => {
      const c = canvasRef.current
      if (!c) return
      const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2)
      const targetW = Math.max(1, Math.round(stageW * dpr))
      const targetH = Math.max(1, Math.round(112 * dpr))
      if (c.width !== targetW || c.height !== targetH) {
        c.width = targetW
        c.height = targetH
      }
      const ctx = c.getContext('2d')
      if (!ctx) return
      renderSocialTemplateSnapshot(ctx, template, propsRef.current, timeSec)
    },
    [stageW, template],
  )

  // Paint a single crisp static snapshot at t = 0.65 * defaultDuration (zero idle RAF loops)
  useEffect(() => {
    paintAt(template.defaultDuration * 0.65)
    let canceled = false
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!canceled && !rafRef.current) {
          paintAt(template.defaultDuration * 0.65)
        }
      })
    }
    return () => {
      canceled = true
    }
  }, [paintAt, template, initialProps])

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const startHover = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    const startAt = performance.now()
    const loop = (now: number) => {
      const elapsedSec = ((now - startAt) / 1000) % template.defaultDuration
      paintAt(elapsedSec)
      rafRef.current = requestAnimationFrame(loop)
    }
    rafRef.current = requestAnimationFrame(loop)
  }

  const stopHover = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
    paintAt(template.defaultDuration * 0.65)
  }

  return (
    <button
      type="button"
      className="social-card"
      onClick={() => onDrop(template)}
      onMouseEnter={startHover}
      onMouseLeave={stopHover}
      title={`Add ${template.name}`}
    >
      <div
        ref={stageRef}
        className={'social-card-stage ' + (isLightTemplate ? 'stage-dark' : 'stage-light')}
      >
        <canvas ref={canvasRef} width={560} height={224} aria-hidden="true" />
      </div>
      <div className="social-card-meta">
        <span className="social-card-name">{template.name}</span>
        <span className="social-card-plat">{PLATFORM_LABELS[template.platform]}</span>
      </div>
    </button>
  )
}

export function SocialPanel({ c }: { c: Controls }) {
  const { e, t, asset, set, seek, toast } = c
  const [brandKit, setBrandKit] = useState<SocialBrandKit>(() => socialBrandKitStore.getSnapshot())
  const [editingBrand, setEditingBrand] = useState(false)
  const [filter, setFilter] = useState<FilterId>('all')
  const [query, setQuery] = useState('')
  const [, setStoreTick] = useState(0)
  const [inspectorTab, setInspectorTab] = useState<'content' | 'style' | 'motion'>('content')
  const [replaceOpen, setReplaceOpen] = useState(false)

  useEffect(() => {
    void socialBrandKitStore.hydrate().then(setBrandKit)
    const unsubBrand = socialBrandKitStore.subscribe(() => {
      setBrandKit(socialBrandKitStore.getSnapshot())
    })
    const unsubOverlay = socialOverlayStore.subscribeUI(() => {
      setStoreTick((n) => n + 1)
    })
    return () => {
      unsubBrand()
      unsubOverlay()
    }
  }, [])

  const clips = socialOverlayStore.getClips()
  const session = socialOverlayStore.getInspectorSession()
  const activeClip: SocialOverlayClip | null = session
    ? clips.find((cl) => cl.id === session.clipId) ?? null
    : null
  const activeTemplate: SocialTemplate | null = activeClip
    ? getSocialTemplateById(activeClip.templateId) ?? null
    : null

  const syncToProject = useCallback(
    (nextClips: readonly SocialOverlayClip[], transient = false) => {
      set({ socialOverlays: nextClips.map(serializeSocialClip) }, transient)
    },
    [set],
  )

  const handleDropTemplate = useCallback(
    (template: SocialTemplate) => {
      const totalDur = Math.max(1, asset.info.duration)
      const startTime = clamp(t, 0, Math.max(0, totalDur - 0.5))
      const clipDur = Math.min(template.defaultDuration, Math.max(0.8, totalDur - startTime))
      const bounds = getSafeZoneBounds(e.safeZone ?? 'none')
      const clampedX = clamp(template.defaultPosition.x, bounds.left + 0.08, 1 - bounds.right - 0.08)
      const clampedY = clamp(template.defaultPosition.y, bounds.top + 0.06, 1 - bounds.bottom - 0.06)

      const newClip: SocialOverlayClip = {
        id: 'soc-' + crypto.randomUUID(),
        templateId: template.id,
        startTime,
        duration: clipDur,
        x: clampedX,
        y: clampedY,
        scale: 1,
        rotation: 0,
        opacity: 1,
        props: buildInitialOverlayProps(template, socialBrandKitStore.getSnapshot()),
      }

      socialOverlayStore.insertDraftClip(newClip)
      syncToProject(socialOverlayStore.getClips())
      setInspectorTab('content')
      setReplaceOpen(false)
      toast(`Added ${template.name}`)
    },
    [asset.info.duration, e.safeZone, syncToProject, t, toast],
  )

  const handleUpdateProp = useCallback(
    <K extends keyof SocialOverlayProps>(key: K, value: SocialOverlayProps[K]) => {
      if (!activeClip) return
      socialOverlayStore.updateClipProps(activeClip.id, { [key]: value } as Partial<SocialOverlayProps>)
      syncToProject(socialOverlayStore.getClips())
    },
    [activeClip, syncToProject],
  )

  const handleUpdateClipMeta = useCallback(
    (patch: Partial<SocialOverlayClip>) => {
      if (!activeClip) return
      socialOverlayStore.updateClip(activeClip.id, patch)
      syncToProject(socialOverlayStore.getClips())
    },
    [activeClip, syncToProject],
  )

  const handleReplaceTemplate = useCallback(
    (nextTemplate: SocialTemplate) => {
      if (!activeClip) return
      const swappedProps = swapTemplateProps(activeClip, nextTemplate, socialBrandKitStore.getSnapshot())
      socialOverlayStore.replaceClipTemplate(activeClip.id, nextTemplate.id, swappedProps)
      syncToProject(socialOverlayStore.getClips())
      setReplaceOpen(false)
      toast(`Swapped to ${nextTemplate.name}`)
    },
    [activeClip, syncToProject, toast],
  )

  const handleCancelInspector = useCallback(() => {
    const restored = socialOverlayStore.cancelInspector()
    syncToProject(restored)
    setReplaceOpen(false)
  }, [syncToProject])

  const handleCommitInspector = useCallback(() => {
    const committed = socialOverlayStore.commitInspector()
    syncToProject(committed)
    setReplaceOpen(false)
  }, [syncToProject])

  const handleDeleteActive = useCallback(() => {
    if (!activeClip) return
    socialOverlayStore.deleteClip(activeClip.id)
    syncToProject(socialOverlayStore.getClips())
    setReplaceOpen(false)
    toast('Removed social overlay.')
  }, [activeClip, syncToProject, toast])

  const filteredTemplates = useMemo(
    () => SOCIAL_TEMPLATES.filter((tpl) => matchesFilter(tpl, filter, query)),
    [filter, query],
  )

  const handleUploadBrandAvatar = async (file: File | undefined) => {
    if (!file) return
    await socialBrandKitStore.setAvatarFile(file)
    toast('Updated Brand Kit avatar.')
  }

  const handleUploadClipAvatar = async (file: File | undefined) => {
    if (!file || !activeClip) return
    const saved = await saveLocalSocialImage(file)
    socialOverlayStore.updateClipProps(activeClip.id, {
      avatarStorageId: saved.storageId,
      avatarBlobUrl: saved.blobUrl,
      avatarBitmap: saved.bitmap,
    })
    syncToProject(socialOverlayStore.getClips())
  }

  const handleUploadCommentAvatar = async (commentId: string, file: File | undefined) => {
    if (!file || !activeClip) return
    const saved = await saveLocalSocialImage(file)
    const nextComments = activeClip.props.comments.map((cm) =>
      cm.id === commentId
        ? {
            ...cm,
            avatarStorageId: saved.storageId,
            avatarBlobUrl: saved.blobUrl,
            avatarBitmap: saved.bitmap,
          }
        : cm,
    )
    handleUpdateProp('comments', nextComments)
  }

  const renderSchemaField = (field: FieldSchema) => {
    if (!activeClip) return null
    const val = activeClip.props[field.key]

    switch (field.type) {
      case 'avatar':
        return (
          <div key={field.key} className="social-field">
            <label className="social-field-label">{field.label}</label>
            <div className="social-avatar-row">
              <div className="social-avatar-thumb">
                {activeClip.props.avatarBlobUrl ? (
                  <img src={activeClip.props.avatarBlobUrl} alt="" />
                ) : (
                  <UserCircle size={24} weight="regular" />
                )}
              </div>
              <label className="social-upload-btn">
                <UploadSimple size={13} weight="regular" />
                <span>Upload photo</span>
                <input
                  type="file"
                  hidden
                  accept="image/*"
                  onChange={(ev) => {
                    void handleUploadClipAvatar(ev.target.files?.[0])
                    ev.target.value = ''
                  }}
                />
              </label>
              {activeClip.props.avatarStorageId && (
                <button
                  type="button"
                  className="social-mini-btn"
                  onClick={() => {
                    socialOverlayStore.updateClipProps(activeClip.id, {
                      avatarStorageId: null,
                      avatarBlobUrl: null,
                      avatarBitmap: null,
                    })
                    syncToProject(socialOverlayStore.getClips())
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )

      case 'text':
        return (
          <label key={field.key} className="social-field">
            <span className="social-field-label">{field.label}</span>
            <input
              type="text"
              className="ed-input"
              value={typeof val === 'string' ? val : ''}
              onChange={(ev) => handleUpdateProp(field.key, ev.target.value as never)}
            />
          </label>
        )

      case 'textarea':
        return (
          <label key={field.key} className="social-field">
            <span className="social-field-label">{field.label}</span>
            <textarea
              className="ed-input social-textarea"
              rows={3}
              value={typeof val === 'string' ? val : ''}
              onChange={(ev) => handleUpdateProp(field.key, ev.target.value as never)}
            />
          </label>
        )

      case 'number':
        return (
          <label key={field.key} className="social-field">
            <span className="social-field-label">{field.label}</span>
            <input
              type="number"
              className="ed-input tabular"
              min={field.min}
              max={field.max}
              step={field.step ?? 1}
              value={typeof val === 'number' ? val : 0}
              onChange={(ev) => {
                const n = Number(ev.target.value)
                if (Number.isFinite(n)) handleUpdateProp(field.key, n as never)
              }}
            />
          </label>
        )

      case 'toggle':
        return (
          <div key={field.key} className="social-toggle-row">
            <span className="social-field-label">{field.label}</span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(val)}
              className={'social-switch' + (val ? ' on' : '')}
              onClick={() => handleUpdateProp(field.key, (!val) as never)}
            >
              <span />
            </button>
          </div>
        )

      case 'color':
        return (
          <div key={field.key} className="social-color-row">
            <span className="social-field-label">{field.label}</span>
            <label className="social-color-chip">
              <input
                type="color"
                value={typeof val === 'string' && /^#[0-9a-f]{6}$/i.test(val) ? val : '#3897F0'}
                onChange={(ev) => handleUpdateProp(field.key, ev.target.value as never)}
              />
              <span className="tabular">{typeof val === 'string' ? val.toUpperCase() : '#3897F0'}</span>
            </label>
          </div>
        )

      case 'select':
        return (
          <div key={field.key} className="social-field">
            <span className="social-field-label">{field.label}</span>
            <div className="social-seg">
              {(field.options ?? []).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={val === opt.value ? 'on' : ''}
                  onClick={() => handleUpdateProp(field.key, opt.value as never)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )

      case 'font':
        return (
          <div key={field.key} className="social-field">
            <span className="social-field-label">{field.label}</span>
            <Select
              label={field.label}
              value={typeof val === 'string' ? val : 'Plus Jakarta Sans'}
              options={Object.fromEntries(SOCIAL_FONT_OPTIONS.map((f) => [f.value, f.label]))}
              change={(next) => handleUpdateProp(field.key, next as never)}
            />
          </div>
        )

      case 'slider': {
        const num = typeof val === 'number' ? val : field.min ?? 0
        const min = field.min ?? 0
        const max = field.max ?? 100
        const step = field.step ?? 1
        return (
          <div key={field.key} className="social-field">
            <div className="social-field-head">
              <span className="social-field-label">{field.label}</span>
              <span className="social-field-val tabular">
                {step < 1 ? num.toFixed(2) : Math.round(num)}
              </span>
            </div>
            <Slider
              label={field.label}
              value={num}
              min={min}
              max={max}
              step={step}
              change={(next) => handleUpdateProp(field.key, next as never)}
            />
          </div>
        )
      }

      case 'color-array': {
        const colors = Array.isArray(val) ? (val as string[]) : ['#D4FF00', '#00F0FF', '#FF3B1D', '#F4F0EA']
        return (
          <div key={field.key} className="social-field">
            <span className="social-field-label">{field.label}</span>
            <div className="social-color-array">
              {colors.map((hex, idx) => (
                <label key={idx} className="social-swatch-pick">
                  <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(hex) ? hex : '#D4FF00'}
                    onChange={(ev) => {
                      const next = [...colors]
                      next[idx] = ev.target.value
                      handleUpdateProp(field.key, next as never)
                    }}
                  />
                </label>
              ))}
            </div>
          </div>
        )
      }

      case 'comments-list': {
        const list = activeClip.props.comments
        const updateComment = (id: string, patch: Partial<CommentItem>) => {
          handleUpdateProp(
            'comments',
            list.map((item) => (item.id === id ? { ...item, ...patch } : item)),
          )
        }
        return (
          <div key={field.key} className="social-field">
            <div className="social-field-head">
              <span className="social-field-label">{field.label}</span>
              <button
                type="button"
                className="social-mini-btn"
                onClick={() => {
                  const nextItem: CommentItem = {
                    id: 'cm-' + crypto.randomUUID().slice(0, 6),
                    avatarStorageId: null,
                    avatarBlobUrl: null,
                    avatarBitmap: null,
                    handle: '@newviewer',
                    timeAgo: 'Just now',
                    text: 'Instant save — love the clean layout.',
                    likes: '48',
                  }
                  handleUpdateProp('comments', [...list, nextItem])
                }}
              >
                <Plus size={12} weight="bold" /> Add
              </button>
            </div>
            <div className="social-comments-editor">
              {list.map((cm, idx) => (
                <div key={cm.id} className="social-comment-item">
                  <div className="social-comment-top">
                    <label className="social-comment-av" title="Upload commenter avatar">
                      {cm.avatarBlobUrl ? (
                        <img src={cm.avatarBlobUrl} alt="" />
                      ) : (
                        <UserCircle size={18} weight="regular" />
                      )}
                      <input
                        type="file"
                        hidden
                        accept="image/*"
                        onChange={(ev) => {
                          void handleUploadCommentAvatar(cm.id, ev.target.files?.[0])
                          ev.target.value = ''
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      className="ed-input"
                      aria-label={`Comment ${idx + 1} handle`}
                      value={cm.handle}
                      onChange={(ev) => updateComment(cm.id, { handle: ev.target.value })}
                    />
                    <input
                      type="text"
                      className="ed-input social-likes-input"
                      aria-label={`Comment ${idx + 1} likes`}
                      value={cm.likes}
                      onChange={(ev) => updateComment(cm.id, { likes: ev.target.value })}
                    />
                    {list.length > 1 && (
                      <button
                        type="button"
                        className="ed-icon-btn"
                        aria-label="Delete comment"
                        onClick={() =>
                          handleUpdateProp(
                            'comments',
                            list.filter((item) => item.id !== cm.id),
                          )
                        }
                      >
                        <Trash size={13} weight="regular" />
                      </button>
                    )}
                  </div>
                  <textarea
                    className="ed-input social-textarea"
                    rows={2}
                    aria-label={`Comment ${idx + 1} text`}
                    value={cm.text}
                    onChange={(ev) => updateComment(cm.id, { text: ev.target.value })}
                  />
                </div>
              ))}
            </div>
          </div>
        )
      }

      default:
        return null
    }
  }

  // Schema-Driven Customization Inspector View
  if (activeClip && activeTemplate) {
    const groupFields = activeTemplate.schema.filter((f) => f.group === inspectorTab)
    const maxStart = Math.max(0, asset.info.duration - 0.5)
    const maxDur = Math.max(0.5, asset.info.duration - activeClip.startTime)

    return (
      <div className="social-panel is-inspector">
        <div className="social-panel-top">
          <div className="panel-head">
            <h2>{activeTemplate.name}</h2>
            <div className="social-head-actions">
              <button
                type="button"
                className={'social-mini-btn' + (replaceOpen ? ' on' : '')}
                onClick={() => setReplaceOpen((v) => !v)}
                title="Swap template while keeping your edits"
              >
                <ArrowsLeftRight size={13} weight="regular" />
                Replace
              </button>
              <button
                type="button"
                className="ghost-icon-btn"
                aria-label="Delete overlay"
                title="Delete overlay"
                onClick={handleDeleteActive}
              >
                <Trash size={15} weight="regular" />
              </button>
            </div>
          </div>

          {replaceOpen && (
            <div className="social-replace-popover">
              <div className="social-replace-head">
                <span>Swap template (keeps avatar, handle &amp; theme)</span>
                <button
                  type="button"
                  className="ghost-icon-btn"
                  aria-label="Close replace"
                  onClick={() => setReplaceOpen(false)}
                >
                  <X size={14} weight="regular" />
                </button>
              </div>
              <div className="social-replace-list">
                {SOCIAL_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className={tpl.id === activeTemplate.id ? 'on' : ''}
                    onClick={() => handleReplaceTemplate(tpl)}
                  >
                    <span>{tpl.name}</span>
                    <small>{tpl.platform}</small>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="tabs">
            {(['content', 'style', 'motion'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                aria-pressed={inspectorTab === tab}
                className={inspectorTab === tab ? 'on' : ''}
                onClick={() => setInspectorTab(tab)}
              >
                {tab === 'content' ? 'Content' : tab === 'style' ? 'Style' : 'Motion'}
              </button>
            ))}
          </div>
        </div>

        <div className="social-inspector-body">
          {groupFields.map((field) => renderSchemaField(field))}

          {inspectorTab === 'motion' && (
            <div className="social-timing-block">
              <div className="social-field">
                <div className="social-field-head">
                  <span className="social-field-label">Start Time</span>
                  <span className="social-field-val tabular">{time(activeClip.startTime).slice(3, -1)}</span>
                </div>
                <Slider
                  label="Overlay start time"
                  value={activeClip.startTime}
                  min={0}
                  max={maxStart}
                  step={0.05}
                  change={(v) => {
                    handleUpdateClipMeta({ startTime: v })
                    seek(v)
                  }}
                />
              </div>

              <div className="social-field">
                <div className="social-field-head">
                  <span className="social-field-label">Duration</span>
                  <span className="social-field-val tabular">{activeClip.duration.toFixed(1)}s</span>
                </div>
                <Slider
                  label="Overlay duration"
                  value={activeClip.duration}
                  min={0.8}
                  max={Math.min(20, maxDur)}
                  step={0.1}
                  change={(v) => handleUpdateClipMeta({ duration: v })}
                />
              </div>

              <div className="social-field">
                <div className="social-field-head">
                  <span className="social-field-label">Scale</span>
                  <span className="social-field-val tabular">{Math.round(activeClip.scale * 100)}%</span>
                </div>
                <Slider
                  label="Overlay scale"
                  value={activeClip.scale}
                  min={0.45}
                  max={2.2}
                  step={0.02}
                  change={(v) => handleUpdateClipMeta({ scale: v })}
                />
              </div>

              <div className="social-field">
                <div className="social-field-head">
                  <span className="social-field-label">Rotation</span>
                  <span className="social-field-val tabular">{Math.round(activeClip.rotation)}°</span>
                </div>
                <Slider
                  label="Overlay rotation"
                  value={activeClip.rotation}
                  min={-45}
                  max={45}
                  step={1}
                  change={(v) => handleUpdateClipMeta({ rotation: v })}
                />
              </div>

              <div className="social-field">
                <div className="social-field-head">
                  <span className="social-field-label">Opacity</span>
                  <span className="social-field-val tabular">{Math.round(activeClip.opacity * 100)}%</span>
                </div>
                <Slider
                  label="Overlay opacity"
                  value={activeClip.opacity}
                  min={0.1}
                  max={1}
                  step={0.02}
                  change={(v) => handleUpdateClipMeta({ opacity: v })}
                />
              </div>
            </div>
          )}
        </div>

        <div className="social-inspector-footer">
          <button type="button" className="secondary" onClick={handleCancelInspector}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={handleCommitInspector}>
            <Check size={14} weight="bold" />
            Done
          </button>
        </div>
      </div>
    )
  }

  const hasBrandProfile = Boolean(brandKit.displayName.trim() || brandKit.handle.trim())

  // Gallery View
  return (
    <div className="social-panel">
      <div className="social-panel-top">
        <div className="social-brand-bar">
          <div className="social-brand-summary">
            <div className="social-brand-avatar">
              {brandKit.avatarBlobUrl ? (
                <img src={brandKit.avatarBlobUrl} alt="" />
              ) : hasBrandProfile ? (
                <span>{(brandKit.displayName || brandKit.handle).replace(/^@/, '').slice(0, 1).toUpperCase()}</span>
              ) : (
                <UserCircle size={18} weight="regular" />
              )}
            </div>
            <div className="social-brand-text">
              <strong>{brandKit.displayName.trim() || 'Your profile'}</strong>
              <span>{brandKit.handle.trim() || 'Set name & handle'}</span>
            </div>
          </div>
          <button
            type="button"
            className={'social-mini-btn' + (editingBrand ? ' on' : '')}
            onClick={() => setEditingBrand((v) => !v)}
          >
            <PencilSimple size={12} weight="regular" />
            {editingBrand ? 'Done' : 'Edit'}
          </button>
        </div>

        {editingBrand && (
          <div className="social-brand-drawer">
            <div className="social-avatar-row">
              <label className="social-upload-btn">
                <UploadSimple size={13} weight="regular" />
                <span>Avatar Photo</span>
                <input
                  type="file"
                  hidden
                  accept="image/*"
                  onChange={(ev) => {
                    void handleUploadBrandAvatar(ev.target.files?.[0])
                    ev.target.value = ''
                  }}
                />
              </label>
              {brandKit.avatarStorageId && (
                <button
                  type="button"
                  className="social-mini-btn"
                  onClick={() => socialBrandKitStore.clearAvatar()}
                >
                  Remove
                </button>
              )}
            </div>
            <div className="social-brand-grid">
              <label className="social-field">
                <span className="social-field-label">Display Name</span>
                <input
                  type="text"
                  className="ed-input"
                  placeholder="Your Name"
                  value={brandKit.displayName}
                  onChange={(ev) => socialBrandKitStore.update({ displayName: ev.target.value })}
                />
              </label>
              <label className="social-field">
                <span className="social-field-label">Handle</span>
                <input
                  type="text"
                  className="ed-input"
                  placeholder="@handle"
                  value={brandKit.handle}
                  onChange={(ev) => socialBrandKitStore.update({ handle: ev.target.value })}
                />
              </label>
              <label className="social-field">
                <span className="social-field-label">Followers</span>
                <input
                  type="text"
                  className="ed-input"
                  placeholder="12.4K"
                  value={brandKit.followersCount}
                  onChange={(ev) => socialBrandKitStore.update({ followersCount: ev.target.value })}
                />
              </label>
              <label className="social-field">
                <span className="social-field-label">Posts</span>
                <input
                  type="text"
                  className="ed-input"
                  placeholder="120"
                  value={brandKit.postsCount}
                  onChange={(ev) => socialBrandKitStore.update({ postsCount: ev.target.value })}
                />
              </label>
            </div>
            <div className="social-toggle-row">
              <span className="social-field-label">Verified Badge</span>
              <button
                type="button"
                role="switch"
                aria-checked={brandKit.verified}
                aria-label="Verified badge"
                className={'switch ' + (brandKit.verified ? 'enabled' : '')}
                onClick={() => socialBrandKitStore.update({ verified: !brandKit.verified })}
              >
                <i />
              </button>
            </div>
          </div>
        )}

        <div className="social-search">
          <MagnifyingGlass size={14} weight="regular" />
          <input
            type="text"
            aria-label="Search social templates"
            placeholder="Search overlays..."
            value={query}
            onChange={(ev) => setQuery(ev.target.value)}
          />
          {query && (
            <button
              type="button"
              className="social-search-clear"
              aria-label="Clear search"
              onClick={() => setQuery('')}
            >
              <X size={12} weight="regular" />
            </button>
          )}
        </div>

        <div className="social-filter-tabs" role="tablist" aria-label="Platform filters">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              className={'social-filter-tab' + (filter === tab.id ? ' on' : '')}
              onClick={() => setFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="social-panel-scroll">
        {clips.length > 0 && (
          <div className="social-placed-list">
            <div className="social-section-label">On Timeline ({clips.length})</div>
            <div className="social-placed-items">
              {clips.map((cl) => {
                const tpl = getSocialTemplateById(cl.templateId)
                return (
                  <button
                    key={cl.id}
                    type="button"
                    className="social-placed-row"
                    onClick={() => {
                      seek(cl.startTime + Math.min(cl.duration * 0.4, 0.5))
                      socialOverlayStore.openInspectorFor(cl.id, false)
                    }}
                  >
                    <span>{tpl?.name ?? cl.templateId}</span>
                    <small className="tabular">{time(cl.startTime).slice(3, -1)}</small>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <div className="social-grid">
          {filteredTemplates.map((tpl) => (
            <TemplatePreviewCard
              key={tpl.id}
              template={tpl}
              brandKit={brandKit}
              onDrop={handleDropTemplate}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
