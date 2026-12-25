'use client'
import { useState } from 'react'
import {
  ArrowsLeftRight,
  Diamond,
  Eye,
  EyeSlash,
  FlipHorizontal,
  FlipVertical,
  LockSimple,
  LockSimpleOpen,
  Plus,
  Scissors,
  Snowflake,
  Stack,
  Trash,
} from '@phosphor-icons/react'
import {
  DEFAULT_TIMELINE_TRACKS,
  addNextTrack,
  createCompoundClip,
  detectSceneCuts,
  easeProgress,
} from '../../../packages/media-core/sceneTools'
import type { ClipTransform, Keyframe, KeyframeEasing, TimelineTrack } from '../../../packages/shared/model'
import { Icon, Select, Slider, type Controls } from './common'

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

export function EditMotionSection({ c }: { c: Controls }) {
  const { e, t, set, seek, toast, asset } = c
  const [detecting, setDetecting] = useState(false)
  const [sensitivity, setSensitivity] = useState(0.5)

  const tracks: TimelineTrack[] = e.tracks?.length ? e.tracks : DEFAULT_TIMELINE_TRACKS
  const keyframes: Keyframe[] = e.keyframes ?? []
  const tr: ClipTransform = e.transform ?? DEFAULT_TRANSFORM
  const [selectedKfId, setSelectedKfId] = useState<string>('')
  const activeKf = keyframes.find((k) => k.id === selectedKfId) ?? keyframes[keyframes.length - 1]

  const patchTransform = (p: Partial<ClipTransform>) => {
    set({ transform: { ...tr, ...p } })
  }

  const runSceneDetect = async () => {
    setDetecting(true)
    try {
      const cuts = await detectSceneCuts(asset.info, sensitivity)
      if (!cuts.length) {
        toast('No scene cuts detected.')
      } else {
        set({ clips: cuts })
        toast(`Detected ${cuts.length} scenes (added to Clips)`)
      }
    } finally {
      setDetecting(false)
    }
  }

  const addKeyframeAtPlayhead = () => {
    const existing = keyframes.find((k) => Math.abs(k.t - t) < 0.08)
    if (existing) {
      setSelectedKfId(existing.id)
      toast(`Selected keyframe at ${existing.t.toFixed(2)}s`)
      return
    }
    const id = 'kf-' + Math.random().toString(36).slice(2, 7)
    const nextItem: Keyframe = {
      id,
      t: Number(t.toFixed(2)),
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      opacity: 1,
      easing: 'ease-in-out',
      bezier: [0.22, 1, 0.36, 1],
    }
    const next: Keyframe[] = [...keyframes, nextItem].sort((a, b) => a.t - b.t)
    set({ keyframes: next })
    setSelectedKfId(id)
    toast(`Added keyframe at ${t.toFixed(2)}s`)
  }

  const updateKf = (id: string, patch: Partial<Keyframe>) => {
    set({ keyframes: keyframes.map((k) => (k.id === id ? { ...k, ...patch } : k)) })
  }

  const removeKf = (id: string) => {
    set({ keyframes: keyframes.filter((k) => k.id !== id) })
  }

  const mergeCompound = () => {
    const compound = createCompoundClip(e.clips, `Compound (${e.clips.length})`)
    if (!compound) {
      toast('Save at least 2 clips to create a Compound Clip.')
      return
    }
    set({ clips: [...e.clips, compound] })
    toast(`Created ${compound.name}`)
  }

  const addTrackKind = (kind: TimelineTrack['kind']) => {
    const next = addNextTrack(tracks, kind)
    if (next.length === tracks.length) {
      toast('Maximum track limit reached (V1–V16 / A1–A16).')
      return
    }
    set({ tracks: next })
    toast(`Added ${next[next.length - 1].label} track`)
  }

  const toggleTrackProp = (id: string, key: 'muted' | 'locked' | 'hidden') => {
    set({
      tracks: tracks.map((row) => (row.id === id ? { ...row, [key]: !row[key] } : row)),
    })
  }

  // Render smooth Bezier curve SVG preview for the selected keyframe
  const bezierPoints = Array.from({ length: 21 }, (_, i) => {
    const u = i / 20
    const y = easeProgress(u, activeKf?.easing ?? 'ease-in-out', activeKf?.bezier)
    return `${(u * 180 + 10).toFixed(1)},${(70 - y * 58).toFixed(1)}`
  }).join(' ')

  return (
    <>
      <section className="panel-section">
        <div className="row">
          <span className="section-title">Auto Scene-Cut Detection</span>
          <Scissors size={14} weight="regular" />
        </div>
        <div className="setting">
          <span>Sensitivity</span>
          <Slider
            label="Scene cut sensitivity"
            min={0.1}
            max={0.95}
            step={0.05}
            value={sensitivity}
            change={setSensitivity}
          />
          <output>{Math.round(sensitivity * 100)}%</output>
        </div>
        <div className="trim-fields">
          <button
            type="button"
            className="secondary wide"
            disabled={detecting}
            onClick={() => void runSceneDetect()}
          >
            {detecting ? 'Scanning...' : 'Detect Scenes'}
          </button>
          <button type="button" className="secondary wide" onClick={mergeCompound}>
            <Stack size={13} weight="regular" />
            Compound
          </button>
        </div>
      </section>

      <section className="panel-section">
        <div className="row">
          <span className="section-title">Keyframes &amp; Bezier Graph</span>
          <button type="button" className="mini on" onClick={addKeyframeAtPlayhead}>
            <Diamond size={12} weight="fill" />
            + Keyframe
          </button>
        </div>

        {keyframes.length > 0 && (
          <>
            <div className="ed-chip-row">
              {keyframes.map((k, idx) => (
                <button
                  key={k.id}
                  type="button"
                  className={'mini' + (activeKf?.id === k.id ? ' on' : '')}
                  onClick={() => {
                    setSelectedKfId(k.id)
                    seek(k.t)
                  }}
                >
                  K{idx + 1} · {k.t.toFixed(1)}s
                </button>
              ))}
            </div>

            {activeKf && (
              <div className="ed-mini-card">
                <div className="row">
                  <strong>Keyframe @ {activeKf.t.toFixed(2)}s</strong>
                  <Icon label="Delete keyframe" onClick={() => removeKf(activeKf.id)}>
                    <Trash size={13} weight="regular" />
                  </Icon>
                </div>
                <svg viewBox="0 0 200 80" className="ed-curve-svg" aria-label="Bezier easing curve">
                  <line x1="10" y1="70" x2="190" y2="12" stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
                  <polyline fill="none" stroke="#8DB5FD" strokeWidth="2.2" points={bezierPoints} />
                </svg>
                <div>
                  <label>Easing Curve</label>
                  <Select
                    label="Keyframe easing"
                    value={activeKf.easing}
                    options={{
                      linear: 'Linear',
                      'ease-in': 'Ease In',
                      'ease-out': 'Ease Out',
                      'ease-in-out': 'Ease In-Out',
                      bezier: 'Apple Cubic Bezier',
                    }}
                    change={(val) => updateKf(activeKf.id, { easing: val as KeyframeEasing })}
                  />
                </div>
                <div className="setting">
                  <span>Scale</span>
                  <Slider
                    label="Keyframe scale"
                    min={0.5}
                    max={2.2}
                    step={0.02}
                    value={activeKf.scale}
                    change={(scale) => updateKf(activeKf.id, { scale })}
                  />
                  <output>{activeKf.scale.toFixed(2)}×</output>
                </div>
                <div className="setting">
                  <span>Pan X / Y</span>
                  <Slider
                    label="Keyframe X"
                    min={-0.5}
                    max={0.5}
                    step={0.01}
                    value={activeKf.x}
                    change={(x) => updateKf(activeKf.id, { x })}
                  />
                  <Slider
                    label="Keyframe Y"
                    min={-0.5}
                    max={0.5}
                    step={0.01}
                    value={activeKf.y}
                    change={(y) => updateKf(activeKf.id, { y })}
                  />
                </div>
                <div className="setting">
                  <span>Rotate</span>
                  <Slider
                    label="Keyframe rotation"
                    min={-180}
                    max={180}
                    step={1}
                    value={activeKf.rotation}
                    change={(rotation) => updateKf(activeKf.id, { rotation })}
                  />
                  <output>{activeKf.rotation}°</output>
                </div>
                <div className="setting">
                  <span>Opacity</span>
                  <Slider
                    label="Keyframe opacity"
                    min={0}
                    max={1}
                    step={0.02}
                    value={activeKf.opacity}
                    change={(opacity) => updateKf(activeKf.id, { opacity })}
                  />
                  <output>{Math.round(activeKf.opacity * 100)}%</output>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="panel-section">
        <span className="section-title">Freeze Frame, Reverse, Rotate &amp; Crop</span>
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
          <span>Rotate</span>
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
          <span>Crop V</span>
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
          <span>Crop H</span>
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
      </section>

      <section className="panel-section">
        <div className="row">
          <span className="section-title">Multi-Track (V1–V16 / A1–A16)</span>
        </div>
        <div className="ed-chip-row">
          <button type="button" className="mini" onClick={() => addTrackKind('video')}>
            <Plus size={11} /> V Track
          </button>
          <button type="button" className="mini" onClick={() => addTrackKind('audio')}>
            <Plus size={11} /> A Track
          </button>
          <button type="button" className="mini" onClick={() => addTrackKind('adjustment')}>
            <Plus size={11} /> Adj. Layer
          </button>
        </div>
        <div className="saved-list">
          {tracks.map((row) => (
            <div key={row.id} className="ed-sfx-row">
              <strong style={{ minWidth: 38 }}>{row.label}</strong>
              <small style={{ flex: 1, color: 'var(--ed-ink-muted)', textTransform: 'capitalize' }}>{row.kind}</small>
              <Icon label="Toggle visibility" onClick={() => toggleTrackProp(row.id, 'hidden')}>
                {row.hidden ? <EyeSlash size={13} weight="regular" /> : <Eye size={13} weight="regular" />}
              </Icon>
              <Icon label="Toggle lock" onClick={() => toggleTrackProp(row.id, 'locked')}>
                {row.locked ? <LockSimple size={13} weight="duotone" /> : <LockSimpleOpen size={13} weight="regular" />}
              </Icon>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
