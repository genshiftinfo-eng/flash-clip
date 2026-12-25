import type { AspectSafeZone, SocialCanvas2D, SocialPlatform } from './types'

export interface SpringConfig {
  stiffness?: number
  damping?: number
  mass?: number
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

export function remap(t: number, inMin: number, inMax: number): number {
  if (inMax <= inMin) return t >= inMax ? 1 : 0
  return clamp01((t - inMin) / (inMax - inMin))
}

export function easeOutCubic(t: number): number {
  const u = clamp01(t)
  const inv = 1 - u
  return 1 - inv * inv * inv
}

export function easeInOutQuint(t: number): number {
  const u = clamp01(t)
  return u < 0.5 ? 16 * u * u * u * u * u : 1 - Math.pow(-2 * u + 2, 5) / 2
}

export function easeOutBack(t: number, overshoot = 1.70158): number {
  const u = clamp01(t)
  const c3 = overshoot + 1
  return 1 + c3 * Math.pow(u - 1, 3) + overshoot * Math.pow(u - 1, 2)
}

/**
 * Pure analytical damped harmonic oscillator: bit-identical for any repeated t.
 * Returns 0 at t <= 0 and converges smoothly to 1.0 as t grows.
 */
export function spring(t: number, config: SpringConfig = {}): number {
  if (t <= 0) return 0
  const stiffness = Math.max(1, config.stiffness ?? 260)
  const damping = Math.max(1, config.damping ?? 20)
  const mass = Math.max(0.05, config.mass ?? 1)

  const w0 = Math.sqrt(stiffness / mass)
  const zeta = damping / (2 * Math.sqrt(stiffness * mass))

  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta)
    const env = Math.exp(-zeta * w0 * t)
    const val = 1 - env * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t))
    return Math.abs(1 - val) < 1e-4 && env < 1e-3 ? 1 : val
  }
  if (Math.abs(zeta - 1) < 1e-4) {
    const env = Math.exp(-w0 * t)
    return 1 - env * (1 + w0 * t)
  }
  const s = Math.sqrt(zeta * zeta - 1)
  const r1 = -w0 * (zeta - s)
  const r2 = -w0 * (zeta + s)
  const c2 = r1 / (r1 - r2)
  const c1 = 1 - c2
  return 1 - (c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t))
}

/** Smooth entrance & exit envelope so overlays glide in and exit cleanly inside clip duration */
export function clipEnvelope(t: number, duration: number, inDur = 0.45, outDur = 0.28): {
  enter: number
  exit: number
  alpha: number
  scale: number
  offsetY: number
} {
  const enter = spring(t, { stiffness: 280, damping: 22, mass: 1 })
  const exitStart = Math.max(inDur, duration - outDur)
  const exitU = t > exitStart ? easeOutCubic(remap(t, exitStart, duration)) : 0
  const alpha = clamp01(remap(t, 0, Math.min(0.14, inDur)) * (1 - exitU))
  const scale = (0.86 + 0.14 * enter) * (1 - 0.08 * exitU)
  const offsetY = (1 - enter) * 18 + exitU * 10
  return { enter, exit: exitU, alpha, scale, offsetY }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let r = Math.imul(a ^ (a >>> 15), 1 | a)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

export interface ConfettiParticleState {
  x: number
  y: number
  size: number
  rotation: number
  alpha: number
  color: string
  shape: 'rect' | 'circle'
}

export function evaluateConfettiParticles(
  originX: number,
  originY: number,
  t: number,
  triggerTime: number,
  colors: readonly string[],
  seed: number,
  count = 28,
): ConfettiParticleState[] {
  const dt = t - triggerTime
  if (dt < 0 || dt > 1.85) return []
  const palette = colors.length ? colors : ['#D4FF00', '#00F0FF', '#FF3B1D', '#F4F0EA']
  const rand = mulberry32(seed)
  const out: ConfettiParticleState[] = []

  for (let i = 0; i < count; i++) {
    const angle = -Math.PI + rand() * Math.PI * 2
    const speed = 95 + rand() * 220
    const vx = Math.cos(angle) * speed
    const vy = Math.sin(angle) * speed - (80 + rand() * 110)
    const drag = 0.88 + rand() * 0.08
    const gravity = 340 + rand() * 140
    const dampedT = (1 - Math.pow(drag, dt * 60)) / Math.max(0.001, (1 - drag) * 60)
    const x = originX + vx * dampedT
    const y = originY + vy * dampedT + 0.5 * gravity * dt * dt
    const size = 4 + rand() * 6
    const rotSpeed = (rand() - 0.5) * 14
    const rotation = rand() * Math.PI * 2 + rotSpeed * dt
    const life = 1.05 + rand() * 0.65
    const alpha = clamp01(1 - Math.max(0, (dt - life * 0.55) / (life * 0.45)))
    const color = palette[i % palette.length]
    const shape: 'rect' | 'circle' = i % 3 === 0 ? 'circle' : 'rect'
    if (alpha > 0.01) {
      out.push({ x, y, size, rotation, alpha, color, shape })
    }
  }
  return out
}

export function renderConfettiBurst(
  ctx: SocialCanvas2D,
  originX: number,
  originY: number,
  t: number,
  triggerTime: number,
  colors: readonly string[],
  seed: number,
  count = 28,
): ConfettiParticleState[] {
  const particles = evaluateConfettiParticles(originX, originY, t, triggerTime, colors, seed, count)
  if (!particles.length) return particles
  ctx.save()
  for (const p of particles) {
    ctx.save()
    ctx.globalAlpha *= p.alpha
    ctx.translate(p.x, p.y)
    ctx.rotate(p.rotation)
    ctx.fillStyle = p.color
    if (p.shape === 'circle') {
      ctx.beginPath()
      ctx.arc(0, 0, p.size * 0.48, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.fillRect(-p.size * 0.55, -p.size * 0.3, p.size * 1.1, p.size * 0.6)
    }
    ctx.restore()
  }
  ctx.restore()
  return particles
}

export function drawRoundedRect(
  ctx: SocialCanvas2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5))
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
}

export function truncateText(ctx: SocialCanvas2D, text: string, maxWidth: number): string {
  if (!text) return ''
  if (ctx.measureText(text).width <= maxWidth) return text
  const ell = '…'
  const ellW = ctx.measureText(ell).width
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (ctx.measureText(text.slice(0, mid)).width + ellW <= maxWidth) {
      lo = mid
    } else {
      hi = mid - 1
    }
  }
  return lo > 0 ? text.slice(0, lo).trimEnd() + ell : ell
}

export function wrapLines(ctx: SocialCanvas2D, text: string, maxWidth: number, maxLines = 4): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const lines: string[] = []
  let cur = words[0]
  for (let i = 1; i < words.length; i++) {
    const next = cur + ' ' + words[i]
    if (ctx.measureText(next).width <= maxWidth) {
      cur = next
    } else {
      lines.push(cur)
      cur = words[i]
      if (lines.length >= maxLines - 1) {
        const rest = [cur, ...words.slice(i + 1)].join(' ')
        lines.push(truncateText(ctx, rest, maxWidth))
        return lines
      }
    }
  }
  lines.push(truncateText(ctx, cur, maxWidth))
  return lines
}

export function formatCount(n: number): string {
  const rounded = Math.max(0, Math.round(n))
  return rounded.toLocaleString('en-US')
}

export function drawCircularAvatar(
  ctx: SocialCanvas2D,
  bitmap: ImageBitmap | null,
  cx: number,
  cy: number,
  radius: number,
  fallbackText: string,
  accentColor: string,
  ringColor?: string,
  ringWidth = 2,
) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.closePath()
  ctx.clip()

  if (bitmap && bitmap.width > 0 && bitmap.height > 0) {
    const s = Math.max((radius * 2) / bitmap.width, (radius * 2) / bitmap.height)
    const dw = bitmap.width * s
    const dh = bitmap.height * s
    ctx.drawImage(bitmap, cx - dw * 0.5, cy - dh * 0.5, dw, dh)
  } else {
    const grad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius)
    grad.addColorStop(0, '#272A33')
    grad.addColorStop(1, '#14161C')
    ctx.fillStyle = grad
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)

    const clean = fallbackText.replace(/^@/, '').trim()
    const parts = clean.split(/[\s._-]+/).filter(Boolean)
    const initials =
      parts.length >= 2
        ? (parts[0][0] + parts[1][0]).toUpperCase()
        : (clean.slice(0, 2) || 'QL').toUpperCase()

    ctx.fillStyle = accentColor || '#F4F0EA'
    ctx.font = `700 ${Math.round(radius * 0.78)}px "Plus Jakarta Sans", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(initials, cx, cy + 1)
  }
  ctx.restore()

  if (ringColor) {
    ctx.save()
    ctx.strokeStyle = ringColor
    ctx.lineWidth = ringWidth
    ctx.beginPath()
    ctx.arc(cx, cy, radius + ringWidth * 0.5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
}

export function drawVerifiedBadge(
  ctx: SocialCanvas2D,
  cx: number,
  cy: number,
  size: number,
  color = '#3897F0',
) {
  const r = size * 0.5
  ctx.save()
  ctx.translate(cx, cy)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = '#FFFFFF'
  ctx.lineWidth = Math.max(1.5, size * 0.14)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(-r * 0.42, r * 0.02)
  ctx.lineTo(-r * 0.1, r * 0.34)
  ctx.lineTo(r * 0.44, -r * 0.28)
  ctx.stroke()
  ctx.restore()
}

export function drawBellIcon(
  ctx: SocialCanvas2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  ringAngleRad = 0,
  filled = false,
) {
  const s = size * 0.5
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(ringAngleRad)
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = Math.max(1.6, size * 0.1)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  ctx.beginPath()
  ctx.moveTo(-s * 0.68, s * 0.42)
  ctx.lineTo(s * 0.68, s * 0.42)
  ctx.quadraticCurveTo(s * 0.52, s * 0.24, s * 0.52, -s * 0.12)
  ctx.arc(0, -s * 0.12, s * 0.52, 0, Math.PI, true)
  ctx.quadraticCurveTo(-s * 0.52, s * 0.24, -s * 0.68, s * 0.42)
  ctx.closePath()
  if (filled) ctx.fill()
  else ctx.stroke()

  ctx.beginPath()
  ctx.arc(0, s * 0.62, s * 0.18, 0, Math.PI)
  ctx.stroke()
  ctx.restore()
}

export function drawThumbsUpIcon(
  ctx: SocialCanvas2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
  filled = false,
) {
  const s = size / 24
  ctx.save()
  ctx.translate(cx - 12 * s, cy - 12 * s)
  ctx.scale(s, s)
  const p = new Path2D(
    'M7 10v11H3V10h4zm2 11h8.2c.9 0 1.7-.6 1.9-1.5l1.6-6.2c.3-1.2-.6-2.3-1.9-2.3H14l.8-4.2.1-.5c0-.6-.3-1.2-.8-1.5L13 4 7.7 9.3c-.4.4-.7 1-.7 1.7v10h2z',
  )
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineWidth = 1.8
  ctx.lineJoin = 'round'
  if (filled) ctx.fill(p)
  else ctx.stroke(p)
  ctx.restore()
}

/** Crisp inline Canvas Path2D vector platform emblems (zero external image fetches) */
export function drawPlatformIcon(
  ctx: SocialCanvas2D,
  platform: SocialPlatform,
  cx: number,
  cy: number,
  size: number,
  overrideColor?: string,
) {
  const r = size * 0.5
  ctx.save()
  ctx.translate(cx, cy)

  if (platform === 'instagram') {
    const grad = ctx.createLinearGradient(-r, r, r, -r)
    grad.addColorStop(0, '#FEDA75')
    grad.addColorStop(0.28, '#FA7E1E')
    grad.addColorStop(0.55, '#D62976')
    grad.addColorStop(0.82, '#962FBF')
    grad.addColorStop(1, '#4F5BD5')
    ctx.fillStyle = overrideColor ?? grad
    drawRoundedRect(ctx, -r, -r, size, size, size * 0.28)
    ctx.fill()

    ctx.strokeStyle = '#FFFFFF'
    ctx.lineWidth = Math.max(1.5, size * 0.085)
    drawRoundedRect(ctx, -r * 0.62, -r * 0.62, size * 0.62, size * 0.62, size * 0.17)
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(0, 0, size * 0.17, 0, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = '#FFFFFF'
    ctx.beginPath()
    ctx.arc(r * 0.38, -r * 0.38, size * 0.055, 0, Math.PI * 2)
    ctx.fill()
  } else if (platform === 'youtube') {
    const rw = size
    const rh = size * 0.72
    ctx.fillStyle = overrideColor ?? '#FF0033'
    drawRoundedRect(ctx, -rw * 0.5, -rh * 0.5, rw, rh, rh * 0.28)
    ctx.fill()

    ctx.fillStyle = '#FFFFFF'
    ctx.beginPath()
    ctx.moveTo(-rw * 0.12, -rh * 0.24)
    ctx.lineTo(rw * 0.22, 0)
    ctx.lineTo(-rw * 0.12, rh * 0.24)
    ctx.closePath()
    ctx.fill()
  } else if (platform === 'tiktok') {
    ctx.fillStyle = '#111115'
    drawRoundedRect(ctx, -r, -r, size, size, size * 0.26)
    ctx.fill()

    const s = size / 28
    const note = new Path2D(
      'M16.5 6.5c.9 1.6 2.4 2.7 4.2 3v3.1c-1.5 0-2.9-.5-4.2-1.3v5.7c0 3.2-2.6 5.7-5.8 5.7s-5.7-2.5-5.7-5.7 2.5-5.7 5.7-5.7c.4 0 .8 0 1.2.1v3.2c-.4-.1-.8-.2-1.2-.2-1.4 0-2.6 1.2-2.6 2.6s1.2 2.6 2.6 2.6 2.7-1.1 2.7-2.8V6.5h3.1z',
    )
    ctx.save()
    ctx.translate(-14 * s, -14 * s)
    ctx.scale(s, s)
    ctx.translate(-1.1, -0.8)
    ctx.fillStyle = '#25F4EE'
    ctx.fill(note)
    ctx.translate(2.2, 1.6)
    ctx.fillStyle = '#FE2C55'
    ctx.fill(note)
    ctx.translate(-1.1, -0.8)
    ctx.fillStyle = overrideColor ?? '#FFFFFF'
    ctx.fill(note)
    ctx.restore()
  } else if (platform === 'twitch') {
    const s = size / 24
    ctx.save()
    ctx.translate(-12 * s, -12 * s)
    ctx.scale(s, s)
    ctx.fillStyle = overrideColor ?? '#9146FF'
    const outer = new Path2D('M4 2L2 6v14h5v3l3-3h4l6-6V2H4zm14 11l-3 3h-5l-3 3v-3H5V4h13v9z')
    ctx.fill(outer)
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(10, 7, 2, 5)
    ctx.fillRect(14, 7, 2, 5)
    ctx.restore()
  } else if (platform === 'kick') {
    ctx.fillStyle = '#0F1114'
    drawRoundedRect(ctx, -r, -r, size, size, size * 0.22)
    ctx.fill()
    const s = size / 24
    ctx.save()
    ctx.translate(-12 * s, -12 * s)
    ctx.scale(s, s)
    ctx.fillStyle = overrideColor ?? '#53FC18'
    const k = new Path2D('M5 4h5v5h2V7h2V4h5v6h-2v2h-2v2h2v2h2v4h-5v-3h-2v-2h-2v5H5V4z')
    ctx.fill(k)
    ctx.restore()
  } else if (platform === 'x') {
    ctx.fillStyle = '#0B0C0E'
    drawRoundedRect(ctx, -r, -r, size, size, size * 0.26)
    ctx.fill()
    const s = size / 24
    ctx.save()
    ctx.translate(-12 * s, -12 * s)
    ctx.scale(s, s)
    ctx.fillStyle = overrideColor ?? '#FFFFFF'
    const xPath = new Path2D(
      'M17.5 4h2.8l-6.1 7 7.2 9h-5.6l-4.4-5.7L6.4 20H3.6l6.5-7.4L3.2 4h5.7l4 5.2L17.5 4zm-1 14.3h1.5L8.2 5.6H6.6l9.9 12.7z',
    )
    ctx.fill(xPath)
    ctx.restore()
  } else if (platform === 'reddit') {
    ctx.fillStyle = overrideColor ?? '#FF4500'
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#FFFFFF'
    ctx.beginPath()
    ctx.ellipse(0, r * 0.14, r * 0.56, r * 0.42, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#FF4500'
    ctx.beginPath()
    ctx.arc(-r * 0.22, r * 0.1, r * 0.1, 0, Math.PI * 2)
    ctx.arc(r * 0.22, r * 0.1, r * 0.1, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.fillStyle = overrideColor ?? '#3897F0'
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#FFFFFF'
    ctx.lineWidth = Math.max(1.6, size * 0.1)
    ctx.beginPath()
    ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2)
    ctx.stroke()
  }

  ctx.restore()
}

/**
 * Deterministic vector pointer cursor that glides from (fromX, fromY) to (toX, toY),
 * depresses at clickTime (scale 0.86), emits an expanding ripple ring, and fades out cleanly.
 */
export function renderCursorClick(
  ctx: SocialCanvas2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  t: number,
  clickTime: number,
) {
  const approachStart = Math.max(0.08, clickTime - 0.52)
  const exitEnd = clickTime + 0.58
  if (t < approachStart || t > exitEnd) return

  const moveU = easeInOutQuint(remap(t, approachStart, clickTime - 0.04))
  const curX = fromX + (toX - fromX) * moveU
  const curY = fromY + (toY - fromY) * moveU

  const fadeIn = remap(t, approachStart, approachStart + 0.14)
  const fadeOut = 1 - remap(t, clickTime + 0.3, exitEnd)
  const alpha = clamp01(fadeIn * fadeOut)

  const pressU = remap(t, clickTime - 0.04, clickTime + 0.04)
  const releaseU = remap(t, clickTime + 0.04, clickTime + 0.18)
  const pressScale = 1 - 0.14 * pressU * (1 - releaseU)

  ctx.save()

  // Expanding ripple ring on click
  if (t >= clickTime) {
    const rippleU = easeOutCubic(remap(t, clickTime, clickTime + 0.38))
    const rippleAlpha = (1 - rippleU) * 0.65
    if (rippleAlpha > 0.01) {
      ctx.save()
      ctx.globalAlpha *= rippleAlpha
      ctx.strokeStyle = '#FFFFFF'
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.arc(toX, toY, 5 + rippleU * 26, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
  }

  // Crisp vector pointer cursor
  ctx.globalAlpha *= alpha
  ctx.translate(curX, curY)
  ctx.scale(pressScale, pressScale)
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
  ctx.shadowBlur = 8
  ctx.shadowOffsetY = 3

  const pointer = new Path2D('M0 0 L0 21 L5.4 16.4 L9.2 24 L12.4 22.4 L8.7 14.9 L15.5 14.9 Z')
  ctx.fillStyle = '#FFFFFF'
  ctx.strokeStyle = '#0A0B0E'
  ctx.lineWidth = 1.8
  ctx.lineJoin = 'round'
  ctx.stroke(pointer)
  ctx.fill(pointer)

  ctx.restore()
}

export interface SafeZoneBounds {
  top: number
  bottom: number
  left: number
  right: number
  rightRailTop: number
  label: string
}

export function getSafeZoneBounds(zone: AspectSafeZone): SafeZoneBounds {
  if (zone === 'tiktok') {
    return { top: 0.11, bottom: 0.22, left: 0.05, right: 0.15, rightRailTop: 0.48, label: 'TikTok Safe Zone' }
  }
  if (zone === 'reels') {
    return { top: 0.1, bottom: 0.2, left: 0.05, right: 0.14, rightRailTop: 0.52, label: 'Reels Safe Zone' }
  }
  if (zone === 'shorts') {
    return { top: 0.09, bottom: 0.21, left: 0.05, right: 0.14, rightRailTop: 0.5, label: 'Shorts Safe Zone' }
  }
  return { top: 0.04, bottom: 0.04, left: 0.04, right: 0.04, rightRailTop: 1, label: 'Off' }
}
