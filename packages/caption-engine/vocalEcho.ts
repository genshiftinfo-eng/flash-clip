import { clamp } from '../shared/model'
import type { EnrichedWord } from './enricher'

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** Deterministic 110ms beat-tick interval for Vocal Echo / Song Mode font cycling */
export const VOCAL_ECHO_TICK_SEC = 0.11

export type VocalEchoStyleStep = {
  id: string
  label: string
  fontFamily: string
  fontWeight: number
  fontStyle: 'normal' | 'italic'
  textTransform: 'uppercase' | 'none'
  fillColor: string | 'transparent'
  strokeColor: string
  strokeWidthPx: number
  hollow: boolean
  trackingEm: number
  scaleBias: number
  hardOffsetShadow?: {
    x: number
    y: number
    color: string
  }
}

/**
 * Curated 5-font high-fashion editorial cycling sequence for Vocal Echo / Song Mode.
 * Deterministically indexed by `Math.floor((currentTime - word.start) / 0.11) % 5`
 * so live scrubbing and WebCodecs MP4 export match frame-for-frame (zero Math.random()).
 */
export const VOCAL_ECHO_SEQUENCE: readonly VocalEchoStyleStep[] = [
  {
    id: 'anton-lime',
    label: 'Anton · Acid Lime',
    fontFamily: 'Anton',
    fontWeight: 400,
    fontStyle: 'normal',
    textTransform: 'uppercase',
    fillColor: '#D4FF00',
    strokeColor: 'rgba(10, 10, 12, 0.92)',
    strokeWidthPx: 0,
    hollow: false,
    trackingEm: 0.015,
    scaleBias: 1.08,
  },
  {
    id: 'instrument-ivory',
    label: 'Instrument Serif Italic · Crisp Ivory',
    fontFamily: 'Instrument Serif',
    fontWeight: 400,
    fontStyle: 'italic',
    textTransform: 'none',
    fillColor: '#F5F2EB',
    strokeColor: 'rgba(10, 10, 12, 0.88)',
    strokeWidthPx: 0,
    hollow: false,
    trackingEm: -0.015,
    scaleBias: 1.16,
  },
  {
    id: 'rubik-vermilion',
    label: 'Rubik Mono One · Electric Vermilion',
    fontFamily: 'Rubik Mono One',
    fontWeight: 400,
    fontStyle: 'normal',
    textTransform: 'uppercase',
    fillColor: '#FF3B1D',
    strokeColor: '#0A0A0C',
    strokeWidthPx: 0,
    hollow: false,
    trackingEm: -0.04,
    scaleBias: 0.86,
    hardOffsetShadow: {
      x: 7,
      y: 7,
      color: '#0A0A0C',
    },
  },
  {
    id: 'syne-hollow',
    label: 'Syne ExtraBold · Hollow Stroke',
    fontFamily: 'Syne',
    fontWeight: 800,
    fontStyle: 'normal',
    textTransform: 'uppercase',
    fillColor: 'transparent',
    strokeColor: '#FFFFFF',
    strokeWidthPx: 3,
    hollow: true,
    trackingEm: 0.02,
    scaleBias: 0.96,
  },
  {
    id: 'playfair-ice',
    label: 'Playfair Display Black Italic · Cyber Ice',
    fontFamily: 'Playfair Display',
    fontWeight: 900,
    fontStyle: 'italic',
    textTransform: 'none',
    fillColor: '#E0FBFC',
    strokeColor: 'rgba(10, 10, 12, 0.9)',
    strokeWidthPx: 0,
    hollow: false,
    trackingEm: -0.02,
    scaleBias: 1.02,
  },
] as const

export type VocalEchoFrameState = {
  elapsedSec: number
  progress: number
  beatTick: number
  cycleIndex: number
  style: VocalEchoStyleStep
  /** Zoom-in punch curve: starts at 1.18 and snaps crisply to 1.00 */
  punchScale: number
  /** Deterministic subtle camera-shake X offset in normalized frame-width units */
  shakeX: number
  /** Deterministic subtle camera-shake Y offset in normalized frame-height units */
  shakeY: number
}

/**
 * Pure deterministic evaluator for Vocal Echo / Song Mode at `currentTime`.
 * Zero randomness — scrubbing and frame-by-frame WebCodecs export yield identical states.
 */
export function getVocalEchoFrameState(
  word: Pick<EnrichedWord, 'start' | 'end' | 'index'>,
  currentTime: number,
): VocalEchoFrameState {
  const duration = Math.max(0.05, word.end - word.start)
  const elapsedSec = Math.max(0, currentTime - word.start)
  const progress = clamp(elapsedSec / duration, 0, 1)
  const beatTick = Math.floor(elapsedSec / VOCAL_ECHO_TICK_SEC)
  const cycleIndex = ((beatTick % VOCAL_ECHO_SEQUENCE.length) + VOCAL_ECHO_SEQUENCE.length) % VOCAL_ECHO_SEQUENCE.length
  const style = VOCAL_ECHO_SEQUENCE[cycleIndex]

  // Fast zoom-in punch from 1.18 -> 1.00 on word entry + crisp micro-pulse on each 110ms font swap
  const entryPunch = 0.18 * Math.exp(-elapsedSec * 22)
  const tickElapsed = elapsedSec - beatTick * VOCAL_ECHO_TICK_SEC
  const tickPulse = beatTick > 0 ? 0.04 * Math.exp(-tickElapsed * 28) : 0
  const punchScale = 1 + entryPunch + tickPulse

  // Deterministic micro camera-shake impulse (strongest at onset and each 110ms beat tick)
  const shakeDecay = Math.exp(-elapsedSec * 8) * 0.65 + Math.exp(-tickElapsed * 22) * 0.35
  const seed = (word.index + 1) * 19.37 + beatTick * 7.13
  const shakeX = Math.sin(seed + elapsedSec * 52) * 0.0055 * shakeDecay
  const shakeY = Math.cos(seed * 1.41 + elapsedSec * 46) * 0.005 * shakeDecay

  return {
    elapsedSec,
    progress,
    beatTick,
    cycleIndex,
    style,
    punchScale,
    shakeX,
    shakeY,
  }
}

function measureTracked(ctx: Context, text: string, trackingPx: number): number {
  if (Math.abs(trackingPx) < 0.05 || text.length <= 1) {
    return ctx.measureText(text).width
  }
  const chars = Array.from(text)
  let total = 0
  for (let i = 0; i < chars.length; i++) {
    total += ctx.measureText(chars[i]).width
    if (i < chars.length - 1) total += trackingPx
  }
  return Math.max(1, total)
}

function drawTracked(
  ctx: Context,
  text: string,
  trackingPx: number,
  mode: 'fill' | 'stroke',
) {
  if (Math.abs(trackingPx) < 0.05 || text.length <= 1) {
    if (mode === 'stroke') ctx.strokeText(text, 0, 0)
    else ctx.fillText(text, 0, 0)
    return
  }
  const chars = Array.from(text)
  const widths = chars.map((ch) => ctx.measureText(ch).width)
  const total = widths.reduce((a, b) => a + b, 0) + trackingPx * (chars.length - 1)
  let cursor = -total / 2
  const prevAlign = ctx.textAlign
  ctx.textAlign = 'left'
  for (let i = 0; i < chars.length; i++) {
    if (mode === 'stroke') ctx.strokeText(chars[i], cursor, 0)
    else ctx.fillText(chars[i], cursor, 0)
    cursor += widths[i] + trackingPx
  }
  ctx.textAlign = prevAlign
}

export type VocalEchoRenderOptions = {
  /** User caption scale slider (`edit.size`, default 1.0) */
  userSize?: number
  /** Vertical horizon fraction in [0.26..0.38] (default 0.33, upper-chest / head horizon) */
  horizonYFraction?: number
  /** Optional scale multiplier in [2.4..3.2] (default 2.75) */
  giantScale?: number
}

/**
 * Renders a stretched or behind-subject hero word in Viral "Vocal Echo / Song Mode":
 * - Positioned in upper-chest / head-level horizon (y: 26%–38%) so the speaker occludes the lower 30–45%
 * - Massive 2.4x–3.2x editorial scale with deterministic 110ms 5-font high-fashion cycling
 * - Fast 1.18 -> 1.0 zoom-in punch & subtle deterministic camera-shake impulse
 * - Enforces stroke-before-fill (`paint-order`), `lineJoin = 'round'`, `miterLimit = 2`
 */
export function renderVocalEchoWord(
  ctx: Context,
  word: EnrichedWord,
  currentTime: number,
  options: VocalEchoRenderOptions = {},
): VocalEchoFrameState {
  const state = getVocalEchoFrameState(word, currentTime)
  const { style, punchScale, shakeX, shakeY } = state

  const w = ctx.canvas.width
  const h = ctx.canvas.height
  const rtl = /[\u0600-\u08ff]/.test(word.text)
  const userSize = clamp(options.userSize ?? 1, 0.55, 1.8)
  const giantScale = clamp(options.giantScale ?? 2.75, 2.4, 3.2)
  const horizonY = clamp(options.horizonYFraction ?? 0.33, 0.26, 0.38) * h

  // Huge editorial typography sized to 2.4x–3.2x base subtitle scale (and 14%–24% frame-width punch)
  const baseSubtitlePx = Math.min(h * 0.072, w * 0.088) * userSize
  const rawPx = Math.max(w * 0.16, baseSubtitlePx * giantScale) * style.scaleBias
  const px = clamp(rawPx, h * 0.13, h * 0.42)

  const display =
    rtl || style.textTransform === 'none' ? word.text : word.text.toUpperCase()
  const fontPrefix = style.fontStyle === 'italic' ? 'italic ' : ''
  const fontStr = rtl
    ? `700 ${px}px Nastaliq, sans-serif`
    : `${fontPrefix}${style.fontWeight} ${px}px "${style.fontFamily}", "Plus Jakarta Sans", serif`
  const trackingPx = rtl ? 0 : px * style.trackingEm

  ctx.save()
  ctx.font = fontStr
  ctx.direction = rtl ? 'rtl' : 'ltr'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.miterLimit = 2

  const measuredW = measureTracked(ctx, display, trackingPx)
  // Fit generously up to 92% of canvas width so long words stay monumental without clipping
  const fitScale = Math.min(1, (w * 0.92) / Math.max(1, measuredW))
  const finalScale = fitScale * punchScale

  ctx.translate(w / 2 + shakeX * w, horizonY + shakeY * h)
  ctx.scale(finalScale, finalScale)

  const resScale = Math.max(0.6, h / 1080)

  if (style.hollow) {
    // Syne ExtraBold: Outlined hollow stroke 3px #FFFFFF (resolution-scaled), transparent fill
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 10 * resScale
    ctx.shadowBlur = 22 * resScale
    ctx.strokeStyle = style.strokeColor
    ctx.lineWidth = Math.max(3, style.strokeWidthPx * (px / 96))
    drawTracked(ctx, display, trackingPx, 'stroke')
    ctx.restore()
  } else {
    // Pass 1: Soft ambient elevation shadow
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 14 * resScale
    ctx.shadowBlur = 28 * resScale
    ctx.fillStyle = style.fillColor
    drawTracked(ctx, display, trackingPx, 'fill')
    ctx.restore()

    // Pass 2: Hard offset shadow (Rubik Mono One) or crisp structural offset
    if (style.hardOffsetShadow) {
      const ox = style.hardOffsetShadow.x * (px / 110)
      const oy = style.hardOffsetShadow.y * (px / 110)
      ctx.save()
      ctx.translate(ox, oy)
      ctx.fillStyle = style.hardOffsetShadow.color
      drawTracked(ctx, display, trackingPx, 'fill')
      ctx.restore()
    } else {
      ctx.save()
      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)'
      ctx.shadowOffsetX = 0
      ctx.shadowOffsetY = Math.max(3, 3.5 * resScale)
      ctx.shadowBlur = 0
      ctx.fillStyle = style.fillColor
      drawTracked(ctx, display, trackingPx, 'fill')
      ctx.restore()
    }

    // Pass 3: Stroke BEFORE fill (`paint-order: stroke fill`) so strokes never eat into letterforms
    ctx.shadowColor = 'transparent'
    ctx.strokeStyle = style.strokeColor
    ctx.lineWidth = Math.max(2.5, px * 0.055)
    drawTracked(ctx, display, trackingPx, 'stroke')

    // Pass 4: Crisp foreground fill
    ctx.fillStyle = style.fillColor
    drawTracked(ctx, display, trackingPx, 'fill')
  }

  ctx.restore()
  return state
}
