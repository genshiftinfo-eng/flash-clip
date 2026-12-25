'use client'
import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  ArrowUpRight,
  Check,
  CircleNotch,
  Eye,
  EyeSlash,
  Trash,
} from '@phosphor-icons/react'
import { Modal } from './common'
import { apiKeyStore, formatFriendlyModelLabel } from './lib/api-keys/store'
import { PLATFORM_META, PLATFORM_ORDER, type PlatformId } from './lib/api-keys/types'

type Props = {
  close: () => void
  toast: (message: string) => void
}

export function SettingsModal({ close, toast }: Props) {
  const snap = useSyncExternalStore(
    apiKeyStore.subscribe,
    apiKeyStore.getSnapshot,
    apiKeyStore.getSnapshot,
  )

  const [drafts, setDrafts] = useState<Record<PlatformId, string>>(() => ({
    groq: snap.records.groq.key,
    openai: snap.records.openai.key,
    gemini: snap.records.gemini.key,
    openrouter: snap.records.openrouter.key,
  }))
  const [revealed, setRevealed] = useState<Record<PlatformId, boolean>>({
    groq: false,
    openai: false,
    gemini: false,
    openrouter: false,
  })
  const [testing, setTesting] = useState<Record<PlatformId, boolean>>({
    groq: false,
    openai: false,
    gemini: false,
    openrouter: false,
  })

  useEffect(() => {
    setDrafts((prev) => {
      const next = { ...prev }
      for (const id of PLATFORM_ORDER) {
        if (!testing[id]) {
          next[id] = snap.records[id].key
        }
      }
      return next
    })
  }, [
    snap.records.groq.key,
    snap.records.openai.key,
    snap.records.gemini.key,
    snap.records.openrouter.key,
  ])

  const hasAnySavedKey = PLATFORM_ORDER.some((id) => Boolean(snap.records[id].key.trim()))

  const handleTestAndSave = async (platform: PlatformId) => {
    const raw = (drafts[platform] ?? '').trim()
    if (!raw) {
      apiKeyStore.removeKey(platform)
      toast(`Removed ${PLATFORM_META[platform].name} key.`)
      return
    }
    setTesting((prev) => ({ ...prev, [platform]: true }))
    try {
      const res = await apiKeyStore.saveKey(platform, raw)
      if (res.ok) {
        toast(`${PLATFORM_META[platform].name} connected.`)
      } else {
        toast(`${PLATFORM_META[platform].name}: ${res.error || 'Validation failed'}`)
      }
    } finally {
      setTesting((prev) => ({ ...prev, [platform]: false }))
    }
  }

  const handleClearAll = () => {
    apiKeyStore.clearAllKeys()
    setDrafts({ groq: '', openai: '', gemini: '', openrouter: '' })
    setRevealed({ groq: false, openai: false, gemini: false, openrouter: false })
    toast('Cleared all saved API keys.')
  }

  return (
    <Modal title="API Keys" close={close} wide>
      <div className="settings-modal">
        <div className="settings-toggle-row">
          <div className="settings-toggle-copy">
            <strong>Use custom API keys</strong>
            <p>
              Captions run on-device by default. Turn this on to route requests through your own
              provider keys with automatic failover.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={snap.byokEnabled}
            aria-label="Use custom API keys"
            className={'switch ' + (snap.byokEnabled ? 'enabled' : '')}
            onClick={() => apiKeyStore.setByokEnabled(!snap.byokEnabled)}
          >
            <i />
          </button>
        </div>

        {snap.byokEnabled && (
          <div className="settings-providers-list">
            {PLATFORM_ORDER.map((id) => {
              const meta = PLATFORM_META[id]
              const rec = snap.records[id]
              const isTesting = testing[id] || rec.status === 'validating'
              const isConnected = rec.status === 'active' && Boolean(rec.key.trim())
              const isError = rec.status === 'error' && Boolean(rec.error)
              const captionModels = apiKeyStore.getModelsForCapability(id, 'captions')
              const textModels = apiKeyStore.getModelsForCapability(id, 'text')

              return (
                <section key={id} className="settings-provider-row" aria-label={meta.name}>
                  <div className="settings-provider-head">
                    <div className="settings-provider-title">
                      <span className="settings-provider-name">{meta.name}</span>
                      {meta.recommendedForCaptions && (
                        <span className="settings-provider-note">· Recommended</span>
                      )}
                      {isTesting && (
                        <span className="settings-status">
                          <CircleNotch size={12} weight="bold" className="spin" />
                          Testing…
                        </span>
                      )}
                      {!isTesting && isConnected && (
                        <span className="settings-status is-connected">
                          <Check size={12} weight="bold" />
                          Connected
                        </span>
                      )}
                      {!isTesting && isError && (
                        <span className="settings-status is-error" role="alert">
                          {rec.error}
                        </span>
                      )}
                    </div>
                    <a
                      href={meta.keyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="settings-get-key-link"
                    >
                      Get key
                      <ArrowUpRight size={12} weight="bold" />
                    </a>
                  </div>

                  <div className="settings-key-row">
                    <div className="settings-key-input-wrap">
                      <input
                        type={revealed[id] ? 'text' : 'password'}
                        autoComplete="off"
                        spellCheck={false}
                        aria-label={`${meta.name} API key`}
                        placeholder={meta.placeholder}
                        value={drafts[id] ?? ''}
                        onChange={(ev) =>
                          setDrafts((prev) => ({ ...prev, [id]: ev.target.value }))
                        }
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter') {
                            ev.preventDefault()
                            void handleTestAndSave(id)
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="settings-reveal-btn"
                        aria-label={
                          revealed[id] ? `Hide ${meta.name} API key` : `Show ${meta.name} API key`
                        }
                        onClick={() =>
                          setRevealed((prev) => ({ ...prev, [id]: !prev[id] }))
                        }
                      >
                        {revealed[id] ? (
                          <EyeSlash size={15} weight="regular" />
                        ) : (
                          <Eye size={15} weight="regular" />
                        )}
                      </button>
                    </div>
                    <button
                      type="button"
                      className="primary settings-save-btn"
                      disabled={isTesting}
                      aria-label={`Save ${meta.name} key`}
                      onClick={() => void handleTestAndSave(id)}
                    >
                      {isTesting ? 'Testing…' : 'Save'}
                    </button>
                    {rec.key.trim() && (
                      <button
                        type="button"
                        className="ghost-icon-btn settings-remove-btn"
                        aria-label={`Remove ${meta.name} key`}
                        title={`Remove ${meta.name} key`}
                        onClick={() => {
                          apiKeyStore.removeKey(id)
                          setDrafts((prev) => ({ ...prev, [id]: '' }))
                          toast(`Removed ${meta.name} key.`)
                        }}
                      >
                        <Trash size={14} weight="regular" />
                      </button>
                    )}
                  </div>

                  {isConnected && (
                    <div className="settings-model-grid">
                      {meta.supportsCaptions && captionModels.length > 0 && (
                        <label className="settings-model-field">
                          <span>Captions model</span>
                          <select
                            aria-label={`${meta.name} captions model`}
                            value={rec.selectedCaptionModel || meta.defaultCaptionModel}
                            onChange={(ev) =>
                              apiKeyStore.setSelectedModel(id, 'captions', ev.target.value)
                            }
                          >
                            {captionModels.map((m) => (
                              <option key={m.id} value={m.id}>
                                {formatFriendlyModelLabel(id, m.id)}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {textModels.length > 0 && (
                        <label className="settings-model-field">
                          <span>Text &amp; highlights model</span>
                          <select
                            aria-label={`${meta.name} text model`}
                            value={rec.selectedTextModel || meta.defaultTextModel}
                            onChange={(ev) =>
                              apiKeyStore.setSelectedModel(id, 'text', ev.target.value)
                            }
                          >
                            {textModels.map((m) => (
                              <option key={m.id} value={m.id}>
                                {formatFriendlyModelLabel(id, m.id)}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        )}

        <div className="settings-footer">
          <span className="settings-privacy-note">
            Keys stay in your browser and are never uploaded or exported.
          </span>
          {hasAnySavedKey && (
            <button
              type="button"
              className="settings-clear-link"
              onClick={handleClearAll}
            >
              Clear all keys
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
