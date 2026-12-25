import { clamp, type CaptionBackground } from '../shared/model'
import {
  needsDarkInkOnCaptionBg,
  paintCaptionBgCentered,
  resolveCaptionBg,
} from './background'
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export const collection = [
  ['Spotlight', 'Inter', 850, 1.09, false],
  ['After hours', 'Playfair', 700, 1.24, false],
  ['Match point', 'Condensed', 800, 1.55, true],
  ['On the record', 'Mono', 700, 0.86, true],
  ['Cutout', 'Inter', 900, 1.09, true],
  ['First light', 'Inter', 700, 1.22, false],
  ['Off script', 'Playfair', 800, 1.17, false],
  ['Rush', 'Condensed', 800, 1.7, true],
  ['Underline', 'Inter', 800, 1.08, false],
  ['Courier', 'Mono', 600, 0.94, false],
  ['Nastaliq glow', 'Nastaliq', 650, 1, false],
  ['Headline', 'Condensed', 800, 1.35, true],
] as const
export const signature = collection.map(([name, font, weight, scale, upper], k) => ({
  name,
  font,
  weight,
  scale,
  upper,
  group: 12 + k,
  anim: 5 + k,
  box: 0,
}))

// All geometry is in local type units. A single transform scales the composition
// to its safe area, including diacritics, animation travel and longest line.
export function motion(
  ctx: Context,
  texts: string[],
  index: number,
  elapsed: number,
  progress: number,
  id: number,
  size: number,
  position: number,
  fontOverride?: string,
  captionBg?: CaptionBackground,
) {
  const spec = signature[id]
  if (!spec || !texts.length) return
  const bg = resolveCaptionBg(captionBg)
  const w = ctx.canvas.width,
    h = ctx.canvas.height
  const rtl = texts.some((t) => /[\u0600-\u08ff]/.test(t))
  const px = Math.min(w * 0.096, h * 0.08) * size * spec.scale
  const stacked = [1, 2, 5, 11].includes(id) && texts.length > 1
  const split = stacked ? (id === 1 || id === 11 ? texts.length - 1 : Math.ceil(texts.length / 2)) : 0
  const rise = 1 - Math.pow(1 - clamp(elapsed / 0.18, 0, 1), 3)
  const bounce = 1 - 0.16 * Math.exp(-elapsed * 19) * Math.cos(elapsed * 25)
  ctx.save()
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.direction = rtl ? 'rtl' : 'ltr'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const rows = (stacked ? [texts.slice(0, split), texts.slice(split)] : [texts]).map((row, r) => {
    const kicker = r === 0 && stacked && (id === 1 || id === 11)
    const serif = id === 5 && r === 1
    const face = rtl
      ? 'Nastaliq'
      : fontOverride
        ? `"${fontOverride}"`
        : kicker
          ? 'Mono'
          : serif
            ? 'Playfair'
            : spec.font
    const weight = rtl ? 650 : kicker ? 550 : serif ? 800 : spec.weight
    const letters = row.map((s) => (spec.upper || kicker ? s.toUpperCase() : s))
    const em = px * (kicker ? 0.56 : 1)
    const font = weight + ' ' + em + 'px ' + face + ', Inter, Nastaliq, Bengali, Devanagari, sans-serif'
    ctx.font = font
    const widths = letters.map((x) => ctx.measureText(x).width)
    const gap = em * (id === 0 || id === 4 || id === 10 ? 0.45 : 0.26)
    const width = widths.reduce((a, v) => a + v, 0) + gap * (row.length - 1)
    const height = em * (rtl ? 2.5 : id === 2 ? 1.04 : kicker ? 1.4 : 1.28)
    return { font, letters, widths, gap, width, em, height }
  })
  const width = Math.max(...rows.map((r) => r.width))
  const height = rows.reduce((n, r) => n + r.height, 0)
  const scale = Math.min(1, (w * 0.92) / (width + px * 1.2), (h * 0.86) / (height + px * 0.6))
  const margin = (height * 0.5 + px * 0.28) * scale
  ctx.translate(w * 0.5, clamp((position * h) / 100, margin, h - margin))
  ctx.scale(scale, scale)
  const panel = (x: number, y: number, bw: number, bh: number, r: number, fill: string) => {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.roundRect(x - bw / 2, y - bh / 2, bw, bh, r)
    ctx.fill()
  }
  if (bg.enabled && bg.mode === 'phrase') {
    paintCaptionBgCentered(ctx, 0, 0, width, height, px, bg)
  }
  if (id === 3) {
    const barSpan = width + px * 0.36
    const m = barSpan * ((index + progress) / texts.length)
    panel((m - barSpan) / 2, height / 2 + px * 0.14, m, px * 0.075, px * 0.03, '#fff')
  }
  if (id === 7 && !rtl) ctx.transform(1, 0, -0.14, 1, 0, 0)
  let top = -height / 2,
    offset = 0
  for (const row of rows) {
    const { em, letters, widths, font } = row
    const y = top + row.height * 0.5
    top += row.height
    ctx.font = font
    const lineActive = index >= offset && index < offset + letters.length
    if (bg.enabled && bg.mode === 'line') {
      paintCaptionBgCentered(ctx, 0, y, row.width, row.height * 0.86, em, bg)
    }
    let x = -row.width / 2
    for (const [n, word] of letters.entries()) {
      const i = n + offset,
        hot = i === index,
        bw = widths[n]
      const cx = (x + bw / 2) * (rtl ? -1 : 1)
      x += bw + row.gap
      ctx.save()
      ctx.translate(cx, y)
      if (hot) {
        if ([0, 2, 7].includes(id)) ctx.scale(bounce, bounce)
        if ([1, 5, 6, 10, 11].includes(id)) ctx.translate(0, (1 - rise) * em * 0.23)
        if (id === 7) ctx.translate((rise - 1) * em * 0.32, 0)
      }
      if (id === 4 && !rtl) ctx.rotate((i % 2 ? 1 : -1) * (hot ? 0.05 : 0.022))
      if (bg.enabled && bg.mode === 'word' && hot) {
        paintCaptionBgCentered(ctx, 0, 0, bw, em * (rtl ? 2.05 : 1.14), em, bg)
      }
      const wordHasBg = bg.enabled && (bg.mode !== 'word' || hot)
      const reverse = wordHasBg && needsDarkInkOnCaptionBg(bg)
      if (!reverse) {
        ctx.shadowColor = id === 10 && hot ? '#fff' : '#000'
        ctx.shadowBlur = em * (id === 10 ? 0.25 : 0.14) * scale
        ctx.shadowOffsetY = em * 0.035 * scale
        ctx.strokeStyle = '#090909cc'
        ctx.lineWidth = em * (id === 7 ? 0.14 : 0.075)
        ctx.strokeText(word, 0, 0)
      }
      if (hot && id === 6 && !rtl) ctx.transform(1, 0, -0.18, 1, 0, 0)
      if (!hot) {
        if (id === 0 || id === 4 || id === 10 || id === 7 || id === 6) ctx.globalAlpha = 0.62
        if ((id === 5 || id === 1) && !lineActive) ctx.globalAlpha = 0.72
        if (id === 9 && i > index) ctx.globalAlpha = 0.25
      }
      ctx.fillStyle = reverse ? '#09090b' : '#fff'
      if (id === 2 && !hot && !rtl) {
        ctx.shadowBlur = 0
        ctx.lineWidth = em * 0.037
        ctx.strokeStyle = reverse ? '#09090b' : 'white'
        ctx.strokeText(word, 0, 0)
      } else ctx.fillText(word, 0, 0)
      if (hot && (id === 8 || id === 6 || id === 9 || id === 5)) {
        const length = id === 9 ? em * 0.14 : bw * (id === 8 ? progress : rise)
        const direction = rtl ? -1 : 1
        const lineY = em * (rtl ? 1.08 : 0.59)
        panel(
          direction * (id === 9 ? bw * 0.5 + em * 0.12 : (length - bw) / 2),
          id === 9 ? 0 : lineY,
          length,
          em * (id === 9 ? 0.9 : id === 8 ? 0.095 : 0.05),
          em * 0.03,
          reverse ? '#09090b' : '#fff',
        )
      }
      ctx.restore()
    }
    offset += letters.length
  }
  ctx.restore()
}
