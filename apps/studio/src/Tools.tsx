import { PauseCuts } from './PauseCuts'
import { SpeedRampPanel } from './SpeedRampPanel'
import { AudioProPanel } from './AudioProPanel'
import { ColorStudioPanel } from './ColorStudioPanel'
import { LayerControls } from './Layer'
import { ExportProDeck } from './ExportProDeck'
import type { ExportPreset } from '../../../packages/media-core/capabilities'
import type { Work } from './useMedia'
import { useState } from 'react'
import {
  Plus,
  Layers3,
  Trash2,
  RotateCcw,
  Play,
  ChevronDown,
  ChevronUp,
  Check,
  ZoomIn,
  ChevronRight,
  HardDrive,
  ArrowDownToLine,
  Pencil,
  VolumeX,
  Volume2,
  FolderInput,
  Link2,
} from 'lucide-react'
import { bytes, clamp, initialFrame, time, type Project, type Range } from '../../../packages/shared/model'
import { download, type Job, read } from '../../../packages/storage'
import { Clock, Icon, Select, Slider, type Controls } from './common'
export function Source({ c }: { c: Controls }) {
  const {
    asset: { info, name },
  } = c
  return (
    <button className="source" onClick={() => c.tool('Media')} title="Choose media">
      <img src={info.thumbs[0]} alt="" />
      <span>
        <strong>{name}</strong>
        <small>
          {info.width} × {info.height} <em>·</em> {+info.fps.toFixed(2)} fps
        </small>
      </span>
      <ChevronDown />
    </button>
  )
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
    <>
      {updating && (
        <button
          className="wide secondary"
          onClick={() => {
            set({ clips: clips.map((clip) => (clip === updating ? { ...clip, ...r } : clip)) })
            pick('')
          }}
        >
          <Check />
          Update {updating.name}
        </button>
      )}
      <div className="row">
        <h3>
          Saved clips <span className="badge">{clips.length}</span>
        </h3>
        {!!clips.length && (
          <button className="mini" onClick={() => c.modal('export')}>
            Export <ChevronRight />
          </button>
        )}
      </div>
      {!clips.length ? (
        <div className="empty">
          <Layers3 />
          <strong>No clips yet</strong>
          <p>Save a selection to export multiple clips at once.</p>
        </div>
      ) : (
        <div className="saved-list">
          <div className="reel-time">
            <span>Sequence</span> {time(clips.reduce((n, clip) => n + clip.end - clip.start, 0))}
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
                    className="saved"
                    title={clip.reason || clip.name}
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
                      <b>{String(i + 1).padStart(2, '0')}</b>
                    </div>
                    <span>
                      <strong>{clip.name}</strong>
                      <small>
                        {time(clip.start, false)} – {time(clip.end, false)}
                        {clip.score != null ? ' · ' + clip.score + '/100' : ''}
                      </small>
                    </span>
                  </button>
                  <div className="clip-actions row">
                    <button
                      className="mini"
                      aria-label={'Preview ' + clip.name}
                      onClick={() => {
                        pick(clip.id)
                        preview(clip)
                      }}
                    >
                      <Play fill="currentColor" />
                      {(clip.end - clip.start).toFixed(2)}s
                    </button>
                    <div className="spacer" />
                    <div className="clip-order">
                      {i > 0 && (
                        <Icon label="Move clip up" onClick={() => move(i, -1)}>
                          <ChevronUp />
                        </Icon>
                      )}
                      {i + 1 < clips.length && (
                        <Icon label="Move clip down" onClick={() => move(i, 1)}>
                          <ChevronDown />
                        </Icon>
                      )}
                    </div>
                    <Icon label="Rename clip" onClick={() => edit(clip.id)}>
                      <Pencil />
                    </Icon>
                    <Icon
                      label="Remove clip"
                      onClick={() => set({ clips: clips.filter((x) => x.id !== clip.id) })}
                    >
                      <Trash2 />
                    </Icon>
                  </div>
                </>
              )}
              {clip.reason && <p>{clip.reason}</p>}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export function Trim({
  c,
  add,
  mark,
  preview,
  autoOpenPauses = false,
  autoOpenSpeedRamp = false,
  showSavedClips = true,
}: {
  c: Controls
  preview: (r: Range) => void
  add: () => void
  mark: (s: 'start' | 'end') => void
  autoOpenPauses?: boolean
  autoOpenSpeedRamp?: boolean
  showSavedClips?: boolean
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
      <div className="row panel-title">
        <h2>Trim clip</h2>
        <Icon label="Reset trim" onClick={() => select({ start: 0, end: info.duration })}>
          <RotateCcw />
        </Icon>
      </div>
      <Source c={c} />
      <div className="trim-fields">
        {(['start', 'end'] as const).map((s) => (
          <div key={s} className="field">
            <label>{s === 'start' ? 'Start time' : 'End time'}</label>
            <div className="time-input">
              <Clock label={s + ' time'} value={r[s]} onChange={(v) => change(s, v)} />
              <button title={'Set ' + s + ' at playhead'} onClick={() => mark(s)}>
                {s === 'start' ? 'I' : 'O'}
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="row duration">
        <span>Duration</span>
        <b>{time(r.end - r.start)}</b>
      </div>
      <button className="wide secondary" onClick={add}>
        <Plus />
        Add to clips
      </button>
      <PauseCuts c={c} defaultOpen={autoOpenPauses} />
      <SpeedRampPanel c={c} defaultOpen={autoOpenSpeedRamp} />
      {showSavedClips && (
        <>
          <hr />
          <SavedClips c={c} preview={preview} />
        </>
      )}
    </>
  )
}
export function Frame({
  c,
  projects,
  autoOpenColorStudio = false,
  splitCompare = false,
  onToggleSplitCompare,
}: {
  c: Controls
  projects: Project[]
  autoOpenColorStudio?: boolean
  splitCompare?: boolean
  onToggleSplitCompare?: (next?: boolean) => void
}) {
  const { e, set } = c,
    f = e.frame
  const patch = (p: Partial<typeof f>) => set({ frame: { ...f, ...p } })
  return (
    <>
      <div className="row panel-title">
        <h2>Frame</h2>
        <Icon
          label="Reset frame"
          onClick={() => set({ frame: initialFrame, title: '', layer: undefined, colorGrade: undefined })}
        >
          <RotateCcw />
        </Icon>
      </div>
      <ColorStudioPanel
        c={c}
        defaultOpen={autoOpenColorStudio}
        splitCompare={splitCompare}
        onToggleSplitCompare={onToggleSplitCompare}
      />
      <hr />
      <label>Aspect ratio</label>
      <div className="ratio-grid">
        {['Source', '16:9', '9:16', '1:1', '4:5', '4:3', '21:9'].map((r) => {
          const [w, h] = r.split(':').map(Number),
            ratio = w / h || c.asset.info.width / c.asset.info.height
          return (
            <button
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
      <label>Framing</label>
      <Select
        label="Framing"
        value={f.mode}
        options={['Auto', 'Fill', 'Fit']}
        change={(v) => patch({ mode: v as typeof f.mode })}
      />
      {f.mode === 'Auto' && <p>Follows areas of high visual detail when cropping horizontally.</p>}
      {f.mode !== 'Auto' &&
        (['x', 'y'] as const).map((k) => (
          <div className="row setting" key={k}>
            <span>{k === 'x' ? 'Horizontal' : 'Vertical'}</span>
            <Slider label={k} min={0} max={1} step={0.01} value={f[k]} change={(n) => patch({ [k]: n })} />
          </div>
        ))}
      <div className="row setting">
        <span>
          <ZoomIn /> {f.zoom.toFixed(2)}×
        </span>
        <Slider
          label="Frame zoom"
          min={1}
          max={4}
          step={0.01}
          value={f.zoom}
          change={(zoom) => patch({ zoom })}
        />
      </div>
      <hr />
      <h3>Opening title</h3>
      <input
        placeholder="Add a title"
        dir="auto"
        aria-label="Opening title"
        value={e.title}
        onChange={(ev) => set({ title: ev.target.value })}
      />
      {e.title && (
        <>
          <label>Show for (seconds)</label>
          <input
            type="number"
            min={0}
            aria-label="Title duration in seconds"
            value={e.titleUntil}
            onChange={(ev) => set({ titleUntil: Math.max(0, +ev.target.value) })}
          />
        </>
      )}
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
      <h2 className="panel-title">Media</h2>
      <button className="wide primary" onClick={pick}>
        <FolderInput />
        Import files
      </button>
      <button className="wide secondary" onClick={() => c.modal('import')}>
        <Link2 />
        Paste media link
      </button>
      <hr />
      <h3>Local projects</h3>
      {!projects.length && <p>Imported files and edits are stored in this browser.</p>}
      {projects.map((p) => (
        <div className="row" key={p.asset.id}>
          <button className="source" onClick={() => open(p.asset.id)}>
            <img src={p.asset.info.thumbs[0]} alt="" />
            <span>
              <strong>{p.asset.name}</strong>
              <small>
                {time(p.asset.info.duration, false)} · {bytes(p.asset.bytes)}
              </small>
            </span>
            {c.asset.id === p.asset.id && <Check />}
          </button>
          <Icon label="Delete project" onClick={() => erase(p.asset.id)}>
            <Trash2 />
          </Icon>
        </div>
      ))}
      <hr />
      <h3>Sample footage</h3>
      <button className="source" onClick={() => open('sample')}>
        <img src="/lunar.jpg" alt="" />
        <span>
          <strong>Lunar Orbit.mp4</strong>
          <small>NASA / GSFC · 00:30</small>
        </span>
      </button>
      <p>
        Edited from NASA’s{' '}
        <a href="https://svs.gsfc.nasa.gov/4619/" target="_blank" rel="noreferrer">
          Tour of the Moon
        </a>{' '}
        with an original instrumental score.
      </p>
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
      <h2 className="panel-title">Audio</h2>
      <Source c={c} />
      {c.asset.info.audio ? (
        <>
          <AudioProPanel c={c} file={file} work={work} />
          <hr />
          <button className="wide secondary" onClick={() => c.set({ muted: !c.e.muted })}>
            {c.e.muted ? <Volume2 /> : <VolumeX />}
            {c.e.muted ? 'Include' : 'Mute'} audio
          </button>
          <p>Applies to playback and video exports. Audio-only exports always use the original track.</p>
          <button className="wide secondary" onClick={extract}>
            <ArrowDownToLine />
            Extract audio
          </button>
        </>
      ) : (
        <p>This source has no audio track.</p>
      )}
    </>
  )
}
export function Exports({
  jobs,
  retry,
  erase,
  c,
  onLaunchPreset,
  onOpenDialog,
  alphaPreview = false,
  onToggleAlphaPreview,
}: {
  jobs: Job[]
  retry: (job: Job) => void
  erase: (job: Job) => void
  c: Controls
  onLaunchPreset?: (preset: ExportPreset) => void
  onOpenDialog?: () => void
  alphaPreview?: boolean
  onToggleAlphaPreview?: () => void
}) {
  return (
    <>
      <h2 className="panel-title">Exports</h2>
      {onLaunchPreset && onOpenDialog && onToggleAlphaPreview && (
        <ExportProDeck
          c={c}
          onLaunchPreset={onLaunchPreset}
          onOpenDialog={onOpenDialog}
          alphaPreview={alphaPreview}
          onToggleAlphaPreview={onToggleAlphaPreview}
        />
      )}
      <p>Validated files stay in this browser until removed or site data is cleared.</p>
      {!jobs.length && (
        <div className="empty">
          <HardDrive />
          No exports yet
        </div>
      )}
      {jobs.map((j) => (
        <div key={j.id} className="job">
          <div className="row">
            <strong title={j.name}>{j.name}</strong>
            <Icon label="Delete export" onClick={() => erase(j)}>
              <Trash2 />
            </Icon>
          </div>
          <small>
            {j.status}
            {j.size ? ' · ' + bytes(j.size) : ''}
          </small>
          {j.error && <p>{j.error}</p>}
          {j.batch && ['Canceled', 'Failed', 'Interrupted'].includes(j.status) && (
            <button className="wide secondary" onClick={() => retry(j)}>
              <RotateCcw />
              Retry export
            </button>
          )}
          {j.size && (
            <button
              className="wide secondary"
              onClick={async () => {
                try {
                  download(await read(j.id), j.name)
                } catch {
                  c.toast('Local export is unavailable.')
                }
              }}
            >
              <ArrowDownToLine />
              Download
            </button>
          )}
        </div>
      ))}
    </>
  )
}
