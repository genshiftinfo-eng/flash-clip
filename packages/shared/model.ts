import { z } from 'zod'

export type Range = { start: number; end: number }
export type Word = Range & { text: string }
export type Clip = Range & { id: string; name: string; reason?: string; score?: number }
export type Info = {
  duration: number
  width: number
  height: number
  fps: number
  audio: boolean
  codec: string
  thumbs: string[]
  peaks: number[]
  focus: number[]
}
export type Asset = { id: string; name: string; bytes: number; info: Info }
export type Framing = { ratio: string; mode: 'Auto' | 'Fill' | 'Fit'; x: number; y: number; zoom: number }
export type Layer = Range & {
  id: string
  offset: number
  x: number
  y: number
  scale: number
  opacity: number
}
export function layerBox(layer: Layer, aspect: number, width: number, height: number) {
  const w = Math.min(width, height * aspect) * layer.scale
  const h = w / aspect
  return { x: (width - w) * layer.x, y: (height - h) * layer.y, w, h }
}
export type Edit = {
  layer?: Layer
  range: Range
  clips: Clip[]
  frame: Framing
  words: Word[]
  phraseLength?: number
  style: number
  size: number
  position: number
  captions: boolean
  muted: boolean
  title: string
  titleUntil: number
  language: string
}
export type Project = { revision?: string; asset: Asset; edit: Edit; modified: number }
export type Format = 'MP4' | 'WebM' | 'Copy' | 'M4A' | 'WAV'
export type Render = {
  joined?: boolean
  asset: Asset
  edit: Edit
  format: Format
  quality: 'Medium' | 'High' | 'Very high'
  resolution: number
}
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
export const basename = (name: string) => name.replace(/\.[^.]+$/, '')
export const safeName = (name: string) =>
  Array.from(name, (c) => (c.charCodeAt(0) < 32 || /[\u202a-\u202e\u2066-\u2069]/u.test(c) ? '-' : c))
    .join('')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 150) || 'Flash Clip'
export function time(t: number, ms = true) {
  const n = Math.max(0, Math.round(t * 1000)),
    pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
  const h = pad(n / 3600000),
    m = pad((n / 60000) % 60),
    s = pad((n / 1000) % 60)
  return (ms || h !== '00' ? h + ':' : '') + m + ':' + s + (ms ? '.' + String(n % 1000).padStart(3, '0') : '')
}
export function parse(t: string) {
  const s = t.trim().replace(',', '.')
  if (!/^(?:\d+:){0,2}\d+(?:\.\d+)?$/.test(s)) return NaN
  return s.split(':').reduce((a, n) => a * 60 + Number(n), 0)
}
export function bound(r: Range, d: number, frame = 0.001) {
  const start = clamp(r.start, 0, Math.max(d - frame, 0))
  return { start, end: clamp(r.end, Math.min(d, start + frame), d) }
}
export function bytes(n: number) {
  return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB'
}
export const initialFrame: Framing = { ratio: 'Source', mode: 'Auto', x: 0.5, y: 0.5, zoom: 1 }
export function newEdit(duration: number): Edit {
  return {
    range: { start: 0, end: duration },
    clips: [],
    frame: initialFrame,
    words: [],
    style: 60,
    size: 1,
    position: 79,
    captions: true,
    muted: false,
    title: '',
    titleUntil: 3,
    language: 'auto',
  }
}
export function dimensions(info: Info, frame: Framing, height = 0) {
  const [w, h] = frame.ratio.split(':').map(Number),
    ratio = w / h || info.width / info.height
  const H = height || Math.min(info.width / ratio, info.height)
  const even = (x: number) => Math.max(2, Math.round(x / 2) * 2)
  return { w: even(H * ratio), h: even(H) }
}
export function place(info: Info, frame: Framing, t: number, w: number, h: number) {
  const fit = frame.mode === 'Fit',
    auto = frame.mode === 'Auto',
    p = info.focus
  const scale = (fit ? Math.min : Math.max)(w / info.width, h / info.height) * frame.zoom
  const dw = info.width * scale,
    dh = info.height * scale
  const idx = clamp((t / info.duration) * p.length - 0.5, 0, Math.max(0, p.length - 1)),
    i = Math.floor(idx)
  const fx = p.length ? p[i] + ((p[i + 1] ?? p[i]) - p[i]) * (idx - i) : 0.5
  const x = auto && dw > w ? clamp((fx * dw - w / 2) / (dw - w), 0, 1) : auto ? 0.5 : frame.x
  return { x: (w - dw) * x, y: (h - dh) * (auto ? 0.5 : frame.y), dw, dh }
}
export function validMediaUrl(value: string) {
  const u = new URL(value)
  if (!/^https?:$/.test(u.protocol) || u.password || u.username)
    throw Error('Use a direct HTTP or HTTPS media URL.')
  if (
    /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|googlevideo\.com)$/i.test(
      u.hostname.replace(/\.+$/, ''),
    )
  )
    throw Error('This platform does not allow downloading here. Import an authorized local copy.')
  if (/\.mpd$/i.test(u.pathname))
    throw Error('DASH manifests are unsupported. Try an authorized direct file.')
  return u.href
}
const r = { start: z.number().nonnegative(), end: z.number().positive() }
const unit = z.number().min(0).max(1)
export const projectSchema = z.object({
  layer: z
    .object({
      ...r,
      id: z.string().uuid(),
      offset: z.number().nonnegative(),
      x: unit,
      y: unit,
      opacity: unit,
      scale: unit.min(0.05),
    })
    .optional(),
  range: z.object(r),
  clips: z.array(
    z.object({
      ...r,
      id: z.string(),
      name: z.string(),
      reason: z.string().optional(),
      score: z.number().optional(),
    }),
  ),
  frame: z.object({
    ratio: z.enum(['Source', '16:9', '9:16', '1:1', '4:5', '4:3', '21:9']),
    mode: z.enum(['Auto', 'Fill', 'Fit']),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    zoom: z.number().min(1).max(4),
  }),
  words: z.array(z.object({ ...r, text: z.string() })),
  phraseLength: z.number().int().min(1).max(8).optional(),
  style: z.number().int().min(0).max(71),
  size: z.number().min(0.4).max(3),
  position: z.number().min(0).max(100),
  captions: z.boolean(),
  muted: z.boolean(),
  title: z.string(),
  titleUntil: z.number().nonnegative(),
  language: z.string(),
})
export function readEdit(json: string, d: number) {
  const e = projectSchema.parse(JSON.parse(json))
  if (
    [e.range, ...e.clips, ...e.words, ...(e.layer ? [e.layer] : [])].some(
      (r) => r.start >= r.end || r.end > d + 0.01,
    )
  )
    throw Error('Edit times are outside this source.')
  if (new Set(e.clips.map((c) => c.id)).size !== e.clips.length || e.clips.some((c) => !c.id.trim()))
    throw Error('Clip identifiers must be unique.')
  if (e.words.some((w, i) => !w.text.trim() || (i > 0 && w.start < e.words[i - 1].start)))
    throw Error('Caption words must be nonempty and ordered by time.')
  return e
}
