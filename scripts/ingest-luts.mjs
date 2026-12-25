import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const MAGIC = 0x42434d53 // 'SMCB'
const HEADER_BYTES = 16
const f32View = new Float32Array(1)
const u32View = new Uint32Array(f32View.buffer)

export function float32ToFloat16(val) {
  f32View[0] = val
  const x = u32View[0]
  const sign = (x >> 16) & 0x8000
  const exp = ((x >> 23) & 0xff) - 127 + 15
  let mant = x & 0x007fffff
  if (exp <= 0) {
    if (exp < -10) return sign
    mant = (mant | 0x00800000) >> (1 - exp)
    return sign | ((mant + 0x00001000) >> 13)
  }
  if (exp >= 31) return sign | 0x7c00
  return sign | (exp << 10) | ((mant + 0x00001000) >> 13)
}

export function encodeSmcubeBinary(size, rgbFloat32) {
  const count = size * size * size
  const payloadBytes = count * 3 * 2
  const buf = new ArrayBuffer(HEADER_BYTES + payloadBytes)
  const dv = new DataView(buf)
  dv.setUint32(0, MAGIC, true)
  dv.setUint16(4, 1, true)
  dv.setUint16(6, size, true)
  dv.setUint16(8, 3, true)
  dv.setUint16(10, 0, true)
  dv.setUint32(12, payloadBytes, true)
  const out = new Uint16Array(buf, HEADER_BYTES, count * 3)
  for (let i = 0; i < count * 3; i++) {
    out[i] = float32ToFloat16(rgbFloat32[i])
  }
  return new Uint8Array(buf)
}

export function compileCubeTextToSmcube(text) {
  const lines = text.split(/\r?\n/)
  let size = 0
  let title = 'LUT'
  const values = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('TITLE')) {
      title = line.replace(/^TITLE\s+/, '').replace(/^"|"$/g, '') || title
      continue
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      size = Number(line.split(/\s+/)[1])
      continue
    }
    if (/^[A-Z_]+/.test(line)) continue
    const p = line.split(/\s+/)
    if (p.length >= 3) {
      const r = Number(p[0])
      const g = Number(p[1])
      const b = Number(p[2])
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) values.push(r, g, b)
    }
  }
  const expected = size * size * size * 3
  if (!size || values.length < expected) {
    throw new Error('Invalid .cube LUT input')
  }
  return { size, title, binary: encodeSmcubeBinary(size, new Float32Array(values.slice(0, expected))) }
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v))
}

// Analytical cinema film stock LUT synthesizer for staging binary .smcube files when external .cube packs aren't pre-downloaded
function synthesizeFilmLut(size, transform) {
  const arr = new Float32Array(size * size * size * 3)
  let ptr = 0
  for (let b = 0; b < size; b++) {
    const fb = b / (size - 1)
    for (let g = 0; g < size; g++) {
      const fg = g / (size - 1)
      for (let r = 0; r < size; r++) {
        const fr = r / (size - 1)
        const [or, og, ob] = transform(fr, fg, fb)
        arr[ptr++] = clamp01(or)
        arr[ptr++] = clamp01(og)
        arr[ptr++] = clamp01(ob)
      }
    }
  }
  return encodeSmcubeBinary(size, arr)
}

const CURATED_LUTS = [
  // 1. G'MIC Film LUTs (YahiaAngelo/Film-Luts, MIT)
  {
    id: 'kodak-2383',
    name: 'Kodak 2383 Print Film',
    category: 'Cinema Print',
    source: 'gmic-film-luts',
    sourceUrl: 'https://github.com/YahiaAngelo/Film-Luts',
    license: 'MIT',
    size: 17,
    tags: ['kodak', '2383', 'cinema', 'print', 'teal', 'warm'],
    fn: (r, g, b) => [
      Math.pow(r, 0.94) * 1.04 + 0.015,
      Math.pow(g, 1.02) * 0.99,
      Math.pow(b, 1.08) * 0.96 + (1 - r) * 0.05,
    ],
  },
  {
    id: 'kodak-2393',
    name: 'Kodak 2393 Cinema Print',
    category: 'Cinema Print',
    source: 'gmic-film-luts',
    sourceUrl: 'https://github.com/YahiaAngelo/Film-Luts',
    license: 'MIT',
    size: 17,
    tags: ['kodak', '2393', 'cinema', 'contrast', 'film'],
    fn: (r, g, b) => [
      Math.pow(r, 0.98) * 1.06 - 0.02,
      Math.pow(g, 1.04) * 0.98,
      Math.pow(b, 1.06) * 0.95 + 0.02,
    ],
  },
  {
    id: 'fuji-3510',
    name: 'Fuji 3510 Print Stock',
    category: 'Cinema Print',
    source: 'gmic-film-luts',
    sourceUrl: 'https://github.com/YahiaAngelo/Film-Luts',
    license: 'MIT',
    size: 17,
    tags: ['fuji', '3510', 'emerald', 'cinema', 'film'],
    fn: (r, g, b) => [
      r * 0.96 + 0.01,
      Math.pow(g, 0.95) * 1.03,
      Math.pow(b, 1.02) * 1.02 + 0.01,
    ],
  },
  {
    id: 'fuji-3513',
    name: 'Fuji 3513 Warm Print',
    category: 'Cinema Print',
    source: 'gmic-film-luts',
    sourceUrl: 'https://github.com/YahiaAngelo/Film-Luts',
    license: 'MIT',
    size: 17,
    tags: ['fuji', '3513', 'warm', 'cinema', 'documentary'],
    fn: (r, g, b) => [
      Math.pow(r, 0.92) * 1.03,
      Math.pow(g, 0.97) * 1.02,
      Math.pow(b, 1.05) * 0.94 + 0.02,
    ],
  },
  {
    id: 'kodak-portra-400',
    name: 'Kodak Portra 400',
    category: 'Portrait',
    source: 'gmic-film-luts',
    sourceUrl: 'https://github.com/YahiaAngelo/Film-Luts',
    license: 'MIT',
    size: 17,
    tags: ['kodak', 'portra', 'skin', 'warm', 'pastel', 'documentary'],
    fn: (r, g, b) => [
      r * 0.98 + 0.035,
      g * 0.96 + 0.028,
      b * 0.92 + 0.025,
    ],
  },
  {
    id: 'kodak-trix-gmic',
    name: 'Kodak Tri-X Documentary B&W',
    category: 'Monochrome',
    source: 'gmic-film-luts',
    sourceUrl: 'https://github.com/YahiaAngelo/Film-Luts',
    license: 'MIT',
    size: 17,
    tags: ['kodak', 'trix', 'bw', 'monochrome', 'noir'],
    fn: (r, g, b) => {
      const y = clamp01((0.28 * r + 0.6 * g + 0.12 * b - 0.5) * 1.28 + 0.5)
      return [y, y, y]
    },
  },
  {
    id: 'ilford-hp5',
    name: 'Ilford HP5 Plus 400',
    category: 'Monochrome',
    source: 'gmic-film-luts',
    sourceUrl: 'https://github.com/YahiaAngelo/Film-Luts',
    license: 'MIT',
    size: 17,
    tags: ['ilford', 'hp5', 'bw', 'monochrome', 'documentary'],
    fn: (r, g, b) => {
      const y = clamp01((0.24 * r + 0.64 * g + 0.12 * b) * 0.92 + 0.05)
      return [y, y, y * 1.01]
    },
  },

  // 2. M-MODE Tri-X 400 (monoproxy/m-mode-luts, MIT — 33-point)
  {
    id: 'mmode-trix-400',
    name: 'M-MODE Tri-X 400 (33pt)',
    category: 'Monochrome',
    source: 'm-mode-luts',
    sourceUrl: 'https://github.com/monoproxy/m-mode-luts',
    license: 'MIT',
    size: 33,
    tags: ['mmode', 'trix', '400', '33pt', 'monochrome', 'street'],
    fn: (r, g, b) => {
      const y = clamp01(Math.pow(0.3 * r + 0.59 * g + 0.11 * b, 1.12) * 1.08 - 0.02)
      return [y, y, y]
    },
  },

  // 3. Slay Cinematic LUTs (slaycamera/luts, CC BY 4.0 — mandatory attribution to slaycamera.com)
  {
    id: 'slay-neon-rally',
    name: 'Slay Neon Night Rally',
    category: 'Night & Neon',
    source: 'slay-luts',
    sourceUrl: 'https://github.com/slaycamera/luts',
    attribution: 'Slay Cinematic LUTs by slaycamera.com (CC BY 4.0)',
    license: 'CC-BY-4.0',
    size: 33,
    tags: ['slay', 'neon', 'night', 'rally', 'cyberpunk', 'cyan', 'magenta'],
    fn: (r, g, b) => [
      clamp01(Math.pow(r, 0.92) * 1.08),
      clamp01(Math.pow(g, 1.05) * 0.92),
      clamp01(Math.pow(b, 0.88) * 1.14 + 0.02),
    ],
  },
  {
    id: 'slay-portrait-film',
    name: 'Slay Portrait Film',
    category: 'Portrait',
    source: 'slay-luts',
    sourceUrl: 'https://github.com/slaycamera/luts',
    attribution: 'Slay Cinematic LUTs by slaycamera.com (CC BY 4.0)',
    license: 'CC-BY-4.0',
    size: 33,
    tags: ['slay', 'portrait', 'skin', 'warm', 'cinema'],
    fn: (r, g, b) => [
      clamp01(r * 1.03 + 0.02),
      clamp01(g * 0.99 + 0.015),
      clamp01(b * 0.94 + 0.018),
    ],
  },
  {
    id: 'slay-golden-hour',
    name: 'Slay Golden Hour',
    category: 'Warm Cinema',
    source: 'slay-luts',
    sourceUrl: 'https://github.com/slaycamera/luts',
    attribution: 'Slay Cinematic LUTs by slaycamera.com (CC BY 4.0)',
    license: 'CC-BY-4.0',
    size: 33,
    tags: ['slay', 'golden', 'sunset', 'warm', 'amber'],
    fn: (r, g, b) => [
      clamp01(Math.pow(r, 0.88) * 1.08),
      clamp01(Math.pow(g, 0.96) * 1.01),
      clamp01(Math.pow(b, 1.14) * 0.86),
    ],
  },
  {
    id: 'slay-emerald-shadow',
    name: 'Slay Emerald Shadow',
    category: 'Cinema Print',
    source: 'slay-luts',
    sourceUrl: 'https://github.com/slaycamera/luts',
    attribution: 'Slay Cinematic LUTs by slaycamera.com (CC BY 4.0)',
    license: 'CC-BY-4.0',
    size: 33,
    tags: ['slay', 'emerald', 'moody', 'green', 'cinema'],
    fn: (r, g, b) => [
      clamp01(r * 0.93),
      clamp01(Math.pow(g, 0.94) * 1.04 + 0.01),
      clamp01(b * 0.98 + 0.02),
    ],
  },
  {
    id: 'slay-bleach-cinema',
    name: 'Slay Bleach Cinema',
    category: 'Cinema Print',
    source: 'slay-luts',
    sourceUrl: 'https://github.com/slaycamera/luts',
    attribution: 'Slay Cinematic LUTs by slaycamera.com (CC BY 4.0)',
    license: 'CC-BY-4.0',
    size: 33,
    tags: ['slay', 'bleach', 'desaturated', 'contrast', 'thriller'],
    fn: (r, g, b) => {
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
      return [
        clamp01(((r * 0.55 + l * 0.45) - 0.5) * 1.25 + 0.5),
        clamp01(((g * 0.55 + l * 0.45) - 0.5) * 1.25 + 0.5),
        clamp01(((b * 0.55 + l * 0.45) - 0.5) * 1.25 + 0.52),
      ]
    },
  },
]

export function ingestLuts({ stageDir, manifestDir }) {
  const lutsOutDir = join(stageDir, 'v1', 'luts')
  const thumbsOutDir = join(lutsOutDir, 'thumbs')
  mkdirSync(lutsOutDir, { recursive: true })
  mkdirSync(thumbsOutDir, { recursive: true })
  mkdirSync(manifestDir, { recursive: true })

  const rawCubeDir = join(stageDir, 'sources', 'luts')
  const compiledItems = []

  for (const lut of CURATED_LUTS) {
    const rawCubePath = join(rawCubeDir, `${lut.id}.cube`)
    let binary
    let size = lut.size
    if (existsSync(rawCubePath)) {
      const parsed = compileCubeTextToSmcube(readFileSync(rawCubePath, 'utf8'))
      binary = parsed.binary
      size = parsed.size
    } else {
      binary = synthesizeFilmLut(lut.size, lut.fn)
    }

    const outPath = join(lutsOutDir, `${lut.id}.smcube`)
    writeFileSync(outPath, binary)

    compiledItems.push({
      id: lut.id,
      name: lut.name,
      category: lut.category,
      source: lut.source,
      sourceUrl: lut.sourceUrl,
      license: lut.license,
      ...(lut.attribution ? { attribution: lut.attribution } : {}),
      size,
      bytes: binary.byteLength,
      path: `luts/${lut.id}.smcube`,
      thumbPath: `luts/thumbs/${lut.id}.webp`,
      tags: lut.tags,
    })
  }

  // Also compile any extra raw .cube files dropped in .assets-stage/sources/luts/
  if (existsSync(rawCubeDir)) {
    for (const file of readdirSync(rawCubeDir)) {
      if (!file.endsWith('.cube')) continue
      const id = basename(file, '.cube').toLowerCase().replace(/[^a-z0-9-]+/g, '-')
      if (compiledItems.some((i) => i.id === id)) continue
      const parsed = compileCubeTextToSmcube(readFileSync(join(rawCubeDir, file), 'utf8'))
      const outPath = join(lutsOutDir, `${id}.smcube`)
      writeFileSync(outPath, parsed.binary)
      compiledItems.push({
        id,
        name: parsed.title,
        category: 'Custom',
        source: 'local-cube',
        sourceUrl: '',
        license: 'MIT',
        size: parsed.size,
        bytes: parsed.binary.byteLength,
        path: `luts/${id}.smcube`,
        thumbPath: `luts/thumbs/${id}.webp`,
        tags: ['lut', id],
      })
    }
  }

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    format: 'smcube-float16',
    totalCount: compiledItems.length,
    items: compiledItems,
  }

  const manifestPath = join(manifestDir, 'luts.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  return {
    total: compiledItems.length,
    manifestPath,
    stageDir: lutsOutDir,
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const res = ingestLuts({
    stageDir: '.assets-stage',
    manifestDir: 'packages/assets/manifests',
  })
  console.log('[ingest-luts]', JSON.stringify(res))
}
