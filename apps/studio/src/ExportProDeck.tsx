'use client'
import { useEffect, useState } from 'react'
import { Check, Cpu, Export, HardDrive, ShieldCheck, Stack } from '@phosphor-icons/react'
import {
  EXPORT_PRESETS,
  probeStudioHardwareSummary,
  type ExportPreset,
} from '../../../packages/media-core/capabilities'
import { time } from '../../../packages/shared/model'
import type { Controls } from './common'

export function ExportProDeck({
  c,
  onLaunchPreset,
  onOpenDialog,
  alphaPreview,
  onToggleAlphaPreview,
}: {
  c: Controls
  onLaunchPreset: (preset: ExportPreset) => void
  onOpenDialog: () => void
  alphaPreview: boolean
  onToggleAlphaPreview: () => void
}) {
  const [hw, setHw] = useState<{
    webCodecs: boolean
    supports4k60: boolean
    supportsAlphaWebM: boolean
    opfsStreaming: boolean
    label: string
  } | null>(null)

  useEffect(() => {
    let alive = true
    void probeStudioHardwareSummary().then((summary) => {
      if (alive) setHw(summary)
    })
    return () => {
      alive = false
    }
  }, [])

  const clipDuration = Math.max(0, c.e.range.end - c.e.range.start)

  return (
    <section className="export-deck" aria-label="Hardware 4K and Alpha export engine">
      <div className="row export-deck-head">
        <span className="export-deck-badge">
          <Cpu />
          {hw ? hw.label : 'Probing GPU…'}
        </span>
        <span className="export-deck-meta">{time(clipDuration, false)} selection</span>
      </div>

      <div className="export-cap-grid" aria-label="Local export capabilities">
        <span className={'cap-chip' + (hw?.supports4k60 ? ' on' : '')}>
          <Check />
          4K 60fps
        </span>
        <span className={'cap-chip' + (hw?.supportsAlphaWebM ? ' on' : '')}>
          <Check />
          VP9 Alpha
        </span>
        <span className={'cap-chip' + (hw?.opfsStreaming ? ' on' : '')}>
          <HardDrive />
          OPFS Stream
        </span>
      </div>

      <div className="export-preset-grid">
        {EXPORT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="export-preset-btn"
            onClick={() => onLaunchPreset(preset)}
          >
            <strong>{preset.label}</strong>
            <span>{preset.meta}</span>
          </button>
        ))}
      </div>

      <div className="row export-deck-actions">
        <button
          type="button"
          className={'secondary export-alpha-btn' + (alphaPreview ? ' on' : '')}
          aria-pressed={alphaPreview}
          onClick={onToggleAlphaPreview}
          title="Preview transparent alpha matte in viewer"
        >
          <Stack size={15} weight={alphaPreview ? 'duotone' : 'regular'} />
          {alphaPreview ? 'Alpha preview on' : 'Alpha matte'}
        </button>
        <button type="button" className="primary" onClick={onOpenDialog}>
          <Export size={15} weight="regular" />
          Custom export
        </button>
      </div>

      <p className="export-deck-note">
        <ShieldCheck />
        Zero watermarks. Encoded via WebCodecs and streamed to local storage.
      </p>
    </section>
  )
}
