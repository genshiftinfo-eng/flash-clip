import { useRef, useState, useEffect, useMemo, memo, type RefObject } from 'react'
import { BookmarkSimple, Check, TextT, X } from '@phosphor-icons/react'
import {
  ACTIVE_SHADER_LABELS,
  CURATED_ACCENT_SWATCHES,
  CURATED_PRESET_CATALOG,
  LAYOUT_ENGINE_LABELS,
  OCCLUSION_MODE_LABELS,
  STUDIO_FONTS,
  STUDIO_PALETTES,
  SURFACE_MATERIAL_LABELS,
  TYPOGRAPHY_PAIRS,
  active,
  getMotionPresetById,
  loadAllCaptionFonts,
  overlay,
  presets,
  resolveOcclusionMode,
  splitWords,
  type CaptionPresetConfig,
} from '../../../packages/caption-engine'
import { registerFontBuffer, sanitizeFontFamily } from '../../../packages/caption-engine/customFonts'
import { store } from '../../../packages/storage'
import {
  newEdit,
  type CaptionBackground,
  type CustomFontRef,
  type MotionPresetOverrides,
  type OcclusionMode,
  type Word,
} from '../../../packages/shared/model'
import { Icon, Slider, Select, type Controls, type StagePreviewOverride } from './common'
import { InspectorAccordion } from './components/VisualPreviewCard'
import { CaptionBgControls } from './components/CaptionBgControls'
import { useVideoFrameSnapshot } from './lib/useVideoFrameSnapshot'

const TILE_SAMPLE_WORDS: Word[] = [
  { text: 'Build', start: 0.0, end: 0.34 },
  { text: 'the', start: 0.34, end: 0.5 },
  { text: 'FUTURE', start: 0.5, end: 1.18 },
  { text: 'for', start: 1.18, end: 1.34 },
  { text: '$10M', start: 1.34, end: 1.92 },
]

function buildSeedWords(start: number, end: number): Word[] {
  const span = Math.max(2.4, Math.min(6.4, end - start))
  const scale = span / 4.2
  const base: [string, number, number][] = [
    ['Build', 0.0, 0.36],
    ['the', 0.36, 0.52],
    ['FUTURE', 0.52, 1.24],
    ['in', 1.24, 1.4],
    ['140ms.', 1.4, 1.98],
    ['Every', 2.34, 2.72],
    ['single', 2.72, 3.06],
    ['FRAME', 3.06, 3.68],
    ['hits', 3.68, 3.94],
    ['hard.', 3.94, 4.2],
  ]
  return base
    .map(([text, s, en]) => ({
      text,
      start: start + s * scale,
      end: Math.min(end, start + en * scale),
    }))
    .filter((w) => w.end > w.start + 0.04)
}

const MotionTile = memo(function MotionTile({
  preset,
  image,
  on,
  favorite,
  captionFont,
  customFont,
  captionBg,
  save,
  apply,
  onHoverStart,
  onHoverEnd,
}: {
  preset: CaptionPresetConfig
  image: string
  on: boolean
  favorite: boolean
  captionFont?: string
  customFont?: CustomFontRef
  captionBg?: CaptionBackground
  save: () => void
  apply: () => void
  onHoverStart?: () => void
  onHoverEnd?: () => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hover, animate] = useState(false)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = hostRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          io.disconnect()
        }
      },
      { rootMargin: '160px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible) return
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const sample = {
      ...newEdit(1.92),
      motionPresetId: preset.id,
      position: 54,
      size: 1.55,
      phraseLength: 5,
      captionFont,
      customFont,
      captionBg,
      words: TILE_SAMPLE_WORDS,
    }
    let stopped = false
    let tick = 0
    const paint = (timeSec: number) => {
      ctx.clearRect(0, 0, 480, 270)
      overlay(ctx, sample, timeSec)
    }
    // Rest pose lands right on the hero word "FUTURE" after spring settle
    paint(0.66)
    const play = hover && !matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    if (play) {
      tick = window.setInterval(() => {
        if (!stopped) paint(((performance.now() - start) / 1000) % 1.92)
      }, 33)
    }
    void document.fonts.ready.then(() => {
      if (!stopped && !play) paint(0.66)
    })
    return () => {
      stopped = true
      clearInterval(tick)
    }
  }, [visible, preset.id, hover, captionFont, customFont, captionBg])

  return (
    <div ref={hostRef} className={'look motion-tile' + (on ? ' chosen' : '')}>
      <button
        type="button"
        aria-label={preset.name}
        aria-pressed={on}
        onPointerEnter={() => {
          animate(true)
          onHoverStart?.()
        }}
        onPointerLeave={() => {
          animate(false)
          onHoverEnd?.()
        }}
        onFocus={() => {
          animate(true)
          onHoverStart?.()
        }}
        onBlur={() => {
          animate(false)
          onHoverEnd?.()
        }}
        onClick={apply}
      >
        <span className="artwork">
          <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" />
          <canvas width="480" height="270" ref={canvas} aria-hidden="true" />
          {on && <Check size={14} weight="bold" />}
        </span>
        <span className="motion-tile-label">
          <small>{preset.name}</small>
          <span className="motion-tile-sub">
            {preset.category} · {LAYOUT_ENGINE_LABELS[preset.layoutEngine]}
          </span>
        </span>
      </button>
      <button
        type="button"
        className="star"
        aria-label={'Favorite ' + preset.name}
        aria-pressed={favorite}
        onClick={save}
      >
        <BookmarkSimple size={14} weight={favorite ? 'fill' : 'bold'} />
      </button>
    </div>
  )
})

const ClassicTile = memo(function ClassicTile({
  id,
  image,
  on,
  favorite,
  captionFont,
  customFont,
  captionBg,
  save,
  apply,
}: {
  id: number
  image: string
  on: boolean
  favorite: boolean
  captionFont?: string
  customFont?: CustomFontRef
  captionBg?: CaptionBackground
  save: () => void
  apply: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hover, animate] = useState(false)
  const preset = presets[id]
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const sample = {
      ...newEdit(1.8),
      style: id,
      position: 50,
      size: id >= 60 ? 2.26 : 2.65,
      captionFont,
      customFont,
      captionBg,
    }
    sample.words = splitWords(preset.font === 'Nastaliq' ? 'خواب کی دنیا' : 'Chase the light', sample.range)
    let stopped = false,
      tick = 0
    const paint = (t: number) => {
      ctx.clearRect(0, 0, 480, 270)
      overlay(ctx, sample, t)
    }
    paint(1.43)
    const play = hover && !matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    if (play) tick = window.setInterval(() => paint(((performance.now() - start) / 1000) % 1.8), 40)
    void document.fonts.ready.then(() => {
      if (!stopped && !play) paint(1.43)
    })
    return () => {
      stopped = true
      clearInterval(tick)
    }
  }, [id, hover, preset, captionFont, customFont, captionBg])

  return (
    <div className={'look' + (on ? ' chosen' : '')}>
      <button
        type="button"
        aria-label={preset.name}
        aria-pressed={on}
        onPointerEnter={() => animate(true)}
        onPointerLeave={() => animate(false)}
        onFocus={() => animate(true)}
        onBlur={() => animate(false)}
        onClick={apply}
      >
        <span className="artwork">
          <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" />
          <canvas width="480" height="270" ref={canvas} aria-hidden="true" />
          {on && <Check size={14} weight="bold" />}
        </span>
        <small>{preset.name}</small>
      </button>
      <button
        type="button"
        className="star"
        aria-label={'Favorite ' + preset.name}
        aria-pressed={favorite}
        onClick={save}
      >
        <BookmarkSimple size={14} weight={favorite ? 'fill' : 'bold'} />
      </button>
    </div>
  )
})

const classicFavKey = 'flash-favorite-styles'
const motionFavKey = 'qlipix-favorite-motion-presets'

function readClassicFavorites(): number[] {
  try {
    const list = JSON.parse(localStorage.getItem(classicFavKey) || '[]')
    if (Array.isArray(list)) return list.filter((i) => Number.isInteger(i) && presets[i]) as number[]
  } catch {
    /* Optional */
  }
  return []
}

function readMotionFavorites(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(motionFavKey) || '[]')
    if (Array.isArray(list)) return list.filter((id) => typeof id === 'string') as string[]
  } catch {
    /* Optional */
  }
  return []
}

const COLLECTION_OPTIONS: Record<string, string> = {
  Flagship: 'Flagship (36)',
  All: `All Motion (${CURATED_PRESET_CATALOG.length})`,
  Editorial: 'Editorial',
  Kinetic: 'Kinetic',
  Social: 'Social',
  Brutalist: 'Brutalist',
  Swiss: 'Swiss',
  Cinema: 'Cinema',
  Street: 'Street',
  Spatial: 'Spatial',
  Favorites: 'Favorites',
  Classic: 'Classic (72)',
}

const TYPOGRAPHY_PAIR_OPTIONS: Record<string, string> = Object.fromEntries(
  Object.values(TYPOGRAPHY_PAIRS).map((pair) => [pair.id, pair.label]),
)

const STUDIO_PALETTE_OPTIONS: Record<string, string> = Object.fromEntries(
  Object.values(STUDIO_PALETTES).map((pal) => [pal.id, pal.label]),
)

export function StyleGallery({
  c,
  videoRef,
  onPreview,
}: {
  c: Controls
  videoRef?: RefObject<HTMLVideoElement | null>
  onPreview?: (preview: StagePreviewOverride) => void
}) {
  const {
    e,
    set,
    t,
    seek,
    asset: { info },
  } = c
  const [filter, choose] = useState<string>('Flagship')
  const [classicStars, setClassicStars] = useState<number[]>(readClassicFavorites)
  const [motionStars, setMotionStars] = useState<string[]>(readMotionFavorites)
  const [query, search] = useState('')
  const fontInput = useRef<HTMLInputElement>(null)
  const snapshot = useVideoFrameSnapshot(videoRef, c.asset, t)

  useEffect(() => {
    void loadAllCaptionFonts(document.fonts, '/runtime/')
    return () => onPreview?.(null)
  }, [onPreview])

  const activeMotionPreset = getMotionPresetById(e.motionPresetId)
  const effectiveLayout =
    (e.motionPresetOverrides?.layoutEngine as CaptionPresetConfig['layoutEngine']) ||
    activeMotionPreset?.layoutEngine
  const effectiveShader =
    (e.motionPresetOverrides?.activeWordShader as CaptionPresetConfig['activeWordShader']) ||
    activeMotionPreset?.activeWordShader
  const effectivePairId =
    e.motionPresetOverrides?.typographyPairId || activeMotionPreset?.typographyPair.id
  const effectiveMaterial =
    (e.motionPresetOverrides?.surfaceMaterial as CaptionPresetConfig['surfaceMaterial']) ||
    activeMotionPreset?.surfaceMaterial
  const effectivePaletteId =
    e.motionPresetOverrides?.paletteId || activeMotionPreset?.palette.id
  const effectiveAccent =
    e.motionPresetOverrides?.accentColor ||
    (effectivePaletteId ? STUDIO_PALETTES[effectivePaletteId]?.heroAccent : undefined) ||
    activeMotionPreset?.palette.heroAccent ||
    '#D4FF00'
  const effectiveOcclusion = resolveOcclusionMode(e, activeMotionPreset)
  const vocalEchoEnabled = e.motionPresetOverrides?.vocalEcho !== false

  const fontOptions: Record<string, string> = Object.fromEntries(
    STUDIO_FONTS.map((f) => [f.id, f.label]),
  )
  if (e.customFont) {
    fontOptions[e.customFont.name] = e.customFont.label
  }
  const activeFontValue = e.captionFont ?? (e.customFont ? e.customFont.name : '')

  async function handleCustomFont(file: File) {
    if (!/\.(ttf|woff2|woff|otf)$/i.test(file.name)) {
      c.toast('Choose a font file.')
      return
    }
    try {
      const buffer = await file.arrayBuffer()
      const id = 'font-' + crypto.randomUUID()
      const name = sanitizeFontFamily(file.name)
      await registerFontBuffer(name, buffer, document.fonts)
      await store(id, file)
      set({
        captions: true,
        captionFont: name,
        customFont: { id, name, label: file.name },
      })
      c.toast(`Loaded ${file.name}`)
    } catch {
      c.toast('Could not load font.')
    }
  }

  const normalizedQuery = query.toLowerCase().trim()

  const filteredMotionPresets = useMemo(() => {
    if (filter === 'Classic') return []
    return CURATED_PRESET_CATALOG.filter((p) => {
      const matchCollection =
        filter === 'All' ||
        (filter === 'Flagship' && p.flagship) ||
        (filter === 'Favorites' && motionStars.includes(p.id)) ||
        p.category === filter
      if (!matchCollection) return false
      if (!normalizedQuery) return true
      return (
        p.name.toLowerCase().includes(normalizedQuery) ||
        p.category.toLowerCase().includes(normalizedQuery) ||
        p.typographyPair.label.toLowerCase().includes(normalizedQuery) ||
        LAYOUT_ENGINE_LABELS[p.layoutEngine].toLowerCase().includes(normalizedQuery) ||
        ACTIVE_SHADER_LABELS[p.activeWordShader].toLowerCase().includes(normalizedQuery)
      )
    })
  }, [filter, motionStars, normalizedQuery])

  const filteredClassicIds = useMemo(() => {
    if (filter !== 'Classic' && filter !== 'Favorites') return []
    return presets
      .map((_, i) => i)
      .sort((a, b) => Number(b >= 60) - Number(a >= 60))
      .filter((i) => {
        const p = presets[i]
        if (filter === 'Favorites' && !classicStars.includes(i)) return false
        return !normalizedQuery || p.name.toLowerCase().includes(normalizedQuery)
      })
  }, [filter, classicStars, normalizedQuery])

  function toggleMotionStar(id: string) {
    const next = motionStars.includes(id) ? motionStars.filter((x) => x !== id) : [...motionStars, id]
    setMotionStars(next)
    try {
      localStorage.setItem(motionFavKey, JSON.stringify(next))
    } catch {
      /* Optional */
    }
  }

  function toggleClassicStar(i: number) {
    const next = classicStars.includes(i) ? classicStars.filter((n) => n !== i) : [...classicStars, i]
    setClassicStars(next)
    try {
      localStorage.setItem(classicFavKey, JSON.stringify(next))
    } catch {
      /* Optional */
    }
  }

  function updateOverrides(patch: Partial<MotionPresetOverrides>) {
    if (!activeMotionPreset) return
    set({
      captions: true,
      motionPresetOverrides: {
        ...e.motionPresetOverrides,
        ...patch,
      },
    })
  }

  function applyMotionPreset(preset: CaptionPresetConfig) {
    const seededWords = e.words.length ? e.words : buildSeedWords(e.range.start, e.range.end)
    set({
      words: seededWords,
      captions: true,
      motionPresetId: preset.id,
      motionPresetOverrides: undefined,
      kinetic: undefined,
    })
    const word = seededWords.find((w) => w.end > e.range.start && w.start < e.range.end)
    if (word && (active(seededWords, t) < 0 || t < e.range.start || t >= e.range.end)) {
      const heroOrFirst =
        seededWords.find((w) => w.end > e.range.start && w.start < e.range.end && w.text.length >= 6) || word
      const startAt = Math.max(heroOrFirst.start, e.range.start)
      seek(startAt + Math.min(0.16, Math.max(0.05, (heroOrFirst.end - startAt) * 0.45)))
    }
  }

  function applyClassicStyle(i: number) {
    set({
      style: i,
      captions: true,
      motionPresetId: undefined,
      motionPresetOverrides: undefined,
      kinetic: undefined,
    })
    const word = e.words.find((w) => w.end > e.range.start && w.start < e.range.end)
    if (word && (active(e.words, t) < 0 || t < e.range.start || t >= e.range.end))
      seek(Math.max(word.start, e.range.start))
  }

  const liveThumb = snapshot.frameUrl || info.thumbs[0] || '/lunar.jpg'
  const thumbs = info.thumbs.length ? info.thumbs : [liveThumb]

  return (
    <>
      <div className="panel-section">
        <div className="row">
          <div className="motion-active-head">
            <span className="section-title">
              {activeMotionPreset ? activeMotionPreset.name : presets[e.style]?.name}
            </span>
            {activeMotionPreset && (
              <span className="motion-active-sub">
                {activeMotionPreset.category} ·{' '}
                {(effectivePairId ? TYPOGRAPHY_PAIRS[effectivePairId]?.label : undefined) ??
                  activeMotionPreset.typographyPair.label}
              </span>
            )}
          </div>
          <button
            type="button"
            className="mini"
            onClick={() =>
              set({
                size: 1,
                position: 79,
                phraseLength: 4,
                captionFont: undefined,
                customFont: undefined,
                captionBg: undefined,
                motionPresetOverrides: undefined,
              })
            }
          >
            Reset
          </button>
        </div>

        {activeMotionPreset && (
          <InspectorAccordion title="5-Axis Remix" badge="Live" defaultOpen={true}>
            <div className="motion-axis-controls">
              <div className="setting-select">
                <span>Layout</span>
                <Select
                  label="Layout engine"
                  options={LAYOUT_ENGINE_LABELS}
                  value={effectiveLayout ?? activeMotionPreset.layoutEngine}
                  change={(v) => updateOverrides({ layoutEngine: v })}
                />
              </div>
              <div className="setting-select">
                <span>Shader</span>
                <Select
                  label="Active word shader"
                  options={ACTIVE_SHADER_LABELS}
                  value={effectiveShader ?? activeMotionPreset.activeWordShader}
                  change={(v) => updateOverrides({ activeWordShader: v })}
                />
              </div>
              <div className="setting-select">
                <span>Type Pair</span>
                <Select
                  label="Typography pair"
                  options={TYPOGRAPHY_PAIR_OPTIONS}
                  value={effectivePairId ?? activeMotionPreset.typographyPair.id}
                  change={(v) => updateOverrides({ typographyPairId: v })}
                />
              </div>
              <div className="setting-select">
                <span>Surface</span>
                <Select
                  label="Surface material"
                  options={SURFACE_MATERIAL_LABELS}
                  value={effectiveMaterial ?? activeMotionPreset.surfaceMaterial}
                  change={(v) => updateOverrides({ surfaceMaterial: v })}
                />
              </div>
              <div className="setting-select">
                <span>Palette</span>
                <Select
                  label="Studio palette"
                  options={STUDIO_PALETTE_OPTIONS}
                  value={effectivePaletteId ?? activeMotionPreset.palette.id}
                  change={(v) => updateOverrides({ paletteId: v, accentColor: undefined })}
                />
              </div>
              <div className="setting-select">
                <span>Depth</span>
                <Select
                  label="Subject depth occlusion"
                  options={OCCLUSION_MODE_LABELS}
                  value={effectiveOcclusion}
                  change={(v) => {
                    const nextMode = v as OcclusionMode
                    updateOverrides({
                      occlusionMode: nextMode,
                      vocalEcho:
                        nextMode === 'behind-subject'
                          ? (e.motionPresetOverrides?.vocalEcho ?? false)
                          : nextMode === 'none'
                            ? false
                            : e.motionPresetOverrides?.vocalEcho,
                    })
                  }}
                />
              </div>
              {effectiveOcclusion !== 'none' && (
                <div className="row">
                  <span className="section-title">Vocal Echo (110ms)</span>
                  <button
                    type="button"
                    className={'switch ' + (vocalEchoEnabled ? 'enabled' : '')}
                    role="switch"
                    aria-checked={vocalEchoEnabled}
                    aria-label="Enable Vocal Echo held-note cycling"
                    onClick={() => updateOverrides({ vocalEcho: !vocalEchoEnabled })}
                  >
                    <i />
                  </button>
                </div>
              )}
              <div className="row">
                <span className="section-title">Accent</span>
                <div className="swatch-row">
                  {CURATED_ACCENT_SWATCHES.map((sw) => (
                    <button
                      key={sw.value}
                      type="button"
                      className={'swatch' + (effectiveAccent.toUpperCase() === sw.value.toUpperCase() ? ' on' : '')}
                      style={{ backgroundColor: sw.value }}
                      aria-label={sw.label}
                      aria-pressed={effectiveAccent.toUpperCase() === sw.value.toUpperCase()}
                      onClick={() => updateOverrides({ accentColor: sw.value })}
                    />
                  ))}
                </div>
              </div>
            </div>
          </InspectorAccordion>
        )}

        <div className="row">
          <Select
            label="Caption font"
            options={fontOptions}
            value={activeFontValue}
            change={(v) => set({ captionFont: v || undefined, captions: true })}
          />
          <input
            ref={fontInput}
            type="file"
            hidden
            accept=".ttf,.woff2,.woff,.otf"
            onChange={(ev) => {
              const f = ev.target.files?.[0]
              ev.target.value = ''
              if (f) void handleCustomFont(f)
            }}
          />
          <Icon label="Upload font" onClick={() => fontInput.current?.click()}>
            <TextT size={15} weight="regular" />
          </Icon>
          {e.customFont && (
            <Icon
              label="Clear font"
              onClick={() =>
                set({
                  customFont: undefined,
                  captionFont: e.captionFont === e.customFont?.name ? undefined : e.captionFont,
                })
              }
            >
              <X size={15} weight="regular" />
            </Icon>
          )}
        </div>
        {(
          [
            ['Size', 0.45, 2, 0.05, e.size, 'size'],
            ['Position', 5, 95, 1, e.position, 'position'],
            ['Words / line', activeMotionPreset ? 2 : 1, activeMotionPreset ? 5 : 8, 1, e.phraseLength ?? 4, 'phraseLength'],
          ] as const
        ).map(([label, min, max, step, value, propKey]) => (
          <div className="setting" key={propKey}>
            <span>{label}</span>
            {propKey === 'phraseLength' && !activeMotionPreset && presets[e.style].anim === 4 ? (
              <output>1</output>
            ) : (
              <>
                <Slider
                  label={label}
                  min={min}
                  max={max}
                  step={step}
                  value={value}
                  change={(v) => set({ [propKey]: v })}
                />
                <output>
                  {propKey === 'size'
                    ? Math.round(100 * value) + '%'
                    : propKey === 'position'
                      ? value + '%'
                      : value}
                </output>
              </>
            )}
          </div>
        ))}
      </div>

      <CaptionBgControls value={e.captionBg} onChange={set} />

      <div className="panel-section">
        <div className="row">
          <Select label="Collection" options={COLLECTION_OPTIONS} value={filter} change={choose} />
          <input
            type="search"
            placeholder="Filter"
            aria-label="Search styles"
            value={query}
            onChange={(ev) => search(ev.target.value)}
          />
        </div>
        {filteredMotionPresets.length === 0 && filteredClassicIds.length === 0 && (
          <div className="empty-state">No styles</div>
        )}
        {filteredMotionPresets.length > 0 && (
          <div className="styles">
            {filteredMotionPresets.map((preset) => (
              <MotionTile
                key={preset.id}
                preset={preset}
                image={liveThumb}
                on={e.motionPresetId === preset.id}
                favorite={motionStars.includes(preset.id)}
                captionFont={e.captionFont}
                customFont={e.customFont}
                captionBg={e.captionBg}
                save={() => toggleMotionStar(preset.id)}
                apply={() => applyMotionPreset(preset)}
                onHoverStart={() => onPreview?.({ label: preset.name, motionPresetId: preset.id })}
                onHoverEnd={() => onPreview?.(null)}
              />
            ))}
          </div>
        )}
        {filteredClassicIds.length > 0 && (
          <div className="styles">
            {filteredClassicIds.map((id) => (
              <ClassicTile
                key={id}
                id={id}
                image={thumbs[(id * 5 + 3) % thumbs.length]}
                on={!e.motionPresetId && e.style === id}
                favorite={classicStars.includes(id)}
                captionFont={e.captionFont}
                customFont={e.customFont}
                captionBg={e.captionBg}
                save={() => toggleClassicStar(id)}
                apply={() => applyClassicStyle(id)}
              />
            ))}
          </div>
        )}
      </div>
    </>
  )
}
