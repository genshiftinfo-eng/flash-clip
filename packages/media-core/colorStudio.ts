import { clamp, type ColorGrade, type ColorPresetId } from '../shared/model'

export type Lut3DData = {
  title: string
  size: number
  domainMin: [number, number, number]
  domainMax: [number, number, number]
  // Packed RGBA8 (size^3 * 4) for universal WebGL2 TEXTURE_3D gl.LINEAR trilinear interpolation
  data: Uint8Array
}

export type ColorPresetMeta = {
  id: ColorPresetId
  name: string
  tag: string
  defaults: Partial<ColorGrade>
}

export const DEFAULT_COLOR_GRADE: ColorGrade = {
  enabled: false,
  preset: 'none',
  lutIntensity: 0.85,
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  halation: 0,
  halationThreshold: 0.74,
  bloom: 0,
  bloomThreshold: 0.7,
  grain: 0,
  vignette: 0,
}

export const COLOR_PRESETS: readonly ColorPresetMeta[] = [
  {
    id: 'kodak-500t',
    name: 'Kodak 500T',
    tag: 'Tungsten',
    defaults: {
      lutIntensity: 0.88,
      contrast: 0.08,
      halation: 0.58,
      halationThreshold: 0.72,
      bloom: 0.32,
      bloomThreshold: 0.7,
      grain: 0.24,
      vignette: 0.22,
    },
  },
  {
    id: 'fuji-2383',
    name: 'Fuji 2383',
    tag: 'Print Film',
    defaults: {
      lutIntensity: 0.9,
      contrast: 0.12,
      halation: 0.36,
      halationThreshold: 0.76,
      bloom: 0.24,
      bloomThreshold: 0.74,
      grain: 0.18,
      vignette: 0.18,
    },
  },
  {
    id: 'gold-chrome',
    name: 'Warm Chrome',
    tag: '16mm Amber',
    defaults: {
      lutIntensity: 0.92,
      temperature: 0.18,
      halation: 0.65,
      halationThreshold: 0.68,
      bloom: 0.42,
      bloomThreshold: 0.66,
      grain: 0.3,
      vignette: 0.28,
    },
  },
  {
    id: 'bleach-bypass',
    name: 'Bleach Bypass',
    tag: 'Silver',
    defaults: {
      lutIntensity: 0.86,
      contrast: 0.2,
      saturation: -0.25,
      halation: 0.28,
      halationThreshold: 0.78,
      bloom: 0.36,
      bloomThreshold: 0.72,
      grain: 0.28,
      vignette: 0.32,
    },
  },
  {
    id: 'noir-tri-x',
    name: 'Tri-X 400',
    tag: 'Monochrome',
    defaults: {
      lutIntensity: 1.0,
      contrast: 0.16,
      halation: 0.18,
      halationThreshold: 0.78,
      bloom: 0.45,
      bloomThreshold: 0.68,
      grain: 0.38,
      vignette: 0.35,
    },
  },
  {
    id: 'none',
    name: 'Rec.709 Clean',
    tag: 'Neutral',
    defaults: {
      lutIntensity: 0,
      exposure: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      halation: 0,
      bloom: 0,
      grain: 0,
      vignette: 0,
    },
  },
] as const

export function createColorPreset(presetId: ColorPresetId, base?: Partial<ColorGrade>): ColorGrade {
  const meta = COLOR_PRESETS.find((p) => p.id === presetId) ?? COLOR_PRESETS[0]
  return {
    ...DEFAULT_COLOR_GRADE,
    ...base,
    ...meta.defaults,
    preset: meta.id,
    enabled: presetId !== 'none' || Boolean(base?.customLutId),
    customLutId: undefined,
    customLutName: undefined,
  }
}

export function isColorGradeActive(grade?: ColorGrade): boolean {
  if (!grade || !grade.enabled) return false
  return (
    (grade.preset !== 'none' && grade.lutIntensity > 0.001) ||
    (Boolean(grade.customLutId) && grade.lutIntensity > 0.001) ||
    Math.abs(grade.exposure) > 0.005 ||
    Math.abs(grade.contrast) > 0.005 ||
    Math.abs(grade.saturation) > 0.005 ||
    Math.abs(grade.temperature) > 0.005 ||
    grade.halation > 0.005 ||
    grade.bloom > 0.005 ||
    grade.grain > 0.005 ||
    grade.vignette > 0.005
  )
}

// Parse standard Adobe IRIDAS .cube 3D LUT text (17^3, 33^3, 65^3) into RGBA8 Uint8Array for WebGL2 TEXTURE_3D.
export function parseCubeLut(rawText: string, fallbackTitle = 'Custom LUT'): Lut3DData {
  const lines = rawText.replace(/^\uFEFF/, '').split(/\r?\n/)
  let title = fallbackTitle
  let size = 0
  let domainMin: [number, number, number] = [0, 0, 0]
  let domainMax: [number, number, number] = [1, 1, 1]
  const floats: number[] = []

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('TITLE')) {
      const m = /^TITLE\s+"?([^"]*)"?$/i.exec(line)
      if (m && m[1].trim()) title = m[1].trim()
      continue
    }
    if (line.startsWith('LUT_1D_SIZE')) {
      throw new Error('Only 3D .cube LUTs (LUT_3D_SIZE) are supported.')
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      const parts = line.split(/\s+/)
      const parsed = parseInt(parts[1] || '', 10)
      if (!Number.isInteger(parsed) || parsed < 2 || parsed > 65) {
        throw new Error('Invalid LUT_3D_SIZE. Supported sizes range from 2 to 65.')
      }
      size = parsed
      continue
    }
    if (line.startsWith('DOMAIN_MIN')) {
      const p = line.split(/\s+/).slice(1).map(Number)
      if (p.length >= 3 && p.every(Number.isFinite)) domainMin = [p[0], p[1], p[2]]
      continue
    }
    if (line.startsWith('DOMAIN_MAX')) {
      const p = line.split(/\s+/).slice(1).map(Number)
      if (p.length >= 3 && p.every(Number.isFinite)) domainMax = [p[0], p[1], p[2]]
      continue
    }
    // Skip any other metadata keywords
    if (/^[A-Z_]+\b/.test(line)) continue

    const parts = line.split(/\s+/)
    if (parts.length >= 3) {
      const r = Number(parts[0])
      const g = Number(parts[1])
      const b = Number(parts[2])
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        floats.push(r, g, b)
      }
    }
  }

  if (!size) {
    throw new Error('Missing LUT_3D_SIZE header in .cube file.')
  }
  const expected = size * size * size
  const actual = floats.length / 3
  if (actual !== expected) {
    throw new Error(`Expected ${expected} RGB entries for ${size}x${size}x${size} LUT, found ${actual}.`)
  }

  const data = new Uint8Array(expected * 4)
  for (let i = 0; i < expected; i++) {
    const r = clamp(floats[i * 3], 0, 1)
    const g = clamp(floats[i * 3 + 1], 0, 1)
    const b = clamp(floats[i * 3 + 2], 0, 1)
    data[i * 4] = Math.round(r * 255)
    data[i * 4 + 1] = Math.round(g * 255)
    data[i * 4 + 2] = Math.round(b * 255)
    data[i * 4 + 3] = 255
  }

  return { title, size, domainMin, domainMax, data }
}

function filmSCurve(x: number, toe = 0.03, shoulder = 0.98, power = 1.15): number {
  const t = clamp(x, 0, 1)
  const s = t < 0.5 ? 0.5 * Math.pow(2 * t, power) : 1 - 0.5 * Math.pow(2 * (1 - t), power)
  return clamp(toe + (shoulder - toe) * s, 0, 1)
}

function transformPresetRgb(preset: ColorPresetId, r: number, g: number, b: number): [number, number, number] {
  if (preset === 'none') return [r, g, b]

  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const shadowW = Math.pow(clamp(1 - luma, 0, 1), 1.65)
  const highlightW = Math.pow(clamp(luma, 0, 1), 1.45)
  const midW = clamp(4 * luma * (1 - luma), 0, 1)

  switch (preset) {
    case 'kodak-500t': {
      // Tungsten motion-picture negative: cool cyan-slate shadows, warm amber highlights, rich S-curve
      let nr = filmSCurve(r, 0.024, 0.985, 1.18)
      let ng = filmSCurve(g, 0.022, 0.98, 1.16)
      let nb = filmSCurve(b, 0.032, 0.97, 1.14)
      // Shadow teal-blue lift
      nr += shadowW * -0.028
      ng += shadowW * 0.014
      nb += shadowW * 0.068
      // Highlight tungsten gold push
      nr += highlightW * 0.088
      ng += highlightW * 0.034
      nb += highlightW * -0.064
      // Subtle filmic midtone warmth
      nr += midW * 0.02
      ng += midW * 0.005
      return [clamp(nr, 0, 1), clamp(ng, 0, 1), clamp(nb, 0, 1)]
    }
    case 'fuji-2383': {
      // Classic 2383 print film: deep teal shadows, crisp contrast, natural skin warmth, emerald greens
      let nr = filmSCurve(r, 0.015, 0.99, 1.24)
      let ng = filmSCurve(g, 0.018, 0.985, 1.22)
      let nb = filmSCurve(b, 0.022, 0.975, 1.2)
      nr += shadowW * -0.045 + highlightW * 0.06
      ng += shadowW * 0.024 + highlightW * 0.022
      nb += shadowW * 0.055 - highlightW * 0.05
      return [clamp(nr, 0, 1), clamp(ng, 0, 1), clamp(nb, 0, 1)]
    }
    case 'gold-chrome': {
      // Vintage 16mm sunlit amber chrome: warm bronze shadows, golden creamy highlights
      let nr = filmSCurve(r, 0.038, 0.99, 1.14)
      let ng = filmSCurve(g, 0.026, 0.96, 1.15)
      let nb = filmSCurve(b, 0.016, 0.88, 1.18)
      nr += shadowW * 0.055 + highlightW * 0.11 + midW * 0.04
      ng += shadowW * 0.018 + highlightW * 0.052 + midW * 0.012
      nb += shadowW * -0.025 - highlightW * 0.085 - midW * 0.035
      return [clamp(nr, 0, 1), clamp(ng, 0, 1), clamp(nb, 0, 1)]
    }
    case 'bleach-bypass': {
      // Silver-retention bleach bypass: punchy metallic contrast, desaturated cool steel cast
      const desat = 0.58
      const sr = r * (1 - desat) + luma * desat
      const sg = g * (1 - desat) + luma * desat
      const sb = b * (1 - desat) + luma * desat
      let nr = filmSCurve(sr, 0.01, 0.995, 1.38)
      let ng = filmSCurve(sg, 0.012, 0.995, 1.36)
      let nb = filmSCurve(sb, 0.018, 1.0, 1.34)
      nr += shadowW * -0.018 - highlightW * 0.012
      ng += shadowW * 0.006 + highlightW * 0.008
      nb += shadowW * 0.034 + highlightW * 0.042
      return [clamp(nr, 0, 1), clamp(ng, 0, 1), clamp(nb, 0, 1)]
    }
    case 'noir-tri-x': {
      // Classic Kodak Tri-X 400 silver gelatin print with velvety matte blacks & selenium highlight tint
      const tone = filmSCurve(luma, 0.025, 0.99, 1.28)
      const nr = clamp(tone + highlightW * 0.015 - shadowW * 0.008, 0, 1)
      const ng = clamp(tone + highlightW * 0.01, 0, 1)
      const nb = clamp(tone - highlightW * 0.01 + shadowW * 0.016, 0, 1)
      return [nr, ng, nb]
    }
  }
}

const presetCache = new Map<string, Lut3DData>()

// Procedurally generate a real 3D LUT cube (in Adobe IRIDAS B-outer, G-middle, R-inner layout)
// for hardware WebGL2 TEXTURE_3D trilinear lookup.
export function generatePresetLut3D(preset: ColorPresetId, size = 17): Lut3DData {
  const key = `${preset}:${size}`
  const cached = presetCache.get(key)
  if (cached) return cached

  const data = new Uint8Array(size * size * size * 4)
  const inv = 1 / (size - 1)
  let ptr = 0
  for (let bIdx = 0; bIdx < size; bIdx++) {
    const b = bIdx * inv
    for (let gIdx = 0; gIdx < size; gIdx++) {
      const g = gIdx * inv
      for (let rIdx = 0; rIdx < size; rIdx++) {
        const r = rIdx * inv
        const [or, og, ob] = transformPresetRgb(preset, r, g, b)
        data[ptr++] = Math.round(clamp(or, 0, 1) * 255)
        data[ptr++] = Math.round(clamp(og, 0, 1) * 255)
        data[ptr++] = Math.round(clamp(ob, 0, 1) * 255)
        data[ptr++] = 255
      }
    }
  }

  const meta = COLOR_PRESETS.find((p) => p.id === preset)
  const lut: Lut3DData = {
    title: meta?.name ?? 'Neutral',
    size,
    domainMin: [0, 0, 0],
    domainMax: [1, 1, 1],
    data,
  }
  presetCache.set(key, lut)
  return lut
}

// Pure CPU trilinear 3D LUT evaluator matching WebGL2 TEXTURE_3D gl.LINEAR interpolation
export function evaluateLut3DCpu(lut: Lut3DData, r: number, g: number, b: number): [number, number, number] {
  const s = lut.size
  const rx = clamp((r - lut.domainMin[0]) / Math.max(1e-6, lut.domainMax[0] - lut.domainMin[0]), 0, 1) * (s - 1)
  const gx = clamp((g - lut.domainMin[1]) / Math.max(1e-6, lut.domainMax[1] - lut.domainMin[1]), 0, 1) * (s - 1)
  const bx = clamp((b - lut.domainMin[2]) / Math.max(1e-6, lut.domainMax[2] - lut.domainMin[2]), 0, 1) * (s - 1)

  const r0 = Math.floor(rx),
    r1 = Math.min(s - 1, r0 + 1),
    dr = rx - r0
  const g0 = Math.floor(gx),
    g1 = Math.min(s - 1, g0 + 1),
    dg = gx - g0
  const b0 = Math.floor(bx),
    b1 = Math.min(s - 1, b0 + 1),
    db = bx - b0

  const sample = (ri: number, gi: number, bi: number, ch: number) =>
    lut.data[((bi * s + gi) * s + ri) * 4 + ch] / 255

  const out: [number, number, number] = [0, 0, 0]
  for (let ch = 0; ch < 3; ch++) {
    const c000 = sample(r0, g0, b0, ch)
    const c100 = sample(r1, g0, b0, ch)
    const c010 = sample(r0, g1, b0, ch)
    const c110 = sample(r1, g1, b0, ch)
    const c001 = sample(r0, g0, b1, ch)
    const c101 = sample(r1, g0, b1, ch)
    const c011 = sample(r0, g1, b1, ch)
    const c111 = sample(r1, g1, b1, ch)

    const c00 = c000 + (c100 - c000) * dr
    const c10 = c010 + (c110 - c010) * dr
    const c01 = c001 + (c101 - c001) * dr
    const c11 = c011 + (c111 - c011) * dr

    const c0 = c00 + (c10 - c00) * dg
    const c1 = c01 + (c11 - c01) * dg
    out[ch] = c0 + (c1 - c0) * db
  }
  return out
}

const storedLutCache = new Map<string, Lut3DData>()

export async function loadStoredCubeLut(
  lutId: string,
  fallbackTitle: string,
  readBlob: (id: string) => Promise<Blob>,
): Promise<Lut3DData | null> {
  const cached = storedLutCache.get(lutId)
  if (cached) return cached
  try {
    const blob = await readBlob(lutId)
    const text = await blob.text()
    const parsed = parseCubeLut(text, fallbackTitle)
    storedLutCache.set(lutId, parsed)
    return parsed
  } catch {
    return null
  }
}

export function cacheStoredCubeLut(lutId: string, lut: Lut3DData) {
  storedLutCache.set(lutId, lut)
}
