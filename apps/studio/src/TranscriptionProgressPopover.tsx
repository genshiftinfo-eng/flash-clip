'use client'
import { useSyncExternalStore } from 'react'
import { transcriptionProgressStore } from './lib/transcriptionProgress'

export function TranscriptionProgressPopover() {
  const snap = useSyncExternalStore(
    transcriptionProgressStore.subscribe,
    transcriptionProgressStore.getSnapshot,
    transcriptionProgressStore.getSnapshot,
  )

  if (snap.phase === 'idle') return null

  const scaleX = Math.max(0.02, Math.min(1, snap.percent / 100))

  return (
    <aside
      className="transcription-popover"
      role="status"
      aria-live="polite"
      aria-label="Transcription progress"
    >
      <div className="transcription-popover-head">
        <span className="transcription-popover-label">{snap.label}</span>
        <span className="transcription-popover-pct">{snap.percent}%</span>
      </div>
      <div className="transcription-popover-track" aria-hidden="true">
        <div
          className="transcription-popover-fill"
          style={{ transform: `scaleX(${scaleX})` }}
        />
      </div>
      <div className="transcription-popover-foot">
        <span className="transcription-popover-sub">
          {snap.error ? snap.error : snap.sublabel}
        </span>
        {snap.active ? (
          <button
            type="button"
            className="transcription-popover-cancel"
            onClick={() => transcriptionProgressStore.cancel()}
          >
            Cancel
          </button>
        ) : (
          <button
            type="button"
            className="transcription-popover-cancel"
            onClick={() => transcriptionProgressStore.dismiss()}
          >
            Dismiss
          </button>
        )}
      </div>
    </aside>
  )
}
