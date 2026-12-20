import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'

mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents: [
      "export * from './packages/media-core/colorStudio'",
      "export { newEdit, readEdit } from './packages/shared/model'",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  outfile: 'test-results/color-studio.mjs',
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
})

const {
  COLOR_PRESETS,
  DEFAULT_COLOR_GRADE,
  createColorPreset,
  evaluateLut3DCpu,
  generatePresetLut3D,
  isColorGradeActive,
  parseCubeLut,
  newEdit,
  readEdit,
} = await import('../test-results/color-studio.mjs')

const IDENTITY_2X2X2_CUBE = [
  '# Adobe IRIDAS 3D LUT test',
  'TITLE "Warm Test Cube"',
  'LUT_3D_SIZE 2',
  'DOMAIN_MIN 0.0 0.0 0.0',
  'DOMAIN_MAX 1.0 1.0 1.0',
  '',
  '0.0 0.0 0.0',
  '1.0 0.0 0.0',
  '0.0 1.0 0.0',
  '1.0 1.0 0.0',
  '0.0 0.0 1.0',
  '1.0 0.0 1.0',
  '0.0 1.0 1.0',
  '1.0 0.9 0.8',
].join('\n')

test('parseCubeLut parses valid Adobe IRIDAS .cube files into RGBA8 3D texture buffers', () => {
  const lut = parseCubeLut(IDENTITY_2X2X2_CUBE, 'Fallback')
  assert.equal(lut.title, 'Warm Test Cube')
  assert.equal(lut.size, 2)
  assert.equal(lut.data.length, 2 * 2 * 2 * 4)

  const black = evaluateLut3DCpu(lut, 0, 0, 0)
  assert.ok(Math.abs(black[0]) < 0.01 && Math.abs(black[1]) < 0.01 && Math.abs(black[2]) < 0.01)

  const white = evaluateLut3DCpu(lut, 1, 1, 1)
  assert.ok(Math.abs(white[0] - 1.0) < 0.01)
  assert.ok(Math.abs(white[1] - 0.9) < 0.02)
  assert.ok(Math.abs(white[2] - 0.8) < 0.02)

  // Trilinear midpoint should blend smoothly
  const mid = evaluateLut3DCpu(lut, 0.5, 0.5, 0.5)
  assert.ok(mid[0] > 0.48 && mid[0] < 0.52)
  assert.ok(mid[1] < mid[0] && mid[2] < mid[1])
})

test('parseCubeLut rejects 1D LUTs, missing sizes, and truncated tables', () => {
  assert.throws(() => parseCubeLut('LUT_1D_SIZE 3\n0 0 0\n0.5 0.5 0.5\n1 1 1'), /Only 3D \.cube LUTs/i)
  assert.throws(() => parseCubeLut('TITLE "Missing"\n0 0 0\n1 1 1'), /LUT_3D_SIZE/i)
  assert.throws(() => parseCubeLut('LUT_3D_SIZE 2\n0 0 0\n1 1 1'), /Expected 8 RGB entries/i)
})

test('generatePresetLut3D builds all 6 cinema film stocks with expected tonal signatures', () => {
  assert.equal(COLOR_PRESETS.length, 6)
  for (const preset of COLOR_PRESETS) {
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(preset.name + preset.tag), `Preset must contain zero emojis: ${preset.name}`)
    const lut = generatePresetLut3D(preset.id, 9)
    assert.equal(lut.size, 9)
    assert.equal(lut.data.length, 9 * 9 * 9 * 4)
  }

  // Rec.709 Clean is exact identity
  const clean = generatePresetLut3D('none', 9)
  const cleanSample = evaluateLut3DCpu(clean, 0.35, 0.62, 0.81)
  assert.ok(Math.abs(cleanSample[0] - 0.35) < 0.02)
  assert.ok(Math.abs(cleanSample[1] - 0.62) < 0.02)
  assert.ok(Math.abs(cleanSample[2] - 0.81) < 0.02)

  // Kodak 500T warms highlights (R > B) and cools shadows (B > R)
  const kodak = generatePresetLut3D('kodak-500t', 17)
  const kShadow = evaluateLut3DCpu(kodak, 0.12, 0.12, 0.12)
  const kHigh = evaluateLut3DCpu(kodak, 0.85, 0.85, 0.85)
  assert.ok(kShadow[2] > kShadow[0], `Expected cool cyan-blue shadows in Kodak 500T, got ${kShadow.join(',')}`)
  assert.ok(kHigh[0] > kHigh[2], `Expected warm amber highlights in Kodak 500T, got ${kHigh.join(',')}`)

  // Tri-X 400 converts chromatic input to monochrome silver-gelatin luminance
  const trix = generatePresetLut3D('noir-tri-x', 17)
  const mono = evaluateLut3DCpu(trix, 0.9, 0.3, 0.1)
  assert.ok(Math.abs(mono[0] - mono[1]) < 0.02 && Math.abs(mono[1] - mono[2]) < 0.02)
})

test('isColorGradeActive & readEdit round-trip ColorGrade state cleanly', () => {
  assert.equal(isColorGradeActive(undefined), false)
  assert.equal(isColorGradeActive(DEFAULT_COLOR_GRADE), false)

  const chrome = createColorPreset('gold-chrome')
  assert.equal(isColorGradeActive(chrome), true)
  assert.ok(chrome.halation > 0 && chrome.bloom > 0)

  const edit = {
    ...newEdit(25),
    colorGrade: {
      ...chrome,
      customLutId: 'lut-demo-1',
      customLutName: 'CinePrint33.cube',
    },
  }
  const parsed = readEdit(JSON.stringify(edit), 25)
  assert.equal(parsed.colorGrade?.enabled, true)
  assert.equal(parsed.colorGrade?.preset, 'gold-chrome')
  assert.equal(parsed.colorGrade?.customLutId, 'lut-demo-1')
  assert.equal(parsed.colorGrade?.customLutName, 'CinePrint33.cube')
  assert.equal(parsed.colorGrade?.halation, chrome.halation)
})
