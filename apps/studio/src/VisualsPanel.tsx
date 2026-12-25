'use client'
import { useState } from 'react'
import {
  ArrowCounterClockwise,
  Plus,
  Trash,
} from '@phosphor-icons/react'
import {
  BLEND_MODES,
  DEFAULT_VISUAL_EFFECTS,
  FILTERS_41,
  MOTION_TEMPLATES_30,
  OVERLAYS_24,
  SVG_STICKERS_60,
  TRANSITIONS_40,
} from '../../../packages/media-core/visualEffects'
import type { BlendMode, MaskShape, TrackMatteMode, VisualEffects } from '../../../packages/shared/model'
import { Icon, Select, Slider, type Controls } from './common'

type VisualTab = 'fx' | 'mask' | 'transitions' | 'stickers' | 'templates'

export function VisualsPanel({ c }: { c: Controls }) {
  const { e, t, set, toast, asset } = c
  const [tab, setTab] = useState<VisualTab>('fx')
  const [filterCat, setFilterCat] = useState<string>('All')
  const [transCat, setTransCat] = useState<string>('All')
  const [stickerCat, setStickerCat] = useState<string>('Arrows')
  const [templateCat, setTemplateCat] = useState<string>('Lower Third')

  const v: VisualEffects = e.visuals ?? DEFAULT_VISUAL_EFFECTS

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

  const addTrackKey = () => {
    const nextPts = [
      ...v.motionTrack.points.filter((pt) => Math.abs(pt.t - t) > 0.1),
      { t: Number(t.toFixed(2)), x: v.motionTrack.x, y: v.motionTrack.y },
    ].sort((a, b) => a.t - b.t)
    patch({ motionTrack: { ...v.motionTrack, enabled: true, points: nextPts } })
    toast(`Pinned track point at ${t.toFixed(1)}s`)
  }

  const visibleFilters = filterCat === 'All' ? FILTERS_41 : FILTERS_41.filter((f) => f.category === filterCat)
  const visibleTransitions =
    transCat === 'All' ? TRANSITIONS_40 : TRANSITIONS_40.filter((tr) => tr.id === 'none' || tr.category === transCat)
  const visibleStickers = SVG_STICKERS_60.filter((s) => s.category === stickerCat)
  const visibleTemplates = MOTION_TEMPLATES_30.filter((m) => m.id === 'none' || m.category === templateCat)

  return (
    <>
      <div className="panel-head">
        <h2>Visuals &amp; FX</h2>
        <Icon
          label="Reset visuals"
          onClick={() => {
            set({ visuals: DEFAULT_VISUAL_EFFECTS })
            toast('Reset visuals & effects')
          }}
        >
          <ArrowCounterClockwise size={15} weight="regular" />
        </Icon>
      </div>

      <div className="ed-subtabs" role="tablist" aria-label="Visual tools">
        {(
          [
            ['fx', 'FX'],
            ['mask', 'Masks'],
            ['transitions', 'Trans.'],
            ['stickers', 'SVGs'],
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
        <>
          <section className="panel-section">
            <span className="section-title">Cutout &amp; Chroma Key</span>
            <div className="setting">
              <span>AI Subject Cutout</span>
              <button
                type="button"
                role="switch"
                aria-checked={v.bgRemoval}
                className={'switch ' + (v.bgRemoval ? 'enabled' : '')}
                onClick={() => patch({ bgRemoval: !v.bgRemoval })}
              >
                <i />
              </button>
            </div>
            {v.bgRemoval && (
              <>
                <div className="setting">
                  <span>Captions Behind Subject</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={v.captionsBehindSubject}
                    className={'switch ' + (v.captionsBehindSubject ? 'enabled' : '')}
                    onClick={() => patch({ captionsBehindSubject: !v.captionsBehindSubject })}
                  >
                    <i />
                  </button>
                </div>
                <div className="setting">
                  <span>Edge Sensitivity</span>
                  <Slider
                    label="Cutout sensitivity"
                    min={0.1}
                    max={0.9}
                    step={0.01}
                    value={v.bgThreshold}
                    change={(bgThreshold) => patch({ bgThreshold })}
                  />
                  <output>{Math.round(v.bgThreshold * 100)}%</output>
                </div>
              </>
            )}

            <div className="setting">
              <span>Chroma Key (Green Screen)</span>
              <button
                type="button"
                role="switch"
                aria-checked={v.chromaKey.enabled}
                className={'switch ' + (v.chromaKey.enabled ? 'enabled' : '')}
                onClick={() => patch({ chromaKey: { ...v.chromaKey, enabled: !v.chromaKey.enabled } })}
              >
                <i />
              </button>
            </div>
            {v.chromaKey.enabled && (
              <>
                <div className="setting">
                  <span>Key Color</span>
                  <input
                    type="color"
                    aria-label="Chroma key color"
                    value={v.chromaKey.color}
                    onChange={(ev) => patch({ chromaKey: { ...v.chromaKey, color: ev.target.value } })}
                  />
                </div>
                <div className="setting">
                  <span>Tolerance</span>
                  <Slider
                    label="Chroma similarity"
                    min={0.05}
                    max={0.85}
                    step={0.01}
                    value={v.chromaKey.similarity}
                    change={(similarity) => patch({ chromaKey: { ...v.chromaKey, similarity } })}
                  />
                  <output>{Math.round(v.chromaKey.similarity * 100)}%</output>
                </div>
                <div className="setting">
                  <span>Spill Suppress</span>
                  <Slider
                    label="Spill suppression"
                    min={0}
                    max={1}
                    step={0.01}
                    value={v.chromaKey.spill}
                    change={(spill) => patch({ chromaKey: { ...v.chromaKey, spill } })}
                  />
                  <output>{Math.round(v.chromaKey.spill * 100)}%</output>
                </div>
              </>
            )}
          </section>

          <section className="panel-section">
            <span className="section-title">Blend Mode, Stabilization &amp; Retouch</span>
            <div>
              <label>Blend Mode</label>
              <Select
                label="Blend Mode"
                value={v.blendMode}
                options={Object.fromEntries(BLEND_MODES.map((b) => [b.id, b.label]))}
                change={(val) => patch({ blendMode: val as BlendMode })}
              />
            </div>
            <div className="setting">
              <span>Opacity</span>
              <Slider
                label="Clip opacity"
                min={0.05}
                max={1}
                step={0.01}
                value={v.opacity}
                change={(opacity) => patch({ opacity })}
              />
              <output>{Math.round(v.opacity * 100)}%</output>
            </div>
            <div className="setting">
              <span>Stabilization</span>
              <Slider
                label="Video stabilization"
                min={0}
                max={1}
                step={0.02}
                value={v.stabilization}
                change={(stabilization) => patch({ stabilization })}
              />
              <output>{Math.round(v.stabilization * 100)}%</output>
            </div>
            <div>
              <label>Flicker Removal</label>
              <Select
                label="Flicker Removal"
                value={v.flickerRemoval}
                options={{ off: 'Off', auto: 'Auto De-Flicker', '50hz': '50 Hz (PAL)', '60hz': '60 Hz (NTSC)' }}
                change={(val) => patch({ flickerRemoval: val as VisualEffects['flickerRemoval'] })}
              />
            </div>
            <div className="setting">
              <span>Subtle Skin Smooth</span>
              <Slider
                label="Subtle skin smooth"
                min={0}
                max={1}
                step={0.02}
                value={v.skinSmooth}
                change={(skinSmooth) => patch({ skinSmooth })}
              />
              <output>{Math.round(v.skinSmooth * 100)}%</output>
            </div>
          </section>

          <section className="panel-section">
            <span className="section-title">Overlays</span>
            <Select
              label="Visual overlay"
              value={v.overlayId}
              options={Object.fromEntries(OVERLAYS_24.map((o) => [o.id, `${o.name} (${o.kind})`]))}
              change={(overlayId) => patch({ overlayId })}
            />
            {v.overlayId !== 'none' && (
              <div className="setting">
                <span>Overlay Opacity</span>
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
            )}
          </section>

          <section className="panel-section">
            <span className="section-title">Filters</span>
            <div className="ed-chip-row">
              {['All', 'Film', 'Retro', 'Light', 'Lens', 'Glitch', 'Stylize'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={'mini' + (filterCat === cat ? ' on' : '')}
                  onClick={() => setFilterCat(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="preset-grid-2">
              {visibleFilters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={'preset-btn' + (v.filterId === f.id ? ' on' : '')}
                  onClick={() => patch({ filterId: f.id })}
                >
                  <strong>{f.name}</strong>
                </button>
              ))}
            </div>
            {v.filterId !== 'none' && (
              <div className="setting">
                <span>Filter Strength</span>
                <Slider
                  label="Filter strength"
                  min={0}
                  max={1}
                  step={0.02}
                  value={v.filterStrength}
                  change={(filterStrength) => patch({ filterStrength })}
                />
                <output>{Math.round(v.filterStrength * 100)}%</output>
              </div>
            )}
          </section>
        </>
      )}

      {tab === 'mask' && (
        <>
          <section className="panel-section">
            <span className="section-title">Shape / Text Mask &amp; Track Matte</span>
            <div className="preset-grid-2">
              {(
                [
                  ['none', 'None'],
                  ['circle', 'Circle'],
                  ['rect', 'Rectangle'],
                  ['rounded', 'Rounded'],
                  ['split', 'Split Wipe'],
                  ['star', 'Star'],
                  ['text', 'Text Mask'],
                ] as [MaskShape, string][]
              ).map(([shape, label]) => (
                <button
                  key={shape}
                  type="button"
                  className={'preset-btn' + (v.mask.shape === shape ? ' on' : '')}
                  onClick={() => patch({ mask: { ...v.mask, shape } })}
                >
                  <strong>{label}</strong>
                </button>
              ))}
            </div>

            {v.mask.shape === 'text' && (
              <div>
                <label>Mask Text</label>
                <input
                  value={v.mask.text}
                  placeholder="QLIPIX"
                  onChange={(ev) => patch({ mask: { ...v.mask, text: ev.target.value } })}
                />
              </div>
            )}

            {v.mask.shape !== 'none' && (
              <>
                <div className="setting">
                  <span>Scale</span>
                  <Slider
                    label="Mask scale"
                    min={0.15}
                    max={1}
                    step={0.01}
                    value={v.mask.scale}
                    change={(scale) => patch({ mask: { ...v.mask, scale } })}
                  />
                  <output>{Math.round(v.mask.scale * 100)}%</output>
                </div>
                <div className="setting">
                  <span>Center X</span>
                  <Slider
                    label="Mask X"
                    min={0}
                    max={1}
                    step={0.01}
                    value={v.mask.x}
                    change={(x) => patch({ mask: { ...v.mask, x } })}
                  />
                  <output>{Math.round(v.mask.x * 100)}%</output>
                </div>
                <div className="setting">
                  <span>Center Y</span>
                  <Slider
                    label="Mask Y"
                    min={0}
                    max={1}
                    step={0.01}
                    value={v.mask.y}
                    change={(y) => patch({ mask: { ...v.mask, y } })}
                  />
                  <output>{Math.round(v.mask.y * 100)}%</output>
                </div>
                <div className="setting">
                  <span>Invert Mask</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={v.mask.invert}
                    className={'switch ' + (v.mask.invert ? 'enabled' : '')}
                    onClick={() => patch({ mask: { ...v.mask, invert: !v.mask.invert } })}
                  >
                    <i />
                  </button>
                </div>
              </>
            )}

            <div>
              <label>Track Matte Mode</label>
              <Select
                label="Track Matte"
                value={v.mask.trackMatte}
                options={{
                  none: 'None',
                  alpha: 'Alpha Matte',
                  'alpha-inverted': 'Alpha Inverted',
                  luma: 'Luma Matte',
                  'luma-inverted': 'Luma Inverted',
                }}
                change={(val) => patch({ mask: { ...v.mask, trackMatte: val as TrackMatteMode } })}
              />
            </div>
          </section>

          <section className="panel-section">
            <span className="section-title">Motion Tracking</span>
            <div className="setting">
              <span>Enable Point Tracker</span>
              <button
                type="button"
                role="switch"
                aria-checked={v.motionTrack.enabled}
                className={'switch ' + (v.motionTrack.enabled ? 'enabled' : '')}
                onClick={() => patch({ motionTrack: { ...v.motionTrack, enabled: !v.motionTrack.enabled } })}
              >
                <i />
              </button>
            </div>
            {v.motionTrack.enabled && (
              <>
                <div>
                  <label>Pinned Callout Label</label>
                  <input
                    value={v.motionTrack.label}
                    onChange={(ev) => patch({ motionTrack: { ...v.motionTrack, label: ev.target.value } })}
                  />
                </div>
                <div className="setting">
                  <span>Target X</span>
                  <Slider
                    label="Tracker X"
                    min={0.05}
                    max={0.95}
                    step={0.01}
                    value={v.motionTrack.x}
                    change={(x) => patch({ motionTrack: { ...v.motionTrack, x } })}
                  />
                  <output>{Math.round(v.motionTrack.x * 100)}%</output>
                </div>
                <div className="setting">
                  <span>Target Y</span>
                  <Slider
                    label="Tracker Y"
                    min={0.05}
                    max={0.95}
                    step={0.01}
                    value={v.motionTrack.y}
                    change={(y) => patch({ motionTrack: { ...v.motionTrack, y } })}
                  />
                  <output>{Math.round(v.motionTrack.y * 100)}%</output>
                </div>
                <button type="button" className="wide secondary" onClick={addTrackKey}>
                  <Plus size={14} weight="regular" />
                  Pin Track Point at {t.toFixed(1)}s ({v.motionTrack.points.length} pts)
                </button>
              </>
            )}
          </section>
        </>
      )}

      {tab === 'transitions' && (
        <section className="panel-section">
          <span className="section-title">Transitions</span>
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
            {['All', 'Dissolve', 'Motion', 'Zoom', 'Wipe', 'Light', 'Glitch'].map((cat) => (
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
          <div className="preset-grid-2">
            {visibleTransitions.map((tr) => (
              <button
                key={tr.id}
                type="button"
                className={'preset-btn' + (v.transitionIn === tr.id ? ' on' : '')}
                onClick={() => {
                  patch({ transitionIn: tr.id })
                  toast(`In transition: ${tr.name}`)
                }}
              >
                <strong>{tr.name}</strong>
              </button>
            ))}
          </div>
        </section>
      )}

      {tab === 'stickers' && (
        <section className="panel-section">
          <span className="section-title">Stickers</span>
          <div className="ed-chip-row">
            {['Arrows', 'Badges', 'Reactions', 'Callouts', 'Shapes', 'Creator'].map((cat) => (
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
        <section className="panel-section">
          <span className="section-title">Motion Templates</span>
          <div className="ed-chip-row">
            {['Lower Third', 'Title', 'Social', 'Editorial', 'Tech'].map((cat) => (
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
          <div className="saved-list">
            {visibleTemplates.map((m) => (
              <button
                key={m.id}
                type="button"
                className={'media-item' + (v.motionTemplateId === m.id ? ' active' : '')}
                onClick={() => {
                  patch({ motionTemplateId: m.id })
                  toast(m.id === 'none' ? 'Cleared motion template' : `Applied ${m.name}`)
                }}
              >
                <div className="media-item-copy">
                  <strong>{m.name}</strong>
                  <small>{m.subtitle}</small>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
