import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'

mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents: [
      "export * from './packages/caption-engine/enricher'",
      "export * from './packages/caption-engine/presetEngine'",
      "export * from './packages/caption-engine/fonts'",
      "export { harmonicSpringScale, harmonicSpringSlide, renderMotionCaption } from './packages/caption-engine/motionRenderer'",
      "export { overlay } from './packages/caption-engine/index'",
      "export { readEdit, newEdit } from './packages/shared/model'",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  outfile: 'test-results/motion-captions.mjs',
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
})

const {
  enrichTranscript,
  PREMIUM_PRESETS,
  CURATED_PRESET_CATALOG,
  buildCuratedPresetCatalog,
  getMotionPresetById,
  TYPOGRAPHY_PAIRS,
  STUDIO_PALETTES,
  CAPTION_FONT_FACES,
  harmonicSpringScale,
  harmonicSpringSlide,
  readEdit,
  newEdit,
} = await import('../test-results/motion-captions.mjs')

test('enrichTranscript chunks phrases on pauses > 0.24s, punctuation, and prevents orphan prepositions', () => {
  // Accepts raw BYOK { word, start, end } shape directly with zero LLM calls
  const raw = [
    { word: 'We', start: 0.0, end: 0.2 },
    { word: 'shipped', start: 0.21, end: 0.48 },
    { word: 'the', start: 0.49, end: 0.62 },
    { word: 'BREAKTHROUGH', start: 0.63, end: 1.32 }, // long + ALL CAPS + vocal stretch
    { word: 'to', start: 1.33, end: 1.44 }, // orphan preposition right before 5th word / pause
    { word: 'creators.', start: 1.45, end: 1.88 },
    // pause of 0.35s (> 0.24s)
    { word: 'Save', start: 2.23, end: 2.5 },
    { word: '$10M', start: 2.51, end: 2.86 }, // digits + $
    { word: 'in', start: 2.87, end: 3.01 },
    { word: 'seconds', start: 3.02, end: 3.45 },
  ]

  const enriched = enrichTranscript(raw, { maxWordsPerPhrase: 4 })
  assert.equal(enriched.words.length, raw.length)
  assert.ok(enriched.phrases.length >= 2)

  // Verify no phrase ends with an orphan preposition like "to", "the", "in", "of", "with"
  const orphanEnds = new Set(['the', 'to', 'in', 'of', 'with', 'for', 'at', 'by', 'from'])
  for (let i = 0; i < enriched.phrases.length - 1; i++) {
    const ph = enriched.phrases[i]
    assert.ok(ph.words.length >= 1 && ph.words.length <= 5, 'phrase chunk bounded to 2-5 words')
    const lastClean = ph.words[ph.words.length - 1].cleanText
    assert.equal(orphanEnds.has(lastClean), false, `phrase ${i} should not orphan "${lastClean}"`)
  }

  // Verify visual weight tiering
  const theWord = enriched.words.find((w) => w.text === 'the')
  assert.equal(theWord.tier, 1)
  assert.equal(theWord.scale, 0.58)
  assert.equal(theWord.opacity, 0.78)
  assert.equal(theWord.weight, 500)

  const breakthrough = enriched.words.find((w) => w.text === 'BREAKTHROUGH')
  assert.equal(breakthrough.tier, 3)
  assert.equal(breakthrough.isVocalStretch, true)

  const money = enriched.words.find((w) => w.text === '$10M')
  assert.equal(money.tier, 3)

  const creators = enriched.words.find((w) => w.text === 'creators.')
  // Precedes a 0.35s pause (> 0.3s) and has length >= 7
  assert.equal(creators.tier, 3)
})

test('Preset engine provides 36 flagship presets and 132 distinct JSON-serializable presets', () => {
  assert.equal(PREMIUM_PRESETS.length, 36)
  assert.ok(CURATED_PRESET_CATALOG.length >= 120, 'catalog must exceed 120 templates')
  assert.equal(CURATED_PRESET_CATALOG.length, 132)
  assert.equal(buildCuratedPresetCatalog(132).length, 132)

  const ids = new Set()
  const names = new Set()
  const layouts = new Set()
  const shaders = new Set()
  const materials = new Set()

  for (const preset of CURATED_PRESET_CATALOG) {
    assert.equal(ids.has(preset.id), false, `duplicate id ${preset.id}`)
    assert.equal(names.has(preset.name), false, `duplicate name ${preset.name}`)
    ids.add(preset.id)
    names.add(preset.name)
    layouts.add(preset.layoutEngine)
    shaders.add(preset.activeWordShader)
    materials.add(preset.surfaceMaterial)

    // Strict JSON serializability
    const roundTripped = JSON.parse(JSON.stringify(preset))
    assert.deepEqual(roundTripped, preset)
    assert.equal(getMotionPresetById(preset.id)?.id, preset.id)
  }

  // All 8 layout engines, 5 active shaders, and 5 surface materials represented
  assert.equal(layouts.size, 8)
  assert.equal(shaders.size, 5)
  assert.equal(materials.size, 5)
})

test('Strict Anti-Slop Ban Audit: zero banned fonts and zero raw RGB primaries across all 132 presets', () => {
  const BANNED_FONTS = /\b(arial|helvetica|impact|comic sans|roboto|inter)\b/i
  const BANNED_RGB = new Set(['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#F00', '#0F0', '#00F', '#FF0'])

  for (const pair of Object.values(TYPOGRAPHY_PAIRS)) {
    for (const f of [pair.primaryFont, pair.connectorFont, pair.heroFont]) {
      assert.equal(BANNED_FONTS.test(f), false, `banned font found in TYPOGRAPHY_PAIRS: ${f}`)
    }
  }

  for (const pal of Object.values(STUDIO_PALETTES)) {
    for (const c of [
      pal.primaryText,
      pal.inactiveText,
      pal.heroAccent,
      pal.pillSurface,
      pal.pillText,
      pal.strokeOuter,
      pal.strokeInner,
    ]) {
      assert.equal(BANNED_RGB.has(c.toUpperCase()), false, `banned raw RGB color found: ${c}`)
    }
  }

  for (const preset of CURATED_PRESET_CATALOG) {
    const fonts = [
      preset.typographyPair.primaryFont,
      preset.typographyPair.connectorFont,
      preset.typographyPair.heroFont,
    ]
    for (const f of fonts) {
      assert.equal(BANNED_FONTS.test(f), false, `banned font ${f} in preset ${preset.id}`)
    }
    const colors = [
      preset.palette.primaryText,
      preset.palette.inactiveText,
      preset.palette.heroAccent,
      preset.palette.pillSurface,
      preset.palette.pillText,
      preset.palette.strokeOuter,
      preset.palette.strokeInner,
    ]
    for (const c of colors) {
      assert.equal(BANNED_RGB.has(c.toUpperCase()), false, `banned raw RGB ${c} in preset ${preset.id}`)
    }
  }

  // Verify every curated editorial/grotesque/display/mono font is registered for browser & worker parity
  const registeredFamilies = new Set(CAPTION_FONT_FACES.map((f) => f.family))
  for (const required of [
    'Instrument Serif',
    'Playfair Display',
    'Newsreader',
    'Bricolage Grotesque',
    'Syne',
    'Plus Jakarta Sans',
    'Space Grotesk',
    'Anton',
    'Bebas Neue',
    'Oswald',
    'Rubik Mono One',
    'Chakra Petch',
    'JetBrains Mono',
  ]) {
    assert.ok(registeredFamilies.has(required), `font face missing from CAPTION_FONT_FACES: ${required}`)
  }
})

test('Harmonic spring physics starts at 0.82, overshoots ~1.09, and settles cleanly at 1.00', () => {
  const s0 = harmonicSpringScale(0)
  assert.ok(Math.abs(s0 - 0.82) < 0.001, `expected 0.82 at t=0, got ${s0}`)

  let peak = 0
  for (let ms = 10; ms <= 140; ms += 5) {
    peak = Math.max(peak, harmonicSpringScale(ms / 1000))
  }
  assert.ok(peak >= 1.05 && peak <= 1.12, `expected overshoot ~1.09, got ${peak}`)

  const settled = harmonicSpringScale(0.35)
  assert.equal(settled, 1.0)

  assert.equal(harmonicSpringSlide(0), 0)
  assert.equal(harmonicSpringSlide(0.4), 1.0)
})

test('readEdit validates and preserves motionPresetId and motionPresetOverrides cleanly', () => {
  const base = newEdit(30)
  const firstPreset = PREMIUM_PRESETS[0]
  const payload = {
    ...base,
    motionPresetId: firstPreset.id,
    motionPresetOverrides: {
      layoutEngine: 'two-tier-punch',
      activeWordShader: 'sliding-pill',
      surfaceMaterial: 'frosted-glass-specular',
      accentColor: '#D4FF00',
    },
  }
  const parsed = readEdit(JSON.stringify(payload), 30)
  assert.equal(parsed.motionPresetId, firstPreset.id)
  assert.equal(parsed.motionPresetOverrides?.layoutEngine, 'two-tier-punch')
  assert.equal(parsed.motionPresetOverrides?.accentColor, '#D4FF00')
})
