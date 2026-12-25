export type MotionQuality = 'high' | 'balanced' | 'essential'

export const MOTION_DURATION = {
  immediate: 80,
  hover: 120,
  micro: 180,
  standard: 240,
  transform: 320,
  page: 450,
  entrance: 600,
  ambient: 28000,
} as const

export const MOTION_EASE = {
  standard: 'cubic-bezier(0.2, 0, 0, 1)',
  entrance: 'cubic-bezier(0.16, 1, 0.3, 1)',
  exit: 'cubic-bezier(0.4, 0, 1, 1)',
  emphasized: 'cubic-bezier(0.22, 1, 0.36, 1)',
} as const

export const HERO_CHOREOGRAPHY = {
  background: { delay: 0, duration: 600 },
  navigation: { delay: 0, duration: 350 },
  tagline: { delay: 30, duration: 350 },
  heading: { delay: 60, duration: 450 },
  linkInput: { delay: 100, duration: 450 },
  secondaryActions: { delay: 140, duration: 350 },
  templates: { delay: 180, duration: 400 },
} as const

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function isCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(pointer: coarse)').matches
}

export function detectInitialMotionQuality(): MotionQuality {
  if (typeof window === 'undefined') return 'essential'
  if (prefersReducedMotion()) return 'essential'

  const nav = navigator as Navigator & {
    deviceMemory?: number
    connection?: { saveData?: boolean }
  }

  if (nav.connection?.saveData) return 'essential'

  const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 4
  const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8
  const mobile = isCoarsePointer()

  if (cores <= 2 || mem <= 2) return 'essential'
  if (mobile || cores <= 4 || mem <= 4) return 'balanced'

  // Verify WebGL availability cleanly without keeping a context alive
  try {
    const probe = document.createElement('canvas')
    const gl =
      probe.getContext('webgl2', { powerPreference: 'high-performance', antialias: false }) ||
      probe.getContext('webgl', { powerPreference: 'high-performance', antialias: false })
    if (!gl) return 'balanced'
    const lose = gl.getExtension('WEBGL_lose_context')
    lose?.loseContext()
    return 'high'
  } catch {
    return 'balanced'
  }
}

export function downgradeMotionQuality(current: MotionQuality): MotionQuality {
  if (current === 'high') return 'balanced'
  return 'essential'
}
