import { clamp, type Clip, type Info, type Word } from '../shared/model'

// Rank real time windows from signal energy, spoken words and sentence boundaries.
// Values are relative to this recording and do not predict engagement.
export function localHighlights(info: Info, words: Word[], count: number, seconds: number): Clip[] {
  const { duration: d, peaks } = info
  if (!words.length && !peaks.some((v) => v > 0))
    throw Error('Add a transcript or import a video with audible sound first.')
  const length = Math.min(d, seconds)
  const candidates: { start: number; end: number; name: string; weight: number }[] = []
  const intervals = Math.max(2, Math.min(2048, Math.ceil((d / length) * 16)))
  let left = 0,
    right = 0
  for (let i = 0; i <= intervals; i++) {
    const a = (i * (d - length)) / intervals,
      b = a + length
    while (left < words.length && words[left].end <= a) left++
    while (right < words.length && words[right].start < b) right++
    const first = words[left],
      last = words[right - 1]
    const segment = peaks.slice(Math.floor((a / d) * peaks.length), Math.ceil((b / d) * peaks.length))
    const rms = Math.sqrt(segment.reduce((sum, x) => sum + x * x, 0) / Math.max(1, segment.length))
    const range = segment.length ? Math.max(...segment) - Math.min(...segment) : 0
    let weight = rms * 0.65 + range * 0.35
    let start = a,
      end = b,
      name = ''
    if (first && last && right > left) {
      const sentence = /[.!?؟。।]$/
      weight += Math.min(1, (right - left) / length / 3)
      if (left === 0 || sentence.test(words[left - 1].text) || first.start - words[left - 1].end > 0.55)
        weight += 0.45
      if (right === words.length || sentence.test(last.text) || words[right].start - last.end > 0.55)
        weight += 0.45
      start = clamp(first.start - 0.08, 0, d)
      end = clamp(last.end + 0.14, 0, d)
      name = words
        .slice(left, Math.min(right, left + 6))
        .map((w) => w.text)
        .join(' ')
    }
    candidates.push({ start, end, name, weight })
  }
  const selected: Clip[] = []
  for (const c of candidates.sort((a, b) => b.weight - a.weight)) {
    if (selected.length >= count) break
    if (c.end <= c.start || selected.some((s) => c.start < s.end && c.end > s.start)) continue
    selected.push({
      id: crypto.randomUUID(),
      name: c.name || 'Highlight ' + (selected.length + 1),
      start: c.start,
      end: c.end,
      reason: c.name
        ? 'Selected using speech density, pauses and audio dynamics.'
        : 'Selected using loudness and dynamic range.',
    })
  }
  return selected
}

// Conservatively cut quiet runs from a selection. Preserve short pauses and
// breathing room on both sides of each cut. A peak bin is the minimum precision.
export function audibleRanges(
  info: Info,
  r: { start: number; end: number },
  threshold: number,
  pause: number,
) {
  const { peaks, duration, fps } = info,
    period = duration / peaks.length
  const result: { start: number; end: number }[] = []
  if (!peaks.length || period > pause) return result
  const pad = Math.min(0.11, pause * 0.2)
  let start = r.start,
    quiet: number | undefined
  const add = (end: number) => {
    if (end - start >= Math.max(1 / fps, 0.18)) result.push({ start, end })
  }
  for (let i = Math.floor(r.start / period); i * period < r.end && i < peaks.length; i++) {
    const t = Math.max(r.start, i * period)
    if (peaks[i] <= threshold) quiet ??= t
    else if (quiet !== undefined) {
      if (t - quiet >= pause) {
        if (quiet > start) add(quiet + pad)
        start = t - pad
      }
      quiet = undefined
    }
  }
  if (quiet === undefined || r.end - quiet < pause) add(r.end)
  else if (quiet > start) add(quiet + pad)
  return result
}
