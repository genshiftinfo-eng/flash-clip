import { PauseCuts } from './PauseCuts'
import { SpeedRampPanel } from './SpeedRampPanel'
import { AudioProPanel } from './AudioProPanel'
import { LayerControls } from './Layer'
import { EditMotionSection } from './KeyframeSection'
import { InspectorAccordion } from './components/VisualPreviewCard'
import type { Work } from './useMedia'
import { useState } from 'react'
import {
  ArrowCounterClockwise,
  ArrowsLeftRight,
  CaretDown,
  CaretUp,
  Check,
  DownloadSimple,
  FlipHorizontal,
  FlipVertical,
  FolderOpen,
  MagnifyingGlassPlus,
  Monitor,
  PencilSimple,
  Play,
  Plus,
  Snowflake,
  SpeakerHigh,
  SpeakerSlash,
  Trash,
} from '@phosphor-icons/react'
import {
  basename,
  bytes,
  clamp,
  dimensions,
  initialFrame,
  time,
  type BlendMode,
  type ClipTransform,
  type MaskShape,
  type Project,
  type Range,
  type TrackMatteMode,
  type VisualEffects,
} from '../../../packages/shared/model'
import { getSharedSubjectSegmenter } from '../../../packages/caption-engine'
import { detectSmartFrameFocus, focusToPanCoords } from '../../../packages/media-core/smartReframe'
import { BLEND_MODES, DEFAULT_VISUAL_EFFECTS } from '../../../packages/media-core/visualEffects'
import { Clock, Icon, Select, Slider, type Controls } from './common'

const DEFAULT_TRANSFORM: ClipTransform = {
  rotation: 0,
  flipH: false,
  flipV: false,
  reverse: false,
  cropTop: 0,
  cropRight: 0,
  cropBottom: 0,
  cropLeft: 0,
}

export function SavedClips({
  c,
  preview,
}: {
  c: Controls
  preview: (r: Range) => void
}) {
  const {
    asset: { info },
    e: { range: r, clips },
    set,
    select,
  } = c
  const [editing, edit] = useState('')
  const [selected, pick] = useState('')
  const updating = clips.find(
    (clip) => clip.id === selected && (clip.start !== r.start || clip.end !== r.end),
  )

  function move(i: number, delta: number) {
    const next = [...clips]
    next.splice(i + delta, 0, ...next.splice(i, 1))
    set({ clips: next })
  }

  return (
    <div className="panel-section">
      {updating && (
        <button
          type="button"
          className="wide secondary"
          onClick={() => {
            set({ clips: clips.map((clip) => (clip === updating ? { ...clip, ...r } : clip)) })
            pick('')
          }}
        >
          <Check size={15} weight="regular" />
          Update {updating.name}
        </button>
      )}
      {!clips.length ? (
        <div className="empty-state">No clips</div>
      ) : (
        <div className="saved-list">
          <div className="row duration">
            <span>Total</span>
            <b>{time(clips.reduce((n, clip) => n + clip.end - clip.start, 0))}</b>
          </div>
          {clips.map((clip, i) => (
            <div
              key={clip.id}
              className={'clip-item' + (clip.start === r.start && clip.end === r.end ? ' current-clip' : '')}
            >
              {editing === clip.id ? (
                <input
                  aria-label="Clip name"
                  autoFocus
                  defaultValue={clip.name}
                  onBlur={(ev) => {
                    set({
                      clips: clips.map((a) =>
                        a.id === clip.id ? { ...a, name: ev.target.value.trim() || a.name } : a,
                      ),
                    })
                    edit('')
                  }}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter') ev.currentTarget.blur()
                  }}
                />
              ) : (
                <>
                  <button
                    type="button"
                    className="clip-main-btn"
                    title={clip.name}
                    onClick={() => {
                      pick(clip.id)
                      select(clip)
                    }}
                  >
                    <div className="clip-still">
                      <img
                        alt=""
                        src={
                          info.thumbs[
                            Math.min(
                              info.thumbs.length - 1,
                              Math.floor(
                                (((clip.start + clip.end) * 0.5) / info.duration) * info.thumbs.length,
                              ),
                            )
                          ]
                        }
                      />
                    </div>
                    <div className="media-item-copy">
                      <strong>{clip.name}</strong>
                      <small>
                        {time(clip.start, false)} – {time(clip.end, false)}
                      </small>
                    </div>
                  </button>
                  <div className="clip-actions row">
                    <button
                      type="button"
                      className="mini"
                      aria-label={'Preview ' + clip.name}
                      onClick={() => {
                        pick(clip.id)
                        preview(clip)
                      }}
                    >
                      <Play size={12} weight="fill" />
                      {(clip.end - clip.start).toFixed(1)}s
                    </button>
                    <div className="spacer" />
                    {i > 0 && (
                      <Icon label="Move up" onClick={() => move(i, -1)}>
                        <CaretUp size={15} weight="regular" />
                      </Icon>
                    )}
                    {i + 1 < clips.length && (
                      <Icon label="Move down" onClick={() => move(i, 1)}>
                        <CaretDown size={15} weight="regular" />
                      </Icon>
                    )}
                    <Icon label="Rename" onClick={() => edit(clip.id)}>
                      <PencilSimple size={15} weight="regular" />
                    </Icon>
                    <Icon
                      label="Remove"
                      onClick={() => set({ clips: clips.filter((x) => x.id !== clip.id) })}
                    >
                      <Trash size={15} weight="regular" />
                    </Icon>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export type EditSubTab = 'trim' | 'frame' | 'motion' | 'cutout' | 'enhance' | 'clips'

function CutoutAndMaskSection({ c }: { c: Controls }) {
  const { e, set } = c
  const v: VisualEffects = e.visuals ?? DEFAULT_VISUAL_EFFECTS
  const patch = (p: Partial<VisualEffects>) => set({ visuals: { ...v, ...p } })

  return (
    <>
      <InspectorAccordion
        title="AI Subject Cutout"
        badge={v.bgRemoval ? 'On' : undefined}
        defaultOpen
      >
        <div className="setting">
          <span>Remove Background</span>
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
      </InspectorAccordion>

      <InspectorAccordion
        title="Chroma Key (Green Screen)"
        badge={v.chromaKey.enabled ? 'On' : undefined}
        defaultOpen={v.chromaKey.enabled}
      >
        <div className="setting">
          <span>Enable Chroma Key</span>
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
      </InspectorAccordion>

      <InspectorAccordion
        title="Shape Mask & Track Matte"
        badge={v.mask.shape !== 'none' ? v.mask.shape : undefined}
        defaultOpen={v.mask.shape !== 'none'}
      >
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
      </InspectorAccordion>
    </>
  )
}

function EnhanceSection({ c }: { c: Controls }) {
  const { e, set } = c
  const v: VisualEffects = e.visuals ?? DEFAULT_VISUAL_EFFECTS
  const patch = (p: Partial<VisualEffects>) => set({ visuals: { ...v, ...p } })

  return (
    <>
      <InspectorAccordion
        title="Stabilization & De-Flicker"
        badge={v.stabilization > 0 ? `${Math.round(v.stabilization * 100)}%` : undefined}
        defaultOpen
      >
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
      </InspectorAccordion>

      <InspectorAccordion
        title="Portrait Retouch"
        badge={v.skinSmooth > 0 ? `${Math.round(v.skinSmooth * 100)}%` : undefined}
        defaultOpen
      >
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
      </InspectorAccordion>
    </>
  )
}

export function Trim({
  c,
  add,
  mark,
  preview,
  projects,
  subTab,
  onSubTab,
}: {
  c: Controls
  preview: (r: Range) => void
  add: () => void
  mark: (s: 'start' | 'end') => void
  projects: Project[]
  subTab: EditSubTab
  onSubTab: (tab: EditSubTab) => void
}) {
  const {
    asset: { info },
    e: { range: r },
    seek,
    set,
    select,
  } = c
  const change = (side: keyof Range, x: number) => {
    const t =
      side === 'start'
        ? clamp(x, 0, Math.max(0, r.end - 1 / info.fps))
        : clamp(x, Math.min(r.start + 1 / info.fps, info.duration), info.duration)
    set({ range: { ...r, [side]: t } })
    seek(t)
  }

  const handleReset = () => {
    if (subTab === 'frame') {
      set({ frame: initialFrame, transform: DEFAULT_TRANSFORM, title: '', layer: undefined })
    } else if (subTab === 'cutout') {
      const cur = c.e.visuals ?? DEFAULT_VISUAL_EFFECTS
      set({
        visuals: {
          ...cur,
          bgRemoval: false,
          captionsBehindSubject: false,
          chromaKey: DEFAULT_VISUAL_EFFECTS.chromaKey,
          mask: DEFAULT_VISUAL_EFFECTS.mask,
        },
      })
    } else if (subTab === 'enhance') {
      const cur = c.e.visuals ?? DEFAULT_VISUAL_EFFECTS
      set({
        visuals: {
          ...cur,
          stabilization: 0,
          flickerRemoval: 'off',
          skinSmooth: 0,
        },
      })
    } else {
      select({ start: 0, end: info.duration })
    }
  }

  return (
    <>
      <div className="panel-subbar">
        <span className="panel-subbar-label">
          {subTab === 'frame' ? 'Framing' : subTab === 'motion' ? 'Motion' : subTab === 'cutout' ? 'Cutout' : subTab === 'enhance' ? 'Enhance' : subTab === 'clips' ? 'Clips' : 'Range & Trim'}
        </span>
        <Icon
          label={subTab === 'frame' ? 'Reset frame' : subTab === 'cutout' ? 'Reset cutout' : subTab === 'enhance' ? 'Reset cleanup' : 'Reset trim'}
          onClick={handleReset}
        >
          <ArrowCounterClockwise size={15} weight="regular" />
        </Icon>
      </div>

      <div className="ed-subtabs" role="tablist" aria-label="Edit tools">
        {(
          [
            ['trim', 'Trim'],
            ['frame', 'Frame'],
            ['motion', 'Motion'],
            ['cutout', 'Cutout'],
            ['enhance', 'Enhance'],
            ['clips', 'Clips'],
          ] as [EditSubTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subTab === id}
            className={'ed-subtab' + (subTab === id ? ' on' : '')}
            onClick={() => onSubTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'trim' && (
        <>
          <div className="panel-section">
            <span className="section-title">Trim range</span>
            <div className="trim-io-grid">
              {(['start', 'end'] as const).map((s) => (
                <div className="trim-io-field" key={s}>
                  <label>{s === 'start' ? 'In' : 'Out'}</label>
                  <Clock
                    label={s === 'start' ? 'In time' : 'Out time'}
                    value={r[s]}
                    min={s === 'start' ? 0 : Math.min(r.start + 1 / info.fps, info.duration)}
                    max={s === 'start' ? Math.max(0, r.end - 1 / info.fps) : info.duration}
                    onChange={(v) => change(s, v)}
                    shortcutTag={s === 'start' ? 'I' : 'O'}
                    shortcutTitle={s === 'start' ? 'Set In (I)' : 'Set Out (O)'}
                    onShortcutClick={() => mark(s)}
                  />
                </div>
              ))}
            </div>
            <div className="trim-duration-row">
              <span className="trim-duration-label">Duration</span>
              <span className="trim-duration-value">{time(r.end - r.start)}</span>
            </div>
            <button type="button" className="wide secondary" onClick={add}>
              <Plus size={16} weight="bold" />
              Save clip
            </button>
          </div>

          <PauseCuts c={c} />
          <SpeedRampPanel c={c} />
        </>
      )}

      {subTab === 'frame' && <Frame projects={projects} c={c} embedded />}
      {subTab === 'motion' && <EditMotionSection c={c} />}
      {subTab === 'cutout' && <CutoutAndMaskSection c={c} />}
      {subTab === 'enhance' && <EnhanceSection c={c} />}
      {subTab === 'clips' && <SavedClips c={c} preview={preview} />}
    </>
  )
}

export function Frame({
  c,
  projects,
  embedded = false,
}: {
  c: Controls
  projects: Project[]
  embedded?: boolean
}) {
  const { e, t, set, toast } = c,
    f = e.frame
  const tr: ClipTransform = e.transform ?? DEFAULT_TRANSFORM
  const vis: VisualEffects = e.visuals ?? DEFAULT_VISUAL_EFFECTS
  const patch = (p: Partial<typeof f>) => set({ frame: { ...f, ...p } })
  const patchTransform = (p: Partial<ClipTransform>) => set({ transform: { ...tr, ...p } })
  const patchVisuals = (p: Partial<VisualEffects>) => set({ visuals: { ...vis, ...p } })

  return (
    <>
      {!embedded && (
        <div className="panel-head">
          <h2>Frame</h2>
          <Icon
            label="Reset frame"
            onClick={() => set({ frame: initialFrame, transform: DEFAULT_TRANSFORM, title: '', layer: undefined })}
          >
            <ArrowCounterClockwise size={15} weight="regular" />
          </Icon>
        </div>
      )}

      <InspectorAccordion title="Aspect Ratio & Framing" badge={f.ratio} defaultOpen>
        <div className="ratio-grid">
          {['Source', '16:9', '9:16', '1:1', '4:5', '4:3', '21:9'].map((r) => {
            const [rw, rh] = r.split(':').map(Number),
              ratio = rw / rh || c.asset.info.width / c.asset.info.height
            return (
              <button
                type="button"
                key={r}
                aria-pressed={f.ratio === r}
                className={f.ratio === r ? 'on' : ''}
                onClick={() => {
                  if (r === 'Source') {
                    patch({ ratio: 'Source', mode: 'Auto', x: 0.5, y: 0.5, zoom: 1 })
                    return
                  }
                  const targetFrame = { ...f, ratio: r }
                  const { w: outW, h: outH } = dimensions(c.asset.info, targetFrame)
                  const stageVideo = document.querySelector('.viewer video') as HTMLVideoElement | null
                  if (stageVideo && stageVideo.readyState >= 2 && (f.mode === 'Auto' || f.mode === 'Fill')) {
                    const focus = detectSmartFrameFocus(stageVideo, {
                      segmenter: getSharedSubjectSegmenter(),
                      namespace: `${c.asset.id}:smart`,
                      timeSec: stageVideo.currentTime || t,
                    })
                    const pan = focusToPanCoords(
                      focus.focusX,
                      focus.focusY,
                      c.asset.info.width,
                      c.asset.info.height,
                      outW,
                      outH,
                      f.zoom,
                    )
                    patch({ ratio: r, mode: 'Fill', x: pan.x, y: pan.y })
                    toast(focus.method === 'person' ? 'Auto-framed on person' : 'Smart-framed on subject')
                  } else {
                    patch({ ratio: r })
                  }
                }}
              >
                <i style={{ width: Math.min(20, 16 * ratio), height: Math.min(16, 20 / ratio) }} />
                {r}
              </button>
            )
          })}
        </div>

        <div>
          <label>Framing Mode</label>
          <div className="tabs">
            {(['Auto', 'Fill', 'Fit', 'Blur'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={f.mode === m}
                className={f.mode === m ? 'on' : ''}
                onClick={() => patch({ mode: m })}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="trim-fields">
          <button
            type="button"
            className="wide secondary"
            onClick={() => {
              const stageVideo = document.querySelector('.viewer video') as HTMLVideoElement | null
              const { w: outW, h: outH } = dimensions(c.asset.info, f)
              const focus = detectSmartFrameFocus(stageVideo, {
                segmenter: getSharedSubjectSegmenter(),
                namespace: `${c.asset.id}:smart`,
                timeSec: stageVideo?.currentTime ?? t,
              })
              const pan = focusToPanCoords(
                focus.focusX,
                focus.focusY,
                c.asset.info.width,
                c.asset.info.height,
                outW,
                outH,
                f.zoom,
              )
              patch({ mode: 'Fill', x: pan.x, y: pan.y })
              toast(focus.method === 'person' ? 'Centered on person' : 'Smart-centered on subject')
            }}
          >
            Smart Center
          </button>
          <button
            type="button"
            className="wide secondary"
            onClick={() => patch({ x: 0.5, y: 0.5, zoom: 1 })}
          >
            Reset Pan
          </button>
        </div>

        {(['x', 'y'] as const).map((k) => (
          <div className="setting" key={k}>
            <span>{k === 'x' ? 'Horizontal' : 'Vertical'}</span>
            <Slider
              label={k === 'x' ? 'Horizontal framing' : 'Vertical framing'}
              min={0}
              max={1}
              step={0.01}
              value={f[k]}
              change={(n) => patch({ mode: f.mode === 'Auto' ? 'Fill' : f.mode, [k]: n })}
            />
            <output>{Math.round(f[k] * 100)}%</output>
          </div>
        ))}

        <div className="setting">
          <span>
            <MagnifyingGlassPlus size={14} weight="regular" />
            Zoom
          </span>
          <Slider
            label="Frame zoom"
            min={1}
            max={4}
            step={0.01}
            value={f.zoom}
            change={(zoom) => patch({ zoom })}
          />
          <output>{f.zoom.toFixed(2)}×</output>
        </div>
      </InspectorAccordion>

      <InspectorAccordion
        title="Transform & Crop"
        badge={tr.rotation ? `${tr.rotation}°` : undefined}
        defaultOpen={false}
      >
        <div className="ed-chip-row">
          <button
            type="button"
            className={'mini' + (tr.freezeAt !== undefined ? ' on' : '')}
            onClick={() => {
              if (tr.freezeAt !== undefined) {
                patchTransform({ freezeAt: undefined })
                toast('Cleared freeze frame')
              } else {
                patchTransform({ freezeAt: Number(t.toFixed(2)), freezeDuration: 2 })
                toast(`Freeze frame set at ${t.toFixed(2)}s (2s hold)`)
              }
            }}
          >
            <Snowflake size={12} weight="regular" />
            Freeze
          </button>
          <button
            type="button"
            className={'mini' + (tr.reverse ? ' on' : '')}
            onClick={() => {
              patchTransform({ reverse: !tr.reverse })
              toast(!tr.reverse ? 'Reverse playback enabled' : 'Normal playback direction')
            }}
          >
            <ArrowsLeftRight size={12} weight="regular" />
            Reverse
          </button>
          <button
            type="button"
            className={'mini' + (tr.flipH ? ' on' : '')}
            onClick={() => patchTransform({ flipH: !tr.flipH })}
          >
            <FlipHorizontal size={12} weight="regular" />
            Flip H
          </button>
          <button
            type="button"
            className={'mini' + (tr.flipV ? ' on' : '')}
            onClick={() => patchTransform({ flipV: !tr.flipV })}
          >
            <FlipVertical size={12} weight="regular" />
            Flip V
          </button>
        </div>

        <div className="setting">
          <span>Rotation</span>
          <Slider
            label="Clip rotation"
            min={-180}
            max={180}
            step={1}
            value={tr.rotation}
            change={(rotation) => patchTransform({ rotation })}
          />
          <output>{tr.rotation}°</output>
        </div>
        <div className="setting">
          <span>Crop Vertical</span>
          <Slider
            label="Crop top/bottom"
            min={0}
            max={35}
            step={1}
            value={tr.cropTop}
            change={(v) => patchTransform({ cropTop: v, cropBottom: v })}
          />
          <output>{tr.cropTop}%</output>
        </div>
        <div className="setting">
          <span>Crop Horizontal</span>
          <Slider
            label="Crop left/right"
            min={0}
            max={35}
            step={1}
            value={tr.cropLeft}
            change={(v) => patchTransform({ cropLeft: v, cropRight: v })}
          />
          <output>{tr.cropLeft}%</output>
        </div>
      </InspectorAccordion>

      <InspectorAccordion
        title="Compositing & Blend"
        badge={vis.blendMode !== 'normal' || vis.opacity < 1 ? `${Math.round(vis.opacity * 100)}%` : undefined}
        defaultOpen={false}
      >
        <div>
          <label>Blend Mode</label>
          <Select
            label="Blend Mode"
            value={vis.blendMode}
            options={Object.fromEntries(BLEND_MODES.map((b) => [b.id, b.label]))}
            change={(val) => patchVisuals({ blendMode: val as BlendMode })}
          />
        </div>
        <div className="setting">
          <span>Opacity</span>
          <Slider
            label="Clip opacity"
            min={0.05}
            max={1}
            step={0.01}
            value={vis.opacity}
            change={(opacity) => patchVisuals({ opacity })}
          />
          <output>{Math.round(vis.opacity * 100)}%</output>
        </div>
      </InspectorAccordion>

      <InspectorAccordion title="Opening Title & PiP Layer" defaultOpen={Boolean(e.title || e.layer)}>
        <div className="panel-section">
          <span className="section-title">Opening title</span>
          <input
            placeholder="Add title"
            dir="auto"
            aria-label="Opening title"
            value={e.title}
            onChange={(ev) => set({ title: ev.target.value })}
          />
          {e.title && (
            <div>
              <label>Seconds</label>
              <input
                type="number"
                min={0}
                aria-label="Title duration in seconds"
                value={e.titleUntil}
                onChange={(ev) => set({ titleUntil: Math.max(0, +ev.target.value) })}
              />
            </div>
          )}
        </div>
        <LayerControls c={c} projects={projects} />
      </InspectorAccordion>
    </>
  )
}

export function Media({
  c,
  projects,
  open,
  pick,
  erase,
}: {
  c: Controls
  projects: Project[]
  open: (id: string) => void
  pick: () => void
  erase: (id: string) => void
}) {
  return (
    <>
      <div className="panel-section">
        <button type="button" className="dropzone local-dropzone" onClick={pick}>
          <FolderOpen size={20} weight="bold" />
          <strong>Drop a video file or click to open</strong>
          <small>100% local — your video never leaves your device.</small>
        </button>
        {typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function' && (
          <button type="button" className="wide secondary" onClick={() => c.modal('record')}>
            <Monitor size={15} weight="bold" />
            Record screen
          </button>
        )}
      </div>

      <div className="panel-section">
        <span className="section-title">Projects</span>
        <button
          type="button"
          className={'media-item' + (c.asset.id === 'sample' ? ' active' : '')}
          onClick={() => open('sample')}
        >
          <img src="/lunar.jpg" alt="" />
          <div className="media-item-copy">
            <strong>Lunar Orbit</strong>
            <small>00:30</small>
          </div>
          {c.asset.id === 'sample' && <Check size={15} weight="regular" />}
        </button>
        {projects
          .filter((p) => p.asset.id !== 'sample')
          .map((p) => (
            <div className="row" key={p.asset.id}>
              <button
                type="button"
                className={'media-item' + (c.asset.id === p.asset.id ? ' active' : '')}
                onClick={() => open(p.asset.id)}
              >
                <img src={p.asset.info.thumbs[0]} alt="" />
                <div className="media-item-copy">
                  <strong>{basename(p.asset.name)}</strong>
                  <small>
                    {time(p.asset.info.duration, false)} · {bytes(p.asset.bytes)}
                  </small>
                </div>
                {c.asset.id === p.asset.id && <Check size={15} weight="regular" />}
              </button>
              <Icon label="Delete project" onClick={() => erase(p.asset.id)}>
                <Trash size={15} weight="regular" />
              </Icon>
            </div>
          ))}
      </div>
    </>
  )
}

export function AudioPanel({
  c,
  extract,
  file,
  work,
}: {
  c: Controls
  extract: () => void
  file: () => Promise<Blob>
  work: Work
}) {
  return (
    <>
      <div className="panel-head">
        <h2>Audio</h2>
      </div>
      {c.asset.info.audio ? (
        <>
          <AudioProPanel c={c} file={file} work={work} />
          <div className="panel-section">
            <button type="button" className="wide secondary" onClick={() => c.set({ muted: !c.e.muted })}>
              {c.e.muted ? (
                <SpeakerHigh size={15} weight="regular" />
              ) : (
                <SpeakerSlash size={15} weight="regular" />
              )}
              {c.e.muted ? 'Unmute audio' : 'Mute audio'}
            </button>
            <button type="button" className="wide secondary" onClick={extract}>
              <DownloadSimple size={15} weight="regular" />
              Extract audio
            </button>
          </div>
        </>
      ) : (
        <div className="empty-state">No audio track</div>
      )}
    </>
  )
}
