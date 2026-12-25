import {
  clamp01,
  clipEnvelope,
  drawBellIcon,
  drawCircularAvatar,
  drawPlatformIcon,
  drawRoundedRect,
  drawVerifiedBadge,
  remap,
  renderCursorClick,
  spring,
  truncateText,
} from './motion'
import type { FieldSchema, SocialCanvas2D, SocialOverlayProps, SocialPlatform, SocialTemplate } from './types'

const FOLLOW_PILL_SCHEMA: FieldSchema[] = [
  { key: 'avatarBlobUrl', label: 'Avatar', type: 'avatar', group: 'content' },
  { key: 'displayName', label: 'Display Name', type: 'text', group: 'content' },
  { key: 'handle', label: 'Handle', type: 'text', group: 'content' },
  { key: 'subtext', label: 'Subtext', type: 'text', group: 'content' },
  { key: 'verified', label: 'Verified Badge', type: 'toggle', group: 'content' },
  { key: 'buttonIdleText', label: 'Button Text', type: 'text', group: 'content' },
  { key: 'buttonActiveText', label: 'Active Button Text', type: 'text', group: 'content' },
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
  { key: 'borderRadius', label: 'Corner Radius', type: 'slider', group: 'style', min: 8, max: 48, step: 1 },
  { key: 'scaleShadow', label: 'Drop Shadow', type: 'toggle', group: 'style' },
  { key: 'showCursorClick', label: 'Cursor Click', type: 'toggle', group: 'motion' },
  { key: 'clickAtRatio', label: 'Click Timing', type: 'slider', group: 'motion', min: 0.35, max: 0.7, step: 0.05 },
]

const YT_PILL_SCHEMA: FieldSchema[] = [
  ...FOLLOW_PILL_SCHEMA.slice(0, 7),
  { key: 'showBell', label: 'Notification Bell', type: 'toggle', group: 'content' },
  ...FOLLOW_PILL_SCHEMA.slice(7),
]

const CTA_ONLY_SCHEMA: FieldSchema[] = [
  { key: 'buttonIdleText', label: 'Button Label', type: 'text', group: 'content' },
  { key: 'buttonActiveText', label: 'Active Label', type: 'text', group: 'content' },
  { key: 'showBell', label: 'Show Bell', type: 'toggle', group: 'content' },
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
  { key: 'accentColor', label: 'Button Color', type: 'color', group: 'style' },
  { key: 'fontFamily', label: 'Font', type: 'font', group: 'style' },
  { key: 'borderRadius', label: 'Corner Radius', type: 'slider', group: 'style', min: 8, max: 48, step: 1 },
  { key: 'showCursorClick', label: 'Cursor Click', type: 'toggle', group: 'motion' },
  { key: 'clickAtRatio', label: 'Click Timing', type: 'slider', group: 'motion', min: 0.35, max: 0.7, step: 0.05 },
]

function surfacePalette(props: SocialOverlayProps) {
  const dark = props.theme === 'dark'
  return {
    bg: dark ? '#111216' : '#FFFFFF',
    border: dark ? 'rgba(255,255,255,0.14)' : 'rgba(15,17,22,0.12)',
    ink: dark ? '#F5F7FA' : '#111318',
    muted: dark ? '#96A0AC' : '#5D6673',
    btnActiveBg: dark ? '#262933' : '#EBEEF2',
    btnActiveInk: dark ? '#E8ECF2' : '#1A1E24',
  }
}

interface PillRenderConfig {
  platform: SocialPlatform
  width: number
  height: number
  showAvatar: boolean
  showPlatformIcon: boolean
  showSubtext: boolean
  showMessageBtn?: boolean
  gradientRing?: boolean
  pulseIdleBtn?: boolean
  verifiedColor?: string
  accentOverride?: string
  accentInk?: string
  isLowerThird?: boolean
  isWideBanner?: boolean
}

function renderStandardFollowPill(
  ctx: SocialCanvas2D,
  props: SocialOverlayProps,
  t: number,
  duration: number,
  cfg: PillRenderConfig,
) {
  const { width: w, height: h } = cfg
  const env = clipEnvelope(t, duration)
  const clickTime = duration * Math.min(0.75, Math.max(0.3, props.clickAtRatio))
  const clicked = t >= clickTime
  const clickPop = clicked ? spring(t - clickTime, { stiffness: 360, damping: 18 }) : 0
  const pal = surfacePalette(props)
  const accent = props.accentColor || cfg.accentOverride || '#3897F0'
  const accentInk = cfg.accentInk ?? '#FFFFFF'
  const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
  const r = Math.min(props.borderRadius, h * 0.5)

  ctx.save()
  ctx.globalAlpha *= env.alpha
  ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
  ctx.scale(env.scale, env.scale)
  ctx.translate(-w * 0.5, -h * 0.5)

  if (props.scaleShadow) {
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)'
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

  // Optional lower-third left accent rail
  if (cfg.isLowerThird) {
    ctx.fillStyle = accent
    drawRoundedRect(ctx, 10, 18, 4, h - 36, 2)
    ctx.fill()
  }

  const cardL = 10
  const cardR = w - 10
  const cy = h * 0.5
  let cursorX = cardL + (cfg.isLowerThird ? 24 : 20)

  if (cfg.showAvatar) {
    const avR = Math.min(24, (h - 36) * 0.5)
    const avScale = 0.8 + 0.2 * spring(Math.max(0, t - 0.06), { stiffness: 320, damping: 18 })
    ctx.save()
    ctx.translate(cursorX + avR, cy)
    ctx.scale(avScale, avScale)
    if (cfg.gradientRing) {
      const grad = ctx.createLinearGradient(-avR, avR, avR, -avR)
      grad.addColorStop(0, '#FEDA75')
      grad.addColorStop(0.5, '#D62976')
      grad.addColorStop(1, '#4F5BD5')
      ctx.strokeStyle = grad
      ctx.lineWidth = 2.6
      ctx.beginPath()
      ctx.arc(0, 0, avR + 3, 0, Math.PI * 2)
      ctx.stroke()
    }
    drawCircularAvatar(ctx, props.avatarBitmap, 0, 0, avR, props.displayName || props.handle, accent)
    if (cfg.showPlatformIcon) {
      drawPlatformIcon(ctx, cfg.platform, avR * 0.72, avR * 0.72, 16)
    }
    ctx.restore()
    cursorX += avR * 2 + 14
  } else if (cfg.showPlatformIcon) {
    const iconSize = Math.min(34, h - 42)
    drawPlatformIcon(ctx, cfg.platform, cursorX + iconSize * 0.5, cy, iconSize)
    cursorX += iconSize + 14
  }

  // Right-side action buttons
  const bellW = props.showBell ? 34 : 0
  const msgBtnW = cfg.showMessageBtn ? 86 : 0
  const btnText = clicked ? props.buttonActiveText : props.buttonIdleText
  ctx.font = `700 14px ${font}`
  const btnW = Math.max(92, Math.min(136, ctx.measureText(btnText).width + 34))
  const btnH = Math.min(38, h - 38)
  const rightMargin = 20
  const bellX = cardR - rightMargin - (bellW ? bellW * 0.5 : 0)
  const msgBtnX = cardR - rightMargin - bellW - (msgBtnW ? msgBtnW + 8 : 0)
  const btnX = cardR - rightMargin - bellW - (msgBtnW ? msgBtnW + 8 : 0) - btnW
  const btnCenterX = btnX + btnW * 0.5
  const btnCenterY = cy

  // Text column bounded cleanly so 24+ char usernames NEVER collide with CTA buttons
  const textMaxW = Math.max(70, btnX - cursorX - 14)
  const primaryText = cfg.isWideBanner || cfg.showSubtext
    ? (props.displayName || props.handle)
    : (props.handle || props.displayName)
  const secondaryText = cfg.showSubtext
    ? (props.subtext || props.handle)
    : ''

  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const titleFontSize = cfg.isWideBanner ? 17 : 15.5
  ctx.font = `700 ${titleFontSize}px ${font}`
  const badgeReserve = props.verified ? 22 : 0
  const clippedPrimary = truncateText(ctx, primaryText, Math.max(40, textMaxW - badgeReserve))
  const primaryY = secondaryText ? cy - 9 : cy

  ctx.fillStyle = pal.ink
  ctx.fillText(clippedPrimary, cursorX, primaryY)

  if (props.verified) {
    const pw = ctx.measureText(clippedPrimary).width
    drawVerifiedBadge(ctx, cursorX + pw + 11, primaryY, 15, cfg.verifiedColor ?? '#3897F0')
  }

  if (secondaryText) {
    ctx.font = `500 12.5px ${font}`
    ctx.fillStyle = pal.muted
    ctx.fillText(truncateText(ctx, secondaryText, textMaxW), cursorX, cy + 11)
  }

  // Main CTA Button
  const idlePulse = cfg.pulseIdleBtn && !clicked ? 1 + 0.03 * Math.sin(t * 7.5) : 1
  const btnScale = clicked ? 0.92 + 0.08 * clickPop : idlePulse
  ctx.save()
  ctx.translate(btnCenterX, btnCenterY)
  ctx.scale(btnScale, btnScale)
  ctx.fillStyle = clicked ? pal.btnActiveBg : accent
  drawRoundedRect(ctx, -btnW * 0.5, -btnH * 0.5, btnW, btnH, Math.min(btnH * 0.5, r * 0.72))
  ctx.fill()
  ctx.font = `700 13.5px ${font}`
  ctx.fillStyle = clicked ? pal.btnActiveInk : accentInk
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(truncateText(ctx, btnText, btnW - 16), 0, 0.5)
  ctx.restore()

  // Optional Message button (ig-follow-header)
  if (cfg.showMessageBtn) {
    ctx.save()
    ctx.fillStyle = pal.btnActiveBg
    drawRoundedRect(ctx, msgBtnX, cy - btnH * 0.5, msgBtnW, btnH, Math.min(btnH * 0.5, r * 0.72))
    ctx.fill()
    ctx.font = `600 13px ${font}`
    ctx.fillStyle = pal.btnActiveInk
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('Message', msgBtnX + msgBtnW * 0.5, cy + 0.5)
    ctx.restore()
  }

  // Optional Bell icon with shake after click
  if (props.showBell) {
    const bellDt = Math.max(0, t - clickTime)
    const shake = clicked && bellDt < 0.75 ? Math.sin(bellDt * 34) * Math.exp(-bellDt * 4.5) * 0.32 : 0
    drawBellIcon(ctx, bellX, cy, 20, clicked ? pal.ink : pal.muted, shake, clicked)
  }

  // Optional Cursor Click Glide
  if (props.showCursorClick) {
    renderCursorClick(ctx, w - 26, h + 18, btnCenterX + 8, btnCenterY + 4, t, clickTime)
  }

  ctx.restore()
}

export const FOLLOW_TEMPLATES: SocialTemplate[] = [
  {
    id: 'ig-follow-pill',
    name: 'IG Follow Pill',
    platform: 'instagram',
    category: 'follow',
    defaultDuration: 3.5,
    baseWidth: 420,
    baseHeight: 84,
    defaultPosition: { x: 0.5, y: 0.8 },
    schema: FOLLOW_PILL_SCHEMA,
    defaults: {
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#3897F0',
      theme: 'light',
      borderRadius: 42,
      showCursorClick: true,
      clickAtRatio: 0.48,
    },
    render: (ctx, props, t, duration) =>
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'instagram',
        width: 420,
        height: 84,
        showAvatar: false,
        showPlatformIcon: true,
        showSubtext: false,
        accentOverride: '#3897F0',
      }),
  },
  {
    id: 'ig-follow-prompt',
    name: 'IG Follow Prompt',
    platform: 'instagram',
    category: 'follow',
    defaultDuration: 3.5,
    baseWidth: 460,
    baseHeight: 90,
    defaultPosition: { x: 0.5, y: 0.8 },
    schema: FOLLOW_PILL_SCHEMA,
    defaults: {
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#3897F0',
      theme: 'dark',
      borderRadius: 20,
      showCursorClick: true,
      clickAtRatio: 0.48,
    },
    render: (ctx, props, t, duration) =>
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'instagram',
        width: 460,
        height: 90,
        showAvatar: true,
        showPlatformIcon: false,
        showSubtext: false,
        accentOverride: '#3897F0',
      }),
  },
  {
    id: 'ig-follow-reminder',
    name: 'IG Ring Reminder',
    platform: 'instagram',
    category: 'follow',
    defaultDuration: 3.5,
    baseWidth: 440,
    baseHeight: 88,
    defaultPosition: { x: 0.5, y: 0.8 },
    schema: FOLLOW_PILL_SCHEMA,
    defaults: {
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#E1306C',
      theme: 'dark',
      borderRadius: 44,
      showCursorClick: true,
      clickAtRatio: 0.52,
    },
    render: (ctx, props, t, duration) =>
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'instagram',
        width: 440,
        height: 88,
        showAvatar: true,
        showPlatformIcon: false,
        showSubtext: false,
        gradientRing: true,
        pulseIdleBtn: true,
        accentOverride: '#E1306C',
      }),
  },
  {
    id: 'ig-follow-header',
    name: 'IG Header Bar',
    platform: 'instagram',
    category: 'follow',
    defaultDuration: 3.8,
    baseWidth: 520,
    baseHeight: 92,
    defaultPosition: { x: 0.5, y: 0.78 },
    schema: FOLLOW_PILL_SCHEMA,
    defaults: {
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#3897F0',
      theme: 'dark',
      borderRadius: 16,
      showCursorClick: true,
      clickAtRatio: 0.46,
    },
    render: (ctx, props, t, duration) =>
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'instagram',
        width: 520,
        height: 92,
        showAvatar: true,
        showPlatformIcon: false,
        showSubtext: true,
        showMessageBtn: true,
        accentOverride: '#3897F0',
      }),
  },
  {
    id: 'ig-follow-lower-third',
    name: 'IG Lower Third',
    platform: 'instagram',
    category: 'follow',
    defaultDuration: 4.0,
    baseWidth: 540,
    baseHeight: 94,
    defaultPosition: { x: 0.5, y: 0.82 },
    schema: FOLLOW_PILL_SCHEMA,
    defaults: {
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#D62976',
      theme: 'dark',
      borderRadius: 14,
      showCursorClick: true,
      clickAtRatio: 0.5,
    },
    render: (ctx, props, t, duration) =>
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'instagram',
        width: 540,
        height: 94,
        showAvatar: true,
        showPlatformIcon: true,
        showSubtext: true,
        isLowerThird: true,
        accentOverride: '#D62976',
      }),
  },
  {
    id: 'yt-subscribe-dark',
    name: 'YT Subscribe Dark',
    platform: 'youtube',
    category: 'follow',
    defaultDuration: 3.8,
    baseWidth: 490,
    baseHeight: 92,
    defaultPosition: { x: 0.5, y: 0.8 },
    schema: YT_PILL_SCHEMA,
    defaults: {
      subtext: '1.2M subscribers',
      buttonIdleText: 'Subscribe',
      buttonActiveText: 'Subscribed',
      showBell: true,
      accentColor: '#FF0033',
      theme: 'dark',
      borderRadius: 46,
      showCursorClick: true,
      clickAtRatio: 0.46,
    },
    render: (ctx, props, t, duration) =>
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'youtube',
        width: 490,
        height: 92,
        showAvatar: true,
        showPlatformIcon: true,
        showSubtext: true,
        verifiedColor: '#AAAAAA',
        accentOverride: '#FF0033',
      }),
  },
  {
    id: 'yt-subscribe-light',
    name: 'YT Subscribe Light',
    platform: 'youtube',
    category: 'follow',
    defaultDuration: 3.8,
    baseWidth: 480,
    baseHeight: 90,
    defaultPosition: { x: 0.5, y: 0.8 },
    schema: YT_PILL_SCHEMA,
    defaults: {
      subtext: '850K subscribers',
      buttonIdleText: 'Subscribe',
      buttonActiveText: 'Subscribed',
      showBell: true,
      accentColor: '#CC0000',
      theme: 'light',
      borderRadius: 45,
      showCursorClick: true,
      clickAtRatio: 0.46,
    },
    render: (ctx, props, t, duration) =>
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'youtube',
        width: 480,
        height: 90,
        showAvatar: true,
        showPlatformIcon: false,
        showSubtext: true,
        verifiedColor: '#606060',
        accentOverride: '#CC0000',
      }),
  },
  {
    id: 'yt-subscribe-banner',
    name: 'YT Channel Banner',
    platform: 'youtube',
    category: 'follow',
    defaultDuration: 4.2,
    baseWidth: 560,
    baseHeight: 98,
    defaultPosition: { x: 0.5, y: 0.82 },
    schema: YT_PILL_SCHEMA,
    defaults: {
      subtext: '1.2M subscribers',
      buttonIdleText: 'Subscribe',
      buttonActiveText: 'Subscribed',
      showBell: true,
      accentColor: '#FF0033',
      theme: 'dark',
      borderRadius: 16,
      showCursorClick: true,
      clickAtRatio: 0.48,
    },
    render: (ctx, props, t, duration) => {
      // Wide slide-out reveal clip before standard banner draw
      const slideU = clamp01(spring(t, { stiffness: 220, damping: 24 }))
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, 560 * Math.min(1, slideU + 0.08), 98)
      ctx.clip()
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'youtube',
        width: 560,
        height: 98,
        showAvatar: true,
        showPlatformIcon: true,
        showSubtext: true,
        isWideBanner: true,
        verifiedColor: '#9AA3AF',
        accentOverride: '#FF0033',
      })
      ctx.restore()
    },
  },
  {
    id: 'yt-cta-button',
    name: 'YT CTA Button',
    platform: 'youtube',
    category: 'follow',
    defaultDuration: 3.2,
    baseWidth: 280,
    baseHeight: 80,
    defaultPosition: { x: 0.5, y: 0.8 },
    schema: CTA_ONLY_SCHEMA,
    defaults: {
      buttonIdleText: 'SUBSCRIBE',
      buttonActiveText: 'SUBSCRIBED',
      showBell: true,
      accentColor: '#FF0033',
      theme: 'dark',
      borderRadius: 40,
      showCursorClick: true,
      clickAtRatio: 0.48,
    },
    render: (ctx, props, t, duration) => {
      const w = 280
      const h = 80
      const env = clipEnvelope(t, duration)
      const clickTime = duration * Math.min(0.75, Math.max(0.3, props.clickAtRatio))
      const clicked = t >= clickTime
      const clickPop = clicked ? spring(t - clickTime, { stiffness: 360, damping: 16 }) : 0
      const pal = surfacePalette(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const label = clicked ? props.buttonActiveText : props.buttonIdleText
      const r = Math.min(props.borderRadius, 28)

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      const scale = env.scale * (clicked ? 0.91 + 0.09 * clickPop : 1)
      ctx.scale(scale, scale)

      const bw = 236
      const bh = 54
      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.45)'
        ctx.shadowBlur = 20
        ctx.shadowOffsetY = 8
        ctx.fillStyle = clicked ? pal.btnActiveBg : props.accentColor || '#FF0033'
        drawRoundedRect(ctx, -bw * 0.5, -bh * 0.5, bw, bh, r)
        ctx.fill()
        ctx.restore()
      }

      ctx.fillStyle = clicked ? pal.btnActiveBg : props.accentColor || '#FF0033'
      drawRoundedRect(ctx, -bw * 0.5, -bh * 0.5, bw, bh, r)
      ctx.fill()

      ctx.font = `800 16px ${font}`
      ctx.fillStyle = clicked ? pal.btnActiveInk : '#FFFFFF'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const textOffsetX = props.showBell ? -12 : 0
      ctx.fillText(truncateText(ctx, label, bw - (props.showBell ? 58 : 28)), textOffsetX, 0.5)

      if (props.showBell) {
        const dt = Math.max(0, t - clickTime)
        const shake = clicked && dt < 0.7 ? Math.sin(dt * 34) * Math.exp(-dt * 4.5) * 0.34 : 0
        drawBellIcon(ctx, bw * 0.5 - 26, 0, 19, clicked ? pal.btnActiveInk : '#FFFFFF', shake, clicked)
      }

      if (props.showCursorClick) {
        renderCursorClick(ctx, bw * 0.45, bh * 0.9, 14, 6, t, clickTime)
      }
      ctx.restore()
    },
  },
  {
    id: 'tiktok-follow-pill',
    name: 'TikTok Follow Pill',
    platform: 'tiktok',
    category: 'follow',
    defaultDuration: 3.5,
    baseWidth: 440,
    baseHeight: 86,
    defaultPosition: { x: 0.5, y: 0.78 },
    schema: FOLLOW_PILL_SCHEMA,
    defaults: {
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#FE2C55',
      theme: 'dark',
      borderRadius: 43,
      showCursorClick: true,
      clickAtRatio: 0.48,
    },
    render: (ctx, props, t, duration) =>
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'tiktok',
        width: 440,
        height: 86,
        showAvatar: false,
        showPlatformIcon: true,
        showSubtext: false,
        verifiedColor: '#20D5EC',
        accentOverride: '#FE2C55',
      }),
  },
  {
    id: 'twitch-follow-bar',
    name: 'Twitch Follow Bar',
    platform: 'twitch',
    category: 'follow',
    defaultDuration: 3.8,
    baseWidth: 480,
    baseHeight: 90,
    defaultPosition: { x: 0.5, y: 0.82 },
    schema: FOLLOW_PILL_SCHEMA,
    defaults: {
      subtext: '42.8K followers',
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#9146FF',
      theme: 'dark',
      borderRadius: 14,
      showCursorClick: true,
      clickAtRatio: 0.46,
    },
    render: (ctx, props, t, duration) =>
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'twitch',
        width: 480,
        height: 90,
        showAvatar: true,
        showPlatformIcon: true,
        showSubtext: true,
        verifiedColor: '#9146FF',
        accentOverride: '#9146FF',
      }),
  },
  {
    id: 'kick-follow-banner',
    name: 'Kick Follow Banner',
    platform: 'kick',
    category: 'follow',
    defaultDuration: 3.8,
    baseWidth: 490,
    baseHeight: 90,
    defaultPosition: { x: 0.5, y: 0.82 },
    schema: FOLLOW_PILL_SCHEMA,
    defaults: {
      subtext: '64.2K followers',
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#53FC18',
      theme: 'dark',
      borderRadius: 12,
      showCursorClick: true,
      clickAtRatio: 0.46,
    },
    render: (ctx, props, t, duration) =>
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'kick',
        width: 490,
        height: 90,
        showAvatar: true,
        showPlatformIcon: true,
        showSubtext: true,
        verifiedColor: '#53FC18',
        accentOverride: '#53FC18',
        accentInk: '#0A0D0A',
        isLowerThird: true,
      }),
  },
  {
    id: 'generic-social-follow',
    name: 'Creator Follow Pill',
    platform: 'generic',
    category: 'follow',
    defaultDuration: 3.5,
    baseWidth: 460,
    baseHeight: 88,
    defaultPosition: { x: 0.5, y: 0.8 },
    schema: FOLLOW_PILL_SCHEMA,
    defaults: {
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#3897F0',
      theme: 'dark',
      borderRadius: 44,
      showCursorClick: true,
      clickAtRatio: 0.48,
    },
    render: (ctx, props, t, duration) => {
      const envFade = remap(t, 0, 0.1)
      ctx.save()
      ctx.globalAlpha *= Math.max(0.01, envFade)
      renderStandardFollowPill(ctx, props, t, duration, {
        platform: 'generic',
        width: 460,
        height: 88,
        showAvatar: true,
        showPlatformIcon: false,
        showSubtext: true,
        accentOverride: '#3897F0',
      })
      ctx.restore()
    },
  },
]
