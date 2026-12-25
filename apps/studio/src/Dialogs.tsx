import { captureTarget } from '../../../packages/storage/capture'
import { YouTube } from './YouTube'
import { youtubePage } from '../../../packages/shared/youtube'
import { sitePattern } from '../../extension/detect'
import { useState, useRef, useEffect } from 'react'
import {
  ArrowCounterClockwise,
  DownloadSimple,
  Export,
  Link as LinkIcon,
  Monitor,
  Stop,
  Trash,
  UploadSimple,
  VideoCamera,
} from '@phosphor-icons/react'
import {
  basename,
  bytes,
  dimensions,
  readEdit,
  time,
  validMediaUrl,
  type Format,
  type Render,
} from '../../../packages/shared/model'
import {
  EXPORT_PRESETS,
  estimateOutputBytes,
  probeEncoderSupport,
  recommendedBitrateMbps,
  type EncoderProbeResult,
  type ExportCodec,
  type ExportPreset,
} from '../../../packages/media-core/capabilities'
import { download, read, type Job } from '../../../packages/storage'
import { Icon, Modal, Select, Slider, type Controls } from './common'
import { extension, type ExportSettings } from './useMedia'
import licensesManifest from '../../../packages/assets/manifests/licenses.json'

const CLEAN_EXPORT_LABELS: Record<string, { name: string; meta: string }> = {
  '4k-60': { name: '4K 60', meta: '2160p · MP4' },
  '1080p-social': { name: '1080p', meta: 'High · MP4' },
  'webm-alpha': { name: 'Alpha', meta: 'VP9 · WebM' },
  'fast-copy': { name: 'Copy', meta: 'Stream · MP4' },
}

export function ExportDialog({
  c,
  initial,
  initialPreset,
  initialTab = 'export',
  jobs = [],
  retry,
  erase,
  alphaPreview = false,
  onToggleAlphaPreview,
  submit,
}: {
  c: Controls
  initial: Format
  initialPreset?: ExportPreset | null
  initialTab?: 'export' | 'history'
  jobs?: Job[]
  retry?: (job: Job) => void
  erase?: (job: Job) => void
  alphaPreview?: boolean
  onToggleAlphaPreview?: () => void
  submit: (s: ExportSettings) => void
}) {
  const [tab, setTab] = useState<'export' | 'history'>(initialTab)
  const [format, set] = useState<Format>(initialPreset?.format ?? initial),
    [scope, choose] = useState<ExportSettings['scope']>('Selection')
  const [custom, customize] = useState(false)
  const [quality, q] = useState<Render['quality']>(initialPreset?.quality ?? 'High'),
    [resolution, res] = useState(initialPreset?.resolution ?? 0),
    [fps, setFps] = useState<number>(initialPreset?.fps ?? 0),
    [codec, setCodec] = useState<ExportCodec | 'auto'>(initialPreset?.codec ?? 'auto'),
    [customBitrate, setCustomBitrate] = useState<boolean>(Boolean(initialPreset?.bitrateMbps)),
    [bitrateMbps, setBitrateMbps] = useState<number>(initialPreset?.bitrateMbps ?? 16),
    [alphaOverlayOnly, setAlphaOverlayOnly] = useState<boolean>(initialPreset?.alphaOverlayOnly ?? true),
    [probe, setProbe] = useState<EncoderProbeResult | null>(null)
  const {
    asset: { info },
    e,
  } = c
  const audio = ['M4A', 'WAV'].includes(format),
    copy = format === 'Copy',
    isAlpha = format === 'WebMAlpha',
    size = dimensions(info, e.frame, resolution)
  const effectiveFps = fps || Math.round(info.fps || 30)
  const autoMbps = recommendedBitrateMbps(size.w, size.h, effectiveFps, quality)
  const activeMbps = customBitrate ? bitrateMbps : autoMbps
  const ranges =
    scope === 'All clips' || scope === 'Joined clips'
      ? e.clips
      : scope === 'Entire video'
        ? [{ start: 0, end: info.duration }]
        : [e.range]
  const duration = ranges.reduce((a, b) => a + b.end - b.start, 0)
  const estBytes =
    !audio && !copy ? estimateOutputBytes(duration, activeMbps, !e.muted && info.audio) : 0

  useEffect(() => {
    if (audio || copy) {
      setProbe(null)
      return
    }
    let alive = true
    void probeEncoderSupport({
      format,
      width: size.w,
      height: size.h,
      fps: effectiveFps,
      bitrateMbps: activeMbps,
      preferredCodec: codec === 'auto' ? undefined : codec,
      alpha: isAlpha,
    }).then((result) => {
      if (alive) setProbe(result)
    })
    return () => {
      alive = false
    }
  }, [audio, copy, format, size.w, size.h, effectiveFps, activeMbps, codec, isAlpha])

  const applyPreset = (p: ExportPreset) => {
    set(p.format)
    customize(false)
    res(p.resolution)
    q(p.quality)
    setFps(p.fps)
    setCodec(p.codec ?? 'auto')
    if (p.bitrateMbps) {
      setCustomBitrate(true)
      setBitrateMbps(p.bitrateMbps)
    } else {
      setCustomBitrate(false)
    }
    if (p.alphaOverlayOnly !== undefined) setAlphaOverlayOnly(p.alphaOverlayOnly)
    if (scope === 'Joined clips' && !['MP4', 'WebM', 'WebMAlpha'].includes(p.format)) choose('All clips')
  }

  const formats: Record<string, string> = {
    MP4: 'MP4 · H.264 / HEVC',
    WebM: 'WebM · VP9 / AV1',
    WebMAlpha: 'WebM · Alpha',
    Copy: 'MP4 · Stream copy',
  }
  if (info.audio) {
    formats.M4A = 'M4A · AAC'
    formats.WAV = 'WAV · PCM'
  }
  const codecOptions: Record<string, string> =
    format === 'WebMAlpha'
      ? { vp9: 'VP9' }
      : format === 'WebM'
        ? { auto: 'Auto (VP9)', vp9: 'VP9', av1: 'AV1' }
        : { auto: 'Auto (H.264)', avc: 'H.264', hevc: 'H.265', av1: 'AV1' }

  return (
    <Modal title="Export" close={() => c.modal(null)}>
      <div className="tabs">
        <button
          type="button"
          aria-pressed={tab === 'export'}
          className={tab === 'export' ? 'on' : ''}
          onClick={() => setTab('export')}
        >
          Export
        </button>
        <button
          type="button"
          aria-pressed={tab === 'history'}
          className={tab === 'history' ? 'on' : ''}
          onClick={() => setTab('history')}
        >
          {jobs.length ? `Exports (${jobs.length})` : 'Exports'}
        </button>
      </div>

      {tab === 'history' ? (
        <div className="saved-list">
          {!jobs.length && <div className="empty-state">No exports</div>}
          {jobs.map((j) => (
            <div key={j.id} className="job-row">
              <div className="row">
                <strong title={j.name}>{j.name}</strong>
                {erase && (
                  <Icon label="Delete export" onClick={() => erase(j)}>
                    <Trash size={16} weight="regular" />
                  </Icon>
                )}
              </div>
              <small>
                {j.status}
                {j.size ? ' · ' + bytes(j.size) : ''}
              </small>
              {j.error && <small>{j.error}</small>}
              {retry && j.batch && ['Canceled', 'Failed', 'Interrupted'].includes(j.status) && (
                <button type="button" className="wide secondary" onClick={() => retry(j)}>
                  <ArrowCounterClockwise size={15} weight="regular" />
                  Retry
                </button>
              )}
              {j.size && (
                <button
                  type="button"
                  className="wide secondary"
                  onClick={async () => {
                    try {
                      download(await read(j.id), j.name)
                    } catch {
                      c.toast('Export file unavailable.')
                    }
                  }}
                >
                  <DownloadSimple size={15} weight="regular" />
                  Download
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="preset-grid-2" role="group" aria-label="Export presets">
            {EXPORT_PRESETS.map((p) => {
              const activePreset = format === p.format && resolution === p.resolution && fps === p.fps
              const clean = CLEAN_EXPORT_LABELS[p.id] ?? { name: p.label, meta: p.meta }
              return (
                <button
                  key={p.id}
                  type="button"
                  className={'preset-btn' + (activePreset ? ' on' : '')}
                  onClick={() => applyPreset(p)}
                >
                  <strong>{clean.name}</strong>
                  <small>{clean.meta}</small>
                </button>
              )
            })}
          </div>

          <div className="trim-fields">
            <div>
              <label>Range</label>
              <Select
                label="Range"
                value={scope}
                options={[
                  'Selection',
                  'Entire video',
                  ...(e.clips.length ? ['All clips'] : []),
                  ...(e.clips.length > 1 && !copy && !audio ? ['Joined clips'] : []),
                ]}
                change={(val) => choose(val as typeof scope)}
              />
            </div>
            <div>
              <label>Format</label>
              <Select
                label="Format"
                value={format}
                options={formats}
                change={(val) => {
                  const next = val as Format
                  if (scope === 'Joined clips' && !['MP4', 'WebM', 'WebMAlpha'].includes(next))
                    choose('All clips')
                  set(next)
                  if (next === 'WebMAlpha') setCodec('vp9')
                  else setCodec('auto')
                }}
              />
            </div>
          </div>

          {!audio && !copy && (
            <>
              <div className="trim-fields">
                <div>
                  <label>Resolution</label>
                  <Select
                    label="Resolution"
                    value={custom ? 'custom' : resolution}
                    options={{
                      0: 'Source',
                      480: '480p',
                      720: '720p',
                      1080: '1080p',
                      1440: '1440p',
                      2160: '4K',
                      1920: '1080p Portrait',
                      3840: '4K Portrait',
                      custom: 'Custom',
                    }}
                    change={(v) => {
                      customize(v === 'custom')
                      res(v === 'custom' ? size.h : +v)
                    }}
                  />
                </div>
                <div>
                  <label>Frame rate</label>
                  <Select
                    label="Frame rate"
                    value={fps}
                    options={{
                      0: `${Math.round(info.fps || 30)} fps`,
                      24: '24 fps',
                      30: '30 fps',
                      60: '60 fps',
                    }}
                    change={(v) => setFps(+v)}
                  />
                </div>
              </div>
              <div className="trim-fields">
                <div>
                  <label>Quality</label>
                  <Select
                    label="Quality"
                    value={quality}
                    options={['Medium', 'High', 'Very high']}
                    change={(s) => q(s as typeof quality)}
                  />
                </div>
                <div>
                  <label>Codec</label>
                  <Select
                    label="Codec"
                    value={isAlpha ? 'vp9' : codec}
                    options={codecOptions}
                    change={(v) => setCodec(v as ExportCodec | 'auto')}
                  />
                </div>
              </div>
              {custom && (
                <div>
                  <label>Height (px)</label>
                  <input
                    type="number"
                    step={2}
                    min={2}
                    aria-label="Custom height"
                    value={resolution || ''}
                    onChange={(ev) => res(Math.max(0, Math.floor(Number(ev.target.value))))}
                  />
                </div>
              )}
              {isAlpha && (
                <>
                  <div>
                    <label>Alpha mode</label>
                    <Select
                      label="Transparent layer mode"
                      value={alphaOverlayOnly ? 'overlay' : 'source'}
                      options={{
                        overlay: 'Overlays only',
                        source: 'Source alpha',
                      }}
                      change={(v) => setAlphaOverlayOnly(v === 'overlay')}
                    />
                  </div>
                  {onToggleAlphaPreview && (
                    <div className="row setting">
                      <span>Preview matte</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={alphaPreview}
                        aria-label="Preview transparent alpha matte"
                        className={'switch ' + (alphaPreview ? 'enabled' : '')}
                        onClick={onToggleAlphaPreview}
                      >
                        <i />
                      </button>
                    </div>
                  )}
                </>
              )}
              <div className="panel-section">
                <div className="row setting">
                  <span>Bitrate</span>
                  <b>{activeMbps.toFixed(1)} Mbps</b>
                  <button
                    type="button"
                    className="mini"
                    onClick={() => {
                      if (!customBitrate) setBitrateMbps(autoMbps)
                      setCustomBitrate(!customBitrate)
                    }}
                  >
                    {customBitrate ? 'Auto' : 'Manual'}
                  </button>
                </div>
                {customBitrate && (
                  <Slider
                    label="Target bitrate in Mbps"
                    min={2}
                    max={65}
                    step={0.5}
                    value={bitrateMbps}
                    change={setBitrateMbps}
                  />
                )}
              </div>
              <div className="export-spec-line">
                {size.w} × {size.h} · {effectiveFps} fps
                {estBytes > 0 ? ' · ~' + bytes(estBytes) : ''}
              </div>
            </>
          )}

          <div className="row summary">
            <span>{ranges.length === 1 ? '1 file' : `${ranges.length} files`}</span>
            <b>{time(duration)}</b>
          </div>

          <button
            type="button"
            className="primary wide"
            disabled={custom && !copy && !audio && (!Number.isSafeInteger(resolution) || resolution < 2)}
            onClick={() =>
              submit({
                format,
                scope,
                resolution,
                quality,
                ...(fps ? { fps } : {}),
                ...(customBitrate ? { bitrateMbps } : {}),
                ...(codec !== 'auto' ? { codec } : {}),
                ...(isAlpha ? { alpha: true, alphaOverlayOnly } : {}),
                ...(probe ? { hardwareAcceleration: probe.accelerationMode } : {}),
              })
            }
          >
            <Export size={16} weight="regular" />
            Start export
          </button>
        </>
      )}
    </Modal>
  )
}

export function ImportDialog({
  c,
  submit,
  pick,
  record,
}: {
  c: Controls
  submit: (url: string) => void
  pick: () => void
  record: () => void
}) {
  const [showYT, yt] = useState(extension && location.hash === '#youtube')
  const [url, change] = useState(''),
    [err, error] = useState('')
  const youtube = youtubePage(url.trim())
  useEffect(() => {
    if (extension && location.hash === '#youtube') history.replaceState(null, '', location.pathname)
  }, [])
  return (
    <Modal title="Import" close={() => c.modal(null)}>
      <div className="tabs">
        <button
          type="button"
          aria-pressed={!showYT}
          className={showYT ? '' : 'on'}
          onClick={() => {
            yt(false)
            error('')
          }}
        >
          Files &amp; links
        </button>
        <button
          type="button"
          aria-pressed={showYT}
          className={showYT ? 'on' : ''}
          onClick={() => {
            yt(true)
            error('')
          }}
        >
          YouTube
        </button>
      </div>
      {showYT ? (
        <YouTube page={youtube} pick={pick} />
      ) : (
        <>
          <button type="button" aria-label="Choose video files" onClick={pick} className="dropzone">
            <UploadSimple size={20} weight="regular" />
            <strong>Choose video files</strong>
          </button>
          <div>
            <label>Media link</label>
            <form
              className="row"
              onSubmit={async (ev) => {
                ev.preventDefault()
                try {
                  if (youtube) {
                    yt(true)
                    error('')
                    return
                  }
                  const href = validMediaUrl(url.trim())
                  if (extension && !(await chrome.permissions.request({ origins: [sitePattern(href)] })))
                    throw Error('Permission needed for this host.')
                  submit(href)
                } catch (e) {
                  error(e instanceof Error ? e.message : 'Check link.')
                }
              }}
            >
              <input
                aria-label="Media URL"
                type="url"
                required
                placeholder="https://…"
                value={url}
                onChange={(ev) => change(ev.target.value)}
              />
              <button type="submit" className="secondary">
                <LinkIcon size={15} weight="regular" />
                Open
              </button>
            </form>
          </div>
          {err && <small role="alert">{err}</small>}
          {typeof navigator.mediaDevices?.getDisplayMedia === 'function' && (
            <button type="button" className="wide secondary" onClick={record}>
              <Monitor size={15} weight="regular" />
              Record screen
            </button>
          )}
        </>
      )}
    </Modal>
  )
}

export function Record({ c, importFile }: { c: Controls; importFile: (f: File) => void | Promise<void> }) {
  const [recording, start] = useState(false),
    [elapsed, tick] = useState(0)
  const recorder = useRef<MediaRecorder | null>(null)
  const [starting, pending] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    const id = setInterval(() => {
      if (recorder.current?.state === 'recording') tick((t) => t + 1)
    }, 1000)
    return () => {
      mounted.current = false
      clearInterval(id)
      recorder.current?.stream.getTracks().forEach((t) => t.stop())
    }
  }, [])
  return (
    <Modal
      title="Record screen"
      close={() => {
        if (!recording) c.modal(null)
      }}
    >
      {recording ? (
        <button
          type="button"
          className="primary wide"
          onClick={() => {
            if (recorder.current?.state === 'recording') recorder.current.stop()
          }}
        >
          <Stop size={15} weight="fill" />
          Stop · {time(elapsed, false)}
        </button>
      ) : (
        <button
          type="button"
          className="primary wide"
          disabled={starting}
          onClick={async () => {
            pending(true)
            let stream: MediaStream | undefined
            let target: Awaited<ReturnType<typeof captureTarget>> | undefined
            try {
              stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
              const sink = await captureTarget()
              target = sink
              if (!mounted.current) throw Error()
              const rec = new MediaRecorder(stream)
              recorder.current = rec
              let failed = false
              rec.onerror = () => {
                failed = true
              }
              rec.ondataavailable = (ev) => {
                void sink.append(ev.data).catch(() => {
                  failed = true
                  if (rec.state === 'recording') rec.stop()
                })
              }
              rec.onstop = async () => {
                rec.stream.getTracks().forEach((t) => t.stop())
                try {
                  if (!mounted.current) return
                  if (failed) throw Error()
                  const file = await sink.finish(rec.mimeType)
                  if (!file.size) throw Error()
                  await importFile(file)
                } catch {
                  c.toast('Could not save recording.')
                  c.modal(null)
                } finally {
                  await sink.clear()
                }
              }
              stream.getVideoTracks()[0].onended = () => {
                if (rec.state === 'recording') rec.stop()
              }
              rec.start(1000)
              start(true)
            } catch {
              await target?.clear()
              stream?.getTracks().forEach((t) => t.stop())
              c.toast('Screen capture canceled.')
              c.modal(null)
            }
          }}
        >
          <VideoCamera size={16} weight="regular" />
          Choose screen
        </button>
      )}
    </Modal>
  )
}

export function CommandMenu({ c }: { c: Controls }) {
  const input = useRef<HTMLInputElement>(null)
  const [tab, setTab] = useState<'shortcuts' | 'licenses'>('shortcuts')
  return (
    <Modal title="Workspace & Shortcuts" close={() => c.modal(null)}>
      <div className="tabs">
        <button
          type="button"
          aria-pressed={tab === 'shortcuts'}
          className={tab === 'shortcuts' ? 'on' : ''}
          onClick={() => setTab('shortcuts')}
        >
          Shortcuts
        </button>
        <button
          type="button"
          aria-pressed={tab === 'licenses'}
          className={tab === 'licenses' ? 'on' : ''}
          onClick={() => setTab('licenses')}
        >
          Licenses
        </button>
      </div>

      {tab === 'licenses' ? (
        <div className="saved-list" role="region" aria-label="Third-party licenses and notices">
          {licensesManifest.notices.map((n) => (
            <div key={n.name} className="job-row">
              <div className="row">
                <strong>{n.name}</strong>
                <small>{n.license}</small>
              </div>
              <small>{n.attribution}</small>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="row">
            <span className="section-title">Execution</span>
            <span className="privacy-status">On device</span>
          </div>
          <div className="trim-fields">
            <button
              type="button"
              className="secondary wide"
              onClick={() =>
                download(
                  new Blob([JSON.stringify(c.e, null, 2)], { type: 'application/json' }),
                  basename(c.asset.name) + '.flash.json',
                )
              }
            >
              <DownloadSimple size={15} weight="regular" />
              Save edit list
            </button>
            <button type="button" className="secondary wide" onClick={() => input.current?.click()}>
              <UploadSimple size={15} weight="regular" />
              Load edit list
            </button>
          </div>
          <input
            type="file"
            accept=".json"
            hidden
            ref={input}
            onChange={async (ev) => {
              const f = ev.target.files?.[0]
              if (f)
                try {
                  const edit = readEdit(await f.text(), c.asset.info.duration)
                  c.set({ ...edit, layer: edit.layer })
                  c.modal(null)
                } catch {
                  c.modal(null)
                  c.toast('Invalid edit list.')
                }
            }}
          />
          <span className="section-title">Shortcuts</span>
          <div className="panel-section">
            {Object.entries({
              'Play / Pause': 'Space',
              'Step frame': '← / →',
              'Seek 5s': 'Shift + ← / →',
              'In / Out': 'I / O',
              'Save / Split': 'A / S',
              'Toggle drawer': '\\',
              'Toggle timeline': 'T',
              'Loop / Mute': 'L / M',
              'Undo / Redo': '⌘Z / ⇧⌘Z',
              'Import / Export': '⌘I / ⌘E',
              'AI Director': '⌘K',
            }).map(([label, key]) => (
              <div className="row shortcut" key={label}>
                <span>{label}</span>
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  )
}
