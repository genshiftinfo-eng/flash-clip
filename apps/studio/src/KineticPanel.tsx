'use client'
import { memo, useEffect, useRef, useState } from 'react'
import { Check, FileType, Play, RotateCcw, Sparkles, Type, X } from 'lucide-react'
import {
  DEFAULT_KINETIC,
  KINETIC_PRESETS,
  KINETIC_SWATCHES,
  STUDIO_FONTS,
  active,
  createKineticPreset,
  renderKineticPhrase,
  splitWords,
  type KineticPresetMeta,
} from '../../../packages/caption-engine'
import { registerFontBuffer, sanitizeFontFamily } from '../../../packages/caption-engine/customFonts'
import { store } from '../../../packages/storage'
import type { KineticStyle } from '../../../packages/shared/model'
import { Icon, Select, Slider, type Controls } from './common'

const KineticCard = memo(function KineticCard({
  meta,
  thumb,
  selected,
  onSelect,
}: {
  meta: KineticPresetMeta
  thumb: string
  selected: boolean
  onSelect: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [hovered, setHovered] = useState(false)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const sample = createKineticPreset(meta.id)
    const words = ['FRAME', 'ACCURATE', 'KINETIC']
    let stopped = false
    let timer = 0

    const drawAt = (tSec: number) => {
      ctx.clearRect(0, 0, 480, 270)
      const wordDur = 0.55
      const idx = Math.floor(tSec / wordDur) % words.length
      const elapsed = tSec % wordDur
      renderKineticPhrase(ctx, words, idx, elapsed, elapsed / wordDur, sample, 2.05, 52)
    }

    drawAt(0.68)
    const animate = hovered && !matchMedia('(prefers-reduced-motion: reduce)').matches
    if (animate) {
      const start = performance.now()
      timer = window.setInterval(() => {
        if (!stopped) drawAt(((performance.now() - start) / 1000) % 1.65)
      }, 33)
    }
    document.fonts.ready.then(() => {
      if (!stopped && !animate) drawAt(0.68)
    })
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [meta.id, hovered])

  return (
    <button
      type="button"
      className={'kinetic-card' + (selected ? ' chosen' : '')}
      aria-pressed={selected}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      onClick={onSelect}
    >
      <span className="artwork">
        <img src={thumb} alt="" loading="lazy" />
        <canvas ref={canvasRef} width="480" height="270" aria-hidden="true" />
        {selected && <Check />}
      </span>
      <span className="kinetic-card-meta">
        <strong>{meta.name}</strong>
        <small>{meta.tag}</small>
      </span>
    </button>
  )
})

export function KineticPanel({ c }: { c: Controls }) {
  const { e, set, t, seek, asset, toast } = c
  const fontInput = useRef<HTMLInputElement>(null)
  const kinetic: KineticStyle = e.kinetic ?? DEFAULT_KINETIC
  const isKineticOn = kinetic.preset !== 'none'

  const updateKinetic = (patch: Partial<KineticStyle>) => {
    set({
      captions: true,
      kinetic: {
        ...kinetic,
        ...patch,
      },
    })
  }

  const selectPreset = (presetId: KineticPresetMeta['id']) => {
    const next = createKineticPreset(presetId, {
      customFontId: kinetic.customFontId,
      customFontName: kinetic.customFontName,
      customFontLabel: kinetic.customFontLabel,
      textColor: kinetic.textColor,
      strokeColor: kinetic.strokeColor,
      strokeWidth: kinetic.strokeWidth,
    })
    set({ captions: true, kinetic: next })
    const word = e.words.find((w) => w.end > e.range.start && w.start < e.range.end)
    if (word && (active(e.words, t) < 0 || t < e.range.start || t >= e.range.end)) {
      const startAt = Math.max(word.start, e.range.start)
      seek(startAt + Math.min(0.18, Math.max(0.04, (word.end - startAt) * 0.45)))
    }
  }

  const loadDemoCaptions = () => {
    const start = e.range.start
    const end = Math.min(e.range.end, start + 8)
    const demoWords = splitWords(
      'Above the horizon. Chase the light. Every frame rendered locally. Zero watermarks.',
      { start, end: Math.max(start + 2, end) },
    )
    const nextKinetic =
      kinetic.preset === 'none' ? createKineticPreset('spring-pop') : kinetic
    set({
      words: demoWords,
      captions: true,
      phraseLength: 3,
      position: 74,
      size: 1.15,
      kinetic: nextKinetic,
    })
    const first = demoWords[0]
    seek(first.start + Math.min(0.18, Math.max(0.04, (first.end - first.start) * 0.45)))
    toast('Loaded kinetic demo captions into timeline.')
  }

  const handleFontUpload = async (file: File) => {
    if (!/\.(ttf|woff2|woff|otf)$/i.test(file.name)) {
      toast('Choose a .ttf, .woff2, .woff, or .otf font file.')
      return
    }
    try {
      const buffer = await file.arrayBuffer()
      const fontId = 'font-' + crypto.randomUUID()
      const familyName = sanitizeFontFamily(file.name)
      await registerFontBuffer(familyName, buffer, document.fonts)
      await store(fontId, file)
      const next =
        kinetic.preset === 'none'
          ? createKineticPreset('spring-pop', {
              customFontId: fontId,
              customFontName: familyName,
              customFontLabel: file.name,
            })
          : {
              ...kinetic,
              customFontId: fontId,
              customFontName: familyName,
              customFontLabel: file.name,
            }
      set({ captions: true, kinetic: next })
      toast(`Loaded custom font: ${file.name}`)
    } catch {
      toast('Could not parse this font file. Try a standard .ttf or .woff2 font.')
    }
  }

  return (
    <div className="kinetic-panel">
      {!e.words.length && (
        <div className="kinetic-empty-cta">
          <p>No timed words yet. Load sample kinetic captions or transcribe in Create.</p>
          <button type="button" className="primary wide" onClick={loadDemoCaptions}>
            <Play fill="currentColor" />
            Load demo kinetic captions
          </button>
        </div>
      )}

      <div className="row kinetic-header">
        <span className="kinetic-label">
          <Sparkles />
          Deterministic Engine · f(t)
        </span>
        {isKineticOn && (
          <button
            type="button"
            className="mini"
            onClick={() => set({ kinetic: undefined })}
            title="Switch back to classic caption styles"
          >
            <RotateCcw />
            Classic
          </button>
        )}
      </div>

      <div className="kinetic-grid" role="group" aria-label="Kinetic animation presets">
        {KINETIC_PRESETS.map((meta, idx) => (
          <KineticCard
            key={meta.id}
            meta={meta}
            thumb={asset.info.thumbs[(idx * 4 + 2) % Math.max(1, asset.info.thumbs.length)] || '/lunar.jpg'}
            selected={kinetic.preset === meta.id}
            onSelect={() => selectPreset(meta.id)}
          />
        ))}
      </div>

      <div className="type-mixer">
        <div className="row">
          <strong>
            <Type />
            Kinetic controls
          </strong>
          <button
            type="button"
            className="mini"
            onClick={() => {
              const preset = kinetic.preset === 'none' ? 'spring-pop' : kinetic.preset
              set({
                size: 1.1,
                position: 76,
                phraseLength: 3,
                kinetic: createKineticPreset(preset),
              })
            }}
          >
            Reset
          </button>
        </div>

        <div className="kinetic-swatches">
          <span className="swatch-label">Highlight</span>
          <div className="swatch-row">
            {KINETIC_SWATCHES.map((sw) => (
              <button
                key={sw.value}
                type="button"
                className={'swatch' + (kinetic.accentColor.toUpperCase() === sw.value ? ' on' : '')}
                style={{ backgroundColor: sw.value }}
                title={sw.label}
                aria-label={'Highlight color ' + sw.label}
                aria-pressed={kinetic.accentColor.toUpperCase() === sw.value}
                onClick={() =>
                  updateKinetic({
                    preset: kinetic.preset === 'none' ? 'spring-pop' : kinetic.preset,
                    accentColor: sw.value,
                  })
                }
              />
            ))}
            <label className="swatch-picker" title="Custom highlight color">
              <input
                type="color"
                aria-label="Custom highlight hex color"
                value={kinetic.accentColor}
                onChange={(ev) =>
                  updateKinetic({
                    preset: kinetic.preset === 'none' ? 'spring-pop' : kinetic.preset,
                    accentColor: ev.target.value,
                  })
                }
              />
            </label>
          </div>
        </div>

        <div className="row">
          <span>Active scale</span>
          <Slider
            label="Active word scale"
            min={1}
            max={1.45}
            step={0.01}
            value={kinetic.activeScale}
            change={(v) =>
              updateKinetic({
                preset: kinetic.preset === 'none' ? 'spring-pop' : kinetic.preset,
                activeScale: v,
              })
            }
          />
          <output>{kinetic.activeScale.toFixed(2)}×</output>
        </div>

        <div className="row">
          <span>Spring bounce</span>
          <Slider
            label="Spring bounce intensity"
            min={5}
            max={24}
            step={1}
            value={29 - kinetic.springDamping}
            change={(v) =>
              updateKinetic({
                preset: kinetic.preset === 'none' ? 'spring-pop' : kinetic.preset,
                springDamping: 29 - v,
              })
            }
          />
          <output>{Math.round(((29 - kinetic.springDamping - 5) / 19) * 100)}%</output>
        </div>

        <div className="row">
          <span>Stroke</span>
          <Slider
            label="Outline stroke width"
            min={0}
            max={0.24}
            step={0.01}
            value={kinetic.strokeWidth}
            change={(v) =>
              updateKinetic({
                preset: kinetic.preset === 'none' ? 'spring-pop' : kinetic.preset,
                strokeWidth: v,
              })
            }
          />
          <output>{Math.round(kinetic.strokeWidth * 100)}%</output>
        </div>

        <div className="row">
          <span>Text size</span>
          <Slider
            label="Kinetic text size"
            min={0.5}
            max={2}
            step={0.05}
            value={e.size}
            change={(size) => set({ size })}
          />
          <output>{Math.round(e.size * 100)}%</output>
        </div>

        <div className="row">
          <span>Position</span>
          <Slider
            label="Vertical caption position"
            min={8}
            max={92}
            step={1}
            value={e.position}
            change={(position) => set({ position })}
          />
          <output>{e.position}%</output>
        </div>

        <div className="row">
          <span>Words / line</span>
          <Slider
            label="Words per line"
            min={1}
            max={6}
            step={1}
            value={e.phraseLength ?? 4}
            change={(phraseLength) => set({ phraseLength })}
          />
          <output>{e.phraseLength ?? 4}</output>
        </div>

        <div className="row">
          <span>Uppercase</span>
          <button
            type="button"
            role="switch"
            aria-checked={kinetic.uppercase}
            aria-label="Uppercase kinetic captions"
            className={'switch ' + (kinetic.uppercase ? 'enabled' : '')}
            onClick={() =>
              updateKinetic({
                preset: kinetic.preset === 'none' ? 'spring-pop' : kinetic.preset,
                uppercase: !kinetic.uppercase,
              })
            }
          >
            <i />
          </button>
        </div>
      </div>

      <div className="font-loader-box">
        <div className="row">
          <strong>
            <FileType />
            Studio &amp; custom font
          </strong>
          {kinetic.customFontLabel && (
            <Icon
              label="Remove custom font"
              onClick={() =>
                updateKinetic({
                  customFontId: undefined,
                  customFontName: undefined,
                  customFontLabel: undefined,
                })
              }
            >
              <X />
            </Icon>
          )}
        </div>
        <Select
          label="Kinetic font family"
          options={Object.fromEntries(
            STUDIO_FONTS.map((f) => [f.id, f.id ? `${f.label} · ${f.category}` : 'Preset default']),
          )}
          value={e.captionFont ?? ''}
          change={(v) =>
            set({
              captionFont: v || undefined,
              captions: true,
              kinetic:
                kinetic.preset === 'none'
                  ? createKineticPreset('spring-pop')
                  : {
                      ...kinetic,
                      customFontId: undefined,
                      customFontName: undefined,
                      customFontLabel: undefined,
                    },
            })
          }
        />
        <input
          ref={fontInput}
          type="file"
          hidden
          accept=".ttf,.woff2,.woff,.otf"
          onChange={(ev) => {
            const file = ev.target.files?.[0]
            ev.target.value = ''
            if (file) void handleFontUpload(file)
          }}
        />
        <button
          type="button"
          className="secondary wide"
          onClick={() => fontInput.current?.click()}
        >
          <FileType />
          {kinetic.customFontLabel ? kinetic.customFontLabel : 'Upload local .ttf / .woff2 font'}
        </button>
        <p>Bundled studio fonts and local uploads render identically in live preview and 4K / Alpha exports.</p>
      </div>
    </div>
  )
}
