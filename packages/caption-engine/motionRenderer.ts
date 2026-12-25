import { clamp, type Edit } from '../shared/model'
import {
  getCachedEnrichedTranscript,
  type EnrichedPhrase,
  type EnrichedWord,
} from './enricher'
import {
  STUDIO_PALETTES,
  TYPOGRAPHY_PAIRS,
  type ActiveWordShaderId,
  type CaptionPresetConfig,
  type LayoutEngineId,
  type SurfaceMaterialId,
} from './presetEngine'
import {
  renderIgStoryGooey,
  renderSpatial4Corner,
  renderSwissBento,
} from './viralLayouts'

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

const SPRING_DURATION_SEC = 0.14

/**
 * Analytical underdamped harmonic spring scale curve:
 * Starts at 0.82 -> overshoots smoothly to ~1.09 -> settles cleanly at 1.00 over 140ms.
 * Pure deterministic f(t) so live preview and 60fps WebCodecs export match frame-for-frame.
 */
export function harmonicSpringScale(elapsedSec: number): number {
  const t = Math.max(0, elapsedSec)
  if (t >= SPRING_DURATION_SEC * 2.4) return 1.0
  // Analytical underdamped step response normalized to [0..1] with ~50% overshoot on the 0.18 delta (0.82 -> ~1.09 -> 1.0)
  const norm = t / SPRING_DURATION_SEC
  const zeta = 0.215
  const omega = 4.65
  const wd = omega * Math.sqrt(1 - zeta * zeta)
  const decay = Math.exp(-zeta * omega * norm)
  const step = 1 - decay * (Math.cos(wd * norm) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * norm))
  return clamp(0.82 + 0.18 * step, 0.82, 1.12)
}

/**
 * Smooth spring interpolation u in [0..1] (with subtle 1.04 overshoot) for sliding pill glide over 140ms.
 */
export function harmonicSpringSlide(elapsedSec: number): number {
  const t = Math.max(0, elapsedSec)
  if (t >= SPRING_DURATION_SEC * 2.4) return 1.0
  const norm = t / SPRING_DURATION_SEC
  const zeta = 0.56
  const omega = 5.4
  const wd = omega * Math.sqrt(1 - zeta * zeta)
  const decay = Math.exp(-zeta * omega * norm)
  return clamp(
    1 - decay * (Math.cos(wd * norm) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * norm)),
    0,
    1.08,
  )
}

type WordVisualSpec = {
  word: EnrichedWord
  display: string
  font: string
  px: number
  trackingPx: number
  width: number
  ascentHeight: number
  isHero: boolean
  isActive: boolean
  isPast: boolean
  isFuture: boolean
}

type LineLayout = {
  items: { spec: WordVisualSpec; x: number; cx: number; y: number }[]
  width: number
  height: number
  y: number
}

function formatWordDisplay(
  w: EnrichedWord,
  transform: CaptionPresetConfig['typographyPair']['textTransform'],
  rtl: boolean,
): string {
  if (rtl) return w.text
  if (transform === 'uppercase') return w.text.toUpperCase()
  if (transform === 'lowercase') return w.text.toLowerCase()
  if (transform === 'hero-upper') return w.tier === 3 ? w.text.toUpperCase() : w.text
  return w.text
}

function measureTrackedText(ctx: Context, text: string, trackingPx: number): number {
  if (Math.abs(trackingPx) < 0.05 || text.length <= 1) {
    return ctx.measureText(text).width
  }
  const chars = Array.from(text)
  let sum = 0
  for (let i = 0; i < chars.length; i++) {
    sum += ctx.measureText(chars[i]).width
    if (i < chars.length - 1) sum += trackingPx
  }
  return Math.max(1, sum)
}

function drawTrackedText(
  ctx: Context,
  text: string,
  centerX: number,
  y: number,
  trackingPx: number,
  mode: 'fill' | 'stroke',
  align: 'center' | 'left' = 'center',
) {
  if (Math.abs(trackingPx) < 0.05 || text.length <= 1) {
    if (mode === 'stroke') ctx.strokeText(text, centerX, y)
    else ctx.fillText(text, centerX, y)
    return
  }
  const chars = Array.from(text)
  const widths = chars.map((ch) => ctx.measureText(ch).width)
  const total = widths.reduce((a, b) => a + b, 0) + trackingPx * (chars.length - 1)
  let cursor = align === 'center' ? centerX - total / 2 : centerX
  const prevAlign = ctx.textAlign
  ctx.textAlign = 'left'
  for (let i = 0; i < chars.length; i++) {
    if (mode === 'stroke') ctx.strokeText(chars[i], cursor, y)
    else ctx.fillText(chars[i], cursor, y)
    cursor += widths[i] + trackingPx
  }
  ctx.textAlign = prevAlign
}

function buildFontString(
  w: EnrichedWord,
  preset: CaptionPresetConfig,
  basePx: number,
  rtl: boolean,
  fontOverride?: string,
): { font: string; px: number; trackingPx: number } {
  const pair = preset.typographyPair
  const isHero = w.tier === 3
  const isConnector = w.tier === 1

  const px = basePx * w.scaleMultiplier * (isHero && pair.heroFont === 'Instrument Serif' ? 1.18 : 1.0)
  const stretchBoost = w.isVocalStretch ? 0.025 : 0
  const trackingEm = (isHero ? pair.heroTrackingEm : pair.trackingEm) + stretchBoost
  const trackingPx = px * trackingEm

  if (rtl) {
    return {
      font: `${w.fontWeight} ${px}px Nastaliq, sans-serif`,
      px,
      trackingPx: 0,
    }
  }

  if (fontOverride) {
    const style = isHero && pair.heroStyle === 'italic' ? 'italic ' : ''
    const weight = isConnector ? 500 : isHero ? 800 : 700
    return {
      font: `${style}${weight} ${px}px "${fontOverride}", "${pair.primaryFont}", sans-serif`,
      px,
      trackingPx,
    }
  }

  if (isHero) {
    const style = pair.heroStyle === 'italic' ? 'italic ' : ''
    return {
      font: `${style}${pair.heroWeight} ${px}px "${pair.heroFont}", "${pair.primaryFont}", serif`,
      px,
      trackingPx,
    }
  }

  if (isConnector) {
    return {
      font: `${pair.connectorWeight} ${px}px "${pair.connectorFont}", "Plus Jakarta Sans", sans-serif`,
      px,
      trackingPx: trackingPx * 0.5,
    }
  }

  const style = pair.primaryStyle === 'italic' ? 'italic ' : ''
  return {
    font: `${style}${pair.primaryWeight} ${px}px "${pair.primaryFont}", "Plus Jakarta Sans", sans-serif`,
    px,
    trackingPx,
  }
}

/**
 * Two-pass layered shadow + stroke-before-fill text painter:
 * 1) Soft ambient elevation shadow (0px 14px 28px rgba(0,0,0,0.45))
 * 2) Crisp structural offset shadow (0px 3px 0px rgba(0,0,0,0.9))
 * 3) Paint-order stroke-before-fill (`lineJoin = 'round'`, `miterLimit = 2`)
 */
function paintStyledWord(
  ctx: Context,
  spec: WordVisualSpec,
  preset: CaptionPresetConfig,
  fillStyle: string | CanvasGradient,
  scaleFactor: number,
  align: 'center' | 'left' = 'center',
  overrideColor?: string | CanvasGradient,
) {
  const pal = preset.palette
  const mat = preset.surfaceMaterial
  const { structural, ambient } = pal.shadowStack
  const useDifference = mat === 'blend-difference'
  const useDoubleSticker = mat === 'double-sticker-stroke'
  const color = overrideColor ?? fillStyle

  ctx.save()
  ctx.font = spec.font
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.miterLimit = 2

  // Pass 1 & 2: Two-pass layered elevation shadows (skipped on pure difference blend)
  if (!useDifference && mat !== 'brutalist-hard-card') {
    const s = Math.max(0.45, scaleFactor)
    // Ambient soft elevation pass
    ctx.save()
    ctx.shadowColor = ambient.color
    ctx.shadowOffsetX = ambient.x * s
    ctx.shadowOffsetY = ambient.y * s
    ctx.shadowBlur = ambient.blur * s
    ctx.fillStyle = color
    drawTrackedText(ctx, spec.display, 0, 0, spec.trackingPx, 'fill', align)
    ctx.restore()

    // Structural crisp offset pass
    ctx.save()
    ctx.shadowColor = structural.color
    ctx.shadowOffsetX = structural.x * s
    ctx.shadowOffsetY = structural.y * s
    ctx.shadowBlur = structural.blur * s
    ctx.fillStyle = color
    drawTrackedText(ctx, spec.display, 0, 0, spec.trackingPx, 'fill', align)
    ctx.restore()
  }

  // Pass 3: Stroke BEFORE fill (`paint-order: stroke fill`) so strokes never eat into letterforms
  if (useDoubleSticker) {
    // Outer thick die-cut sticker ring
    ctx.shadowColor = 'transparent'
    ctx.strokeStyle = pal.strokeOuter
    ctx.lineWidth = Math.max(3, spec.px * 0.22)
    drawTrackedText(ctx, spec.display, 0, 0, spec.trackingPx, 'stroke', align)

    // Inner crisp highlight rim
    ctx.strokeStyle = pal.strokeInner
    ctx.lineWidth = Math.max(1.5, spec.px * 0.095)
    drawTrackedText(ctx, spec.display, 0, 0, spec.trackingPx, 'stroke', align)
  } else if (!useDifference && mat !== 'brutalist-hard-card' && mat !== 'gooey-merged-pill') {
    // Clean anti-halo perimeter stroke behind fill
    ctx.shadowColor = 'transparent'
    ctx.strokeStyle = pal.strokeOuter
    ctx.lineWidth = Math.max(1.5, spec.px * 0.085)
    drawTrackedText(ctx, spec.display, 0, 0, spec.trackingPx, 'stroke', align)
  }

  // Pass 4: Crisp foreground fill on top
  ctx.shadowColor = 'transparent'
  ctx.fillStyle = color
  drawTrackedText(ctx, spec.display, 0, 0, spec.trackingPx, 'fill', align)
  ctx.restore()
}

function drawHandDrawnUnderline(
  ctx: Context,
  cx: number,
  y: number,
  width: number,
  px: number,
  color: string,
  progress: number,
  seed: number,
) {
  const p = clamp(progress, 0.05, 1)
  const left = cx - width * 0.52
  const span = width * 1.04
  const wobble = ((seed % 5) - 2) * px * 0.018
  const x0 = left
  const y0 = y + px * 0.54 + wobble
  const x1 = left + span * 0.34
  const y1 = y + px * 0.46 - wobble * 1.2
  const x2 = left + span * 0.72
  const y2 = y + px * 0.61 + wobble * 0.8
  const x3 = left + span
  const y3 = y + px * 0.50 - wobble * 0.6

  const steps = Math.max(8, Math.round(24 * p))
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(2.5, px * 0.082)
  ctx.beginPath()
  for (let i = 0; i <= steps; i++) {
    const u = (i / steps) * p
    const inv = 1 - u
    const bx =
      inv * inv * inv * x0 +
      3 * inv * inv * u * x1 +
      3 * inv * u * u * x2 +
      u * u * u * x3
    const by =
      inv * inv * inv * y0 +
      3 * inv * inv * u * y1 +
      3 * inv * u * u * y2 +
      u * u * u * y3
    if (i === 0) ctx.moveTo(bx, by)
    else ctx.lineTo(bx, by)
  }
  ctx.stroke()

  // Second subtle dry-brush accent stroke for authentic hand-drawn feel
  ctx.globalAlpha *= 0.55
  ctx.lineWidth = Math.max(1.5, px * 0.04)
  ctx.beginPath()
  for (let i = 0; i <= steps; i++) {
    const u = (i / steps) * p
    const inv = 1 - u
    const bx =
      inv * inv * inv * (x0 + span * 0.06) +
      3 * inv * inv * u * x1 +
      3 * inv * u * u * x2 +
      u * u * u * (x3 - span * 0.04)
    const by =
      inv * inv * inv * (y0 + px * 0.08) +
      3 * inv * inv * u * (y1 + px * 0.07) +
      3 * inv * u * u * (y2 + px * 0.06) +
      u * u * u * (y3 + px * 0.08)
    if (i === 0) ctx.moveTo(bx, by)
    else ctx.lineTo(bx, by)
  }
  ctx.stroke()
  ctx.restore()
}

function drawSurfaceBackdrop(
  ctx: Context,
  lines: LineLayout[],
  preset: CaptionPresetConfig,
  basePx: number,
  alignLeft: boolean,
) {
  const mat = preset.surfaceMaterial
  const pal = preset.palette
  if (!lines.length || mat === 'double-sticker-stroke' || mat === 'blend-difference') return

  const padX = basePx * 0.44
  const padY = basePx * 0.24
  const maxW = Math.max(...lines.map((l) => l.width))
  const topY = lines[0].y - lines[0].height / 2 - padY
  const bottomY = lines[lines.length - 1].y + lines[lines.length - 1].height / 2 + padY
  const boxH = bottomY - topY
  const boxW = maxW + padX * 2
  const boxX = alignLeft ? -padX : -boxW / 2
  const r = mat === 'brutalist-hard-card' ? Math.max(3, basePx * 0.07) : basePx * 0.26

  ctx.save()
  if (mat === 'frosted-glass-specular') {
    // Ambient elevation drop shadow + frosted obsidian glass base
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
    ctx.shadowOffsetY = Math.max(8, basePx * 0.18)
    ctx.shadowBlur = Math.max(18, basePx * 0.46)
    const grad = ctx.createLinearGradient(0, topY, 0, bottomY)
    grad.addColorStop(0, pal.pillSurface)
    grad.addColorStop(1, 'rgba(10, 11, 16, 0.84)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.roundRect(boxX, topY, boxW, boxH, r)
    ctx.fill()
    ctx.restore()

    // Upper specular frosted sheen band (simulates studio glass refraction)
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(boxX, topY, boxW, boxH, r)
    ctx.clip()
    const sheen = ctx.createLinearGradient(0, topY, 0, topY + boxH * 0.44)
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.11)')
    sheen.addColorStop(0.6, 'rgba(255, 255, 255, 0.025)')
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = sheen
    ctx.fillRect(boxX, topY, boxW, boxH * 0.44)
    ctx.restore()

    // Crisp hairline perimeter + 1px top specular border (`rgba(255,255,255,0.28)`)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
    ctx.lineWidth = 1.15
    ctx.beginPath()
    ctx.roundRect(boxX, topY, boxW, boxH, r)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)'
    ctx.lineWidth = 1.35
    ctx.beginPath()
    ctx.moveTo(boxX + r * 0.85, topY + 0.75)
    ctx.lineTo(boxX + boxW - r * 0.85, topY + 0.75)
    ctx.stroke()
  } else if (mat === 'brutalist-hard-card') {
    // Solid hard-offset structural block (+5px, +5px)
    const offset = Math.max(4, basePx * 0.11)
    ctx.fillStyle = pal.id === 'paperInk' ? '#141518' : pal.heroAccent
    ctx.beginPath()
    ctx.roundRect(boxX + offset, topY + offset, boxW, boxH, r)
    ctx.fill()

    // High-contrast main card
    ctx.fillStyle = pal.id === 'paperInk' ? '#F4F0EA' : '#111216'
    ctx.strokeStyle = pal.id === 'paperInk' ? '#141518' : 'rgba(255, 255, 255, 0.2)'
    ctx.lineWidth = Math.max(2, basePx * 0.045)
    ctx.beginPath()
    ctx.roundRect(boxX, topY, boxW, boxH, r)
    ctx.fill()
    ctx.stroke()
  } else if (mat === 'gooey-merged-pill') {
    // Organic merged multi-line IG Story pill silhouette with smooth concave shoulder fillets
    const pillPadX = basePx * 0.36
    const pillPadY = basePx * 0.19
    const cornerR = basePx * 0.26

    const rects = lines.map((line) => {
      const lw = line.width + pillPadX * 2
      const lh = line.height + pillPadY * 2
      const lx = alignLeft ? -pillPadX : -lw / 2
      const ly = line.y - line.height / 2 - pillPadY
      return { x: lx, y: ly, w: lw, h: lh, r: lx + lw, b: ly + lh }
    })

    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)'
    ctx.shadowOffsetY = Math.max(6, basePx * 0.14)
    ctx.shadowBlur = Math.max(14, basePx * 0.36)
    ctx.fillStyle = pal.pillSurface

    // Draw primary rounded pill bars
    for (const rc of rects) {
      ctx.beginPath()
      ctx.roundRect(rc.x, rc.y, rc.w, rc.h, cornerR)
      ctx.fill()
    }

    // Bridge seam + smooth concave shoulder fillets without double-casting shadow
    ctx.shadowColor = 'transparent'
    for (let li = 0; li < rects.length - 1; li++) {
      const topRc = rects[li]
      const botRc = rects[li + 1]
      const joinLeft = Math.max(topRc.x, botRc.x)
      const joinRight = Math.min(topRc.r, botRc.r)
      const seamTop = topRc.b - cornerR * 0.65
      const seamBot = botRc.y + cornerR * 0.65
      const seamH = Math.max(basePx * 0.18, seamBot - seamTop)

      if (joinRight > joinLeft + 4) {
        ctx.fillRect(joinLeft, seamTop, joinRight - joinLeft, seamH)
      }

      // Concave fillets on left & right shoulders where a narrower line meets a wider line
      const drawConcaveFillet = (cornerX: number, cornerY: number, dirX: number, dirY: number, radius: number) => {
        if (radius < 2) return
        ctx.beginPath()
        ctx.moveTo(cornerX, cornerY)
        ctx.lineTo(cornerX + dirX * radius, cornerY)
        ctx.quadraticCurveTo(cornerX, cornerY, cornerX, cornerY + dirY * radius)
        ctx.closePath()
        ctx.fill()
      }

      // Left shoulder difference
      const leftDelta = Math.abs(botRc.x - topRc.x)
      const leftF = Math.min(cornerR * 0.72, leftDelta * 0.68)
      if (leftF > 2.5) {
        if (botRc.x > topRc.x) {
          // Top line wider on left -> concave fillet tucked under top bar on left of bottom bar
          drawConcaveFillet(botRc.x, topRc.b, -1, 1, leftF)
        } else {
          // Bottom line wider on left -> concave fillet tucked above bottom bar on left of top bar
          drawConcaveFillet(topRc.x, botRc.y, -1, -1, leftF)
        }
      }

      // Right shoulder difference
      const rightDelta = Math.abs(botRc.r - topRc.r)
      const rightF = Math.min(cornerR * 0.72, rightDelta * 0.68)
      if (rightF > 2.5) {
        if (botRc.r < topRc.r) {
          drawConcaveFillet(botRc.r, topRc.b, 1, 1, rightF)
        } else {
          drawConcaveFillet(topRc.r, botRc.y, 1, -1, rightF)
        }
      }
    }
    ctx.restore()
  }
  ctx.restore()
}

function splitIntoLines(
  specs: WordVisualSpec[],
  layout: LayoutEngineId,
  maxLineWidth: number,
  gapPx: number,
): WordVisualSpec[][] {
  if (!specs.length) return []

  if (layout === 'focal-pop') {
    const activeIdx = Math.max(0, specs.findIndex((s) => s.isActive))
    const current = specs[activeIdx]
    // If active word is a tiny Tier 1 connector and there's a next word, pair them so it feels punchy
    if (current.word.tier === 1 && specs[activeIdx + 1]) {
      return [[current, specs[activeIdx + 1]]]
    }
    return [[current]]
  }

  if (layout === 'two-tier-punch' && specs.length >= 2) {
    // Group leading Tier 1/2 setup words on top rail and Tier 3 hero word(s) on monumental bottom rail
    const heroIdx = specs.findIndex((s) => s.isHero)
    if (heroIdx > 0) {
      return [specs.slice(0, heroIdx), specs.slice(heroIdx)]
    }
    if (heroIdx === 0 && specs.length > 1) {
      return [[specs[0]], specs.slice(1)]
    }
  }

  if (layout === 'karaoke-2line' || layout === 'ig-story-gooey' || layout === 'swiss-bento') {
    if (specs.length >= 3) {
      const splitAt = Math.ceil(specs.length / 2)
      return [specs.slice(0, splitAt), specs.slice(splitAt)]
    }
    return [specs]
  }

  // Natural width-aware line wrapping (max 2 lines)
  const lines: WordVisualSpec[][] = [[]]
  let accW = 0
  for (const s of specs) {
    const addW = lines[lines.length - 1].length ? gapPx + s.width : s.width
    if (lines[lines.length - 1].length > 0 && accW + addW > maxLineWidth && lines.length < 2) {
      lines.push([s])
      accW = s.width
    } else {
      lines[lines.length - 1].push(s)
      accW += addW
    }
  }
  return lines
}

function resolveAnchor(
  layout: LayoutEngineId,
  phraseIndex: number,
  w: number,
  h: number,
  positionPct: number,
  totalHeight: number,
  totalWidth: number,
  scale: number,
): { tx: number; ty: number; alignLeft: boolean } {
  const safeY = clamp((positionPct * h) / 100, totalHeight * scale * 0.62 + 16, h - totalHeight * scale * 0.62 - 16)
  if (layout === 'spatial-4corner') {
    const corner = phraseIndex % 4
    const marginX = w * 0.08
    const marginY = h * 0.14
    const bw = totalWidth * scale
    const bh = totalHeight * scale
    if (corner === 0) return { tx: marginX, ty: marginY + bh * 0.5, alignLeft: true }
    if (corner === 1) return { tx: Math.max(marginX, w - marginX - bw), ty: marginY + bh * 0.5, alignLeft: true }
    if (corner === 2) return { tx: marginX, ty: h - marginY - bh * 0.5, alignLeft: true }
    return { tx: Math.max(marginX, w - marginX - bw), ty: h - marginY - bh * 0.5, alignLeft: true }
  }

  if (layout === 'swiss-bento') {
    return { tx: w * 0.1, ty: safeY, alignLeft: true }
  }

  if (layout === 'vocal-behind-subject') {
    return { tx: w / 2, ty: clamp(h * 0.34, totalHeight * scale * 0.6, h * 0.48), alignLeft: false }
  }

  if (layout === 'editorial-cinema') {
    return { tx: w / 2, ty: clamp(Math.max(safeY, h * 0.78), h * 0.18, h * 0.88), alignLeft: false }
  }

  return { tx: w / 2, ty: safeY, alignLeft: false }
}

/**
 * Renders an enriched phrase with the 5-Layer Combinatorial Motion-Graphics Engine.
 * Used identically by both browser preview (`Viewer.tsx`, `StyleGallery.tsx`)
 * and WebCodecs OffscreenCanvas export (`worker.ts`, `sequence.ts`, `speedRampExport.ts`).
 */
export function renderMotionCaption(
  ctx: Context,
  e: Edit,
  t: number,
  basePreset: CaptionPresetConfig,
  activeWordIndex: number,
) {
  if (!e.words.length || activeWordIndex < 0) return

  const overrides = e.motionPresetOverrides
  const resolvedPair =
    (overrides?.typographyPairId ? TYPOGRAPHY_PAIRS[overrides.typographyPairId] : undefined) ??
    basePreset.typographyPair
  const resolvedPaletteBase =
    (overrides?.paletteId ? STUDIO_PALETTES[overrides.paletteId] : undefined) ??
    basePreset.palette

  const preset: CaptionPresetConfig = overrides
    ? {
        ...basePreset,
        layoutEngine: (overrides.layoutEngine as LayoutEngineId) || basePreset.layoutEngine,
        activeWordShader: (overrides.activeWordShader as ActiveWordShaderId) || basePreset.activeWordShader,
        surfaceMaterial: (overrides.surfaceMaterial as SurfaceMaterialId) || basePreset.surfaceMaterial,
        typographyPair: resolvedPair,
        palette: {
          ...resolvedPaletteBase,
          heroAccent: overrides.accentColor || resolvedPaletteBase.heroAccent,
          primaryText: overrides.textColor || resolvedPaletteBase.primaryText,
        },
      }
    : basePreset

  const maxWords = clamp(e.phraseLength ?? 4, 2, 5)
  const enriched = getCachedEnrichedTranscript(e.words, maxWords, e.range)
  const activeEnriched = enriched.words[activeWordIndex]
  if (!activeEnriched) return

  const phrase: EnrichedPhrase | undefined = enriched.phrases[activeEnriched.phraseIndex]
  if (!phrase || !phrase.words.length) return

  if (preset.layoutEngine === 'spatial-4corner') {
    renderSpatial4Corner(ctx, e, t, preset, phrase)
    return
  }
  if (preset.layoutEngine === 'swiss-bento') {
    renderSwissBento(ctx, e, t, preset, phrase)
    return
  }
  if (preset.layoutEngine === 'ig-story-gooey') {
    renderIgStoryGooey(ctx, e, t, preset, phrase)
    return
  }

  const w = ctx.canvas.width
  const h = ctx.canvas.height
  const rtl = phrase.words.some((item) => /[\u0600-\u08ff]/.test(item.text))
  const fontOverride = e.captionFont || e.customFont?.name || undefined

  const layoutBoost =
    preset.layoutEngine === 'vocal-behind-subject'
      ? 1.48
      : preset.layoutEngine === 'focal-pop'
        ? 1.32
        : preset.layoutEngine === 'editorial-cinema'
          ? 0.88
          : 1.0

  const basePx = Math.min(h * 0.072, w * 0.088) * e.size * layoutBoost
  const elapsed = Math.max(0, t - activeEnriched.start)
  const progress = clamp(elapsed / Math.max(0.001, activeEnriched.duration), 0, 1)

  ctx.save()
  ctx.direction = rtl ? 'rtl' : 'ltr'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'

  // Build measured visual specs for every word in the semantic phrase
  const specs: WordVisualSpec[] = phrase.words.map((ew, pos) => {
    const { font, px, trackingPx } = buildFontString(ew, preset, basePx, rtl, fontOverride)
    ctx.font = font
    const display = formatWordDisplay(ew, preset.typographyPair.textTransform, rtl)
    const width = measureTrackedText(ctx, display, trackingPx)
    return {
      word: ew,
      display,
      font,
      px,
      trackingPx,
      width,
      ascentHeight: px * (rtl ? 2.15 : 1.24),
      isHero: ew.tier === 3,
      isActive: pos === activeEnriched.positionInPhrase,
      isPast: pos < activeEnriched.positionInPhrase,
      isFuture: pos > activeEnriched.positionInPhrase,
    }
  })

  const gapPx = basePx * 0.31
  const rawLines = splitIntoLines(specs, preset.layoutEngine, w * 0.78, gapPx)
  const lineGap = basePx * 0.22

  // Compute line heights & centered/left-aligned coordinates
  const tempHeights = rawLines.map((line) => Math.max(...line.map((s) => s.ascentHeight)))
  const totalHeight =
    tempHeights.reduce((a, b) => a + b, 0) + lineGap * Math.max(0, rawLines.length - 1)
  const tempWidths = rawLines.map(
    (line) => line.reduce((sum, s) => sum + s.width, 0) + gapPx * Math.max(0, line.length - 1),
  )
  const maxLineWidth = Math.max(1, ...tempWidths)

  const fitScale = Math.min(
    1,
    (w * (preset.layoutEngine === 'vocal-behind-subject' ? 0.92 : 0.84)) /
      Math.max(1, maxLineWidth + basePx * 1.15),
  )

  const anchor = resolveAnchor(
    preset.layoutEngine,
    phrase.index,
    w,
    h,
    e.position,
    totalHeight,
    maxLineWidth,
    fitScale,
  )

  // Construct final line layout geometries
  let cursorY = -totalHeight / 2
  const lines: LineLayout[] = rawLines.map((line, li) => {
    const lh = tempHeights[li]
    const lw = tempWidths[li]
    const lineCenterY = cursorY + lh / 2
    cursorY += lh + lineGap

    let cursorX = anchor.alignLeft ? 0 : -lw / 2
    const items = line.map((spec) => {
      const cx = (cursorX + spec.width / 2) * (rtl ? -1 : 1)
      const item = { spec, x: cursorX, cx, y: lineCenterY }
      cursorX += spec.width + gapPx
      return item
    })

    return { items, width: lw, height: lh, y: lineCenterY }
  })

  ctx.translate(anchor.tx, anchor.ty)
  ctx.scale(fitScale, fitScale)

  if (preset.surfaceMaterial === 'blend-difference') {
    ctx.globalCompositeOperation = 'difference'
  }

  // 1. Surface Material Backdrop (Frosted Glass Specular / Gooey Merged Pill / Brutalist Hard Card)
  drawSurfaceBackdrop(ctx, lines, preset, basePx, anchor.alignLeft)

  // Editorial Cinema structural hairline accent
  if (preset.layoutEngine === 'editorial-cinema' && lines.length) {
    const ruleW = Math.min(maxLineWidth * 0.42, basePx * 3.4)
    const topY = lines[0].y - lines[0].height / 2 - basePx * 0.18
    ctx.save()
    ctx.fillStyle = preset.palette.heroAccent
    ctx.globalAlpha = 0.75
    ctx.fillRect(-ruleW / 2, topY, ruleW, Math.max(1.5, basePx * 0.032))
    ctx.restore()
  }

  // 2. Sliding-Pill Active Word Shader (smooth harmonic glide from previous word box to active word box)
  const flatItems = lines.flatMap((l) => l.items)
  const activeItemIdx = flatItems.findIndex((it) => it.spec.isActive)
  if (preset.activeWordShader === 'sliding-pill' && activeItemIdx >= 0) {
    const cur = flatItems[activeItemIdx]
    const prev = activeItemIdx > 0 ? flatItems[activeItemIdx - 1] : cur
    const slideU = harmonicSpringSlide(elapsed)
    const pxCenter = prev.cx + (cur.cx - prev.cx) * slideU
    const pyCenter = prev.y + (cur.y - prev.y) * slideU
    const pw = prev.spec.width + (cur.spec.width - prev.spec.width) * slideU + basePx * 0.36
    const ph = prev.spec.ascentHeight + (cur.spec.ascentHeight - prev.spec.ascentHeight) * slideU + basePx * 0.08
    const pillR =
      preset.surfaceMaterial === 'brutalist-hard-card' ? Math.max(3, basePx * 0.07) : basePx * 0.22

    ctx.save()
    ctx.fillStyle = preset.palette.heroAccent
    ctx.beginPath()
    ctx.roundRect(pxCenter - pw / 2, pyCenter - ph / 2, pw, ph, pillR)
    ctx.fill()
    ctx.restore()
  }

  // 3. Paint every word with Visual Weight Tiering + Active-Word Shader
  for (const item of flatItems) {
    const { spec, cx, y } = item
    const isActive = spec.isActive
    const isHero = spec.isHero
    const shader = preset.activeWordShader
    const pal = preset.palette

    ctx.save()
    ctx.translate(cx, y)

    // Spring physics on active word (and vocal-stretch emphasis)
    let wordScale = 1.0
    if (isActive && (shader === 'spring-scale-accent' || preset.layoutEngine === 'focal-pop')) {
      wordScale = harmonicSpringScale(elapsed) * (isHero ? 1.05 : 1.02)
    } else if (isActive) {
      wordScale = 1 + (harmonicSpringScale(elapsed) - 1) * 0.55
    }
    if (spec.word.isVocalStretch && isActive) {
      wordScale *= 1 + 0.05 * Math.sin(progress * Math.PI)
    }
    ctx.scale(wordScale, wordScale)

    // Opacity & Frosted Blur Focus shader
    let alpha = spec.word.opacity
    if (preset.layoutEngine === 'vocal-behind-subject') {
      alpha *= isActive ? 0.94 : 0.72
    } else if (shader === 'frosted-blur-focus') {
      if (!isActive) {
        alpha *= spec.isPast ? 0.58 : 0.42
        if ('filter' in ctx) {
          ;(ctx as CanvasRenderingContext2D).filter = `blur(${Math.max(1.2, basePx * 0.045).toFixed(1)}px)`
        }
      }
    } else if (spec.isFuture && shader !== 'karaoke-gradient-wipe') {
      alpha *= 0.76
    }
    ctx.globalAlpha = clamp(alpha, 0.18, 1)

    // Determine semantic colorway
    let fillColor = pal.primaryText
    if (shader === 'sliding-pill' && isActive) {
      fillColor = pal.pillText
    } else if (isActive && shader === 'spring-scale-accent') {
      fillColor = pal.heroAccent
    } else if (isHero && (isActive || spec.isPast || preset.layoutEngine === 'two-tier-punch')) {
      fillColor = pal.heroAccent
    } else if (spec.isFuture) {
      fillColor = pal.inactiveText
    }

    if (shader === 'karaoke-gradient-wipe' && isActive) {
      // Base inactive word pass
      paintStyledWord(ctx, spec, preset, pal.inactiveText, fitScale)
      // Clipped left-to-right luminous gradient sweep pass
      ctx.save()
      const clipLeft = -spec.width / 2 - spec.px * 0.25
      const clipSpan = spec.width + spec.px * 0.5
      const clipW = clipSpan * clamp(progress * 1.04, 0, 1)
      ctx.beginPath()
      ctx.rect(clipLeft, -spec.ascentHeight, clipW, spec.ascentHeight * 2)
      ctx.clip()
      const wipeGrad = ctx.createLinearGradient(clipLeft, 0, clipLeft + Math.max(12, clipSpan), 0)
      wipeGrad.addColorStop(0, pal.heroAccent)
      wipeGrad.addColorStop(clamp(progress * 0.92, 0.08, 0.94), '#FFFDF7')
      wipeGrad.addColorStop(1, pal.heroAccent)
      paintStyledWord(ctx, spec, preset, wipeGrad, fitScale)
      ctx.restore()
    } else {
      paintStyledWord(ctx, spec, preset, fillColor, fitScale)
    }

    if ('filter' in ctx) {
      ;(ctx as CanvasRenderingContext2D).filter = 'none'
    }

    // Hand-drawn SVG-style Bezier brush underline on active word or hero word
    if (shader === 'hand-drawn-svg-underline' && (isActive || (isHero && spec.isPast))) {
      drawHandDrawnUnderline(
        ctx,
        0,
        0,
        spec.width,
        spec.px,
        pal.heroAccent,
        isActive ? clamp(progress * 1.45, 0.12, 1) : 1,
        spec.word.index + phrase.index,
      )
    }

    ctx.restore()
  }

  ctx.restore()
}
