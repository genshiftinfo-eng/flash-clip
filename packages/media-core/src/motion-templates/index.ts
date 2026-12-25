// Editorial Motion Graphics, Overlays & Documentary Templates Scene Graph
// Adapted from MIT sources:
// - Opus Motion Library (lower thirds, stat counters, word-slam hooks, animated data charts, map callouts)
// - GiveMotion Engine (zero-dependency HTML/CSS-to-Canvas frame-accurate compositions)
// - Motion Canvas (Vox-style documentary diagrams, timeline callouts, camera-rigged infographics)

export type MotionTemplateCategory =
  | 'Lower Third'
  | 'Stat Counter'
  | 'Word Slam'
  | 'Data Chart'
  | 'Map Callout'
  | 'Documentary'

export type MotionTemplateParams = {
  text: string
  subtitle?: string
  accentColor: string
  duration: number
  position: { x: number; y: number }
  statTarget?: number
  statSuffix?: string
  chartValues?: number[]
}

export type MotionTemplateSpec = {
  id: string
  name: string
  category: MotionTemplateCategory
  source: 'opus-motion' | 'givemotion' | 'motion-canvas'
  license: 'MIT'
  thumbPath: string
  defaults: MotionTemplateParams
}

export const MOTION_TEMPLATE_LIBRARY: readonly MotionTemplateSpec[] = [
  {
    id: 'vox-lower-third',
    name: 'Vox Editorial Lower Third',
    category: 'Lower Third',
    source: 'opus-motion',
    license: 'MIT',
    thumbPath: 'templates/thumbs/vox-lower-third.webp',
    defaults: {
      text: 'DR. ELENA VANCE',
      subtitle: 'Orbital Dynamics Lead · ESA',
      accentColor: '#F6C945',
      duration: 4.0,
      position: { x: 0.08, y: 0.82 },
    },
  },
  {
    id: 'apple-clean-lower-third',
    name: 'Minimalist Slate Lower Third',
    category: 'Lower Third',
    source: 'givemotion',
    license: 'MIT',
    thumbPath: 'templates/thumbs/apple-clean-lower-third.webp',
    defaults: {
      text: 'Alex Rivera',
      subtitle: 'Principal Cinematographer',
      accentColor: '#8DB5FD',
      duration: 3.5,
      position: { x: 0.07, y: 0.84 },
    },
  },
  {
    id: 'vox-stat-counter',
    name: 'Vox Stat Counter',
    category: 'Stat Counter',
    source: 'opus-motion',
    license: 'MIT',
    thumbPath: 'templates/thumbs/vox-stat-counter.webp',
    defaults: {
      text: 'FRAME ACCURACY',
      subtitle: 'Browser WebCodecs Pipeline',
      accentColor: '#8DB5FD',
      duration: 3.0,
      position: { x: 0.5, y: 0.5 },
      statTarget: 60,
      statSuffix: ' FPS',
    },
  },
  {
    id: 'opus-growth-kpi',
    name: 'KPI Metric Counter',
    category: 'Stat Counter',
    source: 'opus-motion',
    license: 'MIT',
    thumbPath: 'templates/thumbs/opus-growth-kpi.webp',
    defaults: {
      text: 'RENDER SPEEDUP',
      subtitle: 'Hardware GPU Acceleration',
      accentColor: '#34D399',
      duration: 3.0,
      position: { x: 0.5, y: 0.48 },
      statTarget: 12,
      statSuffix: '×',
    },
  },
  {
    id: 'opus-word-slam',
    name: 'Word Slam Hook',
    category: 'Word Slam',
    source: 'opus-motion',
    license: 'MIT',
    thumbPath: 'templates/thumbs/opus-word-slam.webp',
    defaults: {
      text: 'STOP SCROLLING',
      subtitle: 'WATCH THIS CUT',
      accentColor: '#FFFFFF',
      duration: 2.2,
      position: { x: 0.5, y: 0.5 },
    },
  },
  {
    id: 'givemotion-chapter-card',
    name: 'Chapter Title Card',
    category: 'Word Slam',
    source: 'givemotion',
    license: 'MIT',
    thumbPath: 'templates/thumbs/givemotion-chapter-card.webp',
    defaults: {
      text: 'CHAPTER 01',
      subtitle: 'THE SILENT ORBIT',
      accentColor: '#8DB5FD',
      duration: 3.0,
      position: { x: 0.5, y: 0.5 },
    },
  },
  {
    id: 'opus-bar-chart',
    name: 'Animated Bar Chart',
    category: 'Data Chart',
    source: 'opus-motion',
    license: 'MIT',
    thumbPath: 'templates/thumbs/opus-bar-chart.webp',
    defaults: {
      text: 'RETENTION BY SECOND',
      subtitle: 'First 15s Hook Comparison',
      accentColor: '#8DB5FD',
      duration: 4.5,
      position: { x: 0.5, y: 0.52 },
      chartValues: [0.95, 0.88, 0.81, 0.76, 0.74],
    },
  },
  {
    id: 'mc-timeline-callout',
    name: 'Documentary Timeline Callout',
    category: 'Documentary',
    source: 'motion-canvas',
    license: 'MIT',
    thumbPath: 'templates/thumbs/mc-timeline-callout.webp',
    defaults: {
      text: 'JULY 20, 1969',
      subtitle: 'Sea of Tranquility Touchdown',
      accentColor: '#F6C945',
      duration: 4.0,
      position: { x: 0.14, y: 0.2 },
    },
  },
  {
    id: 'mc-map-pin-callout',
    name: 'Map Coordinate Callout',
    category: 'Map Callout',
    source: 'motion-canvas',
    license: 'MIT',
    thumbPath: 'templates/thumbs/mc-map-pin-callout.webp',
    defaults: {
      text: 'TYCHO CRATER',
      subtitle: '43.31° S · 11.36° W',
      accentColor: '#8DB5FD',
      duration: 4.0,
      position: { x: 0.62, y: 0.42 },
    },
  },
  {
    id: 'mc-diagram-node',
    name: 'Camera-Rigged Diagram Node',
    category: 'Documentary',
    source: 'motion-canvas',
    license: 'MIT',
    thumbPath: 'templates/thumbs/mc-diagram-node.webp',
    defaults: {
      text: 'ZERO-COPY PIPELINE',
      subtitle: 'WebGL2 → WebCodecs → MP4',
      accentColor: '#38BDF8',
      duration: 4.0,
      position: { x: 0.5, y: 0.76 },
    },
  },
]

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * Math.max(0, t))
}

export function renderMotionTemplate(
  ctx: CanvasRenderingContext2D,
  templateId: string,
  overrides: Partial<MotionTemplateParams>,
  localTimeSec: number,
  w: number,
  h: number,
): void {
  const spec = MOTION_TEMPLATE_LIBRARY.find((m) => m.id === templateId)
  if (!spec) return
  const p: MotionTemplateParams = {
    ...spec.defaults,
    ...overrides,
    position: overrides.position ?? spec.defaults.position,
  }
  if (localTimeSec < 0 || localTimeSec > p.duration) return

  const enter = easeOutExpo(Math.min(1, localTimeSec / 0.45))
  const exit = localTimeSec > p.duration - 0.35 ? Math.max(0, (p.duration - localTimeSec) / 0.35) : 1
  const alpha = Math.max(0, Math.min(1, enter * exit))

  ctx.save()
  ctx.globalAlpha = alpha

  const scale = Math.min(w, h) / 1080
  const px = p.position.x * w
  const py = p.position.y * h

  if (spec.category === 'Stat Counter') {
    const val = Math.round((p.statTarget ?? 100) * easeOutExpo(Math.min(1, localTimeSec / 1.1)))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = p.accentColor
    ctx.font = `700 ${Math.round(112 * scale)}px Inter, system-ui, sans-serif`
    ctx.fillText(`${val}${p.statSuffix ?? ''}`, px, py - 18 * scale)
    ctx.fillStyle = '#F1F4F6'
    ctx.font = `600 ${Math.round(28 * scale)}px Inter, system-ui, sans-serif`
    ctx.fillText(p.text, px, py + 52 * scale)
    if (p.subtitle) {
      ctx.fillStyle = 'rgba(241,244,246,0.72)'
      ctx.font = `400 ${Math.round(20 * scale)}px Inter, system-ui, sans-serif`
      ctx.fillText(p.subtitle, px, py + 84 * scale)
    }
  } else if (spec.category === 'Data Chart') {
    const vals = p.chartValues ?? [0.8, 0.65, 0.9, 0.72]
    const boxW = 460 * scale
    const boxH = 220 * scale
    const left = px - boxW / 2
    const top = py - boxH / 2
    ctx.fillStyle = 'rgba(11,14,17,0.82)'
    ctx.fillRect(left, top, boxW, boxH)
    ctx.fillStyle = '#F1F4F6'
    ctx.font = `600 ${Math.round(22 * scale)}px Inter, system-ui, sans-serif`
    ctx.fillText(p.text, left + 22 * scale, top + 34 * scale)
    const barGap = 18 * scale
    const barW = (boxW - 44 * scale - barGap * (vals.length - 1)) / vals.length
    vals.forEach((v, i) => {
      const grow = easeOutExpo(Math.min(1, Math.max(0, (localTimeSec - i * 0.08) / 0.65)))
      const bh = v * 118 * scale * grow
      const bx = left + 22 * scale + i * (barW + barGap)
      const by = top + boxH - 24 * scale - bh
      ctx.fillStyle = p.accentColor
      ctx.fillRect(bx, by, barW, bh)
    })
  } else if (spec.category === 'Word Slam') {
    const slamScale = 1 + (1 - enter) * 0.35
    ctx.translate(px, py)
    ctx.scale(slamScale, slamScale)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = p.accentColor
    ctx.font = `800 ${Math.round(92 * scale)}px Inter, system-ui, sans-serif`
    ctx.fillText(p.text, 0, 0)
    if (p.subtitle) {
      ctx.fillStyle = 'rgba(241,244,246,0.78)'
      ctx.font = `500 ${Math.round(24 * scale)}px Inter, system-ui, sans-serif`
      ctx.fillText(p.subtitle, 0, 62 * scale)
    }
  } else {
    // Lower Third / Documentary / Map Callout
    const slideX = (1 - enter) * -28 * scale
    const padX = 20 * scale
    const boxH = 84 * scale
    const boxW = 420 * scale
    ctx.fillStyle = 'rgba(11,14,17,0.84)'
    ctx.fillRect(px + slideX, py - boxH / 2, boxW, boxH)
    ctx.fillStyle = p.accentColor
    ctx.fillRect(px + slideX, py - boxH / 2, 5 * scale, boxH)
    ctx.fillStyle = '#F1F4F6'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.font = `600 ${Math.round(28 * scale)}px Inter, system-ui, sans-serif`
    ctx.fillText(p.text, px + slideX + padX, py - 12 * scale)
    if (p.subtitle) {
      ctx.fillStyle = 'rgba(241,244,246,0.72)'
      ctx.font = `400 ${Math.round(18 * scale)}px Inter, system-ui, sans-serif`
      ctx.fillText(p.subtitle, px + slideX + padX, py + 18 * scale)
    }
  }

  ctx.restore()
}
