'use client'
import { useState } from 'react'
import {
  Diamond,
  Eye,
  EyeSlash,
  LockSimple,
  LockSimpleOpen,
  Plus,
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
import { DEFAULT_VISUAL_EFFECTS } from '../../../packages/media-core/visualEffects'
import type { Keyframe, KeyframeEasing, TimelineTrack, VisualEffects } from '../../../packages/shared/model'
import { InspectorAccordion } from './components/VisualPreviewCard'
import { Icon, Select, Slider, type Controls } from './common'

export function EditMotionSection({ c }: { c: Controls }) {
  const { e, t, set, seek, toast, asset } = c
  const [detecting, setDetecting] = useState(false)
  const [sensitivity, setSensitivity] = useState(0.5)

  const tracks: TimelineTrack[] = e.tracks?.length ? e.tracks : DEFAULT_TIMELINE_TRACKS
  const keyframes: Keyframe[] = e.keyframes ?? []
  const vis: VisualEffects = e.visuals ?? DEFAULT_VISUAL_EFFECTS
  const [selectedKfId, setSelectedKfId] = useState<string>('')
  const activeKf = keyframes.find((k) => k.id === selectedKfId) ?? keyframes[keyframes.length - 1]

  const patchVisuals = (p: Partial<VisualEffects>) => {
    set({ visuals: { ...vis, ...p } })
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

  const addTrackKey = () => {
    const nextPts = [
      ...vis.motionTrack.points.filter((pt) => Math.abs(pt.t - t) > 0.1),
      { t: Number(t.toFixed(2)), x: vis.motionTrack.x, y: vis.motionTrack.y },
    ].sort((a, b) => a.t - b.t)
    patchVisuals({ motionTrack: { ...vis.motionTrack, enabled: true, points: nextPts } })
    toast(`Pinned track point at ${t.toFixed(1)}s`)
  }

  // Render smooth Bezier curve SVG preview for the selected keyframe
  const bezierPoints = Array.from({ length: 21 }, (_, i) => {
    const u = i / 20
    const y = easeProgress(u, activeKf?.easing ?? 'ease-in-out', activeKf?.bezier)
    return `${(u * 180 + 10).toFixed(1)},${(70 - y * 58).toFixed(1)}`
  }).join(' ')

  return (
    <>
      <InspectorAccordion
        title="Keyframes & Bezier Graph"
        badge={keyframes.length ? `${keyframes.length} pts` : undefined}
        defaultOpen
      >
        <div className="row">
          <span className="section-title">Playhead @ {t.toFixed(2)}s</span>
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
      </InspectorAccordion>

      <InspectorAccordion
        title="Point Motion Tracker"
        badge={vis.motionTrack.enabled ? `${vis.motionTrack.points.length} pts` : undefined}
        defaultOpen={vis.motionTrack.enabled}
      >
        <div className="setting">
          <span>Enable Point Tracker</span>
          <button
            type="button"
            role="switch"
            aria-checked={vis.motionTrack.enabled}
            className={'switch ' + (vis.motionTrack.enabled ? 'enabled' : '')}
            onClick={() => patchVisuals({ motionTrack: { ...vis.motionTrack, enabled: !vis.motionTrack.enabled } })}
          >
            <i />
          </button>
        </div>
        {vis.motionTrack.enabled && (
          <>
            <div>
              <label>Pinned Callout Label</label>
              <input
                value={vis.motionTrack.label}
                onChange={(ev) => patchVisuals({ motionTrack: { ...vis.motionTrack, label: ev.target.value } })}
              />
            </div>
            <div className="setting">
              <span>Target X</span>
              <Slider
                label="Tracker X"
                min={0.05}
                max={0.95}
                step={0.01}
                value={vis.motionTrack.x}
                change={(x) => patchVisuals({ motionTrack: { ...vis.motionTrack, x } })}
              />
              <output>{Math.round(vis.motionTrack.x * 100)}%</output>
            </div>
            <div className="setting">
              <span>Target Y</span>
              <Slider
                label="Tracker Y"
                min={0.05}
                max={0.95}
                step={0.01}
                value={vis.motionTrack.y}
                change={(y) => patchVisuals({ motionTrack: { ...vis.motionTrack, y } })}
              />
              <output>{Math.round(vis.motionTrack.y * 100)}%</output>
            </div>
            <button type="button" className="wide secondary" onClick={addTrackKey}>
              <Plus size={14} weight="regular" />
              Pin Track Point at {t.toFixed(1)}s ({vis.motionTrack.points.length} pts)
            </button>
          </>
        )}
      </InspectorAccordion>

      <InspectorAccordion title="Scene Detection & Compound" defaultOpen={false}>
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
      </InspectorAccordion>

      <InspectorAccordion title="Multi-Track Layers" badge={`${tracks.length}`} defaultOpen={false}>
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
      </InspectorAccordion>
    </>
  )
}
