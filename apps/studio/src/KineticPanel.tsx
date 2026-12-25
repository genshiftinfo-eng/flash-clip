'use client'
import { memo, useEffect, useRef, useState } from 'react'
import { ArrowCounterClockwise, Check, TextT, X } from '@phosphor-icons/react'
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
import type { CaptionBackground, KineticStyle } from '../../../packages/shared/model'
import { Icon, Select, Slider, type Controls } from './common'
import { CaptionBgControls } from './components/CaptionBgControls'

const CLEAN_KINETIC_NAMES: Record<string, string> = {
  'spring-pop': 'Pop',
  'karaoke-pill': 'Highlight',
  'punch-scale': 'Scale',
  'slide-snap': 'Slide',
  'typewriter-beam': 'Type',
  'word-glow': 'Glow',
}

const KineticCard = memo(function KineticCard({
  meta,
  thumb,
  selected,
  captionBg,
  onSelect,
}: {
  meta: KineticPresetMeta
  thumb: string
  selected: boolean
  captionBg?: CaptionBackground
  onSelect: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [hovered, setHovered] = useState(false)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (!ctx) return
    const sample = createKineticPreset(meta.id)
    const words = ['CHASE', 'THE', 'LIGHT']
    let stopped = false
    let timer = 0

    const drawAt = (tSec: number) => {
      ctx.clearRect(0, 0, 480, 270)
      const wordDur = 0.55
      const idx = Math.floor(tSec / wordDur) % words.length
      const elapsed = tSec % wordDur
      renderKineticPhrase(ctx, words, idx, elapsed, elapsed / wordDur, sample, 2.05, 52, undefined, captionBg)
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
  }, [meta.id, hovered, captionBg])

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
        {selected && <Check size={14} weight="bold" />}
      </span>
      <span className="kinetic-card-meta">
        <span>{CLEAN_KINETIC_NAMES[meta.id] ?? meta.name}</span>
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
      motionPresetId: undefined,
      motionPresetOverrides: undefined,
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
    const seededWords = e.words.length
      ? e.words
      : splitWords('Above the horizon. Chase the light.', {
          start: e.range.start,
          end: Math.min(e.range.end, Math.max(e.range.start + 3, e.range.start + 6)),
        })
    set({
      words: seededWords,
      captions: true,
      motionPresetId: undefined,
      motionPresetOverrides: undefined,
      kinetic: next,
    })
    const word = seededWords.find((w) => w.end > e.range.start && w.start < e.range.end)
    if (word && (active(seededWords, t) < 0 || t < e.range.start || t >= e.range.end)) {
      const startAt = Math.max(word.start, e.range.start)
      seek(startAt + Math.min(0.18, Math.max(0.04, (word.end - startAt) * 0.45)))
    }
  }

  const handleFontUpload = async (file: File) => {
    if (!/\.(ttf|woff2|woff|otf)$/i.test(file.name)) {
      toast('Choose a font file.')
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
      toast(`Loaded ${file.name}`)
    } catch {
      toast('Could not load font.')
    }
  }

  return (
    <>
      <div className="panel-section">
        <div className="row">
          <span className="section-title">Presets</span>
          {isKineticOn && (
            <button type="button" className="mini" onClick={() => set({ kinetic: undefined })}>
              <ArrowCounterClockwise size={15} weight="regular" />
              Off
            </button>
          )}
        </div>
        <div className="kinetic-grid" role="group" aria-label="Kinetic presets">
          {KINETIC_PRESETS.map((meta, idx) => (
            <KineticCard
              key={meta.id}
              meta={meta}
              thumb={asset.info.thumbs[(idx * 4 + 2) % Math.max(1, asset.info.thumbs.length)] || '/lunar.jpg'}
              selected={kinetic.preset === meta.id}
              captionBg={e.captionBg}
              onSelect={() => selectPreset(meta.id)}
            />
          ))}
        </div>
      </div>

      <div className="panel-section">
        <div className="row">
          <span className="section-title">Motion</span>
          <button
            type="button"
            className="mini"
            onClick={() => {
              const preset = kinetic.preset === 'none' ? 'spring-pop' : kinetic.preset
              set({
                size: 1.1,
                position: 76,
                phraseLength: 3,
                captionBg: undefined,
                kinetic: createKineticPreset(preset),
              })
            }}
          >
            Reset
          </button>
        </div>

        <div className="row">
          <span className="section-title">Highlight</span>
          <div className="swatch-row">
            {KINETIC_SWATCHES.map((sw) => (
              <button
                key={sw.value}
                type="button"
                className={'swatch' + (kinetic.accentColor.toUpperCase() === sw.value ? ' on' : '')}
                style={{ backgroundColor: sw.value }}
                aria-label={sw.label}
                aria-pressed={kinetic.accentColor.toUpperCase() === sw.value}
                onClick={() =>
                  updateKinetic({
                    preset: kinetic.preset === 'none' ? 'spring-pop' : kinetic.preset,
                    accentColor: sw.value,
                  })
                }
              />
            ))}
            <label className="swatch-picker">
              <input
                type="color"
                aria-label="Custom highlight color"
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

        <div className="setting">
          <span>Scale</span>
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

        <div className="setting">
          <span>Bounce</span>
          <Slider
            label="Spring bounce"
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

        <div className="setting">
          <span>Stroke</span>
          <Slider
            label="Stroke width"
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

        <div className="setting">
          <span>Size</span>
          <Slider
            label="Text size"
            min={0.5}
            max={2}
            step={0.05}
            value={e.size}
            change={(size) => set({ size })}
          />
          <output>{Math.round(e.size * 100)}%</output>
        </div>

        <div className="setting">
          <span>Position</span>
          <Slider
            label="Vertical position"
            min={8}
            max={92}
            step={1}
            value={e.position}
            change={(position) => set({ position })}
          />
          <output>{e.position}%</output>
        </div>

        <div className="setting">
          <span>Words</span>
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

        <div className="setting">
          <span>Uppercase</span>
          <button
            type="button"
            role="switch"
            aria-checked={kinetic.uppercase}
            aria-label="Uppercase"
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

      <CaptionBgControls value={e.captionBg} onChange={set} />

      <div className="panel-section">
        <div className="row">
          <span className="section-title">Font</span>
          {kinetic.customFontLabel && (
            <Icon
              label="Clear custom font"
              onClick={() =>
                updateKinetic({
                  customFontId: undefined,
                  customFontName: undefined,
                  customFontLabel: undefined,
                })
              }
            >
              <X size={15} weight="regular" />
            </Icon>
          )}
        </div>
        <Select
          label="Font family"
          options={Object.fromEntries(STUDIO_FONTS.map((f) => [f.id, f.id ? f.label : 'Default']))}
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
        <button type="button" className="secondary wide" onClick={() => fontInput.current?.click()}>
          <TextT size={15} weight="regular" />
          {kinetic.customFontLabel || 'Upload font'}
        </button>
      </div>
    </>
  )
}
