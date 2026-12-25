'use client'
import { useEffect, useState, type RefObject } from 'react'
import { ArrowCounterClockwise, Trash } from '@phosphor-icons/react'
import {
  DEFAULT_VISUAL_EFFECTS,
  FILTERS_41,
  MOTION_TEMPLATES_30,
  OVERLAYS_24,
  SVG_STICKERS_60,
  TRANSITIONS_40,
  getFilterCss,
} from '../../../packages/media-core/visualEffects'
import type { VisualEffects } from '../../../packages/shared/model'
import { Icon, Select, Slider, type Controls, type StagePreviewOverride } from './common'
import { VisualPreviewCard } from './components/VisualPreviewCard'
import { bakeFilterThumbnail, useVideoFrameSnapshot } from './lib/useVideoFrameSnapshot'

type VisualTab = 'fx' | 'overlays' | 'transitions' | 'stickers' | 'templates'

const CREATIVE_FX_CATS = ['All', 'Retro', 'Glitch', 'Light', 'Lens', 'Stylize'] as const
const OVERLAY_CATS = ['All', 'Light', 'Retro', 'Frame', 'Film', 'Atmosphere', 'Color', 'Graphic'] as const
const TRANSITION_CATS = ['All', 'Dissolve', 'Motion', 'Zoom', 'Wipe', 'Light', 'Glitch'] as const
const STICKER_CATS = ['Arrows', 'Badges', 'Reactions', 'Callouts', 'Shapes', 'Creator'] as const
const MOTION_CATS = ['Lower Third', 'Title', 'Social', 'Editorial', 'Tech'] as const

const CREATIVE_FX_ITEMS = FILTERS_41.filter((f) => f.id === 'none' || f.category !== 'Film')

export function VisualsPanel({
  c,
  videoRef,
  onPreview,
}: {
  c: Controls
  videoRef?: RefObject<HTMLVideoElement | null>
  onPreview?: (preview: StagePreviewOverride) => void
}) {
  const { e, t, set, toast, asset } = c
  const [tab, setTab] = useState<VisualTab>('fx')
  const [fxCat, setFxCat] = useState<string>('All')
  const [overlayCat, setOverlayCat] = useState<string>('All')
  const [transCat, setTransCat] = useState<string>('All')
  const [stickerCat, setStickerCat] = useState<string>('Arrows')
  const [templateCat, setTemplateCat] = useState<string>('Lower Third')

  const v: VisualEffects = e.visuals ?? DEFAULT_VISUAL_EFFECTS
  const snap = useVideoFrameSnapshot(videoRef, asset, t)

  useEffect(() => {
    return () => {
      onPreview?.(null)
    }
  }, [tab, onPreview])

  const patch = (p: Partial<VisualEffects>) => {
    set({ visuals: { ...v, ...p } })
  }

  const addSticker = (stickerId: string, label: string) => {
    const start = Math.max(0, Number(t.toFixed(2)))
    const end = Math.min(asset.info.duration, Number((start + 4).toFixed(2)))
    patch({
      stickers: [
        ...v.stickers,
        {
          id: 'stk-' + Math.random().toString(36).slice(2, 7),
          stickerId,
          label,
          x: 0.5,
          y: 0.35,
          scale: 1,
          rotation: 0,
          start,
          end: Math.max(start + 0.5, end),
          pinnedToTrack: v.motionTrack.enabled,
        },
      ],
    })
    toast(`Added ${label} sticker`)
  }

  const removeSticker = (id: string) => {
    patch({ stickers: v.stickers.filter((s) => s.id !== id) })
  }

  const visibleFx =
    fxCat === 'All'
      ? CREATIVE_FX_ITEMS
      : CREATIVE_FX_ITEMS.filter((f) => f.id === 'none' || f.category === fxCat)

  const visibleOverlays =
    overlayCat === 'All'
      ? OVERLAYS_24
      : OVERLAYS_24.filter((o) => o.id === 'none' || o.kind === overlayCat)

  const visibleTransitions =
    transCat === 'All'
      ? TRANSITIONS_40
      : TRANSITIONS_40.filter((tr) => tr.id === 'none' || tr.category === transCat)

  const visibleStickers = SVG_STICKERS_60.filter((s) => s.category === stickerCat)
  const visibleTemplates = MOTION_TEMPLATES_30.filter((m) => m.id === 'none' || m.category === templateCat)

  return (
    <>
      <div className="panel-subbar">
        <span className="panel-subbar-label">Effects &amp; Overlays</span>
        <Icon
          label="Reset visuals"
          onClick={() => {
            onPreview?.(null)
            patch({
              filterId: 'none',
              filterStrength: 0.75,
              overlayId: 'none',
              overlayOpacity: 0.45,
              transitionIn: 'none',
              transitionOut: 'none',
              stickers: [],
              motionTemplateId: 'none',
            })
            toast('Reset creative visuals')
          }}
        >
          <ArrowCounterClockwise size={15} weight="regular" />
        </Icon>
      </div>

      <div className="ed-subtabs" role="tablist" aria-label="Visual tools">
        {(
          [
            ['fx', 'FX'],
            ['overlays', 'Overlays'],
            ['transitions', 'Transitions'],
            ['stickers', 'Stickers'],
            ['templates', 'Motion'],
          ] as [VisualTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={'ed-subtab' + (tab === id ? ' on' : '')}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'fx' && (
        <section className="panel-section" aria-label="Creative FX">
          <div className="ed-chip-row">
            {CREATIVE_FX_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                className={'mini' + (fxCat === cat ? ' on' : '')}
                onClick={() => setFxCat(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          {v.filterId !== 'none' && (
            <div className="vfx-intensity-bar">
              <div className="setting">
                <span>FX Strength</span>
                <Slider
                  label="FX strength"
                  min={0}
                  max={1}
                  step={0.02}
                  value={v.filterStrength}
                  change={(filterStrength) => patch({ filterStrength })}
                />
                <output>{Math.round(v.filterStrength * 100)}%</output>
              </div>
            </div>
          )}

          <div className="vfx-grid-2" role="group" aria-label="Creative effects">
            {visibleFx.map((f) => {
              const animKind =
                f.category === 'Glitch'
                  ? 'glitch'
                  : f.id === 'vhs-94' || f.id === 'crt-phosphor' || f.id === 'minidv'
                    ? 'vhs'
                    : f.category === 'Retro'
                      ? 'retro'
                      : 'none'
              return (
                <VisualPreviewCard
                  key={f.id}
                  label={f.name}
                  sublabel={f.id === 'none' ? undefined : f.category}
                  thumbnailUrl={snap.frameUrl}
                  active={v.filterId === f.id}
                  filterCss={getFilterCss(f.id, 0.88)}
                  animatedKind={animKind}
                  bakeSrc={
                    f.id === 'none'
                      ? undefined
                      : () => bakeFilterThumbnail(snap.imageData, f.id, snap.frameKey)
                  }
                  bakeDepsKey={`${snap.frameKey}:fx:${f.id}`}
                  onSelect={() => {
                    onPreview?.(null)
                    patch({ filterId: f.id })
                  }}
                  onHoverStart={() =>
                    onPreview?.({
                      label: f.name,
                      visuals: {
                        filterId: f.id,
                        filterStrength: v.filterStrength || 0.75,
                      },
                    })
                  }
                  onHoverEnd={() => onPreview?.(null)}
                />
              )
            })}
          </div>
        </section>
      )}

      {tab === 'overlays' && (
        <section className="panel-section" aria-label="Light Leaks and Overlays">
          <div className="ed-chip-row">
            {OVERLAY_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                className={'mini' + (overlayCat === cat ? ' on' : '')}
                onClick={() => setOverlayCat(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          {v.overlayId !== 'none' && (
            <div className="vfx-intensity-bar">
              <div className="setting">
                <span>Opacity</span>
                <Slider
                  label="Overlay opacity"
                  min={0.05}
                  max={1}
                  step={0.02}
                  value={v.overlayOpacity}
                  change={(overlayOpacity) => patch({ overlayOpacity })}
                />
                <output>{Math.round(v.overlayOpacity * 100)}%</output>
              </div>
            </div>
          )}

          <div className="vfx-grid-2" role="group" aria-label="Visual overlays">
            {visibleOverlays.map((o) => (
              <VisualPreviewCard
                key={o.id}
                label={o.name}
                sublabel={o.id === 'none' ? undefined : o.kind}
                thumbnailUrl={snap.frameUrl}
                active={v.overlayId === o.id}
                overlayGradient={o.gradient}
                overlayOpacity={o.id === 'none' ? 0 : Math.max(0.62, v.overlayOpacity)}
                animatedKind={o.kind === 'Retro' || o.kind === 'Film' ? 'vhs' : 'none'}
                onSelect={() => {
                  onPreview?.(null)
                  patch({ overlayId: o.id })
                }}
                onHoverStart={() =>
                  onPreview?.({
                    label: o.name,
                    visuals: {
                      overlayId: o.id,
                      overlayOpacity: v.overlayOpacity || 0.5,
                    },
                  })
                }
                onHoverEnd={() => onPreview?.(null)}
              />
            ))}
          </div>
        </section>
      )}

      {tab === 'transitions' && (
        <section className="panel-section" aria-label="Transitions">
          <div className="setting">
            <span>Duration</span>
            <Slider
              label="Transition duration"
              min={0.2}
              max={2.5}
              step={0.05}
              value={v.transitionDuration}
              change={(transitionDuration) => patch({ transitionDuration })}
            />
            <output>{v.transitionDuration.toFixed(2)}s</output>
          </div>
          <div>
            <label>Transition Out</label>
            <Select
              label="Transition Out"
              value={v.transitionOut}
              options={Object.fromEntries(TRANSITIONS_40.map((tr) => [tr.id, tr.name]))}
              change={(transitionOut) => patch({ transitionOut })}
            />
          </div>
          <div className="ed-chip-row">
            {TRANSITION_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                className={'mini' + (transCat === cat ? ' on' : '')}
                onClick={() => setTransCat(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
          <span className="section-title">Transition In</span>
          <div className="vfx-grid-2" role="group" aria-label="Transition presets">
            {visibleTransitions.map((tr) => (
              <VisualPreviewCard
                key={tr.id}
                label={tr.name}
                sublabel={tr.id === 'none' ? undefined : tr.category}
                thumbnailUrl={snap.frameUrl}
                active={v.transitionIn === tr.id}
                animatedKind={tr.id === 'none' ? 'none' : 'transition'}
                transitionId={tr.id}
                onSelect={() => {
                  onPreview?.(null)
                  patch({ transitionIn: tr.id })
                  toast(`In transition: ${tr.name}`)
                }}
                onHoverStart={() =>
                  onPreview?.({
                    label: tr.name,
                    transitionPreviewId: tr.id,
                  })
                }
                onHoverEnd={() => onPreview?.(null)}
              />
            ))}
          </div>
        </section>
      )}

      {tab === 'stickers' && (
        <section className="panel-section" aria-label="Stickers">
          <span className="section-title">Vector Stickers</span>
          <div className="ed-chip-row">
            {STICKER_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                className={'mini' + (stickerCat === cat ? ' on' : '')}
                onClick={() => setStickerCat(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="ed-sticker-grid">
            {visibleStickers.map((stk) => (
              <button
                key={stk.id}
                type="button"
                className="ed-sticker-card"
                title={stk.name}
                onClick={() => addSticker(stk.id, stk.name)}
              >
                <span className="ed-sticker-thumb" dangerouslySetInnerHTML={{ __html: stk.svg }} />
                <small>{stk.name}</small>
              </button>
            ))}
          </div>

          {v.stickers.length > 0 && (
            <>
              <span className="section-title">Placed Stickers ({v.stickers.length})</span>
              {v.stickers.map((s) => (
                <div key={s.id} className="ed-mini-card">
                  <div className="row">
                    <strong>{s.label}</strong>
                    <Icon label="Remove sticker" onClick={() => removeSticker(s.id)}>
                      <Trash size={14} weight="regular" />
                    </Icon>
                  </div>
                  <div className="setting">
                    <span>X / Y</span>
                    <Slider
                      label="Sticker X"
                      min={0.05}
                      max={0.95}
                      step={0.01}
                      value={s.x}
                      change={(x) =>
                        patch({ stickers: v.stickers.map((item) => (item.id === s.id ? { ...item, x } : item)) })
                      }
                    />
                    <Slider
                      label="Sticker Y"
                      min={0.05}
                      max={0.95}
                      step={0.01}
                      value={s.y}
                      change={(y) =>
                        patch({ stickers: v.stickers.map((item) => (item.id === s.id ? { ...item, y } : item)) })
                      }
                    />
                  </div>
                  <div className="setting">
                    <span>Scale</span>
                    <Slider
                      label="Sticker scale"
                      min={0.4}
                      max={2.4}
                      step={0.05}
                      value={s.scale}
                      change={(scale) =>
                        patch({ stickers: v.stickers.map((item) => (item.id === s.id ? { ...item, scale } : item)) })
                      }
                    />
                    <output>{s.scale.toFixed(1)}×</output>
                  </div>
                </div>
              ))}
            </>
          )}
        </section>
      )}

      {tab === 'templates' && (
        <section className="panel-section" aria-label="Motion Graphics">
          <div className="ed-chip-row">
            {MOTION_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                className={'mini' + (templateCat === cat ? ' on' : '')}
                onClick={() => setTemplateCat(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="vfx-grid-2">
            {visibleTemplates.map((m) => (
              <button
                key={m.id}
                type="button"
                className={'vfx-card vfx-motion-card' + (v.motionTemplateId === m.id ? ' on' : '')}
                aria-pressed={v.motionTemplateId === m.id}
                onClick={() => {
                  onPreview?.(null)
                  patch({ motionTemplateId: m.id })
                  toast(m.id === 'none' ? 'Cleared motion template' : `Applied ${m.name}`)
                }}
                onPointerEnter={() =>
                  onPreview?.({
                    label: m.name,
                    visuals: { motionTemplateId: m.id },
                  })
                }
                onPointerLeave={() => onPreview?.(null)}
              >
                <span className="vfx-thumb">
                  <img
                    src={snap.frameUrl}
                    alt=""
                    loading="lazy"
                    draggable={false}
                    referrerPolicy="no-referrer"
                  />
                  {m.id !== 'none' && (
                    <span
                      className={
                        'vfx-motion-badge' + (m.category === 'Title' ? ' is-center' : '')
                      }
                      aria-hidden="true"
                    >
                      <span>{m.name}</span>
                    </span>
                  )}
                </span>
                <span className="vfx-meta">
                  <strong className="vfx-label">{m.name}</strong>
                  <small className="vfx-sublabel">{m.subtitle}</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
