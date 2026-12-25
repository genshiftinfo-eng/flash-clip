import { clamp, type CaptionBackground, type Edit } from '../shared/model'
import type { EnrichedPhrase, EnrichedWord } from './enricher'
import type { CaptionPresetConfig } from './presetEngine'
import { harmonicSpringScale, harmonicSpringSlide } from './motionRenderer'
import {
  computeCaptionBgPadding,
  hexToRgba,
  isLightBgColor,
  needsDarkInkOnCaptionBg,
  paintCaptionBgBox,
  paintCaptionBgCentered,
  paintCaptionBgPadded,
  resolveCaptionBg,
} from './background'

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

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
  x: number,
  y: number,
  trackingPx: number,
  mode: 'fill' | 'stroke',
  align: 'center' | 'left' = 'center',
) {
  if (Math.abs(trackingPx) < 0.05 || text.length <= 1) {
    if (mode === 'stroke') ctx.strokeText(text, x, y)
    else ctx.fillText(text, x, y)
    return
  }
  const chars = Array.from(text)
  const widths = chars.map((ch) => ctx.measureText(ch).width)
  const total = widths.reduce((a, b) => a + b, 0) + trackingPx * (chars.length - 1)
  let cursor = align === 'center' ? x - total / 2 : x
  const prevAlign = ctx.textAlign
  ctx.textAlign = 'left'
  for (let i = 0; i < chars.length; i++) {
    if (mode === 'stroke') ctx.strokeText(chars[i], cursor, y)
    else ctx.fillText(chars[i], cursor, y)
    cursor += widths[i] + trackingPx
  }
  ctx.textAlign = prevAlign
}

function paintEditorialGlyphs(
  ctx: Context,
  text: string,
  x: number,
  y: number,
  trackingPx: number,
  fill: string,
  stroke: string,
  px: number,
  align: 'center' | 'left' = 'center',
  withShadow = true,
) {
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.miterLimit = 2

  if (withShadow) {
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = Math.max(6, px * 0.14)
    ctx.shadowBlur = Math.max(14, px * 0.32)
    ctx.fillStyle = fill
    drawTracked(ctx, text, x, y, trackingPx, 'fill', align)
    ctx.restore()

    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.9)'
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = Math.max(2, px * 0.045)
    ctx.shadowBlur = 0
    ctx.fillStyle = fill
    drawTracked(ctx, text, x, y, trackingPx, 'fill', align)
    ctx.restore()
  }

  ctx.shadowColor = 'transparent'
  if (stroke !== 'none') {
    ctx.strokeStyle = stroke
    ctx.lineWidth = Math.max(1.8, px * 0.075)
    drawTracked(ctx, text, x, y, trackingPx, 'stroke', align)
  }
  ctx.fillStyle = fill
  drawTracked(ctx, text, x, y, trackingPx, 'fill', align)
}

export type Spatial4CornerZoneMap = {
  zoneA: EnrichedWord[]
  zoneB: EnrichedWord[]
  zoneC: EnrichedWord | null
  zoneD: EnrichedWord[]
}

/**
 * Deterministic 4-Zone Editorial Poster Router for Engine 1 (`spatial-4corner`):
 * - Zone A (Top-Left Anchor): First 1–2 Tier 1/2 setup words
 * - Zone B (Right-Rail Vertical Riser): Directional/connector or secondary verbs rotated -90deg
 * - Zone C (Center / Upper-Third Hero): Phrase's Tier 3 punch word
 * - Zone D (Bottom-Left Editorial Stamp): Trailing resolution words
 */
export function routeSpatial4CornerZones(words: readonly EnrichedWord[]): Spatial4CornerZoneMap {
  if (!words.length) {
    return { zoneA: [], zoneB: [], zoneC: null, zoneD: [] }
  }
  if (words.length === 1) {
    return { zoneA: [], zoneB: [], zoneC: words[0], zoneD: [] }
  }

  // Pick dominant hero word (prefer Tier 3, then longest non-stop word near center)
  let heroIdx = words.findIndex((w) => w.tier === 3)
  if (heroIdx < 0) {
    let bestScore = -1
    for (let i = 0; i < words.length; i++) {
      const score = words[i].cleanText.length + (words[i].tier === 2 ? 4 : 0) + (i > 0 && i < words.length - 1 ? 2 : 0)
      if (score > bestScore) {
        bestScore = score
        heroIdx = i
      }
    }
  }
  if (heroIdx < 0) heroIdx = Math.floor(words.length / 2)

  const zoneC = words[heroIdx]
  const before = words.slice(0, heroIdx)
  const after = words.slice(heroIdx + 1)

  const zoneA: EnrichedWord[] = []
  const zoneB: EnrichedWord[] = []
  const zoneD: EnrichedWord[] = []

  if (before.length === 1) {
    zoneA.push(before[0])
  } else if (before.length === 2) {
    zoneA.push(before[0])
    zoneB.push(before[1])
  } else if (before.length >= 3) {
    zoneA.push(before[0], before[1])
    zoneB.push(...before.slice(2))
  }

  if (after.length >= 1) {
    if (!zoneB.length && after.length >= 2) {
      zoneB.push(after[0])
      zoneD.push(...after.slice(1))
    } else {
      zoneD.push(...after)
    }
  }

  return { zoneA, zoneB, zoneC, zoneD }
}

/**
 * Engine 1: All-Screen Spatial Kinetic Router (`spatial-4corner`)
 * Routes each 3–5 word phrase across a 4-zone editorial poster grid with varied orientations,
 * fonts, masked spring reveals, and 9:16 TikTok/Reels/Shorts safe-zone collision guards.
 */
export function renderSpatial4Corner(
  ctx: Context,
  e: Edit,
  t: number,
  preset: CaptionPresetConfig,
  phrase: EnrichedPhrase,
) {
  const w = ctx.canvas.width
  const h = ctx.canvas.height
  const pal = preset.palette
  const safe9x16 = Boolean(
    e.safeZone && e.safeZone !== 'none' ? true : h > w * 1.15,
  )
  const zones = routeSpatial4CornerZones(phrase.words)
  const userScale = clamp(e.size, 0.55, 1.8)
  const useDiff = preset.surfaceMaterial === 'blend-difference'

  const bg = resolveCaptionBg(e.captionBg)
  const useDarkInk = needsDarkInkOnCaptionBg(bg)
  const hasOpaqueBg = bg.enabled && bg.style !== 'outline' && bg.opacity >= 0.42
  const safePrimary =
    !useDarkInk && !isLightBgColor(pal.primaryText) && !e.motionPresetOverrides?.textColor
      ? '#F5F2EB'
      : pal.primaryText

  ctx.save()
  ctx.textBaseline = 'middle'
  if (useDiff && !bg.enabled) ctx.globalCompositeOperation = 'difference'

  // Zone A — Top-Left Anchor (x: 7%, y: 12%)
  const visibleA = zones.zoneA.filter((word) => t >= word.start)
  if (visibleA.length) {
    const first = visibleA[0]
    const elapsedA = Math.max(0, t - first.start)
    const revealU = clamp(harmonicSpringSlide(elapsedA), 0, 1.04)
    const ax = w * 0.07
    const ay = h * (safe9x16 ? 0.13 : 0.12)
    const pxA = clamp(h * 0.024 * userScale, 14, h * 0.045)
    const textA = visibleA.map((x) => x.text.toUpperCase()).join(' ')
    const trackA = pxA * 0.06

    ctx.save()
    ctx.font = `600 ${pxA}px "Plus Jakarta Sans", sans-serif`
    ctx.textAlign = 'left'
    const textW = measureTracked(ctx, textA, trackA)
    const isZoneAActive = visibleA.some((word) => t >= word.start && t < word.end)
    const zoneABg = bg.enabled && (bg.mode !== 'word' || isZoneAActive)
    const zoneADark = zoneABg && useDarkInk

    if (zoneABg) {
      paintCaptionBgPadded(ctx, ax, ay - pxA * 0.62, textW, pxA * 1.24, pxA, bg)
    } else {
      // Subtle top hairline editorial label bar
      ctx.globalAlpha = clamp(revealU, 0, 1) * 0.85
      ctx.fillStyle = pal.heroAccent
      ctx.fillRect(ax, ay - pxA * 0.92, Math.min(textW, w * 0.42) * clamp(revealU, 0, 1), Math.max(1.5, h * 0.0022))
    }

    ctx.beginPath()
    ctx.rect(ax - 4, ay - pxA * 0.85, w * 0.65, pxA * 1.8)
    ctx.clip()
    const slideY = (1 - revealU) * pxA * 0.9
    paintEditorialGlyphs(
      ctx,
      textA,
      ax,
      ay + slideY,
      trackA,
      zoneADark ? '#09090B' : safePrimary,
      zoneABg && hasOpaqueBg ? 'none' : pal.strokeOuter,
      pxA,
      'left',
      !useDiff && !(zoneABg && hasOpaqueBg),
    )
    ctx.restore()
  }

  // Zone B — Right-Rail Vertical Riser (rotated -90deg, masked down-to-up spring slide)
  const visibleB = zones.zoneB.filter((word) => t >= word.start)
  if (visibleB.length) {
    const first = visibleB[0]
    const elapsedB = Math.max(0, t - first.start)
    const revealU = clamp(harmonicSpringSlide(elapsedB), 0, 1.05)
    // Safe-Zone Guard: avoid outer 12% right edge below y: 55% in 9:16 Safe Mode
    const bx = safe9x16 ? w * 0.84 : w * 0.88
    const byTarget = safe9x16 ? h * 0.44 : h * 0.56
    const pxB = clamp(h * 0.032 * userScale, 16, h * 0.056)
    const textB = visibleB.map((x) => x.text.toUpperCase()).join(' ')
    const trackB = pxB * 0.08

    ctx.save()
    ctx.font = `700 ${pxB}px "Space Grotesk", "Plus Jakarta Sans", sans-serif`
    const textW = Math.min(h * 0.44, measureTracked(ctx, textB, trackB))
    const isZoneBActive = visibleB.some((word) => t >= word.start && t < word.end)
    const zoneBBg = bg.enabled && (bg.mode !== 'word' || isZoneBActive)
    const zoneBDark = zoneBBg && useDarkInk
    const boxW = pxB * (zoneBBg ? 3.2 : 1.9)
    const boxH = textW + pxB * (zoneBBg ? 2.4 : 1.4)
    // Masked clip box so text slides upward cleanly from hidden bottom edge (translateY 40px -> 0)
    ctx.beginPath()
    ctx.rect(bx - boxW / 2, byTarget - boxH / 2, boxW, boxH)
    ctx.clip()

    const risePx = (1 - revealU) * Math.max(40, h * 0.055)
    ctx.translate(bx, byTarget + risePx)
    ctx.rotate(-Math.PI / 2)
    ctx.textAlign = 'center'
    ctx.globalAlpha = clamp(revealU, 0.05, 1) * 0.94
    if (zoneBBg) {
      paintCaptionBgCentered(ctx, 0, 0, textW, pxB * 1.24, pxB, bg)
    }
    paintEditorialGlyphs(
      ctx,
      textB,
      0,
      0,
      trackB,
      zoneBDark ? '#09090B' : safePrimary,
      zoneBBg && hasOpaqueBg ? 'none' : pal.strokeOuter,
      pxB,
      'center',
      !useDiff && !(zoneBBg && hasOpaqueBg),
    )
    ctx.restore()
  }

  // Zone C — Center / Upper-Third Hero (massive 9%–15% frame height)
  if (zones.zoneC && t >= zones.zoneC.start) {
    const hero = zones.zoneC
    const elapsedC = Math.max(0, t - hero.start)
    const popScale = harmonicSpringScale(elapsedC)
    const cx = w * 0.5
    const cy = h * 0.46
    const useSyne = preset.typographyPair.heroFont === 'Syne' || preset.typographyPair.primaryFont === 'Syne'
    const pxC = clamp(h * 0.118 * userScale, 36, h * 0.165)
    const displayC = useSyne ? hero.text.toUpperCase() : hero.text
    const fontC = useSyne
      ? `800 ${pxC}px "Syne", "Plus Jakarta Sans", sans-serif`
      : `italic 400 ${pxC * 1.12}px "Instrument Serif", "Playfair Display", serif`
    const trackC = useSyne ? pxC * -0.025 : pxC * -0.015
    const isZoneCActive = t >= hero.start && t < hero.end
    const zoneCBg = bg.enabled && (bg.mode !== 'word' || isZoneCActive)
    const zoneCDark = zoneCBg && useDarkInk

    ctx.save()
    ctx.font = fontC
    ctx.textAlign = 'center'
    const measuredW = measureTracked(ctx, displayC, trackC)
    const fit = Math.min(1, (w * (safe9x16 ? 0.78 : 0.84)) / Math.max(1, measuredW))
    ctx.translate(cx, cy)
    ctx.scale(fit * popScale, fit * popScale)
    if (zoneCBg) {
      paintCaptionBgCentered(ctx, 0, 0, measuredW, pxC * 1.12, pxC, bg)
    }
    paintEditorialGlyphs(
      ctx,
      displayC,
      0,
      0,
      trackC,
      zoneCDark && isLightBgColor(pal.heroAccent) ? '#09090B' : pal.heroAccent,
      zoneCBg && hasOpaqueBg ? 'none' : pal.strokeOuter,
      pxC,
      'center',
      !useDiff && !(zoneCBg && hasOpaqueBg),
    )
    ctx.restore()
  }

  // Zone D — Bottom-Left Editorial Stamp (x: 8%, y: 84% or clamped to 14% bottom clearance in 9:16 Safe Mode)
  const visibleD = zones.zoneD.filter((word) => t >= word.start)
  if (visibleD.length) {
    const first = visibleD[0]
    const elapsedD = Math.max(0, t - first.start)
    const popD = harmonicSpringScale(elapsedD)
    const dx = w * 0.08
    const dy = h * (safe9x16 ? 0.80 : 0.84)
    const pxD = clamp(h * 0.026 * userScale, 14, h * 0.044)
    const textD = visibleD.map((x) => x.text.toUpperCase()).join(' ')
    const trackD = pxD * 0.05
    const isZoneDActive = visibleD.some((word) => t >= word.start && t < word.end)
    const zoneDBg = bg.enabled && (bg.mode !== 'word' || isZoneDActive)
    const zoneDDark = zoneDBg && useDarkInk

    ctx.save()
    ctx.font = `700 ${pxD}px "JetBrains Mono", monospace`
    ctx.textAlign = 'left'
    const textW = Math.min(w * 0.68, measureTracked(ctx, textD, trackD))

    ctx.translate(dx, dy)
    ctx.scale(popD, popD)

    if (zoneDBg) {
      paintCaptionBgPadded(ctx, 0, -pxD * 0.6, textW, pxD * 1.2, pxD, bg)
    }

    paintEditorialGlyphs(
      ctx,
      textD,
      0,
      0,
      trackD,
      zoneDDark ? '#09090B' : safePrimary,
      zoneDBg && hasOpaqueBg ? 'none' : pal.strokeOuter,
      pxD,
      'left',
      !useDiff && !(zoneDBg && hasOpaqueBg),
    )
    ctx.restore()
  }

  ctx.restore()
}

export type SwissBentoRowLayout = {
  rowIndex: number
  words: EnrichedWord[]
  text: string
  fontFamily: string
  fontWeight: number
  fontStyle: 'normal' | 'italic'
  uppercase: boolean
  trackingEm: number
  fittedPx: number
  measuredWidth: number
  rowHeight: number
  y: number
}

const SWISS_ROW_SPECS = [
  { fontFamily: 'Plus Jakarta Sans', fontWeight: 700, fontStyle: 'normal' as const, uppercase: true, trackingEm: 0.1 },
  { fontFamily: 'Instrument Serif', fontWeight: 400, fontStyle: 'italic' as const, uppercase: false, trackingEm: -0.015 },
  { fontFamily: 'Anton', fontWeight: 400, fontStyle: 'normal' as const, uppercase: true, trackingEm: 0.015 },
]

/**
 * Binary-search / ratio-fitted font size solver so every Swiss Bento row matches
 * `targetClusterWidth` (68% of canvas width) to within <1px.
 */
export function computeSwissBentoRows(
  ctx: Context,
  words: readonly EnrichedWord[],
  targetClusterWidth: number,
  maxRowHeight: number,
): SwissBentoRowLayout[] {
  if (!words.length) return []

  // Distribute 1..5 words across up to 3 interlocking rows
  const buckets: EnrichedWord[][] =
    words.length <= 2
      ? words.map((w) => [w])
      : words.length === 3
        ? [[words[0]], [words[1]], [words[2]]]
        : words.length === 4
          ? [[words[0], words[1]], [words[2]], [words[3]]]
          : [[words[0], words[1]], [words[2]], [words[3], words[4]]]

  const rows: SwissBentoRowLayout[] = []
  let cursorY = 0
  const rowGap = Math.max(4, targetClusterWidth * 0.012)

  for (let i = 0; i < buckets.length; i++) {
    const spec = SWISS_ROW_SPECS[i % SWISS_ROW_SPECS.length]
    const rowWords = buckets[i]
    const text = rowWords
      .map((w) => (spec.uppercase ? w.text.toUpperCase() : w.text))
      .join(' ')
    const stylePrefix = spec.fontStyle === 'italic' ? 'italic ' : ''

    // Measure at 100px reference, then refine with 6 binary-search iterations for exact width fit
    const refPx = 100
    ctx.font = `${stylePrefix}${spec.fontWeight} ${refPx}px "${spec.fontFamily}", sans-serif`
    const refWidth = measureTracked(ctx, text, refPx * spec.trackingEm)
    let lo = 14
    let hi = Math.min(maxRowHeight, Math.max(24, (targetClusterWidth / Math.max(1, refWidth)) * refPx * 1.15))
    let bestPx = clamp((targetClusterWidth / Math.max(1, refWidth)) * refPx, lo, maxRowHeight)

    for (let iter = 0; iter < 6; iter++) {
      const mid = (lo + hi) * 0.5
      ctx.font = `${stylePrefix}${spec.fontWeight} ${mid}px "${spec.fontFamily}", sans-serif`
      const wMid = measureTracked(ctx, text, mid * spec.trackingEm)
      if (wMid <= targetClusterWidth) {
        bestPx = mid
        lo = mid
      } else {
        hi = mid
      }
    }

    ctx.font = `${stylePrefix}${spec.fontWeight} ${bestPx}px "${spec.fontFamily}", sans-serif`
    const measuredWidth = measureTracked(ctx, text, bestPx * spec.trackingEm)
    const rowHeight = bestPx * (spec.fontFamily === 'Instrument Serif' ? 1.02 : 1.08)

    rows.push({
      rowIndex: i,
      words: rowWords,
      text,
      fontFamily: spec.fontFamily,
      fontWeight: spec.fontWeight,
      fontStyle: spec.fontStyle,
      uppercase: spec.uppercase,
      trackingEm: spec.trackingEm,
      fittedPx: bestPx,
      measuredWidth,
      rowHeight,
      y: cursorY + rowHeight * 0.5,
    })
    cursorY += rowHeight + rowGap
  }

  const totalH = Math.max(1, cursorY - rowGap)
  for (const row of rows) {
    row.y -= totalH * 0.5
  }
  return rows
}

/**
 * Engine 2: Auto-Fitted Swiss Bento Cluster (`swiss-bento`)
 * Packs 3–4 sequential words into an interlocking rectangular block where Row 1, Row 2, and Row 3
 * match `targetClusterWidth = 68%` of canvas width with sequential masked clip-reveals and zero layout shift.
 */
export function renderSwissBento(
  ctx: Context,
  e: Edit,
  t: number,
  preset: CaptionPresetConfig,
  phrase: EnrichedPhrase,
) {
  const w = ctx.canvas.width
  const h = ctx.canvas.height
  const pal = preset.palette
  const targetClusterWidth = w * 0.68 * clamp(e.size, 0.72, 1.24)
  const maxRowHeight = h * 0.2
  const rows = computeSwissBentoRows(ctx, phrase.words, targetClusterWidth, maxRowHeight)
  if (!rows.length) return

  const totalH =
    rows[rows.length - 1].y + rows[rows.length - 1].rowHeight * 0.5 - (rows[0].y - rows[0].rowHeight * 0.5)
  const centerY = clamp((e.position * h) / 100, totalH * 0.58 + 24, h - totalH * 0.58 - 24)
  const useDiff = preset.surfaceMaterial === 'blend-difference'

  const bg = resolveCaptionBg(e.captionBg)
  const useDarkInk = needsDarkInkOnCaptionBg(bg)
  const hasOpaqueBg = bg.enabled && bg.style !== 'outline' && bg.opacity >= 0.42
  const safePrimary =
    !useDarkInk && !isLightBgColor(pal.primaryText) && !e.motionPresetOverrides?.textColor
      ? '#F5F2EB'
      : pal.primaryText
  const refPx = rows.reduce((sum, r) => sum + r.fittedPx, 0) / Math.max(1, rows.length)

  ctx.save()
  ctx.translate(w * 0.5, centerY)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  if (useDiff && !bg.enabled) ctx.globalCompositeOperation = 'difference'

  const topEdge = rows[0].y - rows[0].rowHeight * 0.5
  const botEdge = rows[rows.length - 1].y + rows[rows.length - 1].rowHeight * 0.5
  if (bg.enabled && bg.mode === 'phrase') {
    paintCaptionBgPadded(
      ctx,
      -targetClusterWidth * 0.5,
      topEdge,
      targetClusterWidth,
      botEdge - topEdge,
      refPx,
      bg,
    )
  }

  for (const row of rows) {
    const stylePrefix = row.fontStyle === 'italic' ? 'italic ' : ''
    const fontStr = `${stylePrefix}${row.fontWeight} ${row.fittedPx}px "${row.fontFamily}", sans-serif`
    const trackingPx = row.fittedPx * row.trackingEm
    ctx.font = fontStr

    // Pre-calculate exact horizontal slot of each word in the row -> ZERO layout shift on already-visible words
    const spaceW = ctx.measureText(' ').width + trackingPx
    const wordWidths = row.words.map((rw) =>
      measureTracked(ctx, row.uppercase ? rw.text.toUpperCase() : rw.text, trackingPx),
    )
    const totalRowW = wordWidths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, row.words.length - 1)
    let cursorX = -totalRowW * 0.5

    const rowVisible = row.words.some((rw) => t >= rw.start)
    if (bg.enabled && bg.mode === 'line' && rowVisible) {
      paintCaptionBgCentered(ctx, 0, row.y, totalRowW, row.rowHeight, row.fittedPx, bg)
    }

    for (let wi = 0; wi < row.words.length; wi++) {
      const rw = row.words[wi]
      const ww = wordWidths[wi]
      const wordCenterX = cursorX + ww * 0.5
      cursorX += ww + spaceW

      if (t < rw.start) continue

      const elapsedW = Math.max(0, t - rw.start)
      const slamU = clamp(harmonicSpringSlide(elapsedW), 0, 1.04)
      const isActive = t >= rw.start && t < rw.end
      const display = row.uppercase ? rw.text.toUpperCase() : rw.text
      const wordHasBg = bg.enabled && (bg.mode !== 'word' || isActive)
      const wordDark = wordHasBg && useDarkInk
      const fillColor = wordDark
        ? (isActive || row.rowIndex === 1 || rw.tier === 3) && !isLightBgColor(pal.heroAccent)
          ? pal.heroAccent
          : '#09090B'
        : isActive || row.rowIndex === 1 || rw.tier === 3
          ? pal.heroAccent
          : safePrimary

      if (bg.enabled && bg.mode === 'word' && isActive) {
        paintCaptionBgCentered(ctx, wordCenterX, row.y, ww, row.rowHeight, row.fittedPx, bg)
      }

      ctx.save()
      // Exact slot clip mask for upward slam reveal with zero bleed into adjacent rows
      const clipPad = row.fittedPx * 0.16
      ctx.beginPath()
      ctx.rect(
        wordCenterX - ww * 0.5 - clipPad,
        row.y - row.rowHeight * 0.58,
        ww + clipPad * 2,
        row.rowHeight * 1.16,
      )
      ctx.clip()

      const offsetY = (1 - slamU) * row.rowHeight * 1.15
      ctx.translate(wordCenterX, row.y + offsetY)
      paintEditorialGlyphs(
        ctx,
        display,
        0,
        0,
        trackingPx,
        fillColor,
        wordHasBg && hasOpaqueBg ? 'none' : pal.strokeOuter,
        row.fittedPx,
        'center',
        !useDiff && !(wordHasBg && hasOpaqueBg),
      )
      ctx.restore()
    }
  }

  ctx.restore()
}

export type GooeyLineBox = {
  x: number
  y: number
  w: number
  h: number
  r: number
  b: number
  words: {
    word: EnrichedWord
    display: string
    cx: number
    width: number
    isActive: boolean
  }[]
}

export type IgStoryGooeyModel = {
  px: number
  fontFamily: string
  fontWeight: number
  borderRadius: number
  isLight: boolean
  bgEnabled: boolean
  bg: CaptionBackground
  surfaceFill: string
  inkColor: string
  accentColor: string
  anchorX: number
  anchorY: number
  fitScale: number
  lines: GooeyLineBox[]
}

/**
 * Shared deterministic multi-line bounding-box layout for Engine 3 (`ig-story-gooey`),
 * used identically by both DOM SVG-filter preview and 2D Canvas / WebCodecs export.
 */
export function computeIgStoryGooeyModel(
  ctx: Context,
  e: Edit,
  t: number,
  preset: CaptionPresetConfig,
  phrase: EnrichedPhrase,
  dims?: { w: number; h: number },
): IgStoryGooeyModel {
  const bg = resolveCaptionBg(e.captionBg)
  const w = dims?.w ?? ctx.canvas.width
  const h = dims?.h ?? ctx.canvas.height
  const px = clamp(Math.min(h * 0.056, w * 0.072) * e.size, 18, 92)
  const fontFamily = e.captionFont || e.customFont?.name || preset.typographyPair.primaryFont || 'Plus Jakarta Sans'
  const fontWeight = 800
  const { padX: bgPadX, padY: bgPadY } = computeCaptionBgPadding(px, bg)
  const borderRadius = bg.enabled
    ? Math.max(0, px * bg.radius)
    : Math.max(12, Math.round(14 * (h / 1080 || 1)))
  const padX = bg.enabled ? bgPadX : Math.max(16, px * 0.42)
  const padY = bg.enabled ? bgPadY : Math.max(8, px * 0.22)
  const gapPx = px * 0.28

  ctx.save()
  ctx.font = `${fontWeight} ${px}px "${fontFamily}", "Plus Jakarta Sans", sans-serif`

  const measured = phrase.words.map((word) => {
    const display =
      preset.typographyPair.textTransform === 'uppercase' ? word.text.toUpperCase() : word.text
    return {
      word,
      display,
      width: ctx.measureText(display).width,
      isActive: t >= word.start && t < word.end,
    }
  })

  // Split into 2–3 balanced varying-width lines for authentic Instagram Stories stepped pill silhouette
  const maxLineW = w * 0.72
  const grouped: typeof measured[] = [[]]
  let accW = 0
  for (let i = 0; i < measured.length; i++) {
    const item = measured[i]
    const nextW = grouped[grouped.length - 1].length ? accW + gapPx + item.width : item.width
    const forceStep =
      grouped.length === 1 &&
      measured.length >= 3 &&
      grouped[0].length >= Math.ceil(measured.length / 2)
    if (grouped[grouped.length - 1].length > 0 && (nextW > maxLineW || forceStep) && grouped.length < 3) {
      grouped.push([item])
      accW = item.width
    } else {
      grouped[grouped.length - 1].push(item)
      accW = nextW
    }
  }
  ctx.restore()

  const lineH = px * 1.24 + padY * 2
  // Slight 2px overlap between stacked boxes so concave arcTo fillets fuse seamlessly
  const overlapY = bg.enabled && bg.mode === 'line' && bg.style === 'solid' ? 2 : -Math.max(2, px * 0.08)
  const totalH = grouped.length * lineH - Math.max(0, grouped.length - 1) * overlapY

  const lines: GooeyLineBox[] = grouped.map((row, idx) => {
    const contentW = row.reduce((sum, item) => sum + item.width, 0) + gapPx * Math.max(0, row.length - 1)
    const boxW = contentW + padX * 2
    const boxX = -boxW * 0.5
    const boxY = -totalH * 0.5 + idx * (lineH - overlapY)
    let cursorX = -contentW * 0.5
    const words = row.map((item) => {
      const cx = cursorX + item.width * 0.5
      cursorX += item.width + gapPx
      return {
        word: item.word,
        display: item.display,
        cx,
        width: item.width,
        isActive: item.isActive,
      }
    })
    return {
      x: boxX,
      y: boxY,
      w: boxW,
      h: lineH,
      r: boxX + boxW,
      b: boxY + lineH,
      words,
    }
  })

  const maxBoxW = Math.max(1, ...lines.map((l) => l.w))
  const fitScale = Math.min(1, (w * 0.86) / maxBoxW)
  const anchorY = clamp((e.position * h) / 100, totalH * fitScale * 0.6 + 20, h - totalH * fitScale * 0.6 - 20)

  const darkInk = needsDarkInkOnCaptionBg(bg)
  return {
    px,
    fontFamily,
    fontWeight,
    borderRadius,
    isLight: darkInk,
    bgEnabled: bg.enabled,
    bg,
    surfaceFill: hexToRgba(bg.color, bg.opacity),
    inkColor: darkInk ? '#09090B' : '#FFFFFF',
    accentColor: darkInk && isLightBgColor(preset.palette.heroAccent) ? '#FF3B1D' : preset.palette.heroAccent,
    anchorX: w * 0.5,
    anchorY,
    fitScale,
    lines,
  }
}

/**
 * Traces a single unified merged rounded-corner polygon around stacked varying-width boxes
 * using `ctx.arcTo` for both convex outer corners AND liquid concave inner shoulder fillets.
 */
export function traceMergedGooeyPolygon(
  ctx: Context,
  boxes: readonly Pick<GooeyLineBox, 'x' | 'y' | 'w' | 'h' | 'r' | 'b'>[],
  borderRadius: number,
) {
  if (!boxes.length) return
  if (boxes.length === 1) {
    const b = boxes[0]
    ctx.beginPath()
    ctx.roundRect(b.x, b.y, b.w, b.h, Math.min(borderRadius, b.h * 0.5, b.w * 0.5))
    return
  }

  // Build clockwise orthogonal perimeter vertices of the stacked union (right edge top->bottom, left edge bottom->top)
  const pts: { x: number; y: number }[] = []
  const first = boxes[0]
  pts.push({ x: first.x, y: first.y })
  pts.push({ x: first.r, y: first.y })

  for (let i = 0; i < boxes.length - 1; i++) {
    const cur = boxes[i]
    const next = boxes[i + 1]
    const seamY = (cur.b + next.y) * 0.5
    if (Math.abs(cur.r - next.r) > 1.5) {
      pts.push({ x: cur.r, y: seamY })
      pts.push({ x: next.r, y: seamY })
    }
  }

  const last = boxes[boxes.length - 1]
  pts.push({ x: last.r, y: last.b })
  pts.push({ x: last.x, y: last.b })

  for (let i = boxes.length - 1; i > 0; i--) {
    const cur = boxes[i]
    const prev = boxes[i - 1]
    const seamY = (prev.b + cur.y) * 0.5
    if (Math.abs(cur.x - prev.x) > 1.5) {
      pts.push({ x: cur.x, y: seamY })
      pts.push({ x: prev.x, y: seamY })
    }
  }

  // Trace polygon with `arcTo` at every convex AND concave vertex (clamping radius to half adjacent segment length)
  const n = pts.length
  ctx.beginPath()
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n]
    const cur = pts[i]
    const next = pts[(i + 1) % n]
    const d1 = Math.hypot(cur.x - prev.x, cur.y - prev.y)
    const d2 = Math.hypot(next.x - cur.x, next.y - cur.y)
    const r = Math.min(borderRadius, d1 * 0.48, d2 * 0.48)
    if (i === 0) {
      const mx = prev.x + (cur.x - prev.x) * 0.5
      const my = prev.y + (cur.y - prev.y) * 0.5
      ctx.moveTo(mx, my)
    }
    ctx.arcTo(cur.x, cur.y, next.x, next.y, Math.max(0.5, r))
  }
  ctx.closePath()
}

/**
 * Engine 3: Stepped Editorial / Optional Gooey Merged Pill (`ig-story-gooey`)
 * Renders clean text-only by default (zero background), or paints the user-customized
 * merged gooey pill / box / frosted / outline / brutalist background when enabled.
 */
export function renderIgStoryGooey(
  ctx: Context,
  e: Edit,
  t: number,
  preset: CaptionPresetConfig,
  phrase: EnrichedPhrase,
) {
  const model = computeIgStoryGooeyModel(ctx, e, t, preset, phrase)
  if (!model.lines.length) return
  const { bg } = model

  ctx.save()
  ctx.translate(model.anchorX, model.anchorY)
  ctx.scale(model.fitScale, model.fitScale)

  // Paint optional user-configured background ONLY when bg.enabled is true
  if (bg.enabled) {
    if (bg.mode === 'phrase') {
      const minX = Math.min(...model.lines.map((l) => l.x))
      const maxR = Math.max(...model.lines.map((l) => l.r))
      const topY = model.lines[0].y
      const botY = model.lines[model.lines.length - 1].b
      paintCaptionBgBox(ctx, minX, topY, maxR - minX, botY - topY, model.px, bg)
    } else if (bg.mode === 'line') {
      if (bg.style === 'solid') {
        ctx.save()
        ctx.shadowColor = 'rgba(0, 0, 0, 0.32)'
        ctx.shadowOffsetX = 0
        ctx.shadowOffsetY = 6
        ctx.shadowBlur = 18
        ctx.fillStyle = model.surfaceFill
        traceMergedGooeyPolygon(ctx, model.lines, model.borderRadius)
        ctx.fill()
        if (bg.borderWidth > 0) {
          ctx.shadowColor = 'transparent'
          ctx.strokeStyle = bg.borderColor
          ctx.lineWidth = Math.max(1, bg.borderWidth * Math.max(0.5, model.px / 42))
          ctx.stroke()
        }
        ctx.restore()
      } else {
        for (const line of model.lines) {
          paintCaptionBgBox(ctx, line.x, line.y, line.w, line.h, model.px, bg)
        }
      }
    }
  }

  // Render crisp typography with subtle inline color pop + smooth 1.06x active word scale pulse
  ctx.font = `${model.fontWeight} ${model.px}px "${model.fontFamily}", "Plus Jakarta Sans", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const hasOpaqueBg = bg.enabled && bg.style !== 'outline' && bg.opacity >= 0.42

  for (const line of model.lines) {
    const cy = line.y + line.h * 0.5
    for (const item of line.words) {
      const wordHasBg = bg.enabled && (bg.mode !== 'word' || item.isActive)
      const wordDark = wordHasBg && model.isLight
      ctx.save()
      ctx.translate(item.cx, cy)
      if (bg.enabled && bg.mode === 'word' && item.isActive) {
        paintCaptionBgCentered(ctx, 0, 0, item.width, model.px * 1.2, model.px, bg)
      }
      if (item.isActive) {
        const elapsed = Math.max(0, t - item.word.start)
        const pulse = 1 + 0.06 * clamp(harmonicSpringSlide(elapsed), 0, 1.05)
        ctx.scale(pulse, pulse)
      }
      const fill = item.isActive
        ? model.accentColor
        : wordDark
          ? '#09090B'
          : '#FFFFFF'
      if (wordHasBg && hasOpaqueBg) {
        ctx.fillStyle = fill
        ctx.fillText(item.display, 0, 0)
      } else {
        paintEditorialGlyphs(
          ctx,
          item.display,
          0,
          0,
          0,
          fill,
          preset.palette.strokeOuter,
          model.px,
          'center',
          true,
        )
      }
      ctx.restore()
    }
  }

  ctx.restore()
}
