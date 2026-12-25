import {
  clamp01,
  clipEnvelope,
  drawBellIcon,
  drawCircularAvatar,
  drawPlatformIcon,
  drawRoundedRect,
  drawThumbsUpIcon,
  drawVerifiedBadge,
  easeInOutQuint,
  easeOutCubic,
  formatCount,
  remap,
  renderConfettiBurst,
  renderCursorClick,
  spring,
  truncateText,
  wrapLines,
} from './motion'
import type { CommentItem, FieldSchema, SocialCanvas2D, SocialOverlayProps, SocialTemplate } from './types'

const COMMENT_SINGLE_SCHEMA: FieldSchema[] = [
  { key: 'comments', label: 'Comments', type: 'comments-list', group: 'content' },
  { key: 'typingSpeed', label: 'Typing Speed', type: 'slider', group: 'motion', min: 15, max: 90, step: 5 },
  {
    key: 'theme',
    label: 'Theme',
    type: 'select',
    group: 'style',
    options: [
      { label: 'Dark', value: 'dark' },
      { label: 'Light', value: 'light' },
    ],
  },
  { key: 'accentColor', label: 'Accent Color', type: 'color', group: 'style' },
  { key: 'fontFamily', label: 'Font', type: 'font', group: 'style' },
  { key: 'borderRadius', label: 'Corner Radius', type: 'slider', group: 'style', min: 8, max: 28, step: 1 },
  { key: 'scaleShadow', label: 'Drop Shadow', type: 'toggle', group: 'style' },
  { key: 'showCursorClick', label: 'Cursor Like Click', type: 'toggle', group: 'motion' },
  { key: 'clickAtRatio', label: 'Click Timing', type: 'slider', group: 'motion', min: 0.4, max: 0.8, step: 0.05 },
]

const MATCH_CUT_SCHEMA: FieldSchema[] = [
  { key: 'comments', label: 'Comment Feed', type: 'comments-list', group: 'content' },
  { key: 'highlightPhrase', label: 'Highlight Phrase', type: 'text', group: 'content' },
  { key: 'highlightColor', label: 'Marker Color', type: 'color', group: 'style' },
  {
    key: 'theme',
    label: 'Theme',
    type: 'select',
    group: 'style',
    options: [
      { label: 'Dark', value: 'dark' },
      { label: 'Light', value: 'light' },
    ],
  },
  { key: 'fontFamily', label: 'Font', type: 'font', group: 'style' },
  { key: 'borderRadius', label: 'Corner Radius', type: 'slider', group: 'style', min: 8, max: 26, step: 1 },
  { key: 'clickAtRatio', label: 'Sweep Timing', type: 'slider', group: 'motion', min: 0.2, max: 0.7, step: 0.05 },
]

const LEAVE_COMMENT_SCHEMA: FieldSchema[] = [
  { key: 'headline', label: 'Prompt Text', type: 'text', group: 'content' },
  {
    key: 'theme',
    label: 'Theme',
    type: 'select',
    group: 'style',
    options: [
      { label: 'Dark', value: 'dark' },
      { label: 'Light', value: 'light' },
    ],
  },
  { key: 'accentColor', label: 'Icon Color', type: 'color', group: 'style' },
  { key: 'fontFamily', label: 'Font', type: 'font', group: 'style' },
  { key: 'borderRadius', label: 'Corner Radius', type: 'slider', group: 'style', min: 10, max: 40, step: 1 },
  { key: 'showCursorClick', label: 'Cursor Tap', type: 'toggle', group: 'motion' },
  { key: 'clickAtRatio', label: 'Tap Timing', type: 'slider', group: 'motion', min: 0.35, max: 0.7, step: 0.05 },
]

const X_POST_SCHEMA: FieldSchema[] = [
  { key: 'avatarBlobUrl', label: 'Avatar', type: 'avatar', group: 'content' },
  { key: 'displayName', label: 'Display Name', type: 'text', group: 'content' },
  { key: 'handle', label: 'Handle', type: 'text', group: 'content' },
  { key: 'verified', label: 'Verified Badge', type: 'toggle', group: 'content' },
  { key: 'bioText', label: 'Post Copy', type: 'textarea', group: 'content' },
  { key: 'subtext', label: 'Timestamp & Stats', type: 'text', group: 'content' },
  {
    key: 'theme',
    label: 'Theme',
    type: 'select',
    group: 'style',
    options: [
      { label: 'Dark', value: 'dark' },
      { label: 'Light', value: 'light' },
    ],
  },
  { key: 'fontFamily', label: 'Font', type: 'font', group: 'style' },
  { key: 'borderRadius', label: 'Corner Radius', type: 'slider', group: 'style', min: 8, max: 28, step: 1 },
  { key: 'scaleShadow', label: 'Drop Shadow', type: 'toggle', group: 'style' },
]

const MILESTONE_SCHEMA: FieldSchema[] = [
  { key: 'startCount', label: 'Start Count', type: 'number', group: 'content' },
  { key: 'endCount', label: 'End Count', type: 'number', group: 'content' },
  { key: 'counterLabel', label: 'Label', type: 'text', group: 'content' },
  {
    key: 'theme',
    label: 'Theme',
    type: 'select',
    group: 'style',
    options: [
      { label: 'Dark', value: 'dark' },
      { label: 'Light', value: 'light' },
    ],
  },
  { key: 'accentColor', label: 'Accent Color', type: 'color', group: 'style' },
  { key: 'confettiColors', label: 'Confetti Colors', type: 'color-array', group: 'style' },
  { key: 'fontFamily', label: 'Font', type: 'font', group: 'style' },
  { key: 'borderRadius', label: 'Corner Radius', type: 'slider', group: 'style', min: 10, max: 32, step: 1 },
  { key: 'clickAtRatio', label: 'Burst Timing', type: 'slider', group: 'motion', min: 0.45, max: 0.8, step: 0.05 },
]

const LIKE_COUNTER_SCHEMA: FieldSchema[] = [
  { key: 'startCount', label: 'Start Likes', type: 'number', group: 'content' },
  { key: 'endCount', label: 'Target Likes', type: 'number', group: 'content' },
  {
    key: 'theme',
    label: 'Theme',
    type: 'select',
    group: 'style',
    options: [
      { label: 'Dark', value: 'dark' },
      { label: 'Light', value: 'light' },
    ],
  },
  { key: 'accentColor', label: 'Like Color', type: 'color', group: 'style' },
  { key: 'fontFamily', label: 'Font', type: 'font', group: 'style' },
  { key: 'borderRadius', label: 'Corner Radius', type: 'slider', group: 'style', min: 12, max: 40, step: 1 },
  { key: 'showCursorClick', label: 'Cursor Click', type: 'toggle', group: 'motion' },
  { key: 'clickAtRatio', label: 'Click Timing', type: 'slider', group: 'motion', min: 0.35, max: 0.7, step: 0.05 },
]

const INTERACTION_BAR_SCHEMA: FieldSchema[] = [
  { key: 'buttonIdleText', label: 'Subscribe Label', type: 'text', group: 'content' },
  { key: 'buttonActiveText', label: 'Subscribed Label', type: 'text', group: 'content' },
  { key: 'subtext', label: 'Like Count', type: 'text', group: 'content' },
  {
    key: 'theme',
    label: 'Theme',
    type: 'select',
    group: 'style',
    options: [
      { label: 'Dark', value: 'dark' },
      { label: 'Light', value: 'light' },
    ],
  },
  { key: 'accentColor', label: 'Accent Color', type: 'color', group: 'style' },
  { key: 'fontFamily', label: 'Font', type: 'font', group: 'style' },
  { key: 'borderRadius', label: 'Corner Radius', type: 'slider', group: 'style', min: 12, max: 40, step: 1 },
  { key: 'showCursorClick', label: 'Cursor Sequence', type: 'toggle', group: 'motion' },
]

const HIGHLIGHT_QUOTE_SCHEMA: FieldSchema[] = [
  { key: 'avatarBlobUrl', label: 'Avatar', type: 'avatar', group: 'content' },
  { key: 'handle', label: 'Handle', type: 'text', group: 'content' },
  { key: 'bioText', label: 'Quote Text', type: 'textarea', group: 'content' },
  { key: 'highlightPhrase', label: 'Highlight Phrase', type: 'text', group: 'content' },
  {
    key: 'theme',
    label: 'Theme',
    type: 'select',
    group: 'style',
    options: [
      { label: 'Dark', value: 'dark' },
      { label: 'Light', value: 'light' },
    ],
  },
  { key: 'highlightColor', label: 'Highlight Sweep', type: 'color', group: 'style' },
  { key: 'fontFamily', label: 'Font', type: 'font', group: 'style' },
  { key: 'borderRadius', label: 'Corner Radius', type: 'slider', group: 'style', min: 8, max: 28, step: 1 },
  { key: 'clickAtRatio', label: 'Sweep Start', type: 'slider', group: 'motion', min: 0.15, max: 0.65, step: 0.05 },
]

function palette(props: SocialOverlayProps) {
  const dark = props.theme === 'dark'
  return {
    bg: dark ? '#121318' : '#FFFFFF',
    bgAlt: dark ? '#1A1C23' : '#F4F6F9',
    border: dark ? 'rgba(255,255,255,0.13)' : 'rgba(15,17,22,0.11)',
    ink: dark ? '#F4F6FA' : '#111318',
    muted: dark ? '#909AA8' : '#616B78',
    chipBg: dark ? '#252832' : '#ECEFF4',
  }
}

function drawHighlightedLine(
  ctx: SocialCanvas2D,
  line: string,
  x: number,
  y: number,
  phrase: string,
  sweepU: number,
  markerColor: string,
  inkColor: string,
  fontHeight: number,
) {
  const target = phrase.trim()
  const idx = target ? line.toLowerCase().indexOf(target.toLowerCase()) : -1
  if (idx >= 0 && sweepU > 0.01) {
    const before = line.slice(0, idx)
    const match = line.slice(idx, idx + target.length)
    const beforeW = ctx.measureText(before).width
    const matchW = ctx.measureText(match).width
    ctx.save()
    ctx.fillStyle = markerColor
    drawRoundedRect(ctx, x + beforeW - 4, y - fontHeight * 0.62, matchW * sweepU + 8, fontHeight * 1.24, 5)
    ctx.fill()
    ctx.restore()

    // Draw line with dark high-contrast text over highlighted segment
    ctx.fillStyle = inkColor
    ctx.fillText(before, x, y)
    ctx.fillStyle = '#0D0E12'
    ctx.fillText(match, x + beforeW, y)
    ctx.fillStyle = inkColor
    ctx.fillText(line.slice(idx + target.length), x + beforeW + matchW, y)
    return
  }
  ctx.fillStyle = inkColor
  ctx.fillText(line, x, y)
}

function fallbackComment(props: SocialOverlayProps): CommentItem {
  return (
    props.comments[0] ?? {
      id: 'c-fallback',
      avatarBlobUrl: props.avatarBlobUrl,
      avatarBitmap: props.avatarBitmap,
      handle: props.handle || '@viewer',
      timeAgo: '2h ago',
      text: 'This edit pacing is insane. What software did you use for the captions?',
      likes: '1.4K',
    }
  )
}

export const RICH_TEMPLATES: SocialTemplate[] = [
  // Family 3: Comments, Replies & Social Proof (5 Templates)
  {
    id: 'yt-comment-popup',
    name: 'YT Comment Popup',
    platform: 'youtube',
    category: 'comment',
    defaultDuration: 4.5,
    baseWidth: 490,
    baseHeight: 158,
    defaultPosition: { x: 0.5, y: 0.72 },
    schema: COMMENT_SINGLE_SCHEMA,
    defaults: {
      typingSpeed: 42,
      accentColor: '#3EA6FF',
      theme: 'dark',
      borderRadius: 16,
      showCursorClick: true,
      clickAtRatio: 0.68,
    },
    render: (ctx, props, t, duration) => {
      const w = 490
      const h = 158
      const env = clipEnvelope(t, duration)
      const pal = palette(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const item = fallbackComment(props)
      const clickTime = duration * Math.min(0.84, Math.max(0.4, props.clickAtRatio))
      const liked = t >= clickTime
      const r = Math.min(props.borderRadius, 24)

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.45)'
        ctx.shadowBlur = 24
        ctx.shadowOffsetY = 10
        ctx.fillStyle = pal.bg
        drawRoundedRect(ctx, 10, 10, w - 20, h - 20, r)
        ctx.fill()
        ctx.restore()
      }

      ctx.fillStyle = pal.bg
      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1.5
      drawRoundedRect(ctx, 10, 10, w - 20, h - 20, r)
      ctx.fill()
      ctx.stroke()

      const avScale = spring(Math.max(0, t - 0.05), { stiffness: 320, damping: 18 })
      ctx.save()
      ctx.translate(48, 52)
      ctx.scale(0.6 + 0.4 * avScale, 0.6 + 0.4 * avScale)
      drawCircularAvatar(ctx, item.avatarBitmap ?? props.avatarBitmap, 0, 0, 21, item.handle, props.accentColor)
      ctx.restore()

      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.font = `700 13.5px ${font}`
      ctx.fillStyle = pal.ink
      const handleTxt = truncateText(ctx, item.handle, 240)
      ctx.fillText(handleTxt, 82, 39)
      const hw = ctx.measureText(handleTxt).width
      ctx.font = `500 11.5px ${font}`
      ctx.fillStyle = pal.muted
      ctx.fillText(item.timeAgo || '2h ago', 82 + hw + 10, 39)

      // Deterministic per-character typewriter reveal
      const charsVisible = Math.max(0, Math.floor(Math.max(0, t - 0.14) * Math.max(12, props.typingSpeed)))
      const typed = item.text.slice(0, charsVisible)
      ctx.font = `500 14.5px ${font}`
      ctx.fillStyle = pal.ink
      const lines = wrapLines(ctx, typed, w - 112, 2)
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], 82, 66 + i * 21)
      }

      // Like row
      const likeX = 90
      const likeY = 122
      const likeScale = liked ? 0.85 + 0.15 * spring(t - clickTime, { stiffness: 420, damping: 14 }) : 1
      ctx.save()
      ctx.translate(likeX, likeY)
      ctx.scale(likeScale, likeScale)
      drawThumbsUpIcon(ctx, 0, 0, 17, liked ? props.accentColor || '#3EA6FF' : pal.muted, liked)
      ctx.restore()

      ctx.font = `600 12px ${font}`
      ctx.fillStyle = liked ? props.accentColor || '#3EA6FF' : pal.muted
      ctx.fillText(item.likes || '1.4K', likeX + 16, likeY + 1)

      if (props.showCursorClick) {
        renderCursorClick(ctx, w - 34, h + 14, likeX + 4, likeY + 4, t, clickTime)
      }
      ctx.restore()
    },
  },
  {
    id: 'yt-comment-match-cut',
    name: 'Comment Match Cut',
    platform: 'youtube',
    category: 'comment',
    defaultDuration: 4.4,
    baseWidth: 500,
    baseHeight: 242,
    defaultPosition: { x: 0.5, y: 0.58 },
    schema: MATCH_CUT_SCHEMA,
    defaults: {
      highlightPhrase: 'exact workflow',
      highlightColor: '#D4FF00',
      theme: 'dark',
      borderRadius: 16,
      clickAtRatio: 0.36,
    },
    render: (ctx, props, t, duration) => {
      const w = 500
      const h = 242
      const env = clipEnvelope(t, duration)
      const pal = palette(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const sweepStart = duration * clamp01(props.clickAtRatio)
      const sweepU = easeOutCubic(remap(t, sweepStart, sweepStart + 0.42))
      const list = props.comments.length ? props.comments.slice(0, 3) : [fallbackComment(props)]

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      const rowH = 68
      const gap = 8
      const startY = (h - (list.length * rowH + (list.length - 1) * gap)) * 0.5

      for (let i = 0; i < list.length; i++) {
        const cm = list[i]
        const rowU = spring(Math.max(0, t - i * 0.1), { stiffness: 280, damping: 22 })
        const ry = startY + i * (rowH + gap) + (1 - rowU) * 18
        const hasMatch =
          props.highlightPhrase.trim().length > 0 &&
          cm.text.toLowerCase().includes(props.highlightPhrase.trim().toLowerCase())

        ctx.save()
        ctx.globalAlpha *= hasMatch ? 1 : 0.72 + 0.28 * (1 - sweepU)
        ctx.fillStyle = hasMatch ? pal.bg : pal.bgAlt
        ctx.strokeStyle = hasMatch ? props.highlightColor || '#D4FF00' : pal.border
        ctx.lineWidth = hasMatch ? 1.8 : 1.2
        drawRoundedRect(ctx, 12, ry, w - 24, rowH, Math.min(props.borderRadius, 16))
        ctx.fill()
        ctx.stroke()

        drawCircularAvatar(ctx, cm.avatarBitmap, 44, ry + rowH * 0.5, 17, cm.handle, props.accentColor)
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.font = `700 12px ${font}`
        ctx.fillStyle = pal.muted
        ctx.fillText(truncateText(ctx, `${cm.handle} · ${cm.timeAgo}`, w - 96), 72, ry + 22)

        ctx.font = `600 13.5px ${font}`
        const line = truncateText(ctx, cm.text, w - 96)
        drawHighlightedLine(
          ctx,
          line,
          72,
          ry + 44,
          props.highlightPhrase,
          sweepU,
          props.highlightColor || '#D4FF00',
          pal.ink,
          14,
        )
        ctx.restore()
      }

      ctx.restore()
    },
  },
  {
    id: 'ig-comment-section',
    name: 'IG Comment Thread',
    platform: 'instagram',
    category: 'comment',
    defaultDuration: 4.6,
    baseWidth: 420,
    baseHeight: 274,
    defaultPosition: { x: 0.5, y: 0.6 },
    schema: COMMENT_SINGLE_SCHEMA.filter((f) => f.key !== 'typingSpeed' && f.key !== 'showCursorClick' && f.key !== 'clickAtRatio'),
    defaults: {
      theme: 'dark',
      accentColor: '#E1306C',
      borderRadius: 20,
      scaleShadow: true,
    },
    render: (ctx, props, t, duration) => {
      const w = 420
      const h = 274
      const env = clipEnvelope(t, duration)
      const pal = palette(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const r = Math.min(props.borderRadius, 26)
      const list = props.comments.length ? props.comments : [fallbackComment(props)]

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.45)'
        ctx.shadowBlur = 26
        ctx.shadowOffsetY = 10
        ctx.fillStyle = pal.bg
        drawRoundedRect(ctx, 10, 10, w - 20, h - 20, r)
        ctx.fill()
        ctx.restore()
      }

      ctx.fillStyle = pal.bg
      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1.5
      drawRoundedRect(ctx, 10, 10, w - 20, h - 20, r)
      ctx.fill()
      ctx.stroke()

      // Header bar
      ctx.fillStyle = pal.border
      drawRoundedRect(ctx, w * 0.5 - 18, 20, 36, 4, 2)
      ctx.fill()
      ctx.font = `700 13px ${font}`
      ctx.fillStyle = pal.ink
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('Comments', w * 0.5, 40)

      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(22, 54)
      ctx.lineTo(w - 22, 54)
      ctx.stroke()

      // Clipped staggered scroll area
      ctx.save()
      ctx.beginPath()
      ctx.rect(14, 58, w - 28, h - 74)
      ctx.clip()

      const scrollOffset = list.length > 3 ? easeInOutQuint(remap(t, duration * 0.4, duration * 0.85)) * (list.length - 3) * 66 : 0
      for (let i = 0; i < list.length; i++) {
        const cm = list[i]
        const u = spring(Math.max(0, t - 0.1 - i * 0.16), { stiffness: 280, damping: 22 })
        if (t < 0.08 + i * 0.16) continue
        const y = 72 + i * 66 - scrollOffset + (1 - u) * 20
        ctx.save()
        ctx.globalAlpha *= clamp01(u)
        drawCircularAvatar(ctx, cm.avatarBitmap, 44, y + 14, 16, cm.handle, props.accentColor)
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.font = `700 12.5px ${font}`
        ctx.fillStyle = pal.ink
        const hTxt = truncateText(ctx, cm.handle, 190)
        ctx.fillText(hTxt, 70, y + 6)
        ctx.font = `500 11px ${font}`
        ctx.fillStyle = pal.muted
        ctx.fillText(cm.timeAgo, 70 + ctx.measureText(hTxt).width + 8, y + 6)

        ctx.font = `500 13px ${font}`
        ctx.fillStyle = pal.ink
        ctx.fillText(truncateText(ctx, cm.text, w - 122), 70, y + 26)

        ctx.font = `600 11px ${font}`
        ctx.fillStyle = pal.muted
        ctx.textAlign = 'right'
        ctx.fillText(cm.likes, w - 26, y + 18)
        ctx.restore()
      }
      ctx.restore()
      ctx.restore()
    },
  },
  {
    id: 'leave-comment-cta',
    name: 'Leave a Comment',
    platform: 'generic',
    category: 'comment',
    defaultDuration: 3.4,
    baseWidth: 340,
    baseHeight: 82,
    defaultPosition: { x: 0.5, y: 0.8 },
    schema: LEAVE_COMMENT_SCHEMA,
    defaults: {
      headline: 'Leave a comment',
      accentColor: '#FF3B1D',
      theme: 'dark',
      borderRadius: 41,
      showCursorClick: true,
      clickAtRatio: 0.48,
    },
    render: (ctx, props, t, duration) => {
      const w = 340
      const h = 82
      const env = clipEnvelope(t, duration)
      const pal = palette(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const clickTime = duration * clamp01(props.clickAtRatio)
      const tapped = t >= clickTime
      const tapPop = tapped ? spring(t - clickTime, { stiffness: 360, damping: 16 }) : 0
      const r = Math.min(props.borderRadius, (h - 20) * 0.5)

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale * (tapped ? 0.94 + 0.06 * tapPop : 1), env.scale * (tapped ? 0.94 + 0.06 * tapPop : 1))
      ctx.translate(-w * 0.5, -h * 0.5)

      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.42)'
        ctx.shadowBlur = 22
        ctx.shadowOffsetY = 9
        ctx.fillStyle = pal.bg
        drawRoundedRect(ctx, 12, 12, w - 24, h - 24, r)
        ctx.fill()
        ctx.restore()
      }

      ctx.fillStyle = pal.bg
      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1.5
      drawRoundedRect(ctx, 12, 12, w - 24, h - 24, r)
      ctx.fill()
      ctx.stroke()

      // Vector chat bubble badge
      const bx = 46
      const by = h * 0.5
      ctx.fillStyle = props.accentColor || '#FF3B1D'
      ctx.beginPath()
      ctx.arc(bx, by, 17, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = '#FFFFFF'
      drawRoundedRect(ctx, bx - 8, by - 6, 16, 11, 3.5)
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(bx - 4, by + 5)
      ctx.lineTo(bx - 7, by + 9)
      ctx.lineTo(bx + 1, by + 5)
      ctx.closePath()
      ctx.fill()

      ctx.font = `700 16px ${font}`
      ctx.fillStyle = pal.ink
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(truncateText(ctx, props.headline || 'Leave a comment', w - 98), 76, by + 0.5)

      if (props.showCursorClick) {
        renderCursorClick(ctx, w - 28, h + 16, w * 0.65, by + 6, t, clickTime)
      }
      ctx.restore()
    },
  },
  {
    id: 'x-post-card',
    name: 'X Post Card',
    platform: 'x',
    category: 'comment',
    defaultDuration: 4.5,
    baseWidth: 480,
    baseHeight: 196,
    defaultPosition: { x: 0.5, y: 0.65 },
    schema: X_POST_SCHEMA,
    defaults: {
      bioText: 'Most creators over-edit their hooks. Clean typography + crisp pacing beats noisy effects every time.',
      subtext: '9:41 AM · 14.2K Likes · 1.8K Reposts',
      theme: 'dark',
      borderRadius: 18,
      scaleShadow: true,
    },
    render: (ctx, props, t, duration) => {
      const w = 480
      const h = 196
      const env = clipEnvelope(t, duration)
      const pal = palette(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const r = Math.min(props.borderRadius, 26)

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.45)'
        ctx.shadowBlur = 26
        ctx.shadowOffsetY = 12
        ctx.fillStyle = pal.bg
        drawRoundedRect(ctx, 10, 10, w - 20, h - 20, r)
        ctx.fill()
        ctx.restore()
      }

      ctx.fillStyle = pal.bg
      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1.5
      drawRoundedRect(ctx, 10, 10, w - 20, h - 20, r)
      ctx.fill()
      ctx.stroke()

      drawCircularAvatar(ctx, props.avatarBitmap, 50, 48, 21, props.displayName || props.handle, '#1D9BF0')
      drawPlatformIcon(ctx, 'x', w - 42, 46, 22, props.theme === 'dark' ? '#FFFFFF' : '#111318')

      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.font = `700 15px ${font}`
      ctx.fillStyle = pal.ink
      const nameTxt = truncateText(ctx, props.displayName || 'Alex Rivera', w - 160)
      ctx.fillText(nameTxt, 82, 40)
      if (props.verified) {
        drawVerifiedBadge(ctx, 82 + ctx.measureText(nameTxt).width + 10, 40, 14.5, '#1D9BF0')
      }
      ctx.font = `500 12.5px ${font}`
      ctx.fillStyle = pal.muted
      ctx.fillText(truncateText(ctx, props.handle || '@alexrivera', w - 140), 82, 58)

      ctx.font = `500 14.5px ${font}`
      ctx.fillStyle = pal.ink
      const lines = wrapLines(ctx, props.bioText || '', w - 58, 3)
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], 30, 92 + i * 21)
      }

      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(30, h - 46)
      ctx.lineTo(w - 30, h - 46)
      ctx.stroke()

      ctx.font = `600 11.5px ${font}`
      ctx.fillStyle = pal.muted
      ctx.fillText(truncateText(ctx, props.subtext || '9:41 AM · 14.2K Likes', w - 60), 30, h - 28)
      ctx.restore()
    },
  },

  // Family 4: Milestones & Engagement Counters (2 Templates)
  {
    id: 'milestone-celebration',
    name: 'Milestone Counter',
    platform: 'youtube',
    category: 'milestone',
    defaultDuration: 4.2,
    baseWidth: 420,
    baseHeight: 196,
    defaultPosition: { x: 0.5, y: 0.5 },
    schema: MILESTONE_SCHEMA,
    defaults: {
      startCount: 0,
      endCount: 100000,
      counterLabel: 'SUBSCRIBERS',
      accentColor: '#FF0033',
      confettiColors: ['#D4FF00', '#00F0FF', '#FF3B1D', '#F4F0EA'],
      theme: 'dark',
      borderRadius: 22,
      clickAtRatio: 0.62,
    },
    render: (ctx, props, t, duration) => {
      const w = 420
      const h = 196
      const env = clipEnvelope(t, duration)
      const pal = palette(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const burstTime = duration * Math.min(0.82, Math.max(0.4, props.clickAtRatio))
      const countU = easeOutCubic(remap(t, 0.16, burstTime))
      const value = props.startCount + (props.endCount - props.startCount) * countU
      const reachPop = t >= burstTime ? spring(t - burstTime, { stiffness: 360, damping: 14 }) : 0
      const r = Math.min(props.borderRadius, 28)

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.48)'
        ctx.shadowBlur = 28
        ctx.shadowOffsetY = 12
        ctx.fillStyle = pal.bg
        drawRoundedRect(ctx, 18, 22, w - 36, h - 44, r)
        ctx.fill()
        ctx.restore()
      }

      ctx.fillStyle = pal.bg
      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1.5
      drawRoundedRect(ctx, 18, 22, w - 36, h - 44, r)
      ctx.fill()
      ctx.stroke()

      const iconPop = spring(Math.max(0, t - 0.04), { stiffness: 340, damping: 16 })
      ctx.save()
      ctx.translate(w * 0.5, 56)
      ctx.scale(0.6 + 0.4 * iconPop, 0.6 + 0.4 * iconPop)
      drawPlatformIcon(ctx, 'youtube', 0, 0, 34, props.accentColor || '#FF0033')
      ctx.restore()

      // Odometer count-up
      ctx.save()
      ctx.translate(w * 0.5, 108)
      const numScale = 1 + (t >= burstTime ? 0.08 * (1 - Math.abs(1 - reachPop)) : 0)
      ctx.scale(numScale, numScale)
      ctx.font = `800 40px "JetBrains Mono", ${font}`
      ctx.fillStyle = pal.ink
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(truncateText(ctx, formatCount(value), w - 64), 0, 0)
      ctx.restore()

      ctx.font = `800 13px ${font}`
      ctx.fillStyle = props.accentColor || '#FF0033'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(truncateText(ctx, (props.counterLabel || 'SUBSCRIBERS').toUpperCase(), w - 70), w * 0.5, 146)

      // Deterministic seeded confetti burst
      renderConfettiBurst(ctx, w * 0.5, 92, t, burstTime, props.confettiColors, 133742, 32)
      ctx.restore()
    },
  },
  {
    id: 'like-counter-pill',
    name: 'Like Counter Pill',
    platform: 'youtube',
    category: 'milestone',
    defaultDuration: 3.6,
    baseWidth: 274,
    baseHeight: 78,
    defaultPosition: { x: 0.5, y: 0.8 },
    schema: LIKE_COUNTER_SCHEMA,
    defaults: {
      startCount: 12480,
      endCount: 12483,
      accentColor: '#3EA6FF',
      theme: 'dark',
      borderRadius: 39,
      showCursorClick: true,
      clickAtRatio: 0.46,
    },
    render: (ctx, props, t, duration) => {
      const w = 274
      const h = 78
      const env = clipEnvelope(t, duration)
      const pal = palette(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const clickTime = duration * clamp01(props.clickAtRatio)
      const clicked = t >= clickTime
      const countU = easeOutCubic(remap(t, clickTime, clickTime + 0.55))
      const val = props.startCount + (props.endCount - props.startCount) * countU
      const bounce = clicked ? spring(t - clickTime, { stiffness: 420, damping: 14 }) : 0
      const r = Math.min(props.borderRadius, (h - 20) * 0.5)

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.42)'
        ctx.shadowBlur = 22
        ctx.shadowOffsetY = 9
        ctx.fillStyle = pal.bg
        drawRoundedRect(ctx, 12, 12, w - 24, h - 24, r)
        ctx.fill()
        ctx.restore()
      }

      ctx.fillStyle = pal.bg
      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1.5
      drawRoundedRect(ctx, 12, 12, w - 24, h - 24, r)
      ctx.fill()
      ctx.stroke()

      const thumbX = 52
      const cy = h * 0.5
      ctx.save()
      ctx.translate(thumbX, cy)
      ctx.scale(clicked ? 0.8 + 0.28 * bounce : 1, clicked ? 0.8 + 0.28 * bounce : 1)
      drawThumbsUpIcon(ctx, 0, 0, 22, clicked ? props.accentColor || '#3EA6FF' : pal.ink, clicked)
      ctx.restore()

      ctx.font = `700 17px "JetBrains Mono", ${font}`
      ctx.fillStyle = clicked ? props.accentColor || '#3EA6FF' : pal.ink
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(truncateText(ctx, formatCount(val), 112), 78, cy + 0.5)

      // Divider + subtle dislike icon
      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(w - 68, cy - 12)
      ctx.lineTo(w - 68, cy + 12)
      ctx.stroke()

      ctx.save()
      ctx.translate(w - 42, cy + 1)
      ctx.scale(1, -1)
      drawThumbsUpIcon(ctx, 0, 0, 18, pal.muted, false)
      ctx.restore()

      if (props.showCursorClick) {
        renderCursorClick(ctx, w - 28, h + 16, thumbX + 6, cy + 4, t, clickTime)
      }
      ctx.restore()
    },
  },

  // Family 5: Channel Interaction & Highlight Quote (2 Templates)
  {
    id: 'yt-channel-interaction',
    name: 'YT Like · Sub · Bell',
    platform: 'youtube',
    category: 'interaction',
    defaultDuration: 4.6,
    baseWidth: 460,
    baseHeight: 88,
    defaultPosition: { x: 0.5, y: 0.82 },
    schema: INTERACTION_BAR_SCHEMA,
    defaults: {
      subtext: '24K',
      buttonIdleText: 'Subscribe',
      buttonActiveText: 'Subscribed',
      accentColor: '#FF0033',
      theme: 'dark',
      borderRadius: 44,
      showCursorClick: true,
    },
    render: (ctx, props, t, duration) => {
      const w = 460
      const h = 88
      const env = clipEnvelope(t, duration)
      const pal = palette(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const r = Math.min(props.borderRadius, (h - 20) * 0.5)

      const tLike = duration * 0.28
      const tSub = duration * 0.52
      const tBell = duration * 0.74
      const liked = t >= tLike
      const subbed = t >= tSub
      const belled = t >= tBell

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.45)'
        ctx.shadowBlur = 24
        ctx.shadowOffsetY = 10
        ctx.fillStyle = pal.bg
        drawRoundedRect(ctx, 10, 10, w - 20, h - 20, r)
        ctx.fill()
        ctx.restore()
      }

      ctx.fillStyle = pal.bg
      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1.5
      drawRoundedRect(ctx, 10, 10, w - 20, h - 20, r)
      ctx.fill()
      ctx.stroke()

      const cy = h * 0.5
      // Step 1: Like pill
      const likeBoxX = 24
      const likeBoxW = 114
      const likeBoxH = 42
      const likeScale = liked ? 0.92 + 0.08 * spring(t - tLike, { stiffness: 400, damping: 16 }) : 1
      ctx.save()
      ctx.translate(likeBoxX + likeBoxW * 0.5, cy)
      ctx.scale(likeScale, likeScale)
      ctx.fillStyle = pal.chipBg
      drawRoundedRect(ctx, -likeBoxW * 0.5, -likeBoxH * 0.5, likeBoxW, likeBoxH, 21)
      ctx.fill()
      drawThumbsUpIcon(ctx, -26, 0, 19, liked ? '#3EA6FF' : pal.ink, liked)
      ctx.font = `700 14px ${font}`
      ctx.fillStyle = liked ? '#3EA6FF' : pal.ink
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(truncateText(ctx, props.subtext || '24K', 58), -8, 0.5)
      ctx.restore()

      // Step 2: Subscribe button
      const subBoxX = 152
      const subBoxW = 214
      const subBoxH = 42
      const subScale = subbed ? 0.92 + 0.08 * spring(t - tSub, { stiffness: 380, damping: 16 }) : 1
      ctx.save()
      ctx.translate(subBoxX + subBoxW * 0.5, cy)
      ctx.scale(subScale, subScale)
      ctx.fillStyle = subbed ? pal.chipBg : props.accentColor || '#FF0033'
      drawRoundedRect(ctx, -subBoxW * 0.5, -subBoxH * 0.5, subBoxW, subBoxH, 21)
      ctx.fill()
      ctx.font = `700 14.5px ${font}`
      ctx.fillStyle = subbed ? pal.ink : '#FFFFFF'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(truncateText(ctx, subbed ? props.buttonActiveText : props.buttonIdleText, subBoxW - 20), 0, 0.5)
      ctx.restore()

      // Step 3: Bell button
      const bellX = 404
      const bellDt = Math.max(0, t - tBell)
      const bellShake = belled && bellDt < 0.7 ? Math.sin(bellDt * 34) * Math.exp(-bellDt * 4.5) * 0.34 : 0
      ctx.fillStyle = pal.chipBg
      ctx.beginPath()
      ctx.arc(bellX, cy, 21, 0, Math.PI * 2)
      ctx.fill()
      drawBellIcon(ctx, bellX, cy, 20, belled ? pal.ink : pal.muted, bellShake, belled)

      // Sequential 3-step cursor glide
      if (props.showCursorClick) {
        if (t < tSub - 0.32) {
          renderCursorClick(ctx, 20, h + 18, likeBoxX + 44, cy + 4, t, tLike)
        } else if (t < tBell - 0.3) {
          renderCursorClick(ctx, likeBoxX + 44, cy + 4, subBoxX + subBoxW * 0.5, cy + 4, t, tSub)
        } else {
          renderCursorClick(ctx, subBoxX + subBoxW * 0.5, cy + 4, bellX + 2, cy + 4, t, tBell)
        }
      }
      ctx.restore()
    },
  },
  {
    id: 'social-highlight-card',
    name: 'Highlight Quote Card',
    platform: 'generic',
    category: 'interaction',
    defaultDuration: 4.4,
    baseWidth: 460,
    baseHeight: 176,
    defaultPosition: { x: 0.5, y: 0.6 },
    schema: HIGHLIGHT_QUOTE_SCHEMA,
    defaults: {
      bioText: 'Great retention happens when the first 3 seconds visually prove the hook.',
      highlightPhrase: 'first 3 seconds',
      highlightColor: '#D4FF00',
      theme: 'light',
      borderRadius: 18,
      clickAtRatio: 0.32,
      scaleShadow: true,
    },
    render: (ctx, props, t, duration) => {
      const w = 460
      const h = 176
      const env = clipEnvelope(t, duration)
      const pal = palette(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const sweepStart = duration * clamp01(props.clickAtRatio)
      const sweepU = easeOutCubic(remap(t, sweepStart, sweepStart + 0.48))
      const r = Math.min(props.borderRadius, 24)

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.4)'
        ctx.shadowBlur = 26
        ctx.shadowOffsetY = 11
        ctx.fillStyle = pal.bg
        drawRoundedRect(ctx, 10, 10, w - 20, h - 20, r)
        ctx.fill()
        ctx.restore()
      }

      ctx.fillStyle = pal.bg
      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1.5
      drawRoundedRect(ctx, 10, 10, w - 20, h - 20, r)
      ctx.fill()
      ctx.stroke()

      drawCircularAvatar(ctx, props.avatarBitmap, 46, 44, 17, props.handle || props.displayName, props.highlightColor)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.font = `700 13.5px ${font}`
      ctx.fillStyle = pal.muted
      ctx.fillText(truncateText(ctx, props.handle || '@alexrivera', w - 96), 74, 44)

      ctx.font = `700 16.5px ${font}`
      const lines = wrapLines(ctx, props.bioText || '', w - 58, 3)
      for (let i = 0; i < lines.length; i++) {
        drawHighlightedLine(
          ctx,
          lines[i],
          30,
          84 + i * 26,
          props.highlightPhrase,
          sweepU,
          props.highlightColor || '#D4FF00',
          pal.ink,
          17,
        )
      }
      ctx.restore()
    },
  },
]
