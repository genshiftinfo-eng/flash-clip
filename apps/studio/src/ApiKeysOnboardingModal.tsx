'use client'
import { useState } from 'react'
import { ArrowUpRight, Eye, EyeSlash, X } from '@phosphor-icons/react'
import { apiKeyStore } from './lib/api-keys/store'
import { PLATFORM_META, PLATFORM_ORDER, type PlatformId } from './lib/api-keys/types'

export function ApiKeysOnboardingModal({
  onClose,
  toast,
}: {
  onClose: () => void
  toast: (msg: string) => void
}) {
  const [drafts, setDrafts] = useState<Record<PlatformId, string>>({
    groq: '',
    gemini: '',
    openrouter: '',
    openai: '',
  })
  const [revealed, setRevealed] = useState<Record<PlatformId, boolean>>({
    groq: false,
    gemini: false,
    openrouter: false,
    openai: false,
  })
  const [saving, setSaving] = useState(false)

  const filledCount = PLATFORM_ORDER.filter((id) => Boolean(drafts[id].trim())).length

  const handleSave = async () => {
    if (filledCount === 0) {
      apiKeyStore.dismissOnboarding()
      onClose()
      return
    }
    setSaving(true)
    try {
      const results = await apiKeyStore.saveKeysBatch(drafts)
      const ok = Object.values(results).filter((r) => r.ok).length
      const failed = Object.values(results).filter((r) => !r.ok).length
      if (ok > 0 && failed === 0) {
        toast(`Saved ${ok} ${ok === 1 ? 'API key' : 'API keys'}`)
      } else if (failed > 0) {
        toast(`Saved keys (${failed} need review in API Keys)`)
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const handleSkip = () => {
    apiKeyStore.dismissOnboarding()
    onClose()
  }

  return (
    <div
      className="onboard-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboard-title"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) handleSkip()
      }}
    >
      <div className="onboard-modal">
        <div className="onboard-head">
          <h2 id="onboard-title">Connect API keys</h2>
          <button
            type="button"
            className="ed-icon-btn"
            aria-label="Close"
            onClick={handleSkip}
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        <p className="onboard-note">
          Stored locally in your browser. Groq is recommended for captions.
        </p>

        <div className="onboard-rows">
          {PLATFORM_ORDER.map((id) => {
            const meta = PLATFORM_META[id]
            return (
              <div key={id} className="onboard-row">
                <div className="onboard-row-head">
                  <div className="onboard-row-title">
                    <label htmlFor={`onboard-key-${id}`}>{meta.name}</label>
                    {meta.recommendedForCaptions && (
                      <span className="apikeys-rec-tag">Recommended for captions</span>
                    )}
                  </div>
                  <a
                    href={meta.keyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="apikeys-link"
                  >
                    Get key
                    <ArrowUpRight size={14} weight="bold" />
                  </a>
                </div>
                <div className="apikeys-input-wrap">
                  <input
                    id={`onboard-key-${id}`}
                    type={revealed[id] ? 'text' : 'password'}
                    placeholder={meta.placeholder}
                    autoComplete="off"
                    spellCheck={false}
                    value={drafts[id]}
                    onChange={(ev) => setDrafts((prev) => ({ ...prev, [id]: ev.target.value }))}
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
              </div>
            )
          })}
        </div>

        <div className="onboard-foot">
          <button type="button" className="apikeys-btn-secondary" onClick={handleSkip}>
            Skip for now
          </button>
          <button
            type="button"
            className="apikeys-btn-primary"
            disabled={saving || filledCount === 0}
            onClick={() => void handleSave()}
          >
            {saving ? 'Saving…' : 'Save keys'}
          </button>
        </div>
      </div>
    </div>
  )
}
