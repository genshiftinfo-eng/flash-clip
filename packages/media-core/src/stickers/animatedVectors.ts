// Animated Vector Callouts & Frame-Accurate dotLottie Export Adapter
// Sources:
// - Phosphor Icons Core (@phosphor-icons/react, MIT)
// - Pqoqubbw Animated Lucide (MIT)
// - AnimateIcons (MIT)
// - Its Hover (MIT — choreographed vector micro-animations)
// - dotLottie Web (@lottiefiles/dotlottie-web, MIT)

import type { DotLottie } from '@lottiefiles/dotlottie-web'

export type AnimatedVectorSpec = {
  id: string
  name: string
  category: 'Callout' | 'Arrow' | 'Badge' | 'Reaction' | 'Indicator'
  source: 'phosphor' | 'pqoqubbw-lucide' | 'animateicons' | 'its-hover'
  license: 'MIT'
  durationSec: number
  svgTemplate: string
}

// Every animated SVG uses CSS custom property `--d` (negative animation-delay in seconds)
// with `animation-play-state: paused` during WebCodecs export for 100% deterministic frame capture.
export const ANIMATED_VECTORS: readonly AnimatedVectorSpec[] = [
  {
    id: 'vec-pulse-arrow-right',
    name: 'Pulse Arrow Right',
    category: 'Arrow',
    source: 'its-hover',
    license: 'MIT',
    durationSec: 1.2,
    svgTemplate: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><style>@keyframes qlSlide{0%,100%{transform:translateX(0)}50%{transform:translateX(7px)}}.m{animation:qlSlide 1.2s ease-in-out infinite;animation-delay:var(--d,0s);animation-play-state:var(--ps,running)}</style><g class="m" stroke="#8DB5FD" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 32h34"/><path d="M36 20l12 12-12 12"/></g></svg>`,
  },
  {
    id: 'vec-draw-check',
    name: 'Stroke Draw Check',
    category: 'Indicator',
    source: 'pqoqubbw-lucide',
    license: 'MIT',
    durationSec: 1.0,
    svgTemplate: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><style>@keyframes qlDraw{0%{stroke-dashoffset:64}100%{stroke-dashoffset:0}}.m{stroke-dasharray:64;animation:qlDraw 1s cubic-bezier(.22,1,.36,1) both;animation-delay:var(--d,0s);animation-play-state:var(--ps,running)}</style><circle cx="32" cy="32" r="24" stroke="#34D399" stroke-width="3.5"/><path class="m" d="M21 33l8 8 15-16" stroke="#34D399" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  },
  {
    id: 'vec-radar-ping',
    name: 'Focus Radar Ping',
    category: 'Callout',
    source: 'animateicons',
    license: 'MIT',
    durationSec: 1.4,
    svgTemplate: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><style>@keyframes qlPing{0%{transform:scale(.55);opacity:1}100%{transform:scale(1.25);opacity:0}}.r{transform-origin:32px 32px;animation:qlPing 1.4s ease-out infinite;animation-delay:var(--d,0s);animation-play-state:var(--ps,running)}</style><circle class="r" cx="32" cy="32" r="20" stroke="#F6C945" stroke-width="3"/><circle cx="32" cy="32" r="7" fill="#F6C945"/></svg>`,
  },
  {
    id: 'vec-bell-ring',
    name: 'Subscribe Bell Ring',
    category: 'Reaction',
    source: 'its-hover',
    license: 'MIT',
    durationSec: 1.0,
    svgTemplate: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><style>@keyframes qlRing{0%,100%{transform:rotate(0)}20%{transform:rotate(14deg)}40%{transform:rotate(-12deg)}60%{transform:rotate(8deg)}80%{transform:rotate(-5deg)}}.b{transform-origin:32px 14px;animation:qlRing 1s ease-in-out infinite;animation-delay:var(--d,0s);animation-play-state:var(--ps,running)}</style><g class="b" stroke="#F1F4F6" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 40h28l-3-5V27a11 11 0 10-22 0v8l-3 5z"/><path d="M27 46a5 5 0 0010 0"/></g></svg>`,
  },
  {
    id: 'vec-live-dot',
    name: 'Broadcast Live Badge',
    category: 'Badge',
    source: 'phosphor',
    license: 'MIT',
    durationSec: 1.2,
    svgTemplate: `<svg viewBox="0 0 96 36" fill="none" xmlns="http://www.w3.org/2000/svg"><style>@keyframes qlBlink{0%,100%{opacity:1}50%{opacity:.25}}.d{animation:qlBlink 1.2s ease-in-out infinite;animation-delay:var(--d,0s);animation-play-state:var(--ps,running)}</style><rect x="2" y="2" width="92" height="32" rx="8" fill="#111417" fill-opacity=".86" stroke="#EF4444" stroke-width="2"/><circle class="d" cx="20" cy="18" r="5" fill="#EF4444"/><text x="34" y="23" fill="#F1F4F6" font-family="Inter,sans-serif" font-size="14" font-weight="700" letter-spacing="1.2">LIVE</text></svg>`,
  },
  {
    id: 'vec-curved-pointer',
    name: 'Curved Callout Arrow',
    category: 'Arrow',
    source: 'pqoqubbw-lucide',
    license: 'MIT',
    durationSec: 1.1,
    svgTemplate: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><style>@keyframes qlArc{0%{stroke-dashoffset:80}100%{stroke-dashoffset:0}}.a{stroke-dasharray:80;animation:qlArc 1.1s ease-out both;animation-delay:var(--d,0s);animation-play-state:var(--ps,running)}</style><path class="a" d="M12 46C16 24 32 16 50 20m0 0l-9-7m9 7l-8 8" stroke="#F6C945" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  },
]

// Freezes any animated SVG at an exact timeline timestamp via negative CSS `--d` delay
export function freezeAnimatedSvgAtTime(svgTemplate: string, timeSec: number, durationSec = 1.2): string {
  const clamped = ((timeSec % durationSec) + durationSec) % durationSec
  return svgTemplate.replace('<svg ', `<svg style="--d:${(-clamped).toFixed(4)}s;--ps:paused" `)
}

// Frame-exact dotLottie Web (WASM) controller hooked into renderFrame(timeSec) via setFrame()
export class LottieFrameController {
  private instance: DotLottie | null = null
  private totalFrames = 0
  private fps = 60

  async mount(canvas: HTMLCanvasElement, src: string): Promise<void> {
    const mod = await import('@lottiefiles/dotlottie-web')
    this.dispose()
    await new Promise<void>((resolve, reject) => {
      const player = new mod.DotLottie({
        canvas,
        src,
        autoplay: false,
        loop: true,
      })
      player.addEventListener('load', () => {
        this.totalFrames = Math.max(1, player.totalFrames || 60)
        this.fps = 60
        resolve()
      })
      player.addEventListener('loadError', () => {
        reject(new Error(`Failed to load dotLottie sticker: ${src}`))
      })
      this.instance = player
    })
  }

  renderAtTime(timeSec: number): void {
    if (!this.instance || !this.totalFrames) return
    const frame = ((timeSec * this.fps) % this.totalFrames + this.totalFrames) % this.totalFrames
    this.instance.setFrame(frame)
  }

  dispose(): void {
    if (this.instance) {
      this.instance.destroy()
      this.instance = null
    }
    this.totalFrames = 0
  }
}
