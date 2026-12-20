import { captureTarget } from '../../../packages/storage/capture'
import { YouTube } from './YouTube'
import { youtubePage } from '../../../packages/shared/youtube'
import { sitePattern } from '../../extension/detect'
import { useState, useRef, useEffect } from 'react'
import {
  ArrowUpFromLine,
  ArrowDownToLine,
  Video,
  Monitor,
  Square,
  Link2,
  FileUp,
  Download,
  ShieldCheck,
} from 'lucide-react'
import {
  basename,
  dimensions,
  readEdit,
  time,
  validMediaUrl,
  type Format,
  type Render,
} from '../../../packages/shared/model'
import { download } from '../../../packages/storage'
import { Modal, Select, type Controls } from './common'
import { extension, type ExportSettings } from './useMedia'
export function ExportDialog({
  c,
  initial,
  submit,
}: {
  c: Controls
  initial: Format
  submit: (s: ExportSettings) => void
}) {
  const [format, set] = useState<Format>(initial),
    [scope, choose] = useState<ExportSettings['scope']>('Selection')
  const [custom, customize] = useState(false)
  const [quality, q] = useState<Render['quality']>('High'),
    [resolution, res] = useState(0)
  const {
    asset: { info },
    e,
  } = c
  const audio = ['M4A', 'WAV'].includes(format),
    copy = format === 'Copy',
    size = dimensions(info, e.frame, resolution)
  const ranges =
    scope === 'All clips' || scope === 'Joined clips'
      ? e.clips
      : scope === 'Entire video'
        ? [{ start: 0, end: info.duration }]
        : [e.range]
  const duration = ranges.reduce((a, b) => a + b.end - b.start, 0)
  const formats: Record<string, string> = {
    MP4: 'MP4 · H.264',
    WebM: 'WebM · VP9',
    Copy: 'MP4 · Fast stream copy',
  }
  if (info.audio) {
    formats.M4A = 'M4A · AAC audio'
    formats.WAV = 'WAV · PCM audio'
  }
  return (
    <Modal title="Export" close={() => c.modal(null)}>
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
      <label>Format</label>
      <Select
        label="Format"
        value={format}
        options={formats}
        change={(val) => {
          if (scope === 'Joined clips' && !['MP4', 'WebM'].includes(val)) choose('All clips')
          set(val as Format)
        }}
      />
      {!audio && !copy && (
        <>
          <div className="trim-fields">
            <div>
              <label>Resolution</label>
              <Select
                label="Resolution"
                value={custom ? 'custom' : resolution}
                options={{
                  0: 'Native crop',
                  480: '480p',
                  720: '720p',
                  1080: '1080p',
                  1440: '1440p',
                  1920: '1920p · Portrait',
                  3840: '3840p · Portrait',
                  custom: 'Custom height',
                  2160: '2160p',
                }}
                change={(v) => {
                  customize(v === 'custom')
                  res(v === 'custom' ? size.h : +v)
                }}
              />
            </div>
            <div>
              <label>Quality</label>
              <Select
                label="Quality"
                value={quality}
                options={['Medium', 'High', 'Very high']}
                change={(s) => q(s as typeof quality)}
              />
            </div>
          </div>
          {custom && (
            <>
              <label>Height in pixels · rounded to an even number</label>
              <input
                type="number"
                step={2}
                min={2}
                aria-label="Custom height"
                value={resolution || ''}
                onChange={(ev) => res(Math.max(0, Math.floor(Number(ev.target.value))))}
              />
            </>
          )}
          <p>
            {size.w} × {size.h} · {e.muted || !info.audio ? 'Silent' : 'With audio'}
            {e.words.length && e.captions ? ' · Captions burned in' : ''}
            {e.title ? ' · Title included' : ''}
            {e.layer ? ' · With overlay' : ''}
          </p>
        </>
      )}
      {copy && (
        <p>
          Original tracks only. Cuts can include additional frames back to a keyframe. Overlays, titles,
          framing and captions are excluded. Use precise MP4 for sensitive cuts.
        </p>
      )}
      <div className="row summary">
        <span>
          {scope === 'Joined clips'
            ? '1 file · ' + ranges.length + ' clips in saved order'
            : ranges.length + (ranges.length === 1 ? ' file' : ' files')}
        </span>
        <b>{time(duration)}</b>
      </div>
      <p>Processed on this device. Download completed files in Exports.</p>
      <button
        className="primary wide"
        disabled={custom && !copy && !audio && (!Number.isSafeInteger(resolution) || resolution < 2)}
        onClick={() => submit({ format, scope, resolution, quality })}
      >
        <ArrowUpFromLine />
        Start export
      </button>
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
    <Modal title="Import media" close={() => c.modal(null)}>
      <div className="tabs">
        <button
          aria-pressed={!showYT}
          className={showYT ? '' : 'on'}
          onClick={() => {
            yt(false)
            error('')
          }}
        >
          Files & links
        </button>
        <button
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
          <button aria-label="Choose video files" onClick={pick} className="dropzone">
            <FileUp />
            <strong>Choose video files</strong>
            <span>or drop them into Studio</span>
          </button>
          <label>Direct video or HLS link</label>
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
                  throw Error('Permission needed for this media host.')
                submit(href)
              } catch (e) {
                error(e instanceof Error ? e.message : 'Check your link.')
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
            <button className="secondary">
              <Link2 />
              Open
            </button>
          </form>
          {err && <strong role="alert">{err}</strong>}
          <p>
            Import only media you have permission to use. Links must allow access from this browser. Protected
            or encrypted video is unsupported.
          </p>
          {typeof navigator.mediaDevices?.getDisplayMedia === 'function' && (
            <button className="wide secondary" onClick={record}>
              <Monitor />
              Record screen or tab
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
      title="Screen capture"
      close={() => {
        if (!recording) c.modal(null)
      }}
    >
      <p>
        Choose an authorized tab, window or screen. Include tab audio in the sharing dialog to record sound.
        Keep this window open.
      </p>
      {recording ? (
        <button
          className="primary wide"
          onClick={() => {
            if (recorder.current?.state === 'recording') recorder.current.stop()
          }}
        >
          <Square />
          Stop & import · {time(elapsed, false)}
        </button>
      ) : (
        <button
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
                  c.toast('Could not save the recording. Check free storage and media permissions.')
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
              c.toast('Screen capture unavailable or canceled.')
              c.modal(null)
            }
          }}
        >
          <Video />
          Choose screen
        </button>
      )}
    </Modal>
  )
}
export function Settings({ c }: { c: Controls }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <Modal title="Project & privacy" close={() => c.modal(null)}>
      <p>
        <ShieldCheck /> Video files and edits live in this browser. The sample resets on reload. Save your
        edit list before clearing site data or moving between Studio and the extension.
      </p>
      <button
        className="wide secondary"
        onClick={() =>
          download(
            new Blob([JSON.stringify(c.e, null, 2)], { type: 'application/json' }),
            basename(c.asset.name) + '.flash.json',
          )
        }
      >
        <ArrowDownToLine />
        Save edit list
      </button>
      <button className="wide secondary" onClick={() => input.current?.click()}>
        <FileUp />
        Load edits for current video
      </button>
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
              c.toast('Invalid edit list or source duration.')
            }
        }}
      />
      <p>
        Edit lists include cuts, caption text and styles. Keep the source video separately. API keys are never
        saved.
      </p>
      {!extension && (
        <>
          <hr />
          <h3>Flash Clip for Chrome</h3>
          <p>
            Extract the ZIP, enable Developer mode in Chrome’s extensions page, then use Load unpacked to
            select the extracted folder.
          </p>
          <a className="wide secondary button" href="/flash-clip-chrome.zip" download>
            <Download />
            Download extension
          </a>
        </>
      )}
    </Modal>
  )
}
export function Help({ close }: { close: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" close={close}>
      {Object.entries({
        'Play or pause': 'Space',
        'Step a frame': '← / →',
        'Seek five seconds': 'Shift + ← / →',
        'Set start / end': 'I / O',
        'Go to start / end': 'Home / End',
        'Save current range': 'A',
        'Split into two clips': 'S',
        'Loop / mute': 'L / M',
        'Undo / redo': 'Ctrl + Z / Shift + Z',
        'Import / export': 'Ctrl + I / E',
        'Keyboard shortcuts': '?',
      }).map(([label, key]) => (
        <div className="row shortcut" key={label}>
          {label}
          <kbd>{key}</kbd>
        </div>
      ))}
    </Modal>
  )
}
