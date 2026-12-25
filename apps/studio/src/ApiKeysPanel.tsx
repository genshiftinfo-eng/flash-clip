'use client'
import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  ArrowClockwise,
  ArrowUpRight,
  Check,
  Eye,
  EyeSlash,
  Trash,
} from '@phosphor-icons/react'
import { Select } from './common'
import { apiKeyStore } from './lib/api-keys/store'
import { PLATFORM_META, PLATFORM_ORDER, type PlatformId } from './lib/api-keys/types'

export function ApiKeysPanel({ toast }: { toast: (msg: string) => void }) {
  const snap = useSyncExternalStore(
    apiKeyStore.subscribe,
    apiKeyStore.getSnapshot,
    apiKeyStore.getSnapshot,
  )

  const [drafts, setDrafts] = useState<Record<PlatformId, string>>(() => ({
    groq: snap.records.groq.key,
    gemini: snap.records.gemini.key,
    openrouter: snap.records.openrouter.key,
    openai: snap.records.openai.key,
  }))
  const [revealed, setRevealed] = useState<Record<PlatformId, boolean>>({
    groq: false,
    gemini: false,
    openrouter: false,
    openai: false,
  })
  const [savingAll, setSavingAll] = useState(false)

  // Keep drafts synced when store hydrates or a key is removed/updated externally
  useEffect(() => {
    setDrafts((prev) => {
      let changed = false
      const next = { ...prev }
      for (const id of PLATFORM_ORDER) {
        const stored = snap.records[id].key
        if (stored && !prev[id]) {
          next[id] = stored
          changed = true
        }
        if (!stored && prev[id] === snap.records[id].key) {
          next[id] = ''
        }
      }
      return changed ? next : prev
    })
  }, [snap.hydrated, snap.records])

  const dirtyPlatforms = PLATFORM_ORDER.filter(
    (id) => drafts[id].trim() !== snap.records[id].key.trim(),
  )

  const handleSaveOne = async (id: PlatformId) => {
    const val = drafts[id].trim()
    if (!val) {
      apiKeyStore.removeKey(id)
      toast(`${PLATFORM_META[id].shortName} key removed`)
      return
    }
    const res = await apiKeyStore.saveKey(id, val)
    if (res.ok) {
      toast(`${PLATFORM_META[id].shortName} connected`)
    } else {
      toast(`${PLATFORM_META[id].shortName}: ${res.error || 'Invalid key'}`)
    }
  }

  const handleSaveAll = async () => {
    if (dirtyPlatforms.length === 0) return
    setSavingAll(true)
    try {
      const batch: Partial<Record<PlatformId, string>> = {}
      for (const id of dirtyPlatforms) {
        const val = drafts[id].trim()
        if (!val) {
          apiKeyStore.removeKey(id)
        } else {
          batch[id] = val
        }
      }
      if (Object.keys(batch).length > 0) {
        const results = await apiKeyStore.saveKeysBatch(batch)
        const okCount = Object.values(results).filter((r) => r.ok).length
        const errCount = Object.values(results).filter((r) => !r.ok).length
        if (okCount > 0 && errCount === 0) {
          toast(`Connected ${okCount} ${okCount === 1 ? 'provider' : 'providers'}`)
        } else if (errCount > 0) {
          toast(`${okCount} connected, ${errCount} failed`)
        }
      }
    } finally {
      setSavingAll(false)
    }
  }

  const handleRemove = (id: PlatformId) => {
    apiKeyStore.removeKey(id)
    setDrafts((prev) => ({ ...prev, [id]: '' }))
    toast(`${PLATFORM_META[id].shortName} key removed`)
  }

  const statusText = (id: PlatformId): string => {
    const rec = snap.records[id]
    if (!rec.key.trim()) return 'Not set'
    if (rec.status === 'validating') return 'Checking'
    if (rec.status === 'error') return 'Error'
    return 'Active'
  }

  return (
    <div className="apikeys-panel">
      <div className="panel-head">
        <h2>API Keys</h2>
        {dirtyPlatforms.length > 1 && (
          <button
            type="button"
            className="apikeys-save-all-btn"
            disabled={savingAll}
            onClick={() => void handleSaveAll()}
          >
            {savingAll ? 'Saving…' : 'Save all'}
          </button>
        )}
      </div>

      <p className="apikeys-note">Stored locally in your browser.</p>

      <div className="apikeys-list">
        {PLATFORM_ORDER.map((id) => {
          const meta = PLATFORM_META[id]
          const rec = snap.records[id]
          const hasStored = Boolean(rec.key.trim())
          const draft = drafts[id]
          const isDirty = draft.trim() !== rec.key.trim()
          const isChecking = rec.status === 'validating'
          const captionModels = apiKeyStore.getModelsForCapability(id, 'captions')
          const textModels = apiKeyStore.getModelsForCapability(id, 'text')
          const status = statusText(id)

          return (
            <section key={id} className="apikeys-platform" aria-label={meta.name}>
              <div className="apikeys-platform-head">
                <div className="apikeys-platform-title">
                  <strong>{meta.name}</strong>
                  {meta.recommendedForCaptions && (
                    <span className="apikeys-rec-tag">Recommended for captions</span>
                  )}
                </div>
                <span className={'apikeys-status' + (rec.status === 'active' ? ' is-active' : rec.status === 'error' ? ' is-error' : '')}>
                  {status}
                </span>
              </div>

              <div className="apikeys-input-wrap">
                <input
                  type={revealed[id] ? 'text' : 'password'}
                  aria-label={`${meta.name} API key`}
                  placeholder={meta.placeholder}
                  autoComplete="off"
                  spellCheck={false}
                  value={draft}
                  onChange={(ev) => setDrafts((prev) => ({ ...prev, [id]: ev.target.value }))}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' && isDirty) {
                      ev.preventDefault()
                      void handleSaveOne(id)
                    }
                  }}
                />
                <button
                  type="button"
                  className="apikeys-eye-btn"
                  aria-label={revealed[id] ? `Hide ${meta.name} key` : `Show ${meta.name} key`}
                  onClick={() => setRevealed((prev) => ({ ...prev, [id]: !prev[id] }))}
                >
                  {revealed[id] ? <EyeSlash size={16} weight="bold" /> : <Eye size={16} weight="bold" />}
                </button>
              </div>

              {rec.status === 'error' && rec.error && (
                <div className="apikeys-error" role="alert">
                  {rec.error}
                </div>
              )}

              <div className="apikeys-actions">
                <button
                  type="button"
                  className={isDirty || !hasStored ? 'apikeys-btn-primary' : 'apikeys-btn-secondary'}
                  disabled={isChecking || (!draft.trim() && !hasStored)}
                  onClick={() => void handleSaveOne(id)}
                >
                  {isChecking ? (
                    'Checking…'
                  ) : hasStored && !isDirty ? (
                    <>
                      <Check size={14} weight="bold" />
                      Saved
                    </>
                  ) : hasStored ? (
                    'Update'
                  ) : (
                    'Save'
                  )}
                </button>

                {hasStored && (
                  <>
                    <button
                      type="button"
                      className="apikeys-icon-action"
                      title="Refresh models"
                      aria-label={`Refresh ${meta.name} models`}
                      disabled={isChecking}
                      onClick={() => void apiKeyStore.discoverModels(id)}
                    >
                      <ArrowClockwise size={16} weight="bold" />
                    </button>
                    <button
                      type="button"
                      className="apikeys-icon-action"
                      title="Remove key"
                      aria-label={`Remove ${meta.name} key`}
                      onClick={() => handleRemove(id)}
                    >
                      <Trash size={16} weight="bold" />
                    </button>
                  </>
                )}

                {!hasStored && (
                  <a
                    href={meta.keyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="apikeys-link"
                  >
                    Get API key
                    <ArrowUpRight size={14} weight="bold" />
                  </a>
                )}
              </div>

              {hasStored && rec.status === 'active' && (
                <div className="apikeys-models">
                  {meta.supportsCaptions && captionModels.length > 0 && (
                    <div className="apikeys-model-field">
                      <label>Captions model</label>
                      <Select
                        label={`${meta.name} captions model`}
                        value={rec.selectedCaptionModel}
                        options={Object.fromEntries(captionModels.map((m) => [m.id, m.label]))}
                        change={(modelId) => apiKeyStore.setSelectedModel(id, 'captions', modelId)}
                      />
                    </div>
                  )}

                  {textModels.length > 0 && (
                    <div className="apikeys-model-field">
                      <label>Editing model</label>
                      <Select
                        label={`${meta.name} editing model`}
                        value={rec.selectedTextModel}
                        options={Object.fromEntries(textModels.map((m) => [m.id, m.label]))}
                        change={(modelId) => apiKeyStore.setSelectedModel(id, 'text', modelId)}
                      />
                    </div>
                  )}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
