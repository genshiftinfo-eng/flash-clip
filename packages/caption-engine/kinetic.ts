import { build as buildSubsrt, detect as detectSubsrt, parse as parseSubsrt } from 'subsrt-ts'
import {
  clamp,
  type CaptionBackground,
  type KineticPresetId,
  type KineticStyle,
  type Range,
  type Word,
} from '../shared/model'
import {
  needsDarkInkOnCaptionBg,
  paintCaptionBgCentered,
  resolveCaptionBg,
} from './background'

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export type KineticPresetMeta = {
  id: Exclude<KineticPresetId, 'none'>
  name: string
  tag: string
  defaultAccent: string
  defaultScale: number
  defaultDamping: number
  defaultStiffness: number
  defaultUppercase: boolean
}

export const KINETIC_PRESETS: readonly KineticPresetMeta[] = [
  {
    id: 'spring-pop',
    name: 'Spring Pop',
    tag: 'Elastic',
    defaultAccent: '#FACC15',
    defaultScale: 1.2,
    defaultDamping: 11,
    defaultStiffness: 26,
    defaultUppercase: true,
  },
  {
    id: 'karaoke-pill',
    name: 'Karaoke Pill',
    tag: 'Highlight',
    defaultAccent: '#FFFFFF',
    defaultScale: 1.08,
    defaultDamping: 15,
    defaultStiffness: 28,
    defaultUppercase: false,
  },
  {
    id: 'punch-scale',
    name: 'Punch Scale',
    tag: 'Impact',
    defaultAccent: '#38BDF8',
    defaultScale: 1.32,
    defaultDamping: 9,
    defaultStiffness: 30,
    defaultUppercase: true,
  },
  {
    id: 'slide-snap',
    name: 'Slide Snap',
    tag: 'Editorial',
    defaultAccent: '#4ADE80',
    defaultScale: 1.12,
    defaultDamping: 14,
    defaultStiffness: 24,
    defaultUppercase: false,
  },
  {
    id: 'typewriter-beam',
    name: 'Typewriter',
    tag: 'Monospace',
    defaultAccent: '#FFFFFF',
    defaultScale: 1.04,
    defaultDamping: 18,
    defaultStiffness: 24,
    defaultUppercase: false,
  },
  {
    id: 'word-glow',
    name: 'Word Glow',
    tag: 'Cinema',
    defaultAccent: '#FB923C',
    defaultScale: 1.15,
    defaultDamping: 13,
    defaultStiffness: 22,
    defaultUppercase: false,
  },
] as const

export const KINETIC_SWATCHES = [
  { label: 'White', value: '#FFFFFF' },
  { label: 'Signal Yellow', value: '#FACC15' },
  { label: 'Electric Cyan', value: '#38BDF8' },
  { label: 'Mint', value: '#4ADE80' },
  { label: 'Warm Amber', value: '#FB923C' },
  { label: 'Coral', value: '#FB7185' },
] as const

export const DEFAULT_KINETIC: KineticStyle = {
  preset: 'none',
  accentColor: '#FACC15',
  textColor: '#FFFFFF',
  strokeColor: '#090909',
  strokeWidth: 0.11,
  springDamping: 11,
  springStiffness: 26,
  activeScale: 1.2,
  uppercase: true,
}

export function createKineticPreset(
  presetId: KineticPresetId,
  base?: Partial<KineticStyle>,
): KineticStyle {
  if (presetId === 'none') {
    return { ...DEFAULT_KINETIC, ...base, preset: 'none' }
  }
  const meta = KINETIC_PRESETS.find((p) => p.id === presetId) ?? KINETIC_PRESETS[0]
  return {
    ...DEFAULT_KINETIC,
    ...base,
    preset: meta.id,
    accentColor: base?.accentColor ?? meta.defaultAccent,
    activeScale: meta.defaultScale,
    springDamping: meta.defaultDamping,
    springStiffness: meta.defaultStiffness,
    uppercase: meta.defaultUppercase,
  }
}

export type WordMotionSample = {
  scale: number
  offsetX: number
  offsetY: number
  opacity: number
  pillAlpha: number
  glowFactor: number
  underlineProgress: number
  revealRatio: number
}

// Pure deterministic spring oscillator f(t) — identical across live Canvas preview and WebCodecs export
export function springResponse(elapsedSec: number, damping: number, stiffness: number): number {
  const t = Math.max(0, elapsedSec)
  const damp = clamp(damping, 2, 30)
  const freq = clamp(stiffness, 8, 50)
  return 1 - Math.exp(-damp * t) * Math.cos(freq * t)
}

export function easeOutCubic(u: number): number {
  const x = clamp(u, 0, 1)
  return 1 - Math.pow(1 - x, 3)
}

export function evaluateKineticWord(params: {
  preset: Exclude<KineticPresetId, 'none'>
  wordIndex: number
  activeIndex: number
  elapsed: number
  progress: number
  damping: number
  stiffness: number
  activeScale: number
}): WordMotionSample {
  const { preset, wordIndex, activeIndex, elapsed, progress, damping, stiffness, activeScale } = params
  const isHot = wordIndex === activeIndex
  const isPast = wordIndex < activeIndex
  const isFuture = wordIndex > activeIndex
  const p = clamp(progress, 0, 1)
  const sp = springResponse(elapsed, damping, stiffness)
  const rise = easeOutCubic(clamp(elapsed / 0.16, 0, 1))
  const scaleBoost = Math.max(1, activeScale)

  switch (preset) {
    case 'spring-pop': {
      const targetScale = isHot ? 1 + (scaleBoost - 1) * sp : 1
      return {
        scale: clamp(targetScale, 0.72, 1.8),
        offsetX: 0,
        offsetY: isHot ? (1 - sp) * 0.22 : 0,
        opacity: isFuture ? 0.62 : 1,
        pillAlpha: 0,
        glowFactor: isHot ? 0.35 : 0,
        underlineProgress: 0,
        revealRatio: 1,
      }
    }
    case 'karaoke-pill': {
      const targetScale = isHot ? 1 + (scaleBoost - 1) * sp : 1
      return {
        scale: clamp(targetScale, 0.85, 1.5),
        offsetX: 0,
        offsetY: 0,
        opacity: isFuture ? 0.72 : 1,
        pillAlpha: isHot ? clamp(0.65 + 0.35 * rise, 0, 1) : 0,
        glowFactor: 0,
        underlineProgress: 0,
        revealRatio: 1,
      }
    }
    case 'punch-scale': {
      const punch = isHot ? scaleBoost + (1 - sp) * 0.28 : 1
      return {
        scale: clamp(punch, 0.85, 1.85),
        offsetX: 0,
        offsetY: isHot ? (1 - rise) * 0.12 : 0,
        opacity: isFuture ? 0.48 : isPast ? 0.88 : 1,
        pillAlpha: 0,
        glowFactor: isHot ? 0.5 : 0,
        underlineProgress: 0,
        revealRatio: 1,
      }
    }
    case 'slide-snap': {
      return {
        scale: isHot ? 1 + (scaleBoost - 1) * rise : 1,
        offsetX: 0,
        offsetY: isHot ? (1 - rise) * 0.34 : 0,
        opacity: isFuture ? 0.55 : 1,
        pillAlpha: 0,
        glowFactor: 0,
        underlineProgress: isHot ? p : 0,
        revealRatio: 1,
      }
    }
    case 'typewriter-beam': {
      return {
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        opacity: isFuture ? 0 : 1,
        pillAlpha: 0,
        glowFactor: 0,
        underlineProgress: 0,
        revealRatio: isHot ? clamp(p * 1.18, 0.08, 1) : isPast ? 1 : 0,
      }
    }
    case 'word-glow': {
      return {
        scale: isHot ? 1 + (scaleBoost - 1) * sp : 1,
        offsetX: 0,
        offsetY: isHot ? -0.05 * rise : 0,
        opacity: isHot ? 1 : 0.45,
        pillAlpha: 0,
        glowFactor: isHot ? 0.95 : 0,
        underlineProgress: 0,
        revealRatio: 1,
      }
    }
  }
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return true
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 150
}

export function renderKineticPhrase(
  ctx: Context,
  texts: string[],
  activeIndex: number,
  elapsed: number,
  progress: number,
  kinetic: KineticStyle,
  size: number,
  position: number,
  fontOverride?: string,
  captionBg?: CaptionBackground,
) {
  if (kinetic.preset === 'none' || !texts.length) return
  const bg = resolveCaptionBg(captionBg)
  const w = ctx.canvas.width
  const h = ctx.canvas.height
  const rtl = texts.some((x) => /[\u0600-\u08ff]/.test(x))
  const baseFamily =
    kinetic.customFontName && !rtl
      ? `"${kinetic.customFontName}"`
      : rtl
        ? 'Nastaliq'
        : fontOverride
          ? `"${fontOverride}"`
          : kinetic.preset === 'typewriter-beam'
            ? 'Mono'
            : kinetic.preset === 'punch-scale'
              ? 'Condensed'
              : 'Inter'
  const weight = kinetic.preset === 'typewriter-beam' ? 700 : 900
  const px = Math.min(h * 0.076, w * 0.095) * size
  const displayTexts = texts.map((x) => (kinetic.uppercase && !rtl ? x.toUpperCase() : x))

  ctx.save()
  ctx.font = `${weight} ${px}px ${baseFamily}, Inter, Nastaliq, Bengali, Devanagari, sans-serif`
  ctx.direction = rtl ? 'rtl' : 'ltr'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  const widths = displayTexts.map((x) => ctx.measureText(x).width)
  const scaleMargin = px * 0.22 * Math.max(0, kinetic.activeScale - 1)
  const gap = px * (kinetic.preset === 'karaoke-pill' ? 0.5 : 0.38) + scaleMargin
  const totalWidth = widths.reduce((a, b) => a + b, 0) + gap * (displayTexts.length - 1)
  const rowHeight = px * (rtl ? 2.3 : 1.42)
  const fitScale = Math.min(1, (w * 0.86) / Math.max(1, totalWidth + px * 1.1))
  const safeMargin = (rowHeight * 0.62 + px * 0.25) * fitScale

  ctx.translate(w / 2, clamp((position * h) / 100, safeMargin, h - safeMargin))
  ctx.scale(fitScale, fitScale)

  if (bg.enabled && (bg.mode === 'phrase' || bg.mode === 'line')) {
    paintCaptionBgCentered(ctx, 0, 0, totalWidth, rowHeight * 0.82, px, bg)
  }

  let cursorX = -totalWidth / 2
  for (let i = 0; i < displayTexts.length; i++) {
    const word = displayTexts[i]
    const bw = widths[i]
    const cx = (cursorX + bw / 2) * (rtl ? -1 : 1)
    cursorX += bw + gap

    const m = evaluateKineticWord({
      preset: kinetic.preset,
      wordIndex: i,
      activeIndex,
      elapsed,
      progress,
      damping: kinetic.springDamping,
      stiffness: kinetic.springStiffness,
      activeScale: kinetic.activeScale,
    })

    if (m.opacity <= 0.01) continue

    ctx.save()
    ctx.translate(cx + m.offsetX * px, m.offsetY * px)
    ctx.scale(m.scale, m.scale)
    ctx.globalAlpha = clamp(m.opacity, 0, 1)

    const isHot = i === activeIndex
    const wordHasBg = bg.enabled && (bg.mode !== 'word' || isHot)
    const darkInk = wordHasBg && needsDarkInkOnCaptionBg(bg)

    // User-enabled active word background
    if (bg.enabled && bg.mode === 'word' && isHot) {
      paintCaptionBgCentered(ctx, 0, 0, bw, rowHeight * 0.82, px, bg)
    }

    const renderedWord =
      kinetic.preset === 'typewriter-beam' && m.revealRatio < 1
        ? word.slice(0, Math.max(1, Math.ceil(word.length * m.revealRatio)))
        : word

    // Glow / depth shadow
    if (m.glowFactor > 0.01) {
      ctx.shadowColor = kinetic.accentColor
      ctx.shadowBlur = px * 0.36 * m.glowFactor * fitScale
      ctx.shadowOffsetY = 0
    } else if (!darkInk) {
      ctx.shadowColor = '#000000cc'
      ctx.shadowBlur = px * 0.14 * fitScale
      ctx.shadowOffsetY = px * 0.05 * fitScale
    }

    const isTypewriter = kinetic.preset === 'typewriter-beam'
    const drawX = isTypewriter ? -bw / 2 : 0
    if (isTypewriter) {
      ctx.textAlign = 'left'
    }

    // Crisp outline stroke (aligned identically to foreground fill)
    if (kinetic.strokeWidth > 0 && !darkInk) {
      ctx.strokeStyle = kinetic.strokeColor
      ctx.lineWidth = px * kinetic.strokeWidth
      ctx.strokeText(renderedWord, drawX, 0)
    }

    // Foreground fill
    if (darkInk) {
      ctx.fillStyle = isHot && !isLightHex(kinetic.accentColor) ? kinetic.accentColor : '#09090B'
    } else if (isHot && !isTypewriter) {
      ctx.fillStyle = kinetic.accentColor
    } else {
      ctx.fillStyle = kinetic.textColor
    }

    ctx.fillText(renderedWord, drawX, 0)
    if (isTypewriter && isHot) {
      const partialW = ctx.measureText(renderedWord).width
      ctx.shadowBlur = 0
      ctx.fillStyle = darkInk && isLightHex(kinetic.accentColor) ? '#09090B' : kinetic.accentColor
      ctx.fillRect(drawX + partialW + px * 0.06, -px * 0.46, Math.max(2, px * 0.09), px * 0.92)
    }

    // Editorial underline progress bar for Slide Snap
    if (m.underlineProgress > 0.01) {
      const barW = bw * clamp(m.underlineProgress, 0, 1)
      ctx.shadowBlur = 0
      ctx.fillStyle = darkInk && isLightHex(kinetic.accentColor) ? '#09090B' : kinetic.accentColor
      ctx.beginPath()
      ctx.roundRect(-bw / 2, px * 0.54, barW, Math.max(2, px * 0.09), px * 0.04)
      ctx.fill()
    }

    ctx.restore()
  }

  ctx.restore()
}

// Universal SRT/VTT/ASS/SBV/LRC subtitle parsing powered by subsrt-ts
export function parseSubtitlesUniversal(
  raw: string,
  duration: number,
  legacyVttFallback: (text: string, dur: number) => Word[],
): { words: Word[]; detectedFormat: string } {
  const cleaned = raw.replace(/^\uFEFF/, '')
  // Preserve WebVTT inline word timing anchors (<00:00:01.200>) if present
  if (/<(?:\d+:)?\d{2}:\d{2}\.\d{3}>/.test(cleaned)) {
    return { words: legacyVttFallback(cleaned, duration), detectedFormat: 'vtt' }
  }

  let detected = ''
  try {
    detected = detectSubsrt(cleaned) || ''
    const captions = parseSubsrt(cleaned, detected ? { format: detected } : undefined)
    const words: Word[] = []
    for (const cap of captions) {
      if (cap.type !== 'caption') continue
      const start = cap.start / 1000
      const end = Math.min(cap.end / 1000, duration)
      if (!(end > start && start < duration && Number.isFinite(start) && Number.isFinite(end))) continue
      const plain = String(cap.text || '')
        .replace(/\{\\[^}]*\}/g, '') // strip ASS/SSA override tags
        .replace(/<[^>]*>/g, '') // strip HTML/VTT tags
        .replace(/\\N/gi, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .trim()
      const tokens = plain.split(/\s+/).filter(Boolean)
      if (!tokens.length) continue
      const span = (end - start) / tokens.length
      for (let i = 0; i < tokens.length; i++) {
        words.push({
          text: tokens[i],
          start: start + i * span,
          end: Math.min(duration, start + (i + 1) * span),
        })
      }
    }
    if (words.length) {
      return {
        words: words.sort((a, b) => a.start - b.start),
        detectedFormat: detected || 'srt',
      }
    }
  } catch {
    // Fall back to legacy WebVTT/SRT parser below.
  }

  return {
    words: legacyVttFallback(cleaned, duration),
    detectedFormat: detected || 'vtt',
  }
}

export type SubtitleExportFormat = 'srt' | 'vtt' | 'ass' | 'sbv' | 'lrc'

export function exportSubtitlesUniversal(
  words: Word[],
  range: Range,
  format: SubtitleExportFormat,
  groupPhrase: (words: Word[], index: number, length: number, range: Range) => { first: number; end: number },
  phraseLength = 4,
): string {
  const cues: { type: 'caption'; index: number; start: number; end: number; duration: number; content: string; text: string }[] = []
  let idx = 1
  for (let i = 0; i < words.length;) {
    const w = words[i]
    if (w.start >= range.end) break
    if (w.end <= range.start) {
      i++
      continue
    }
    const endIdx = phraseLength > 1 ? groupPhrase(words, i, phraseLength, range).end : i + 1
    const startMs = Math.round(clamp(w.start - range.start, 0, range.end - range.start) * 1000)
    const endMs = Math.round(clamp(words[endIdx - 1].end - range.start, 0, range.end - range.start) * 1000)
    const text = words
      .slice(i, endIdx)
      .map((item) => item.text)
      .join(' ')
    cues.push({
      type: 'caption',
      index: idx++,
      start: startMs,
      end: Math.max(startMs + 1, endMs),
      duration: Math.max(1, endMs - startMs),
      content: text,
      text,
    })
    i = endIdx
  }

  if (!cues.length) {
    return format === 'vtt' ? 'WEBVTT\n\n' : ''
  }

  return buildSubsrt(cues, { format })
}
