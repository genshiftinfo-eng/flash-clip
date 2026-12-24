import { Quality } from './Quality'
import { YouTube } from '../studio/src/YouTube'
import type { youtubePage } from '../../packages/shared/youtube'
import { createRoot } from 'react-dom/client'
import { useState, useEffect } from 'react'
import {
  ArrowUpRight,
  RefreshCw,
  Download,
  ArrowDownToLine,
  Scissors,
  AudioLines,
  Square,
  Play,
  Pause,
  Folder,
  MonitorPlay,
  ShieldCheck,
  X,
  RotateCcw,
} from 'lucide-react'
import { Brand, Icon, Clock } from '../studio/src/common'
import { bytes, clamp, safeName, time, type Range } from '../../packages/shared/model'
import { discover, sitePattern, type Media } from './detect'
import type { Pending } from './background'
async function command(msg: object) {
  const result = await chrome.runtime.sendMessage(msg)
  if (!result?.ok) throw Error('The queue is unavailable. Reopen Qlipix Clipper and try again.')
}
type Item = chrome.downloads.DownloadItem
const manager = chrome.downloads
function ClipRange({ media, open }: { media: Media; open: (r: Range) => void }) {
  const [expanded, show] = useState(false)
  const d = media.duration
  const [a, setA] = useState(clamp(media.position, 0, Math.max(0, d - 1)))
  const [b, setB] = useState(Math.min(a + 30, d))
  if (!d || media.audio || media.subtitle) return null
  return (
    <>
      <button className="range-toggle" onClick={() => show(!expanded)}>
        {expanded ? 'Hide selection' : 'Choose start & end'}
      </button>
      {expanded && (
        <>
          <div className="trim-fields">
            <div>
              <label>Start</label>
              <Clock label="Start" value={a} onChange={(v) => setA(clamp(v, 0, b - 0.001))} />
            </div>
            <div>
              <label>End</label>
              <Clock label="End" value={b} onChange={(v) => setB(clamp(v, a + 0.001, d))} />
            </div>
          </div>
          <button className="secondary wide" onClick={() => open({ start: a, end: b })}>
            Open selection · {time(b - a)}
          </button>
        </>
      )}
    </>
  )
}
function queueEntry({ url, label, type, subtitle }: Pick<Media, 'url' | 'label' | 'type' | 'subtitle'>) {
  const mime = type.split(';')[0].trim().toLowerCase()
  const known: Record<string, string> = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'audio/mpeg': 'mp3',
    'audio/webm': 'weba',
    'audio/mp4': 'm4a',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/flac': 'flac',
  }
  const suffix = subtitle || known[mime] || 'media'
  const parsed = new URL(url)
  let part = parsed.searchParams.get('filename') || parsed.pathname.split('/').pop() || label
  try {
    part = decodeURIComponent(part)
  } catch {
    /* retain encoded name */
  }
  const name = safeName(part)
  return {
    url,
    filename:
      /\.(mp4|m4v|mov|webm|mkv|ts|avi|ogv|mp3|ogg|oga|m4a|flac|aac|wav|opus|weba|mpg|mpeg|m2ts|m4b|srt|vtt)$/i.test(
        name,
      )
        ? name
        : safeName(label).slice(0, 135) + '.' + suffix,
  }
}
const playlist = (m: Media) => /\.m3u8$/i.test(new URL(m.url).pathname) || /mpegurl/i.test(m.type)
function Popup() {
  const [filter, filterBy] = useState('All'),
    [selected, pick] = useState<string[]>([])
  const [query, search] = useState('')
  const [youtube, showYouTube] = useState<ReturnType<typeof youtubePage>>()
  const [results, set] = useState<Media[]>([]),
    [loading, load] = useState(true),
    [blocked, lock] = useState(false),
    [site, name] = useState('')
  const [view, page] = useState('Media'),
    [error, err] = useState(''),
    [items, list] = useState<Item[]>([]),
    [waiting, pending] = useState<Pending[]>([])
  function report(e: unknown) {
    err(e instanceof Error ? e.message : String(e))
  }
  async function scan() {
    err('')
    load(true)
    set([])
    showYouTube(undefined)
    pick([])
    filterBy('All')
    search('')
    lock(false)
    try {
      const r = await discover()
      set(r.media)
      showYouTube(r.youtube)
      lock(r.blocked)
      name(r.site)
    } catch (e) {
      report(e)
    } finally {
      load(false)
    }
  }
  async function jobs() {
    pending(((await chrome.storage.session.get('waiting')).waiting || []) as Pending[])
    const ids = (await chrome.storage.local.get('downloadIds')).downloadIds as number[] | undefined
    const matches: Item[][] = []
    for (let i = 0; ids && i < ids.length; i += 24) {
      matches.push(...(await Promise.all(ids.slice(i, i + 24).map((id) => manager.search({ id })))))
    }
    list(matches.flat().filter((i) => i.byExtensionId === chrome.runtime.id))
  }
  useEffect(() => {
    void scan()
    const refresh = () => jobs().catch(report)
    const changed = (delta: chrome.downloads.DownloadDelta) => {
      if (delta.state || delta.paused || delta.error) void refresh()
    }
    manager.onChanged?.addListener(changed)
    void refresh()
    chrome.storage.onChanged?.addListener(refresh)
    return () => {
      manager.onChanged?.removeListener(changed)
      chrome.storage.onChanged?.removeListener(refresh)
    }
  }, [])
  useEffect(() => {
    if (view !== 'Downloads' || !items.some((i) => i.state === 'in_progress')) return
    const tick = setTimeout(() => jobs().catch(report), 1500)
    return () => clearTimeout(tick)
  }, [items, view])
  async function studio(media?: Media, audio = false, range?: Range) {
    let token = ''
    try {
      if (media) {
        const origins = [sitePattern(media.url)]
        if (!(await chrome.permissions.request({ origins })))
          throw Error('Access was declined. Grant this host to import, or save the original file.')
        token = crypto.randomUUID()
        await chrome.storage.session.set({
          [token]: { url: media.url, download: media.audio, audio, range, expires: Date.now() + 300000 },
        })
      }
      await chrome.tabs.create({ url: chrome.runtime.getURL('studio.html') + (token ? '#' + token : '') })
      window.close()
    } catch (e) {
      if (token) await chrome.storage.session.remove(token).catch(() => {})
      report(e)
    }
  }
  async function save(m: Pick<Media, 'url' | 'label' | 'type' | 'subtitle'>) {
    try {
      await command({ type: 'add', ...queueEntry(m) })
      page('Downloads')
      await jobs()
    } catch (e) {
      report(e)
    }
  }
  async function action(fn: () => Promise<unknown>) {
    try {
      await fn()
      await jobs()
    } catch (e) {
      report(e)
    }
  }
  const visible = results.filter((m) => {
    const kind = m.subtitle ? 'Subtitles' : playlist(m) ? 'HLS' : m.audio ? 'Audio' : 'Video'
    return (
      (filter === 'All' || filter === kind) &&
      [m.label, m.quality, m.type, new URL(m.url).hostname, new URL(m.url).pathname]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase())
    )
  })
  const originals = visible.filter((m) => !playlist(m))
  return (
    <main className="popup" aria-label="Qlipix Clipper downloads">
      <div className="row">
        <Brand />
        <button className="secondary" onClick={() => studio()}>
          Open Studio
          <ArrowUpRight />
        </button>
      </div>
      <div className="tabs">
        {['Media', 'Downloads'].map((s) => (
          <button
            key={s}
            aria-pressed={s === view}
            className={s === view ? 'on' : ''}
            onClick={() => {
              err('')
              if (s === 'Downloads') void jobs().catch(report)
              page(s)
            }}
          >
            {s} {s === 'Media' ? results.length : items.length + waiting.length}
          </button>
        ))}
      </div>
      {view === 'Media' ? (
        <>
          <div className="row">
            <small>{loading ? 'Checking active tab…' : site || 'Current tab'}</small>
            <Icon label="Scan again" onClick={scan}>
              <RefreshCw />
            </Icon>
          </div>
          {results.length > 1 && (
            <div className="discovery">
              <div className="row">
                <input
                  type="search"
                  aria-label="Filter media"
                  placeholder="Filter by name or quality"
                  value={query}
                  onChange={(ev) => search(ev.target.value)}
                />
                <select aria-label="Media type" value={filter} onChange={(ev) => filterBy(ev.target.value)}>
                  {['All', 'Video', 'Audio', 'HLS', 'Subtitles'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </div>
              <div className="row">
                <button
                  className="mini"
                  disabled={!originals.length && !selected.length}
                  onClick={() => pick(selected.length ? [] : originals.map((m) => m.url))}
                >
                  {selected.length ? 'Clear' : 'Select files'}
                </button>
                {selected.length > 0 && (
                  <button
                    className="primary"
                    onClick={() =>
                      action(async () => {
                        const items = results
                          .filter((m) => selected.includes(m.url))
                          .map((m) => queueEntry(m))
                        await command({ type: 'batch', items })
                        pick([])
                        page('Downloads')
                      })
                    }
                  >
                    Queue {selected.length} files
                  </button>
                )}
              </div>
              {!visible.length && <p>No matching files.</p>}
            </div>
          )}
          {visible.map((m) => {
            const url = new URL(m.url),
              hls = /\.m3u8$/i.test(url.pathname) || /mpegurl/i.test(m.type)
            const ext = hls
              ? 'HLS'
              : (
                  url.pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1] ||
                  m.type.split('/')[1] ||
                  (m.audio ? 'Audio' : 'Video')
                ).toUpperCase()
            return (
              <article key={m.url}>
                <div className="row">
                  {results.length > 1 && !hls && (
                    <input
                      className="pick-file"
                      type="checkbox"
                      aria-label={'Select ' + m.label}
                      checked={selected.includes(m.url)}
                      onChange={(ev) =>
                        pick(ev.target.checked ? [...selected, m.url] : selected.filter((x) => x !== m.url))
                      }
                    />
                  )}
                  <strong>{m.label}</strong>
                </div>
                <small>{url.hostname}</small>
                <div className="meta">
                  {[ext, m.quality, m.duration ? time(m.duration, false) : '']
                    .filter(Boolean)
                    .join('   ·   ')}
                </div>
                <div className="row">
                  {!hls && (
                    <button className="primary" onClick={() => save(m)}>
                      <ArrowDownToLine />
                      {m.subtitle ? 'Save subtitles' : 'Download'}
                    </button>
                  )}
                  {!m.audio && !m.subtitle && (
                    <>
                      <button className={hls ? 'primary' : 'secondary'} onClick={() => studio(m)}>
                        <Scissors />
                        Trim in Studio
                      </button>
                      <Icon label="Extract audio" onClick={() => studio(m, true)}>
                        <AudioLines />
                      </Icon>
                    </>
                  )}
                </div>
                {hls && !m.audio && <Quality m={m} open={(v) => studio(v)} />}
                {m.audio && hls && (
                  <button className="primary wide" onClick={() => studio(m)}>
                    Fetch audio in Studio
                  </button>
                )}
                <ClipRange media={m} open={(r) => studio(m, false, r)} />
              </article>
            )
          })}
          {youtube && (
            <YouTube
              page={youtube}
              pick={() =>
                chrome.tabs
                  .create({ url: chrome.runtime.getURL('studio.html') + '#youtube' })
                  .then(() => window.close())
                  .catch(report)
              }
            />
          )}
          {!youtube && !loading && !results.length && (
            <div className="empty">
              <MonitorPlay />
              <strong>No downloadable media</strong>
              <p>Play an accessible video and rescan, or open Studio to import a local file.</p>
            </div>
          )}
          {blocked && <p>Protected, restricted or browser-managed streams were skipped.</p>}
        </>
      ) : (
        <>
          {!items.length && !waiting.length && (
            <div className="empty">
              <Download />
              No downloads yet
            </div>
          )}
          {!!waiting.length && <p>Two transfers run at a time. Waiting links clear when Chrome closes.</p>}
          {waiting.map((j, index) => (
            <article key={j.token}>
              <strong>{j.filename}</strong>
              {index > 0 && !j.error && (
                <button
                  className="mini"
                  onClick={() => action(() => command({ type: 'prioritize', token: j.token }))}
                >
                  Move to front
                </button>
              )}
              <small>{j.error || 'Queued'}</small>
              <div className="row">
                {j.error && (
                  <Icon
                    label="Retry queued download"
                    onClick={() => action(() => command({ type: 'retry', token: j.token }))}
                  >
                    <RotateCcw />
                  </Icon>
                )}
                <Icon
                  label="Remove from queue"
                  onClick={() => action(() => command({ type: 'remove', token: j.token }))}
                >
                  <X />
                </Icon>
              </div>
            </article>
          ))}
          {items.map((i) => (
            <article key={i.id}>
              <strong>{i.filename.split(/[\\/]/).pop()}</strong>
              <small>
                {i.paused ? 'Paused' : i.state.replace('_', ' ')} · {bytes(i.bytesReceived)}{' '}
                {i.totalBytes > 0 ? 'of ' + bytes(i.totalBytes) : ''} {i.error}
              </small>
              {i.state === 'in_progress' && (
                <progress
                  aria-label="Download progress"
                  max={i.totalBytes > 0 ? i.totalBytes : 1}
                  value={i.totalBytes > 0 ? i.bytesReceived : undefined}
                />
              )}
              <div className="row">
                {i.state === 'in_progress' && !i.paused && (
                  <Icon label="Pause" onClick={() => action(() => manager.pause(i.id))}>
                    <Pause />
                  </Icon>
                )}
                {i.canResume && (
                  <Icon label="Resume" onClick={() => action(() => manager.resume(i.id))}>
                    <Play />
                  </Icon>
                )}
                {i.state === 'in_progress' && (
                  <Icon label="Cancel" onClick={() => action(() => manager.cancel(i.id))}>
                    <Square />
                  </Icon>
                )}
                {i.state === 'complete' && (
                  <Icon label="Show in folder" onClick={() => manager.show(i.id)}>
                    <Folder />
                  </Icon>
                )}
                {i.state === 'interrupted' && !i.canResume && (
                  <Icon label="Retry" onClick={() => save({ url: i.url, label: 'Qlipix', type: i.mime })}>
                    <RotateCcw />
                  </Icon>
                )}
                {i.state !== 'in_progress' && (
                  <Icon
                    label="Hide from list"
                    onClick={() => action(() => command({ type: 'hide', id: i.id }))}
                  >
                    <X />
                  </Icon>
                )}
              </div>
            </article>
          ))}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        <ShieldCheck />
        Save only media you have permission to use.
      </footer>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<Popup />)
