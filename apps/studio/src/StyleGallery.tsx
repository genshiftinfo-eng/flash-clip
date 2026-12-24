import { useRef, useState, useEffect, memo } from 'react'
import { Check, Star, TextT, X } from '@phosphor-icons/react'
import { overlay, active, presets, splitWords, STUDIO_FONTS } from '../../../packages/caption-engine'
import { registerFontBuffer, sanitizeFontFamily } from '../../../packages/caption-engine/customFonts'
import { store } from '../../../packages/storage'
import { newEdit, type CustomFontRef } from '../../../packages/shared/model'
import { Icon, Slider, Select, type Controls } from './common'

const Tile = memo(function Tile({
  id,
  image,
  on,
  favorite,
  captionFont,
  customFont,
  save,
  apply,
}: {
  id: number
  image: string
  on: boolean
  favorite: boolean
  captionFont?: string
  customFont?: CustomFontRef
  save: () => void
  apply: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hover, animate] = useState(false)
  const preset = presets[id]
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    const sample = {
      ...newEdit(1.8),
      style: id,
      position: 50,
      size: id >= 60 ? 2.26 : 2.65,
      captionFont,
      customFont,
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
    document.fonts.ready.then(() => {
      if (!stopped && !play) paint(1.43)
    })
    return () => {
      stopped = true
      clearInterval(tick)
    }
  }, [id, hover, preset, captionFont, customFont])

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
          <img src={image} alt="" loading="lazy" />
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
        <Star size={14} weight={favorite ? 'fill' : 'regular'} />
      </button>
    </div>
  )
})

const key = 'flash-favorite-styles'
function favorites() {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]')
    if (Array.isArray(list)) return list.filter((i) => Number.isInteger(i) && presets[i]) as number[]
  } catch {
    /* Optional */
  }
  return []
}

const filters = [
  'All styles',
  'Signature',
  'Favorites',
  'Still',
  'Pop',
  'Reveal',
  'Focus',
  'Solo',
  'Nastaliq',
]

export function StyleGallery({ c }: { c: Controls }) {
  const {
    e,
    set,
    t,
    seek,
    asset: { info },
  } = c
  const [filter, choose] = useState('All styles'),
    [stars, update] = useState(favorites)
  const [query, search] = useState('')
  const fontInput = useRef<HTMLInputElement>(null)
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

  const ids = presets
    .map((_, i) => i)
    .sort((a, b) => Number(b >= 60) - Number(a >= 60))
    .filter((i) => {
      const p = presets[i]
      return (
        (filter === 'All styles' ||
          (filter === 'Favorites' && stars.includes(i)) ||
          (filter === 'Signature' && i >= 60) ||
          (filter === 'Nastaliq' && p.font === 'Nastaliq') ||
          (filters.indexOf(filter) < 8 && p.anim === filters.indexOf(filter) - 3)) &&
        p.name.toLowerCase().includes(query.toLowerCase().trim())
      )
    })

  function toggle(i: number) {
    const next = stars.includes(i) ? stars.filter((n) => n !== i) : [...stars, i]
    update(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      /* Optional */
    }
  }

  function applyStyle(i: number) {
    set({ style: i, captions: true, kinetic: undefined })
    const word = e.words.find((w) => w.end > e.range.start && w.start < e.range.end)
    if (word && (active(e.words, t) < 0 || t < e.range.start || t >= e.range.end))
      seek(Math.max(word.start, e.range.start))
  }

  return (
    <>
      <div className="panel-section">
        <div className="row">
          <span className="section-title">{presets[e.style]?.name}</span>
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
              })
            }
          >
            Reset
          </button>
        </div>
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
            ['Words / line', 1, 8, 1, e.phraseLength ?? 4, 'phraseLength'],
          ] as const
        ).map(([label, min, max, step, value, propKey]) => (
          <div className="setting" key={propKey}>
            <span>{label}</span>
            {propKey === 'phraseLength' && presets[e.style].anim === 4 ? (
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

      <div className="panel-section">
        <div className="row">
          <Select label="Collection" options={filters} value={filter} change={choose} />
          <input
            type="search"
            placeholder="Filter"
            aria-label="Search styles"
            value={query}
            onChange={(ev) => search(ev.target.value)}
          />
        </div>
        {ids.length === 0 && <div className="empty-state">No styles</div>}
        <div className="styles">
          {ids.map((id) => (
            <Tile
              key={id}
              id={id}
              image={info.thumbs[(id * 5 + 3) % info.thumbs.length]}
              on={e.style === id}
              favorite={stars.includes(id)}
              captionFont={e.captionFont}
              customFont={e.customFont}
              save={() => toggle(id)}
              apply={() => applyStyle(id)}
            />
          ))}
        </div>
      </div>
    </>
  )
}
