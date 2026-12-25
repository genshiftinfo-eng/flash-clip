import { clamp, time, parse, type CaptionBackground, type Range, type Edit, type Word } from '../shared/model'
import {
  needsDarkInkOnCaptionBg,
  paintCaptionBgCentered,
  resolveCaptionBg,
} from './background'
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export const fonts: Record<string, string> = {
  Inter: '100 900',
  Mono: '100 800',
  Playfair: '400 900',
  Condensed: '800',
  BebasNeue: '400',
  Oswald: '700',
  Syne: '800',
  SpaceGrotesk: '700',
  PlusJakarta: '800',
  DMSerif: '400',
  Nastaliq: '400 700',
  Bengali: '100 900',
  Devanagari: '100 900',
  'Instrument Serif': '400',
  'Playfair Display': '400 900',
  Newsreader: '400 800',
  'Bricolage Grotesque': '500 800',
  'Plus Jakarta Sans': '500 800',
  'Space Grotesk': '500 700',
  Anton: '400',
  'Bebas Neue': '400',
  'Rubik Mono One': '400',
  'Chakra Petch': '700',
  'JetBrains Mono': '100 800',
}
export const STUDIO_FONTS = [
  { id: '', label: 'Style default', category: 'Auto' },
  { id: 'Instrument Serif', label: 'Instrument Serif', category: 'Editorial' },
  { id: 'Playfair Display', label: 'Playfair Display', category: 'Editorial' },
  { id: 'Newsreader', label: 'Newsreader', category: 'Editorial' },
  { id: 'Bricolage Grotesque', label: 'Bricolage Grotesque', category: 'Grotesque' },
  { id: 'Syne', label: 'Syne', category: 'Grotesque' },
  { id: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', category: 'Grotesque' },
  { id: 'Space Grotesk', label: 'Space Grotesk', category: 'Grotesque' },
  { id: 'Anton', label: 'Anton', category: 'Display' },
  { id: 'Bebas Neue', label: 'Bebas Neue', category: 'Display' },
  { id: 'Oswald', label: 'Oswald', category: 'Display' },
  { id: 'Rubik Mono One', label: 'Rubik Mono One', category: 'Display' },
  { id: 'Chakra Petch', label: 'Chakra Petch', category: 'Display' },
  { id: 'JetBrains Mono', label: 'JetBrains Mono', category: 'Monospace' },
  { id: 'DMSerif', label: 'DM Serif Display', category: 'Cinema' },
  { id: 'Condensed', label: 'Barlow Condensed', category: 'Display' },
  { id: 'Nastaliq', label: 'Noto Nastaliq', category: 'Urdu' },
] as const
import { motion, signature } from './motion'
import { renderKineticPhrase } from './kinetic'
import { getMotionPresetById } from './presetEngine'
import { renderMotionCaption } from './motionRenderer'
import { renderVocalEchoWord } from './vocalEcho'
import { evaluateDepthCaptionState } from './subjectOcclusion'
export {
  CAPTION_FONT_FACES,
  loadAllCaptionFonts,
  type CaptionFontFaceDescriptor,
} from './fonts'
export {
  resolveCaptionBg,
  hexToRgba,
  isLightBgColor,
  needsDarkInkOnCaptionBg,
  computeCaptionBgPadding,
  paintCaptionBgBox,
  paintCaptionBgCentered,
  paintCaptionBgPadded,
} from './background'
export {
  STOP_WORDS,
  ORPHAN_GUARD_WORDS,
  enrichTranscript,
  getCachedEnrichedTranscript,
  type RawTimestampWord,
  type WordWeightTier,
  type EnrichedWord,
  type EnrichedPhrase,
  type EnrichedTranscript,
  type EnrichOptions,
} from './enricher'
export {
  TYPOGRAPHY_PAIRS,
  STUDIO_PALETTES,
  CURATED_ACCENT_SWATCHES,
  PREMIUM_PRESETS,
  CURATED_PRESET_CATALOG,
  LAYOUT_ENGINE_LABELS,
  ACTIVE_SHADER_LABELS,
  SURFACE_MATERIAL_LABELS,
  OCCLUSION_MODE_LABELS,
  buildCuratedPresetCatalog,
  getMotionPresetById,
  resolveOcclusionMode,
  type LayoutEngineId,
  type ActiveWordShaderId,
  type SurfaceMaterialId,
  type PresetCategory,
  type TypographyPairSpec,
  type ShadowLayer,
  type StudioPaletteSpec,
  type CaptionPresetConfig,
} from './presetEngine'
export {
  harmonicSpringScale,
  harmonicSpringSlide,
  renderMotionCaption,
} from './motionRenderer'
export {
  routeSpatial4CornerZones,
  computeSwissBentoRows,
  computeIgStoryGooeyModel,
  traceMergedGooeyPolygon,
  renderSpatial4Corner,
  renderSwissBento,
  renderIgStoryGooey,
  type Spatial4CornerZoneMap,
  type SwissBentoRowLayout,
  type GooeyLineBox,
  type IgStoryGooeyModel,
} from './viralLayouts'
export {
  VOCAL_ECHO_TICK_SEC,
  VOCAL_ECHO_SEQUENCE,
  getVocalEchoFrameState,
  renderVocalEchoWord,
  type VocalEchoStyleStep,
  type VocalEchoFrameState,
  type VocalEchoRenderOptions,
} from './vocalEcho'
export {
  SELFIE_SEGMENTER_MODEL_URL,
  MEDIAPIPE_WASM_ROOT,
  SubjectSegmenterEngine,
  getSharedSubjectSegmenter,
  refineSubjectConfidenceMask,
  isDepthModeActive,
  evaluateDepthCaptionState,
  renderDepthTypographyLayer,
  renderOccludedCaptionFrame,
  renderOccludedCaptionFrameAsync,
  type SubjectFocusResult,
  type DepthCaptionEvaluation,
  type OccludedFrameParams,
} from './subjectOcclusion'
export {
  DEFAULT_KINETIC,
  KINETIC_PRESETS,
  KINETIC_SWATCHES,
  createKineticPreset,
  evaluateKineticWord,
  exportSubtitlesUniversal,
  parseSubtitlesUniversal,
  renderKineticPhrase,
  springResponse,
  type KineticPresetMeta,
  type SubtitleExportFormat,
} from './kinetic'
const families = [
  ['Studio', 'Inter', 800, 0, 1],
  ['Dispatch', 'Mono', 600, 1, 0.83],
  ['Cinema', 'Playfair', 600, 0, 1.1],
  ['Poster', 'Condensed', 800, 0, 1.38],
  ['Paper', 'Inter', 750, 2, 0.94],
  ['Signal', 'Condensed', 800, 1, 1.3],
  ['Outline', 'Inter', 900, 3, 1.06],
  ['Book', 'Playfair', 750, 2, 0.98],
  ['Minimal', 'Inter', 450, 1, 0.81],
  ['Typewriter', 'Mono', 800, 2, 0.88],
  ['Bold', 'Inter', 900, 0, 1.16],
  ['Nastaliq', 'Nastaliq', 650, 1, 0.92],
] as const
const animations = ['Still', 'Pop', 'Reveal', 'Focus', 'Solo']
const classic = families.flatMap(([name, font, weight, box, scale], group) =>
  animations.map((motion, anim) => ({
    name: name + ' · ' + motion,
    font,
    weight,
    box,
    scale,
    anim,
    group,
    upper: [1, 3, 5, 6, 10].includes(group),
  })),
)
export const presets = [...classic, ...signature]
export function splitWords(text: string, r: Range): Word[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean)
  const period = (r.end - r.start) / tokens.length
  return tokens.map((text, i) => ({ text, start: r.start + i * period, end: r.start + (i + 1) * period }))
}
// Preserve WebVTT inline time tags. Only interpolate words between adjacent anchors.
export function subtitles(raw: string, duration: number) {
  const list: Word[] = []
  for (const cue of raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)) {
    if (/^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(cue)) continue
    const rows = cue.split('\n'),
      i = rows.findIndex((l) => l.includes('-->'))
    if (i < 0) continue
    const [start, end] = rows[i]
      .trim()
      .split(/\s+-->\s+/)
      .map((l) => parse(l.split(/\s+/)[0]))
    if (!(end > start && start < duration && Number.isFinite(end))) continue
    const text = rows.slice(i + 1).join(' ')
    let at = start,
      offset = 0
    function add(until: number, stop: number) {
      const clean = text
        .slice(offset, stop)
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
      if (at < duration && until > at)
        for (const w of splitWords(clean, { start: at, end: until })) {
          if (w.start < duration) list.push({ ...w, end: Math.min(w.end, duration) })
        }
    }
    for (const match of text.matchAll(/<((?:\d+:)?\d{2}:\d{2}\.\d{3})>/g)) {
      const stamp = parse(match[1])
      if (stamp > at && stamp < end) {
        add(stamp, match.index)
        offset = match.index + match[0].length
        at = stamp
      }
    }
    add(end, text.length)
  }
  if (!list.length) throw Error('No timed subtitles found within the video.')
  return list.sort((a, b) => a.start - b.start)
}
export function asSubtitle(words: Word[], range: Range, vtt = false, length = 1) {
  const stamp = (x: number) =>
    time(clamp(x - range.start, 0, range.end - range.start)).replace('.', vtt ? '.' : ',')
  const lines: string[] = []
  for (let i = 0; i < words.length;) {
    const w = words[i]
    if (w.start >= range.end) break
    if (w.end <= range.start) {
      i++
      continue
    }
    const end = length > 1 ? phrase(words, i, length, range).end : i + 1
    const raw = words
      .slice(i, end)
      .map((w) => w.text)
      .join(' ')
    const text = raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    lines.push(
      (vtt ? '' : lines.length + 1 + '\n') +
        stamp(w.start) +
        ' --> ' +
        stamp(words[end - 1].end) +
        '\n' +
        text +
        '\n',
    )
    i = end
  }
  return (vtt ? 'WEBVTT\n\n' : '') + lines.join('\n')
}

export function active(words: Word[], t: number) {
  let l = 0,
    r = words.length
  while (l < r) {
    const m = (l + r) >> 1
    if (words[m].start <= t) l = m + 1
    else r = m
  }
  return l && words[l - 1].end > t ? l - 1 : -1
}
function paint(
  ctx: Context,
  texts: string[],
  index: number,
  t: number,
  id: number,
  size: number,
  y: number,
  fontOverride?: string,
  captionBg?: CaptionBackground,
) {
  const p = presets[id] ?? presets[0],
    w = ctx.canvas.width,
    h = ctx.canvas.height
  if (!w || !h || !texts.length) return
  const safeT = Number.isFinite(t) ? Math.max(0, t) : 0
  const safeSize = Number.isFinite(size) ? clamp(size, 0.4, 3) : 1
  const safeY = Number.isFinite(y) ? clamp(y, 5, 95) : 79
  const bg = resolveCaptionBg(captionBg)
  const rtl = texts.some((x) => /[\u0600-\u08ff]/.test(x))
  const name = rtl ? 'Nastaliq' : fontOverride ? `"${fontOverride}"` : p.font
  const px = Math.max(8, Math.min(h * 0.072, w * 0.093) * p.scale * safeSize)
  ctx.save()
  ctx.font = p.weight + ' ' + px + 'px ' + name + ', Inter, Nastaliq, Bengali, Devanagari, sans-serif'
  ctx.direction = rtl ? 'rtl' : 'ltr'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  const txt = texts.map((x) => (p.upper ? x.toUpperCase() : x))
  const widths = txt.map((x) => Math.max(1, ctx.measureText(x).width))
  const gap = px * 0.27
  const width = widths.reduce((s, v) => s + v, 0) + gap * (texts.length - 1)
  let scale = Math.min(1, (w * 0.85) / Math.max(1, width))
  if (p.anim === 1 || p.anim === 4) scale *= 1 - 0.16 * Math.exp(-safeT * 18) * Math.cos(safeT * 26)
  const row = px * (rtl ? 2.3 : 1.36)
  ctx.translate(w / 2, clamp((safeY * h) / 100, row * scale * 0.58, h - row * scale * 0.58))
  ctx.scale(scale, scale)
  ctx.lineJoin = 'round'
  if (bg.enabled && (bg.mode === 'phrase' || bg.mode === 'line')) {
    paintCaptionBgCentered(ctx, 0, 0, width, row * 0.86, px, bg)
  }
  let x = -width / 2
  for (let i = 0; i < txt.length; i++) {
    const cx = (x + widths[i] / 2) * (rtl ? -1 : 1)
    x += widths[i] + gap
    if (p.anim === 2 && i > index) continue
    const hot = i === index
    const wordHasBg = bg.enabled && (bg.mode !== 'word' || hot)
    const darkInk = wordHasBg && needsDarkInkOnCaptionBg(bg)
    ctx.save()
    ctx.globalAlpha = p.anim === 3 && !hot ? 0.43 : 1
    if (bg.enabled && bg.mode === 'word' && hot) {
      paintCaptionBgCentered(ctx, cx, 0, widths[i], row * 0.86, px, bg)
    }
    if (!darkInk) {
      ctx.shadowColor = '#000'
      ctx.shadowBlur = px * 0.14
      ctx.shadowOffsetY = px * 0.045
      ctx.strokeStyle = '#090909'
      ctx.lineWidth = px * (p.box === 3 ? 0.16 : 0.085)
      ctx.strokeText(txt[i], cx, 0)
    }
    ctx.fillStyle = darkInk ? '#09090b' : '#fff'
    ctx.fillText(txt[i], cx, 0)
    ctx.restore()
  }
  ctx.restore()
}
export function overlay(ctx: Context, e: Edit, t: number) {
  if (!ctx?.canvas || ctx.canvas.width <= 0 || ctx.canvas.height <= 0) return
  if (!Number.isFinite(t)) return
  const fontOverride = e.captionFont || e.customFont?.name || undefined
  if (e.title?.trim() && t >= e.range.start && t < e.range.start + e.titleUntil)
    paint(ctx, [e.title], 0, 1, 10, 1.18, 19, fontOverride, e.captionBg)
  if (!e.captions || !Array.isArray(e.words) || !e.words.length) return
  const i = active(e.words, t)
  if (i < 0) return
  const depthEval = evaluateDepthCaptionState(e, t)
  if (depthEval.isVocalEchoActive && depthEval.activeWord) {
    renderVocalEchoWord(ctx, depthEval.activeWord, t, {
      userSize: e.size,
      horizonYFraction: 0.34,
      giantScale: 2.75,
    })
    return
  }
  const motionPreset = getMotionPresetById(e.motionPresetId)
  if (motionPreset) {
    renderMotionCaption(ctx, e, t, motionPreset, i)
    return
  }
  const safeStyle = clamp(Math.floor(e.style || 0), 0, presets.length - 1)
  const count = presets[safeStyle]?.anim === 4 ? 1 : clamp(e.phraseLength ?? 4, 1, 8)
  const { first, end } = phrase(e.words, i, count, e.range)
  const texts = e.words.slice(first, end).map((w) => w.text)
  if (!texts.length) return
  const word = e.words[i]
  if (!word) return
  const elapsed = Math.max(0, t - word.start)
  const progress = clamp(elapsed / Math.max(0.001, word.end - word.start), 0, 1)
  if (e.kinetic && e.kinetic.preset !== 'none') {
    renderKineticPhrase(
      ctx,
      texts,
      i - first,
      elapsed,
      progress,
      e.kinetic,
      e.size,
      e.position,
      fontOverride,
      e.captionBg,
    )
    return
  }
  if (safeStyle >= classic.length)
    motion(
      ctx,
      texts,
      i - first,
      elapsed,
      progress,
      safeStyle - classic.length,
      e.size,
      e.position,
      fontOverride,
      e.captionBg,
    )
  else paint(ctx, texts, i - first, elapsed, safeStyle, e.size, e.position, fontOverride, e.captionBg)
}

// Start a fresh line at the trim point, after a sentence, or after a long pause.
// Immutable transcript references keep playback and repeated exports linear.
const cache = new WeakMap<Word[], { start: number; count: number; heads: Uint32Array }>()
export function phrase(words: Word[], i: number, count: number, range: Range) {
  let map = cache.get(words)
  if (!map || map.start !== range.start || map.count !== count) {
    const heads = new Uint32Array(words.length)
    let first = 0
    for (let n = 1; n < words.length; n++) {
      const last = words[n - 1]
      if (
        n - first >= count ||
        last.end <= range.start ||
        words[n].start - last.end > 0.6 ||
        /[.!?؟۔。।][”’"']?$/u.test(last.text)
      )
        first = n
      heads[n] = first
    }
    map = { start: range.start, count, heads }
    cache.set(words, map)
  }
  const first = map.heads[i]
  let end = i + 1
  while (end < words.length && map.heads[end] === first && words[end].start < range.end) end++
  return { first, end }
}
