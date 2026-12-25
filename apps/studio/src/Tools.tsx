import { PauseCuts } from './PauseCuts'
import { SpeedRampPanel } from './SpeedRampPanel'
import { AudioProPanel } from './AudioProPanel'
import { LayerControls } from './Layer'
import { EditMotionSection } from './KeyframeSection'
import type { Work } from './useMedia'
import { useState } from 'react'
import {
  ArrowCounterClockwise,
  CaretDown,
  CaretUp,
  Check,
  DownloadSimple,
  FolderOpen,
  Link as LinkIcon,
  MagnifyingGlassPlus,
  PencilSimple,
  Play,
  Plus,
  SpeakerHigh,
  SpeakerSlash,
  Trash,
} from '@phosphor-icons/react'
import { basename, bytes, clamp, initialFrame, time, type Project, type Range } from '../../../packages/shared/model'
import { Clock, Icon, Select, Slider, type Controls } from './common'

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

export type EditSubTab = 'trim' | 'frame' | 'clips' | 'motion'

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
  return (
    <>
      <div className="panel-head">
        <h2>Edit</h2>
        <Icon
          label={subTab === 'frame' ? 'Reset frame' : 'Reset trim'}
          onClick={() => {
            if (subTab === 'frame') {
              set({ frame: initialFrame, title: '', layer: undefined })
            } else {
              select({ start: 0, end: info.duration })
            }
          }}
        >
          <ArrowCounterClockwise size={15} weight="regular" />
        </Icon>
      </div>

      <div className="ed-subtabs" role="tablist" aria-label="Edit tools">
        {(
          [
            ['trim', 'Trim'],
            ['frame', 'Frame'],
            ['clips', 'Clips'],
            ['motion', 'Motion'],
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
            {(['start', 'end'] as const).map((s) => (
              <div className="scrub-time-row" key={s}>
                <span className="scrub-time-label">{s === 'start' ? 'In' : 'Out'}</span>
                <div className="scrub-time-right">
                  <Clock
                    label={s + ' time'}
                    value={r[s]}
                    min={s === 'start' ? 0 : Math.min(r.start + 1 / info.fps, info.duration)}
                    max={s === 'start' ? Math.max(0, r.end - 1 / info.fps) : info.duration}
                    onChange={(v) => change(s, v)}
                  />
                  <button
                    type="button"
                    className="scrub-tag-btn"
                    title={s === 'start' ? 'Set In (I)' : 'Set Out (O)'}
                    onClick={() => mark(s)}
                  >
                    {s === 'start' ? 'I' : 'O'}
                  </button>
                </div>
              </div>
            ))}
            <div className="row duration">
              <span>Duration</span>
              <b>{time(r.end - r.start)}</b>
            </div>
            <button type="button" className="wide secondary" onClick={add}>
              <Plus size={15} weight="regular" />
              Save clip
            </button>
          </div>

          <PauseCuts c={c} />
          <SpeedRampPanel c={c} />
        </>
      )}

      {subTab === 'frame' && <Frame projects={projects} c={c} embedded />}
      {subTab === 'clips' && <SavedClips c={c} preview={preview} />}
      {subTab === 'motion' && <EditMotionSection c={c} />}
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
  const { e, set } = c,
    f = e.frame
  const patch = (p: Partial<typeof f>) => set({ frame: { ...f, ...p } })

  return (
    <>
      {!embedded && (
        <div className="panel-head">
          <h2>Frame</h2>
          <Icon
            label="Reset frame"
            onClick={() => set({ frame: initialFrame, title: '', layer: undefined })}
          >
            <ArrowCounterClockwise size={15} weight="regular" />
          </Icon>
        </div>
      )}

      <div className="panel-section">
        <span className="section-title">Aspect ratio</span>
        <div className="ratio-grid">
          {['Source', '16:9', '9:16', '1:1', '4:5', '4:3', '21:9'].map((r) => {
            const [w, h] = r.split(':').map(Number),
              ratio = w / h || c.asset.info.width / c.asset.info.height
            return (
              <button
                type="button"
                key={r}
                aria-pressed={f.ratio === r}
                className={f.ratio === r ? 'on' : ''}
                onClick={() => patch({ ratio: r })}
              >
                <i style={{ width: Math.min(20, 16 * ratio), height: Math.min(16, 20 / ratio) }} />
                {r}
              </button>
            )
          })}
        </div>

        <div>
          <label>Framing</label>
          <Select
            label="Framing"
            value={f.mode}
            options={['Auto', 'Fill', 'Fit']}
            change={(v) => patch({ mode: v as typeof f.mode })}
          />
        </div>

        {f.mode !== 'Auto' &&
          (['x', 'y'] as const).map((k) => (
            <div className="setting" key={k}>
              <span>{k === 'x' ? 'Horizontal' : 'Vertical'}</span>
              <Slider label={k} min={0} max={1} step={0.01} value={f[k]} change={(n) => patch({ [k]: n })} />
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
      </div>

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
        <button type="button" className="wide primary" onClick={pick}>
          <FolderOpen size={15} weight="regular" />
          Import files
        </button>
        <button type="button" className="wide secondary" onClick={() => c.modal('import')}>
          <LinkIcon size={15} weight="regular" />
          Open link
        </button>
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
