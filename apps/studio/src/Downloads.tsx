import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Check, Film, Music2, Trash2, FolderArchive } from 'lucide-react'
import { sitePattern, inspectMarkup, type Media } from '../../extension/detect'
import { bytes } from '../../../packages/shared/model'
import { download, read, type Job } from '../../../packages/storage'
import { parseLinks, saveMedia, saveZip } from '../../../packages/storage/downloads'
import { inspectVariants, fetchMedia } from '../../../packages/media-core/transfer'
import { extension, type Work } from './useMedia'
import { Icon, Select, type Controls } from './common'

export async function permission(links: string[]) {
  if (!extension) return
  const origins = [...new Set(links.map(sitePattern))]
  if (!(await chrome.permissions.request({ origins })))
    throw Error('Access declined. Allow the selected media hosts or import local files.')
}
export function Downloads({
  work,
  c,
  jobs,
  erase,
  refresh,
  ingest,
}: {
  work: Work
  c: Controls
  jobs: Job[]
  erase: (j: Job) => void
  refresh: () => Promise<void>
  ingest: (a: File[]) => void
}) {
  const [raw, write] = useState(''),
    [message, report] = useState(''),
    [quality, choose] = useState(''),
    [options, qualities] = useState<Record<string, string>>({})
  const [hosts, allow] = useState<string[]>([])
  const [sources, list] = useState<Media[]>([])
  const [picks, pick] = useState<string[]>([])
  const [errors, showErrors] = useState<string[]>([])
  useEffect(() => {
    if (extension || !['127.0.0.1', 'localhost'].includes(location.hostname)) return
    const ctrl = new AbortController()
    fetch('/_local/media', {
      headers: { 'X-Flash-Clip': 'direct' },
      signal: ctrl.signal,
      credentials: 'omit',
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((arr) => {
        if (Array.isArray(arr)) allow(arr)
      })
      .catch(() => {})
    return () => ctrl.abort()
  }, [])
  const local = (url: string) => {
    const u = new URL(url)
    return u.protocol === 'https:' && !u.port && hosts.includes(u.hostname) && !/[.]m3u8$/i.test(u.pathname)
  }
  function reset(value: string) {
    write(value)
    showErrors([])
    list([])
    pick([])
    choose('')
    qualities({})
    report('')
  }
  const completed = jobs.filter((j) => j.source === 'download' && j.size)
  const [fetching, loading] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  async function check() {
    const ctrl = (pending.current = new AbortController())
    loading(true)
    report('')
    try {
      const links = parseLinks(raw)
      await permission(links)
      const result = await inspectVariants(links[0], ctrl.signal)
      qualities(result)
      if (!Object.keys(result).length)
        report('Use automatic quality for this playlist. It may use separate audio.')
    } catch (e) {
      report(e instanceof Error ? e.message : 'Check playlist permissions.')
    } finally {
      loading(false)
    }
  }
  async function scan() {
    const ctrl = (pending.current = new AbortController())
    loading(true)
    reset(raw)
    try {
      const links = parseLinks(raw)
      if (links.length !== 1) throw Error('Enter one page or feed link.')
      await permission(links)
      const r = await fetchMedia(links[0], AbortSignal.any([ctrl.signal, AbortSignal.timeout(25000)]))
      const reader = r.body!.getReader()
      let markup = ''
      try {
        if (!/html|xml|rss|atom|text\/plain/i.test(r.headers.get('content-type') || ''))
          throw Error('Use Fetch media for a direct file.')
        const decoder = new TextDecoder()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          markup += decoder.decode(value, { stream: true })
          if (markup.length > 4000000)
            throw Error('Page is too large to scan in-browser. Paste a direct media or HLS link instead.')
        }
        markup += decoder.decode()
      } finally {
        await reader.cancel().catch(() => {})
      }
      const { media } = inspectMarkup(markup, r.url)
      const found = media.filter((m) => !m.subtitle)
      if (!found.length)
        throw Error('No direct media files found on this page. Paste a direct MP4, WebM, or HLS (.m3u8) URL.')
      list(found)
    } catch (e) {
      report(
        e instanceof TypeError
          ? 'This page blocked cross-origin reading. Paste a direct media link or import a local file.'
          : e instanceof Error
            ? e.message
            : 'Unable to read page.',
      )
    } finally {
      loading(false)
    }
  }
  async function start(useLocal = false) {
    showErrors([])
    report('')
    let urls: string[]
    try {
      urls = parseLinks(quality || raw)
      await permission(urls)
    } catch (e) {
      return report(
        e instanceof TypeError
          ? 'Use one complete HTTP or HTTPS link per line.'
          : e instanceof Error
            ? e.message
            : 'Check the links.',
      )
    }
    await work('Connecting to media', async (signal, progress) => {
      const failures: string[] = [],
        issues: string[] = []
      for (const [i, url] of urls.entries()) {
        signal.throwIfAborted()
        const prefix = urls.length > 1 ? i + 1 + ' / ' + urls.length + ' · ' : ''
        progress(prefix + 'Checking source')
        try {
          await saveMedia(url, signal, (s, f) => progress(prefix + s, f), useLocal && local(url))
        } catch (e) {
          signal.throwIfAborted()
          failures.push(url)
          const issue =
            e instanceof TypeError
              ? 'Host unavailable or cross-origin access blocked. Use a direct CORS-enabled URL or import a local file.'
              : e instanceof Error
                ? e.message
                : 'Source unavailable.'
          issues.push('#' + (i + 1) + ' · ' + new URL(url).hostname + ' · ' + issue)
        } finally {
          await refresh()
        }
      }
      write(failures.join('\n'))
      choose('')
      qualities({})
      showErrors(issues)
      if (failures.length) report(failures.length + ' failed. Failed links remain above for retry.')
      else c.toast('Media tracks found. Save or edit below.')
    })
  }
  return (
    <>
      <h2 className="panel-title">Downloads</h2>
      <p>Paste media links, one per line. Or scan a public page or podcast feed.</p>
      {!extension && (
        <div className="row demo-actions">
          <button
            className="mini"
            disabled={fetching}
            onClick={() => {
              reset(
                ['/examples/Orbit-360p.mp4', '/examples/Soundtrack.m4a']
                  .map((path) => location.origin + path)
                  .join('\n'),
              )
              choose('')
              qualities({})
              report('')
            }}
          >
            Try sample batch
          </button>
          <button
            className="mini"
            disabled={fetching}
            onClick={() => {
              reset(location.origin + '/examples/orbit.m3u8')
              choose('')
              qualities({})
              report('')
            }}
          >
            Try HLS
          </button>
        </div>
      )}
      <textarea
        className="links-input"
        aria-label="Download links"
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        disabled={fetching}
        placeholder="https://…"
        value={raw}
        onChange={(ev) => reset(ev.target.value)}
      />
      {raw.trim() &&
        !raw.trim().includes('\n') &&
        !sources.length &&
        !/\.(mp4|m4a|mp3|wav|webm|m3u8|ogg|aac|mov|flac)(?:[?#]|$)/i.test(raw.trim()) && (
          <button className="secondary wide" onClick={scan} disabled={fetching}>
            {fetching ? 'Scanning…' : 'Scan page or feed'}
          </button>
        )}
      {!!sources.length && (
        <>
          <div className="row">
            <h3>Found {sources.length}</h3>
            <button className="mini" onClick={() => pick(picks.length ? [] : sources.map((m) => m.url))}>
              {picks.length ? 'Clear' : 'Select all'}
            </button>
          </div>
          <div className="feed-sources">
            {sources.map((m) => {
              const u = new URL(m.url)
              return (
                <label key={m.url}>
                  <input
                    type="checkbox"
                    checked={picks.includes(m.url)}
                    onChange={(ev) =>
                      pick(ev.target.checked ? [...picks, m.url] : picks.filter((x) => x !== m.url))
                    }
                  />
                  <span>
                    <strong>{m.label}</strong>
                    <small>
                      {u.hostname} · {m.quality || u.pathname.split('/').at(-1)}
                    </small>
                  </span>
                </label>
              )
            })}
          </div>
          <button className="primary wide" disabled={!picks.length} onClick={() => reset(picks.join('\n'))}>
            Use {picks.length} selected links
          </button>
        </>
      )}
      {/^https?:\/\/[^\s]+\.m3u8(?:[?#][^\s]*)?$/i.test(raw.trim()) &&
        (Object.keys(options).length ? (
          <>
            <label>Quality</label>
            <Select
              label="Stream quality"
              options={{ '': 'Automatic', ...options }}
              value={quality}
              change={choose}
            />
          </>
        ) : (
          <button className="wide secondary" disabled={fetching} onClick={check}>
            {fetching ? 'Checking playlist…' : 'Check available qualities'}
          </button>
        ))}
      {!sources.length && (
        <button className="wide primary" onClick={() => start()} disabled={!raw.trim() || fetching}>
          <ArrowDownToLine />
          Fetch media
        </button>
      )}
      {message && <p role="alert">{message}</p>}
      {!!errors.length && (
        <div className="link-errors">
          {errors.map((item) => (
            <p key={item}>{item}</p>
          ))}
        </div>
      )}
      {!!errors.length && parseLinks(raw).some(local) && (
        <button className="secondary wide" onClick={() => start(true)} disabled={fetching}>
          Retry with local helper
        </button>
      )}
      {!!hosts.length && (
        <p>Local helper enabled for {hosts.join(', ')}. Use Retry after a blocked HTTPS transfer.</p>
      )}
      <p>Only use authorized media. Files stay in this browser until you save or remove them.</p>
      <hr />
      <div className="row">
        <h3>
          On device <span className="badge">{completed.length}</span>
        </h3>
        {completed.length > 1 && (
          <button
            className="mini"
            onClick={() => work('Creating ZIP', (signal, progress) => saveZip(completed, signal, progress))}
          >
            <FolderArchive />
            Save ZIP
          </button>
        )}
      </div>
      {!completed.length && (
        <div className="empty">
          <ArrowDownToLine />
          <strong>No downloads yet</strong>
          <p>Paste an authorized direct video, audio, or HLS (.m3u8) link above.</p>
        </div>
      )}
      {completed.map((j) => (
        <section className="job" key={j.id}>
          <div className="row">
            <strong title={j.name}>{j.name}</strong>
            <Icon label="Remove download" onClick={() => erase(j)}>
              <Trash2 />
            </Icon>
          </div>
          <small>
            {j.video ? <Film /> : <Music2 />} {bytes(j.size!)} · <Check /> Tracks found
          </small>
          <div className="row">
            <button
              className="secondary wide"
              onClick={() =>
                read(j.id)
                  .then((blob) => download(blob, j.name))
                  .catch(() => c.toast('File unavailable. Fetch the link again.'))
              }
            >
              Save file
            </button>
            {j.video && (
              <button
                className="secondary wide"
                onClick={() =>
                  read(j.id)
                    .then((blob) => ingest([new File([blob], j.name)]))
                    .catch(() => c.toast('File unavailable. Fetch the link again.'))
                }
              >
                Edit video
              </button>
            )}
          </div>
        </section>
      ))}
    </>
  )
}
