import { useState } from 'react'
import { inspectVariants } from '../../packages/media-core/transfer'
import { Select } from '../studio/src/common'
import { sitePattern, type Media } from './detect'
export function Quality({ m, open }: { m: Media; open: (v: Media) => void }) {
  const [available, options] = useState<Record<string, string>>({})
  const [entry, select] = useState('')
  const [error, report] = useState('')
  const [busy, working] = useState(false)
  async function load() {
    working(true)
    report('')
    try {
      if (!(await chrome.permissions.request({ origins: [sitePattern(m.url)] })))
        throw Error('Host permission declined.')
      const result = await inspectVariants(m.url, AbortSignal.timeout(20000))
      if (!Object.keys(result).length) report('Use automatic quality for this playlist.')
      else {
        options(result)
        select(Object.keys(result)[0])
      }
    } catch (e) {
      report(e instanceof Error ? e.message : 'Playlist unavailable')
    } finally {
      working(false)
    }
  }
  return (
    <>
      {entry ? (
        <>
          <Select label="Stream quality" options={available} value={entry} change={select} />
          <button className="secondary wide" onClick={() => open({ ...m, url: entry })}>
            Open selected quality
          </button>
        </>
      ) : (
        <button className="range-toggle" disabled={busy} onClick={load}>
          {busy ? 'Reading playlist…' : 'Choose stream quality'}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
