import {
  clipEnvelope,
  drawCircularAvatar,
  drawPlatformIcon,
  drawRoundedRect,
  drawVerifiedBadge,
  renderCursorClick,
  spring,
  truncateText,
} from './motion'
import type { FieldSchema, SocialOverlayProps, SocialTemplate } from './types'

const PROFILE_CARD_SCHEMA: FieldSchema[] = [
  { key: 'avatarBlobUrl', label: 'Avatar', type: 'avatar', group: 'content' },
  { key: 'displayName', label: 'Display Name', type: 'text', group: 'content' },
  { key: 'handle', label: 'Handle', type: 'text', group: 'content' },
  { key: 'verified', label: 'Verified Badge', type: 'toggle', group: 'content' },
  { key: 'postsCount', label: 'Posts / Col 1', type: 'text', group: 'content' },
  { key: 'followersCount', label: 'Followers / Col 2', type: 'text', group: 'content' },
  { key: 'followingCount', label: 'Following / Col 3', type: 'text', group: 'content' },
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
  { key: 'borderRadius', label: 'Corner Radius', type: 'slider', group: 'style', min: 10, max: 32, step: 1 },
  { key: 'scaleShadow', label: 'Drop Shadow', type: 'toggle', group: 'style' },
  { key: 'showCursorClick', label: 'Cursor Click', type: 'toggle', group: 'motion' },
  { key: 'clickAtRatio', label: 'Click Timing', type: 'slider', group: 'motion', min: 0.35, max: 0.7, step: 0.05 },
]

const VERTICAL_CARD_SCHEMA: FieldSchema[] = [
  { key: 'avatarBlobUrl', label: 'Avatar', type: 'avatar', group: 'content' },
  { key: 'headline', label: 'Headline', type: 'text', group: 'content' },
  { key: 'handle', label: 'Handle', type: 'text', group: 'content' },
  { key: 'verified', label: 'Verified Badge', type: 'toggle', group: 'content' },
  { key: 'buttonIdleText', label: 'Button Text', type: 'text', group: 'content' },
  { key: 'buttonActiveText', label: 'Active Button Text', type: 'text', group: 'content' },
  ...PROFILE_CARD_SCHEMA.slice(9),
]

const AVATAR_BADGE_SCHEMA: FieldSchema[] = [
  { key: 'avatarBlobUrl', label: 'Avatar', type: 'avatar', group: 'content' },
  { key: 'displayName', label: 'Display Name', type: 'text', group: 'content' },
  { key: 'handle', label: 'Handle', type: 'text', group: 'content' },
  { key: 'accentColor', label: 'Badge Color', type: 'color', group: 'style' },
  { key: 'fontFamily', label: 'Font', type: 'font', group: 'style' },
  { key: 'scaleShadow', label: 'Drop Shadow', type: 'toggle', group: 'style' },
  { key: 'clickAtRatio', label: 'Toggle Timing', type: 'slider', group: 'motion', min: 0.35, max: 0.7, step: 0.05 },
]

function cardColors(props: SocialOverlayProps) {
  const dark = props.theme === 'dark'
  return {
    bg: dark ? '#121318' : '#FFFFFF',
    subtleBg: dark ? '#1B1D24' : '#F3F5F8',
    border: dark ? 'rgba(255,255,255,0.13)' : 'rgba(15,17,22,0.1)',
    ink: dark ? '#F5F7FA' : '#111318',
    muted: dark ? '#8E98A6' : '#656E7B',
    activeBg: dark ? '#262933' : '#EBEEF2',
    activeInk: dark ? '#E8ECF2' : '#161920',
  }
}

export const PROFILE_TEMPLATES: SocialTemplate[] = [
  {
    id: 'ig-profile-card',
    name: 'IG Profile Card',
    platform: 'instagram',
    category: 'profile',
    defaultDuration: 4.0,
    baseWidth: 360,
    baseHeight: 230,
    defaultPosition: { x: 0.5, y: 0.65 },
    schema: PROFILE_CARD_SCHEMA,
    defaults: {
      postsCount: '248',
      followersCount: '128K',
      followingCount: '412',
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#3897F0',
      theme: 'dark',
      borderRadius: 20,
      showCursorClick: true,
      clickAtRatio: 0.5,
    },
    render: (ctx, props, t, duration) => {
      const w = 360
      const h = 230
      const env = clipEnvelope(t, duration)
      const clickTime = duration * Math.min(0.75, Math.max(0.3, props.clickAtRatio))
      const clicked = t >= clickTime
      const pop = clicked ? spring(t - clickTime, { stiffness: 360, damping: 18 }) : 0
      const pal = cardColors(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const r = Math.min(props.borderRadius, 30)

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.45)'
        ctx.shadowBlur = 28
        ctx.shadowOffsetY = 12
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

      // Header row: avatar + handle + verified
      const avX = 56
      const avY = 56
      const avR = 26
      const ringGrad = ctx.createLinearGradient(avX - avR, avY + avR, avX + avR, avY - avR)
      ringGrad.addColorStop(0, '#FEDA75')
      ringGrad.addColorStop(0.5, '#D62976')
      ringGrad.addColorStop(1, '#4F5BD5')
      ctx.strokeStyle = ringGrad
      ctx.lineWidth = 2.6
      ctx.beginPath()
      ctx.arc(avX, avY, avR + 3, 0, Math.PI * 2)
      ctx.stroke()
      drawCircularAvatar(ctx, props.avatarBitmap, avX, avY, avR, props.displayName || props.handle, props.accentColor)

      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.font = `700 16px ${font}`
      const handleMaxW = w - 134 - (props.verified ? 22 : 0)
      const handleTxt = truncateText(ctx, props.handle || props.displayName, handleMaxW)
      ctx.fillStyle = pal.ink
      ctx.fillText(handleTxt, 98, 48)
      if (props.verified) {
        drawVerifiedBadge(ctx, 98 + ctx.measureText(handleTxt).width + 11, 48, 15, '#3897F0')
      }

      ctx.font = `500 13px ${font}`
      ctx.fillStyle = pal.muted
      ctx.fillText(truncateText(ctx, props.displayName, w - 134), 98, 68)

      // 3-column stats strip
      const stats: [string, string][] = [
        [props.postsCount || '248', 'Posts'],
        [props.followersCount || '128K', 'Followers'],
        [props.followingCount || '412', 'Following'],
      ]
      const colW = (w - 56) / 3
      for (let i = 0; i < 3; i++) {
        const sx = 28 + colW * (i + 0.5)
        ctx.textAlign = 'center'
        ctx.font = `800 16px ${font}`
        ctx.fillStyle = pal.ink
        ctx.fillText(truncateText(ctx, stats[i][0], colW - 8), sx, 114)
        ctx.font = `500 11.5px ${font}`
        ctx.fillStyle = pal.muted
        ctx.fillText(stats[i][1], sx, 134)
      }

      // Full-width CTA button
      const btnX = 28
      const btnY = 160
      const btnW = w - 56
      const btnH = 40
      const btnScale = clicked ? 0.94 + 0.06 * pop : 1
      ctx.save()
      ctx.translate(btnX + btnW * 0.5, btnY + btnH * 0.5)
      ctx.scale(btnScale, btnScale)
      ctx.fillStyle = clicked ? pal.activeBg : props.accentColor || '#3897F0'
      drawRoundedRect(ctx, -btnW * 0.5, -btnH * 0.5, btnW, btnH, 10)
      ctx.fill()
      ctx.font = `700 14px ${font}`
      ctx.fillStyle = clicked ? pal.activeInk : '#FFFFFF'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(
        truncateText(ctx, clicked ? props.buttonActiveText : props.buttonIdleText, btnW - 20),
        0,
        0.5,
      )
      ctx.restore()

      if (props.showCursorClick) {
        renderCursorClick(ctx, w - 34, h + 16, w * 0.5 + 16, btnY + btnH * 0.5 + 4, t, clickTime)
      }
      ctx.restore()
    },
  },
  {
    id: 'ig-vertical-follow-card',
    name: 'IG Vertical Card',
    platform: 'instagram',
    category: 'profile',
    defaultDuration: 4.0,
    baseWidth: 300,
    baseHeight: 256,
    defaultPosition: { x: 0.5, y: 0.62 },
    schema: VERTICAL_CARD_SCHEMA,
    defaults: {
      headline: 'Follow Us On Instagram',
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#3897F0',
      theme: 'light',
      borderRadius: 22,
      showCursorClick: true,
      clickAtRatio: 0.5,
    },
    render: (ctx, props, t, duration) => {
      const w = 300
      const h = 256
      const env = clipEnvelope(t, duration)
      const clickTime = duration * Math.min(0.75, Math.max(0.3, props.clickAtRatio))
      const clicked = t >= clickTime
      const pop = clicked ? spring(t - clickTime, { stiffness: 360, damping: 18 }) : 0
      const pal = cardColors(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const r = Math.min(props.borderRadius, 28)

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      const cardTop = 46
      const cardH = h - cardTop - 12
      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.4)'
        ctx.shadowBlur = 26
        ctx.shadowOffsetY = 10
        ctx.fillStyle = pal.bg
        drawRoundedRect(ctx, 14, cardTop, w - 28, cardH, r)
        ctx.fill()
        ctx.restore()
      }

      ctx.fillStyle = pal.bg
      ctx.strokeStyle = pal.border
      ctx.lineWidth = 1.5
      drawRoundedRect(ctx, 14, cardTop, w - 28, cardH, r)
      ctx.fill()
      ctx.stroke()

      // Overlapping centered top avatar
      const avR = 34
      ctx.fillStyle = pal.bg
      ctx.beginPath()
      ctx.arc(w * 0.5, cardTop, avR + 5, 0, Math.PI * 2)
      ctx.fill()
      drawCircularAvatar(ctx, props.avatarBitmap, w * 0.5, cardTop, avR, props.displayName || props.handle, props.accentColor)
      drawPlatformIcon(ctx, 'instagram', w * 0.5 + avR * 0.72, cardTop + avR * 0.68, 22)

      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `700 15.5px ${font}`
      ctx.fillStyle = pal.ink
      ctx.fillText(truncateText(ctx, props.headline || 'Follow Us On Instagram', w - 58), w * 0.5, cardTop + 62)

      ctx.font = `600 13.5px ${font}`
      ctx.fillStyle = pal.muted
      const hTxt = truncateText(ctx, props.handle || '@creator', w - 84)
      ctx.fillText(hTxt, w * 0.5 - (props.verified ? 8 : 0), cardTop + 88)
      if (props.verified) {
        drawVerifiedBadge(ctx, w * 0.5 + ctx.measureText(hTxt).width * 0.5 + 2, cardTop + 88, 14, '#3897F0')
      }

      const btnW = 190
      const btnH = 40
      const btnY = cardTop + 126
      ctx.save()
      ctx.translate(w * 0.5, btnY + btnH * 0.5)
      const s = clicked ? 0.93 + 0.07 * pop : 1
      ctx.scale(s, s)
      ctx.fillStyle = clicked ? pal.activeBg : props.accentColor || '#3897F0'
      drawRoundedRect(ctx, -btnW * 0.5, -btnH * 0.5, btnW, btnH, 20)
      ctx.fill()
      ctx.font = `700 14px ${font}`
      ctx.fillStyle = clicked ? pal.activeInk : '#FFFFFF'
      ctx.fillText(truncateText(ctx, clicked ? props.buttonActiveText : props.buttonIdleText, btnW - 20), 0, 0.5)
      ctx.restore()

      if (props.showCursorClick) {
        renderCursorClick(ctx, w - 26, h + 16, w * 0.5 + 14, btnY + btnH * 0.5 + 4, t, clickTime)
      }
      ctx.restore()
    },
  },
  {
    id: 'ig-profile-grid-popup',
    name: 'IG Profile Grid',
    platform: 'instagram',
    category: 'profile',
    defaultDuration: 4.2,
    baseWidth: 360,
    baseHeight: 286,
    defaultPosition: { x: 0.5, y: 0.6 },
    schema: PROFILE_CARD_SCHEMA,
    defaults: {
      postsCount: '248',
      followersCount: '128K',
      followingCount: '412',
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#3897F0',
      theme: 'dark',
      borderRadius: 20,
      showCursorClick: true,
      clickAtRatio: 0.5,
    },
    render: (ctx, props, t, duration) => {
      const w = 360
      const h = 286
      const env = clipEnvelope(t, duration)
      const clickTime = duration * Math.min(0.75, Math.max(0.3, props.clickAtRatio))
      const clicked = t >= clickTime
      const pop = clicked ? spring(t - clickTime, { stiffness: 360, damping: 18 }) : 0
      const pal = cardColors(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const r = Math.min(props.borderRadius, 28)

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.45)'
        ctx.shadowBlur = 28
        ctx.shadowOffsetY = 12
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

      // Compact header
      drawCircularAvatar(ctx, props.avatarBitmap, 52, 52, 22, props.displayName || props.handle, props.accentColor)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.font = `700 14.5px ${font}`
      ctx.fillStyle = pal.ink
      const hTxt = truncateText(ctx, props.handle || '@creator', 135)
      ctx.fillText(hTxt, 84, 45)
      if (props.verified) {
        drawVerifiedBadge(ctx, 84 + ctx.measureText(hTxt).width + 10, 45, 13.5, '#3897F0')
      }
      ctx.font = `500 11.5px ${font}`
      ctx.fillStyle = pal.muted
      ctx.fillText(
        truncateText(ctx, `${props.postsCount} posts · ${props.followersCount} followers`, 158),
        84,
        63,
      )

      // Top-right Follow CTA
      const btnW = 86
      const btnH = 30
      const btnX = w - 28 - btnW
      const btnY = 37
      ctx.save()
      ctx.translate(btnX + btnW * 0.5, btnY + btnH * 0.5)
      const s = clicked ? 0.92 + 0.08 * pop : 1
      ctx.scale(s, s)
      ctx.fillStyle = clicked ? pal.activeBg : props.accentColor || '#3897F0'
      drawRoundedRect(ctx, -btnW * 0.5, -btnH * 0.5, btnW, btnH, 8)
      ctx.fill()
      ctx.font = `700 12px ${font}`
      ctx.fillStyle = clicked ? pal.activeInk : '#FFFFFF'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(truncateText(ctx, clicked ? props.buttonActiveText : props.buttonIdleText, btnW - 12), 0, 0.5)
      ctx.restore()

      // 3-tile media preview strip
      const gap = 8
      const tileW = (w - 56 - gap * 2) / 3
      const tileH = 166
      const tileY = 90
      const tileAccents = ['#252A36', '#1F2530', '#292434']
      for (let i = 0; i < 3; i++) {
        const tx = 28 + i * (tileW + gap)
        const bmp = props.gridThumbnails[i] ?? null
        const tileU = spring(Math.max(0, t - 0.1 - i * 0.08), { stiffness: 300, damping: 22 })
        ctx.save()
        ctx.translate(tx + tileW * 0.5, tileY + tileH * 0.5)
        ctx.scale(0.88 + 0.12 * tileU, 0.88 + 0.12 * tileU)
        ctx.beginPath()
        ctx.roundRect(-tileW * 0.5, -tileH * 0.5, tileW, tileH, 10)
        ctx.clip()
        if (bmp && bmp.width > 0) {
          const sc = Math.max(tileW / bmp.width, tileH / bmp.height)
          ctx.drawImage(bmp, (-bmp.width * sc) * 0.5, (-bmp.height * sc) * 0.5, bmp.width * sc, bmp.height * sc)
        } else {
          const g = ctx.createLinearGradient(-tileW * 0.5, -tileH * 0.5, tileW * 0.5, tileH * 0.5)
          g.addColorStop(0, tileAccents[i])
          g.addColorStop(1, '#12141A')
          ctx.fillStyle = g
          ctx.fillRect(-tileW * 0.5, -tileH * 0.5, tileW, tileH)
          ctx.fillStyle = 'rgba(255,255,255,0.14)'
          ctx.beginPath()
          ctx.moveTo(-6, -9)
          ctx.lineTo(10, 0)
          ctx.lineTo(-6, 9)
          ctx.closePath()
          ctx.fill()
        }
        ctx.restore()
      }

      if (props.showCursorClick) {
        renderCursorClick(ctx, w - 20, h - 18, btnX + btnW * 0.5 + 4, btnY + btnH * 0.5 + 4, t, clickTime)
      }
      ctx.restore()
    },
  },
  {
    id: 'tiktok-avatar-plus',
    name: 'TikTok Avatar +',
    platform: 'tiktok',
    category: 'profile',
    defaultDuration: 3.4,
    baseWidth: 160,
    baseHeight: 160,
    defaultPosition: { x: 0.82, y: 0.52 },
    schema: AVATAR_BADGE_SCHEMA,
    defaults: {
      accentColor: '#FE2C55',
      clickAtRatio: 0.48,
      scaleShadow: true,
    },
    render: (ctx, props, t, duration) => {
      const w = 160
      const h = 160
      const env = clipEnvelope(t, duration)
      const clickTime = duration * Math.min(0.75, Math.max(0.3, props.clickAtRatio))
      const clicked = t >= clickTime
      const swapPop = clicked ? spring(t - clickTime, { stiffness: 380, damping: 16 }) : 0
      const avR = 46

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 - 6 + env.offsetY)
      ctx.scale(env.scale, env.scale)

      if (props.scaleShadow) {
        ctx.save()
        ctx.shadowColor = 'rgba(0,0,0,0.48)'
        ctx.shadowBlur = 22
        ctx.shadowOffsetY = 8
        ctx.fillStyle = '#FFFFFF'
        ctx.beginPath()
        ctx.arc(0, 0, avR + 3, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }

      drawCircularAvatar(ctx, props.avatarBitmap, 0, 0, avR, props.displayName || props.handle, props.accentColor, '#FFFFFF', 3)

      // Signature bouncing pink + badge -> white/pink checkmark
      const bounce = !clicked ? Math.abs(Math.sin(t * 5.2)) * 4 : 0
      const badgeScale = clicked ? 0.78 + 0.22 * swapPop : 1
      ctx.save()
      ctx.translate(0, avR - bounce)
      ctx.scale(badgeScale, badgeScale)
      ctx.fillStyle = clicked ? '#FFFFFF' : props.accentColor || '#FE2C55'
      ctx.beginPath()
      ctx.arc(0, 0, 15, 0, Math.PI * 2)
      ctx.fill()

      ctx.strokeStyle = clicked ? props.accentColor || '#FE2C55' : '#FFFFFF'
      ctx.lineWidth = 2.8
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      if (clicked) {
        ctx.moveTo(-6, 0.5)
        ctx.lineTo(-1.5, 5)
        ctx.lineTo(6.5, -4.5)
      } else {
        ctx.moveTo(-6, 0)
        ctx.lineTo(6, 0)
        ctx.moveTo(0, -6)
        ctx.lineTo(0, 6)
      }
      ctx.stroke()
      ctx.restore()
      ctx.restore()
    },
  },
  {
    id: 'tiktok-neon-follow',
    name: 'TikTok Dual-Ring',
    platform: 'tiktok',
    category: 'profile',
    defaultDuration: 3.6,
    baseWidth: 260,
    baseHeight: 224,
    defaultPosition: { x: 0.5, y: 0.62 },
    schema: VERTICAL_CARD_SCHEMA,
    defaults: {
      headline: '@creator',
      buttonIdleText: 'FOLLOW ME',
      buttonActiveText: 'FOLLOWING',
      accentColor: '#FE2C55',
      theme: 'dark',
      borderRadius: 24,
      showCursorClick: true,
      clickAtRatio: 0.5,
    },
    render: (ctx, props, t, duration) => {
      const w = 260
      const h = 224
      const env = clipEnvelope(t, duration)
      const clickTime = duration * Math.min(0.75, Math.max(0.3, props.clickAtRatio))
      const clicked = t >= clickTime
      const pop = clicked ? spring(t - clickTime, { stiffness: 360, damping: 16 }) : 0
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`

      ctx.save()
      ctx.globalAlpha *= env.alpha
      ctx.translate(w * 0.5, h * 0.5 + env.offsetY)
      ctx.scale(env.scale, env.scale)
      ctx.translate(-w * 0.5, -h * 0.5)

      const cx = w * 0.5
      const cy = 68
      const avR = 44

      // Dual-tone cyan / magenta offset rings
      ctx.lineWidth = 3.5
      ctx.strokeStyle = '#25F4EE'
      ctx.beginPath()
      ctx.arc(cx - 2.5, cy - 1.5, avR + 4, 0, Math.PI * 2)
      ctx.stroke()

      ctx.strokeStyle = '#FE2C55'
      ctx.beginPath()
      ctx.arc(cx + 2.5, cy + 1.5, avR + 4, 0, Math.PI * 2)
      ctx.stroke()

      drawCircularAvatar(ctx, props.avatarBitmap, cx, cy, avR, props.displayName || props.handle, '#FE2C55')

      // Handle label
      ctx.font = `700 15px ${font}`
      ctx.fillStyle = '#FFFFFF'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.shadowColor = 'rgba(0,0,0,0.65)'
      ctx.shadowBlur = 10
      ctx.fillText(truncateText(ctx, props.handle || '@creator', w - 28), cx, 136)
      ctx.shadowColor = 'transparent'

      // CTA Pill
      const btnW = 172
      const btnH = 40
      const btnY = 160
      ctx.save()
      ctx.translate(cx, btnY + btnH * 0.5)
      const sc = clicked ? 0.92 + 0.08 * pop : 1
      ctx.scale(sc, sc)
      ctx.fillStyle = clicked ? '#242731' : props.accentColor || '#FE2C55'
      drawRoundedRect(ctx, -btnW * 0.5, -btnH * 0.5, btnW, btnH, 20)
      ctx.fill()
      ctx.font = `800 13.5px ${font}`
      ctx.fillStyle = '#FFFFFF'
      ctx.fillText(truncateText(ctx, clicked ? props.buttonActiveText : props.buttonIdleText, btnW - 20), 0, 0.5)
      ctx.restore()

      if (props.showCursorClick) {
        renderCursorClick(ctx, w - 24, h + 16, cx + 16, btnY + btnH * 0.5 + 4, t, clickTime)
      }
      ctx.restore()
    },
  },
  {
    id: 'tiktok-profile-card',
    name: 'TikTok Profile Card',
    platform: 'tiktok',
    category: 'profile',
    defaultDuration: 4.0,
    baseWidth: 360,
    baseHeight: 236,
    defaultPosition: { x: 0.5, y: 0.64 },
    schema: PROFILE_CARD_SCHEMA,
    defaults: {
      postsCount: '184',
      followersCount: '640K',
      followingCount: '14.2M',
      buttonIdleText: 'Follow',
      buttonActiveText: 'Following',
      accentColor: '#FE2C55',
      theme: 'dark',
      borderRadius: 20,
      showCursorClick: true,
      clickAtRatio: 0.5,
    },
    render: (ctx, props, t, duration) => {
      const w = 360
      const h = 236
      const env = clipEnvelope(t, duration)
      const clickTime = duration * Math.min(0.75, Math.max(0.3, props.clickAtRatio))
      const clicked = t >= clickTime
      const pop = clicked ? spring(t - clickTime, { stiffness: 360, damping: 18 }) : 0
      const pal = cardColors(props)
      const font = `"${props.fontFamily || 'Plus Jakarta Sans'}", sans-serif`
      const r = Math.min(props.borderRadius, 28)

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

      drawCircularAvatar(ctx, props.avatarBitmap, 58, 58, 26, props.displayName || props.handle, '#FE2C55')
      drawPlatformIcon(ctx, 'tiktok', 76, 76, 18)

      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.font = `700 16px ${font}`
      ctx.fillStyle = pal.ink
      const maxH = w - 134 - (props.verified ? 22 : 0)
      const handleTxt = truncateText(ctx, props.handle || '@creator', maxH)
      ctx.fillText(handleTxt, 98, 50)
      if (props.verified) {
        drawVerifiedBadge(ctx, 98 + ctx.measureText(handleTxt).width + 10, 50, 14.5, '#20D5EC')
      }
      ctx.font = `500 12.5px ${font}`
      ctx.fillStyle = pal.muted
      ctx.fillText(truncateText(ctx, props.displayName, w - 134), 98, 70)

      const stats: [string, string][] = [
        [props.postsCount || '184', 'Following'],
        [props.followersCount || '640K', 'Followers'],
        [props.followingCount || '14.2M', 'Likes'],
      ]
      const colW = (w - 56) / 3
      for (let i = 0; i < 3; i++) {
        const sx = 28 + colW * (i + 0.5)
        ctx.textAlign = 'center'
        ctx.font = `800 16px ${font}`
        ctx.fillStyle = pal.ink
        ctx.fillText(truncateText(ctx, stats[i][0], colW - 8), sx, 118)
        ctx.font = `500 11.5px ${font}`
        ctx.fillStyle = pal.muted
        ctx.fillText(stats[i][1], sx, 138)
      }

      const btnW = w - 56
      const btnH = 40
      const btnY = 166
      ctx.save()
      ctx.translate(w * 0.5, btnY + btnH * 0.5)
      const s = clicked ? 0.93 + 0.07 * pop : 1
      ctx.scale(s, s)
      ctx.fillStyle = clicked ? pal.activeBg : props.accentColor || '#FE2C55'
      drawRoundedRect(ctx, -btnW * 0.5, -btnH * 0.5, btnW, btnH, 10)
      ctx.fill()
      ctx.font = `700 14px ${font}`
      ctx.fillStyle = clicked ? pal.activeInk : '#FFFFFF'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(truncateText(ctx, clicked ? props.buttonActiveText : props.buttonIdleText, btnW - 20), 0, 0.5)
      ctx.restore()

      if (props.showCursorClick) {
        renderCursorClick(ctx, w - 34, h + 16, w * 0.5 + 18, btnY + btnH * 0.5 + 4, t, clickTime)
      }
      ctx.restore()
    },
  },
]
