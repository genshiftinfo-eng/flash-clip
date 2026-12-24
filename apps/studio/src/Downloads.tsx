import { useEffect, useRef, useState } from 'react'
import { DownloadSimple, FileArchive, FilmStrip, MusicNotes, Trash } from '@phosphor-icons/react'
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
    throw Error('Host permission declined.')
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
      if (!Object.keys(result).length) report('Using automatic quality.')
    } catch (e) {
      report(e instanceof Error ? e.message : 'Unable to read playlist.')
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
      if (links.length !== 1) throw Error('Enter one link.')
      await permission(links)
      const r = await fetchMedia(links[0], AbortSignal.any([ctrl.signal, AbortSignal.timeout(25000)]))
      const reader = r.body!.getReader()
      let markup = ''
      try {
        if (!/html|xml|rss|atom|text\/plain/i.test(r.headers.get('content-type') || ''))
          throw Error('Use Fetch for a direct file.')
        const decoder = new TextDecoder()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          markup += decoder.decode(value, { stream: true })
          if (markup.length > 4000000) throw Error('Page too large.')
        }
        markup += decoder.decode()
      } finally {
        await reader.cancel().catch(() => {})
      }
      const { media } = inspectMarkup(markup, r.url)
      const found = media.filter((m) => !m.subtitle)
      if (!found.length) throw Error('No media found.')
      list(found)
    } catch (e) {
      report(
        e instanceof TypeError
          ? 'Cross-origin access blocked.'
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
          ? 'Enter one URL per line.'
          : e instanceof Error
            ? e.message
            : 'Check links.',
      )
    }
    await work('Fetching media', async (signal, progress) => {
      const failures: string[] = [],
        issues: string[] = []
      for (const [i, url] of urls.entries()) {
        signal.throwIfAborted()
        const prefix = urls.length > 1 ? i + 1 + ' / ' + urls.length + ' · ' : ''
        progress(prefix + 'Fetching')
        try {
          await saveMedia(url, signal, (s, f) => progress(prefix + s, f), useLocal && local(url))
        } catch (e) {
          signal.throwIfAborted()
          failures.push(url)
          const issue =
            e instanceof TypeError
              ? 'Blocked or unavailable.'
              : e instanceof Error
                ? e.message
                : 'Unavailable.'
          issues.push(new URL(url).hostname + ' · ' + issue)
        } finally {
          await refresh()
        }
      }
      write(failures.join('\n'))
      choose('')
      qualities({})
      showErrors(issues)
      if (failures.length) report(failures.length + ' failed.')
      else c.toast('Saved on device.')
    })
  }

  return (
    <>
      <div className="panel-section">
        <textarea
          aria-label="Media links"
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
            <button type="button" className="secondary wide" onClick={scan} disabled={fetching}>
              {fetching ? 'Scanning…' : 'Scan page'}
            </button>
          )}
        {!!sources.length && (
          <>
            <div className="row">
              <span className="section-title">Found ({sources.length})</span>
              <button
                type="button"
                className="mini"
                onClick={() => pick(picks.length ? [] : sources.map((m) => m.url))}
              >
                {picks.length ? 'Clear' : 'All'}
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
            <button
              type="button"
              className="primary wide"
              disabled={!picks.length}
              onClick={() => reset(picks.join('\n'))}
            >
              Use {picks.length} selected
            </button>
          </>
        )}
        {/^https?:\/\/[^\s]+\.m3u8(?:[?#][^\s]*)?$/i.test(raw.trim()) &&
          (Object.keys(options).length ? (
            <div>
              <label>Quality</label>
              <Select
                label="Stream quality"
                options={{ '': 'Automatic', ...options }}
                value={quality}
                change={choose}
              />
            </div>
          ) : (
            <button type="button" className="wide secondary" disabled={fetching} onClick={check}>
              {fetching ? 'Checking…' : 'Check qualities'}
            </button>
          ))}
        {!sources.length && (
          <button type="button" className="wide primary" onClick={() => start()} disabled={!raw.trim() || fetching}>
            <DownloadSimple size={15} weight="regular" />
            Fetch
          </button>
        )}
        {message && <small role="alert">{message}</small>}
        {!!errors.length && (
          <div className="panel-section">
            {errors.map((item) => (
              <small key={item}>{item}</small>
            ))}
          </div>
        )}
        {!!errors.length && parseLinks(raw).some(local) && (
          <button type="button" className="secondary wide" onClick={() => start(true)} disabled={fetching}>
            Retry locally
          </button>
        )}
      </div>

      <div className="panel-section">
        <div className="row">
          <span className="section-title">On device</span>
          {completed.length > 1 && (
            <button
              type="button"
              className="mini"
              onClick={() => work('Creating ZIP', (signal, progress) => saveZip(completed, signal, progress))}
            >
              <FileArchive size={13} weight="regular" />
              ZIP
            </button>
          )}
        </div>
        {!completed.length && <div className="empty-state">No downloads</div>}
        {completed.map((j) => (
          <div className="job-row" key={j.id}>
            <div className="row">
              <strong title={j.name}>{j.name}</strong>
              <Icon label="Remove" onClick={() => erase(j)}>
                <Trash size={15} weight="regular" />
              </Icon>
            </div>
            <small>
              {j.video ? <FilmStrip size={14} weight="regular" /> : <MusicNotes size={14} weight="regular" />}{' '}
              {bytes(j.size!)}
            </small>
            <div className="row">
              <button
                type="button"
                className="secondary wide"
                onClick={() =>
                  read(j.id)
                    .then((blob) => download(blob, j.name))
                    .catch(() => c.toast('File unavailable.'))
                }
              >
                Save
              </button>
              {j.video && (
                <button
                  type="button"
                  className="secondary wide"
                  onClick={() =>
                    read(j.id)
                      .then((blob) => ingest([new File([blob], j.name)]))
                      .catch(() => c.toast('File unavailable.'))
                  }
                >
                  Open
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
