import {
  clamp,
  DEFAULT_CAPTION_BG,
  type CaptionBackground,
} from '../shared/model'

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/**
 * Resolves user caption background settings.
 * Always defaults to `enabled: false` (zero caption background unless opted in by user).
 */
export function resolveCaptionBg(bg?: Partial<CaptionBackground>): CaptionBackground {
  if (!bg) return { ...DEFAULT_CAPTION_BG }
  return {
    enabled: Boolean(bg.enabled),
    mode: bg.mode === 'line' || bg.mode === 'word' ? bg.mode : 'phrase',
    style:
      bg.style === 'glass' || bg.style === 'outline' || bg.style === 'brutalist'
        ? bg.style
        : 'solid',
    color: typeof bg.color === 'string' && bg.color.trim() ? bg.color.trim() : DEFAULT_CAPTION_BG.color,
    opacity: clamp(typeof bg.opacity === 'number' && Number.isFinite(bg.opacity) ? bg.opacity : DEFAULT_CAPTION_BG.opacity, 0, 1),
    paddingX: clamp(typeof bg.paddingX === 'number' && Number.isFinite(bg.paddingX) ? bg.paddingX : DEFAULT_CAPTION_BG.paddingX, 0, 1.8),
    paddingY: clamp(typeof bg.paddingY === 'number' && Number.isFinite(bg.paddingY) ? bg.paddingY : DEFAULT_CAPTION_BG.paddingY, 0, 1.4),
    radius: clamp(typeof bg.radius === 'number' && Number.isFinite(bg.radius) ? bg.radius : DEFAULT_CAPTION_BG.radius, 0, 1.4),
    borderWidth: clamp(typeof bg.borderWidth === 'number' && Number.isFinite(bg.borderWidth) ? bg.borderWidth : DEFAULT_CAPTION_BG.borderWidth, 0, 8),
    borderColor:
      typeof bg.borderColor === 'string' && bg.borderColor.trim()
        ? bg.borderColor.trim()
        : DEFAULT_CAPTION_BG.borderColor,
  }
}

export function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '')
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16)
    const g = parseInt(clean[1] + clean[1], 16)
    const b = parseInt(clean[2] + clean[2], 16)
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null
    return { r, g, b }
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16)
    const g = parseInt(clean.slice(2, 4), 16)
    const b = parseInt(clean.slice(4, 6), 16)
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null
    return { r, g, b }
  }
  return null
}

export function hexToRgba(hex: string, alpha: number): string {
  const a = clamp(alpha, 0, 1)
  const rgb = parseHexRgb(hex)
  if (!rgb) return `rgba(9, 9, 11, ${a.toFixed(3)})`
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${a.toFixed(3)})`
}

export function isLightBgColor(hex: string): boolean {
  const rgb = parseHexRgb(hex)
  if (!rgb) return false
  return (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000 > 152
}

/**
 * Returns true when an active user background is bright and opaque enough
 * that text sitting on top of it needs dark ink for legible contrast.
 */
export function needsDarkInkOnCaptionBg(bg: CaptionBackground): boolean {
  if (!bg.enabled) return false
  if (bg.style === 'outline') return false
  if (bg.opacity < 0.42) return false
  return isLightBgColor(bg.color)
}

export function computeCaptionBgPadding(fontSize: number, bg: CaptionBackground) {
  return {
    padX: fontSize * bg.paddingX,
    padY: fontSize * bg.paddingY,
  }
}

/**
 * Paints a user-customized caption background box at `(x, y, width, height)` where
 * `(x, y, width, height)` already includes padding.
 */
export function paintCaptionBgBox(
  ctx: Context,
  x: number,
  y: number,
  width: number,
  height: number,
  fontSize: number,
  bg: CaptionBackground,
) {
  if (!bg.enabled || width <= 0 || height <= 0) return

  const maxR = Math.min(width * 0.5, height * 0.5)
  const rawR = fontSize * bg.radius
  const r =
    bg.style === 'brutalist'
      ? Math.min(maxR, rawR, Math.max(2, fontSize * 0.12))
      : Math.min(maxR, rawR)

  const scaleUnit = Math.max(0.5, fontSize / 42)
  const strokePx = bg.borderWidth > 0 ? Math.max(1, bg.borderWidth * scaleUnit) : 0

  ctx.save()
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 0

  if (bg.style === 'solid') {
    if (bg.opacity > 0.005) {
      ctx.fillStyle = hexToRgba(bg.color, bg.opacity)
      ctx.beginPath()
      ctx.roundRect(x, y, width, height, r)
      ctx.fill()
    }
    if (strokePx > 0) {
      ctx.strokeStyle = bg.borderColor
      ctx.lineWidth = strokePx
      ctx.beginPath()
      ctx.roundRect(x, y, width, height, r)
      ctx.stroke()
    }
  } else if (bg.style === 'glass') {
    const fillAlpha = clamp(bg.opacity * 0.85, 0, 1)
    if (fillAlpha > 0.005) {
      ctx.save()
      ctx.shadowColor = 'rgba(0, 0, 0, 0.34)'
      ctx.shadowOffsetY = Math.max(4, fontSize * 0.12)
      ctx.shadowBlur = Math.max(12, fontSize * 0.34)
      ctx.fillStyle = hexToRgba(bg.color, fillAlpha)
      ctx.beginPath()
      ctx.roundRect(x, y, width, height, r)
      ctx.fill()
      ctx.restore()

      // Subtle frosted upper specular sheen
      ctx.save()
      ctx.beginPath()
      ctx.roundRect(x, y, width, height, r)
      ctx.clip()
      const sheen = ctx.createLinearGradient(0, y, 0, y + height * 0.48)
      sheen.addColorStop(0, 'rgba(255, 255, 255, 0.16)')
      sheen.addColorStop(0.6, 'rgba(255, 255, 255, 0.03)')
      sheen.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = sheen
      ctx.fillRect(x, y, width, height * 0.48)
      ctx.restore()
    }

    // Frosted rim + optional user border
    ctx.strokeStyle = strokePx > 0 ? bg.borderColor : 'rgba(255, 255, 255, 0.22)'
    ctx.lineWidth = strokePx > 0 ? strokePx : Math.max(1, 1.15 * scaleUnit)
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, r)
    ctx.stroke()
  } else if (bg.style === 'outline') {
    const tintAlpha = clamp(bg.opacity * 0.18, 0, 0.45)
    if (tintAlpha > 0.005) {
      ctx.fillStyle = hexToRgba(bg.color, tintAlpha)
      ctx.beginPath()
      ctx.roundRect(x, y, width, height, r)
      ctx.fill()
    }
    const outlineStroke = strokePx > 0 ? strokePx : Math.max(1.8, 2.2 * scaleUnit)
    ctx.strokeStyle = bg.borderWidth > 0 ? bg.borderColor : hexToRgba(bg.color, Math.max(0.55, bg.opacity))
    ctx.lineWidth = outlineStroke
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, r)
    ctx.stroke()
  } else if (bg.style === 'brutalist') {
    const offset = Math.max(3, fontSize * 0.1)
    const lightFill = isLightBgColor(bg.color)
    // Hard-offset structural shadow block
    ctx.fillStyle =
      bg.borderWidth > 0
        ? bg.borderColor
        : lightFill
          ? '#09090B'
          : 'rgba(255, 255, 255, 0.92)'
    ctx.beginPath()
    ctx.roundRect(x + offset, y + offset, width, height, r)
    ctx.fill()

    // Crisp foreground card
    ctx.fillStyle = hexToRgba(bg.color, Math.max(0.1, bg.opacity))
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, r)
    ctx.fill()

    ctx.strokeStyle =
      bg.borderWidth > 0
        ? bg.borderColor
        : lightFill
          ? '#09090B'
          : 'rgba(255, 255, 255, 0.28)'
    ctx.lineWidth = strokePx > 0 ? strokePx : Math.max(1.6, 2 * scaleUnit)
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, r)
    ctx.stroke()
  }

  ctx.restore()
}

/**
 * Convenience helper: centers a user-customized background box around `(cx, cy)`
 * given content dimensions `(contentW, contentH)`, applying `bg.paddingX` and `bg.paddingY`.
 */
export function paintCaptionBgCentered(
  ctx: Context,
  cx: number,
  cy: number,
  contentW: number,
  contentH: number,
  fontSize: number,
  bg: CaptionBackground,
) {
  if (!bg.enabled) return
  const { padX, padY } = computeCaptionBgPadding(fontSize, bg)
  const boxW = contentW + padX * 2
  const boxH = contentH + padY * 2
  paintCaptionBgBox(ctx, cx - boxW * 0.5, cy - boxH * 0.5, boxW, boxH, fontSize, bg)
}

/**
 * Convenience helper: paints a padded background box around a content rect `(x, y, w, h)`.
 */
export function paintCaptionBgPadded(
  ctx: Context,
  x: number,
  y: number,
  contentW: number,
  contentH: number,
  fontSize: number,
  bg: CaptionBackground,
) {
  if (!bg.enabled) return
  const { padX, padY } = computeCaptionBgPadding(fontSize, bg)
  paintCaptionBgBox(
    ctx,
    x - padX,
    y - padY,
    contentW + padX * 2,
    contentH + padY * 2,
    fontSize,
    bg,
  )
}
