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
      "export * from './packages/caption-engine/vocalEcho'",
      "export * from './packages/caption-engine/subjectOcclusion'",
      "export * from './packages/caption-engine/viralLayouts'",
      "export * from './packages/media-core/smartReframe'",
      "export { overlay, resolveCaptionBg, createKineticPreset } from './packages/caption-engine/index'",
      "export { readEdit, newEdit, DEFAULT_CAPTION_BG, place, dimensions, computeCoverBox } from './packages/shared/model'",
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
  VOCAL_ECHO_TICK_SEC,
  VOCAL_ECHO_SEQUENCE,
  getVocalEchoFrameState,
  SubjectSegmenterEngine,
  refineSubjectConfidenceMask,
  evaluateDepthCaptionState,
  isDepthModeActive,
  routeSpatial4CornerZones,
  computeSwissBentoRows,
  computeIgStoryGooeyModel,
  traceMergedGooeyPolygon,
  computeSaliencyFocusFromRgba,
  focusToPanCoords,
  overlay,
  resolveCaptionBg,
  createKineticPreset,
  readEdit,
  newEdit,
  DEFAULT_CAPTION_BG,
  place,
  dimensions,
  computeCoverBox,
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

test('Vocal Echo deterministically cycles the 5-font high-fashion sequence every 110ms with zoom-in punch', () => {
  assert.equal(VOCAL_ECHO_TICK_SEC, 0.11)
  assert.equal(VOCAL_ECHO_SEQUENCE.length, 5)

  const expectedSequence = [
    { family: 'Anton', fill: '#D4FF00', hollow: false },
    { family: 'Instrument Serif', fill: '#F5F2EB', hollow: false },
    { family: 'Rubik Mono One', fill: '#FF3B1D', hollow: false },
    { family: 'Syne', fill: 'transparent', hollow: true },
    { family: 'Playfair Display', fill: '#E0FBFC', hollow: false },
  ]

  const word = { start: 1.0, end: 1.85, index: 2 }
  for (let i = 0; i < 5; i++) {
    const sampleT = word.start + i * 0.11 + 0.02
    const state = getVocalEchoFrameState(word, sampleT)
    assert.equal(state.cycleIndex, i)
    assert.equal(state.style.fontFamily, expectedSequence[i].family)
    assert.equal(state.style.fillColor, expectedSequence[i].fill)
    assert.equal(state.style.hollow, expectedSequence[i].hollow)
    if (i === 2) {
      assert.ok(state.style.hardOffsetShadow, 'Rubik Mono One must include hard offset shadow')
    }
    if (i === 3) {
      assert.equal(state.style.strokeColor, '#FFFFFF')
      assert.equal(state.style.strokeWidthPx, 3)
    }
    // Determinism check: identical inputs produce identical output
    assert.deepEqual(getVocalEchoFrameState(word, sampleT), state)
  }

  // Entry punch zooms in from 1.18 -> ~1.00
  const atEntry = getVocalEchoFrameState(word, word.start)
  const settled = getVocalEchoFrameState(word, word.start + 0.5)
  assert.ok(atEntry.punchScale >= 1.17 && atEntry.punchScale <= 1.19, `expected ~1.18 punch scale, got ${atEntry.punchScale}`)
  assert.ok(settled.punchScale >= 1.0 && settled.punchScale < 1.03, `expected settled punch scale near 1.0, got ${settled.punchScale}`)
})

test('Subject Occlusion activates on auto-hero-behind vocal stretch or manual behindSubject toggle and suppresses foreground duplicates', () => {
  const depthPreset = CURATED_PRESET_CATALOG.find((p) => p.occlusionMode === 'auto-hero-behind')
  assert.ok(depthPreset, 'catalog must include depth-enabled vocal-behind-subject presets')

  const base = {
    ...newEdit(10),
    captions: true,
    motionPresetId: depthPreset.id,
    words: [
      { text: 'Normal', start: 0.2, end: 0.45 },
      { text: 'FOREVER', start: 0.46, end: 1.24 }, // 0.78s >= 0.52s -> automatic vocal stretch
      { text: 'pinned', start: 1.3, end: 1.54, behindSubject: true }, // short word manually pinned behind subject
      { text: 'again', start: 1.56, end: 1.8 },
    ],
  }

  assert.equal(isDepthModeActive(base), true)

  // Normal word stays cleanly in foreground (no behind-subject or foreground suppression)
  const normalEval = evaluateDepthCaptionState(base, 0.3)
  assert.equal(normalEval.renderBehindSubject, false)
  assert.equal(normalEval.isVocalEchoActive, false)
  assert.equal(normalEval.suppressForeground, false)

  // Stretched word automatically jumps behind subject with Vocal Echo and suppresses lower-third foreground
  const stretchEval = evaluateDepthCaptionState(base, 0.72)
  assert.equal(stretchEval.renderBehindSubject, true)
  assert.equal(stretchEval.isVocalEchoActive, true)
  assert.equal(stretchEval.suppressForeground, true)

  // Manually pinned word triggers behind-subject & Vocal Echo even if short
  const pinnedEval = evaluateDepthCaptionState(base, 1.4)
  assert.equal(pinnedEval.renderBehindSubject, true)
  assert.equal(pinnedEval.isVocalEchoActive, true)
  assert.equal(pinnedEval.suppressForeground, true)

  // Mask cache quantization groups timestamps cleanly at 30Hz
  const seg = new SubjectSegmenterEngine()
  assert.equal(seg.quantizeKey('clip-1', 1.0), seg.quantizeKey('clip-1', 1.005))
  assert.notEqual(seg.quantizeKey('clip-1', 1.0), seg.quantizeKey('clip-1', 1.05))
  seg.dispose()

  // readEdit preserves occlusionMode, vocalEcho, and word.behindSubject
  const persisted = readEdit(
    JSON.stringify({
      ...base,
      motionPresetOverrides: { occlusionMode: 'behind-subject', vocalEcho: true },
    }),
    10,
  )
  assert.equal(persisted.motionPresetOverrides?.occlusionMode, 'behind-subject')
  assert.equal(persisted.motionPresetOverrides?.vocalEcho, true)
  assert.equal(persisted.words[2].behindSubject, true)
})

function createMockMeasureCtx(width = 1080, height = 1920) {
  let fontPx = 40
  const calls = []
  return {
    calls,
    canvas: { width, height },
    set font(val) {
      const m = /(\d+(?:\.\d+)?)px/.exec(String(val))
      if (m) fontPx = Number(m[1])
    },
    get font() {
      return `${fontPx}px sans-serif`
    },
    measureText(text) {
      return { width: Math.max(1, String(text).length) * fontPx * 0.56 }
    },
    save() {},
    restore() {},
    beginPath() {
      calls.push('beginPath')
    },
    moveTo() {
      calls.push('moveTo')
    },
    arcTo() {
      calls.push('arcTo')
    },
    closePath() {
      calls.push('closePath')
    },
    roundRect() {
      calls.push('roundRect')
    },
  }
}

test('Viral Engine 1 (spatial-4corner) routes setup, vertical riser, Tier 3 hero, and trailing stamp across 4 zones', () => {
  const words = enrichTranscript(
    [
      { word: 'This', start: 0.0, end: 0.2 },
      { word: 'moves', start: 0.21, end: 0.44 },
      { word: 'FAST', start: 0.45, end: 0.92 },
      { word: 'every', start: 0.93, end: 1.15 },
      { word: 'time', start: 1.16, end: 1.48 },
    ],
    { maxWordsPerPhrase: 5 },
  ).phrases[0].words

  const zones = routeSpatial4CornerZones(words)
  assert.ok(zones.zoneC, 'Hero word must be routed to Zone C')
  assert.equal(zones.zoneC.text, 'FAST')
  assert.ok(zones.zoneA.length >= 1, 'Setup words routed to Zone A')
  assert.ok(zones.zoneB.length >= 1 || zones.zoneD.length >= 1, 'Secondary & trailing words routed to Zones B/D')
  assert.equal(
    zones.zoneA.length + zones.zoneB.length + (zones.zoneC ? 1 : 0) + zones.zoneD.length,
    words.length,
  )
})

test('Viral Engine 2 (swiss-bento) equalizes pixel widths of all rows to 68% canvas target', () => {
  const ctx = createMockMeasureCtx(1080, 1920)
  const phrase = enrichTranscript(
    [
      { word: 'BUILD', start: 0.0, end: 0.25 },
      { word: 'SOMETHING', start: 0.26, end: 0.65 },
      { word: 'UNSTOPPABLE', start: 0.66, end: 1.15 },
      { word: 'TODAY', start: 1.16, end: 1.55 },
    ],
    { maxWordsPerPhrase: 4 },
  ).phrases[0]

  const targetWidth = 1080 * 0.68
  const rows = computeSwissBentoRows(ctx, phrase.words, targetWidth, 1920 * 0.16)
  assert.ok(rows.length >= 2 && rows.length <= 3)
  for (const row of rows) {
    assert.ok(row.fittedPx >= 18)
    assert.ok(Math.abs(row.measuredWidth - targetWidth) < targetWidth * 0.05, 'row fitted cleanly to 68% cluster width')
  }
})

test('Viral Engine 3 (ig-story-gooey) builds stepped lines and traces unified merged arcTo polygon', () => {
  const ctx = createMockMeasureCtx(1080, 1920)
  const preset = CURATED_PRESET_CATALOG.find((p) => p.layoutEngine === 'ig-story-gooey')
  assert.ok(preset, 'ig-story-gooey preset must exist')

  const edit = {
    ...newEdit(10),
    captions: true,
    motionPresetId: preset.id,
    words: [
      { text: 'Liquid', start: 0.0, end: 0.3 },
      { text: 'merged', start: 0.31, end: 0.6 },
      { text: 'story', start: 0.61, end: 0.9 },
      { text: 'captions', start: 0.91, end: 1.3 },
    ],
  }
  const phrase = enrichTranscript(edit.words, { maxWordsPerPhrase: 5 }).phrases[0]
  const model = computeIgStoryGooeyModel(ctx, edit, 0.45, preset, phrase)
  assert.ok(model.lines.length >= 2, 'must produce multi-line stepped boxes')
  assert.equal(model.lines.flatMap((l) => l.words).filter((w) => w.isActive).length, 1)

  traceMergedGooeyPolygon(ctx, model.lines, model.borderRadius)
  assert.ok(ctx.calls.includes('arcTo'), 'merged multi-line gooey polygon must use arcTo for convex/concave fillets')
})

function createSpyDrawCtx(width = 1080, height = 1920) {
  let fontPx = 40
  const ops = []
  return {
    ops,
    canvas: { width, height },
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#fff',
    strokeStyle: '#000',
    lineWidth: 1,
    lineJoin: 'round',
    lineCap: 'round',
    miterLimit: 2,
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    textAlign: 'center',
    textBaseline: 'middle',
    direction: 'ltr',
    set font(val) {
      const m = /(\d+(?:\.\d+)?)px/.exec(String(val))
      if (m) fontPx = Number(m[1])
    },
    get font() {
      return `${fontPx}px sans-serif`
    },
    measureText(text) {
      return { width: Math.max(1, String(text).length) * fontPx * 0.56 }
    },
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    transform() {},
    clip() {},
    rect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arcTo() {
      ops.push('arcTo')
    },
    roundRect() {
      ops.push('roundRect')
    },
    fill() {
      ops.push('fill')
    },
    stroke() {
      ops.push('stroke')
    },
    fillRect() {
      ops.push('fillRect')
    },
    fillText() {
      ops.push('fillText')
    },
    strokeText() {
      ops.push('strokeText')
    },
    createLinearGradient() {
      return { addColorStop() {} }
    },
  }
}

test('Caption background is OFF by default across Classic, Signature, Motion, Viral, and Kinetic engines', () => {
  const fresh = newEdit(10)
  assert.equal(resolveCaptionBg(fresh.captionBg).enabled, false)
  assert.equal(DEFAULT_CAPTION_BG.enabled, false)

  const words = [
    { text: 'Build', start: 0.0, end: 0.35 },
    { text: 'the', start: 0.36, end: 0.55 },
    { text: 'FUTURE', start: 0.56, end: 1.2 },
    { text: 'now', start: 1.21, end: 1.6 },
  ]

  // 1. Default Signature style (style 60 Spotlight — previously drew white/black word pills)
  const sigCtx = createSpyDrawCtx()
  overlay(sigCtx, { ...fresh, style: 60, words }, 0.7)
  assert.ok(sigCtx.ops.includes('fillText'), 'Signature caption must render text')
  assert.equal(sigCtx.ops.includes('roundRect'), false, 'Default signature caption must NOT draw background boxes')

  // 2. Classic boxed style (style 1 — previously drew dark box)
  const classicCtx = createSpyDrawCtx()
  overlay(classicCtx, { ...fresh, style: 1, words }, 0.7)
  assert.ok(classicCtx.ops.includes('fillText'))
  assert.equal(classicCtx.ops.includes('roundRect'), false, 'Default classic caption must NOT draw background boxes')

  // 3. Motion preset with frosted glass + sliding pill (previously forced glass + pill bg)
  const motionPreset = CURATED_PRESET_CATALOG.find(
    (p) => p.surfaceMaterial === 'frosted-glass-specular' && p.layoutEngine === 'karaoke-2line',
  )
  assert.ok(motionPreset)
  const motionCtx = createSpyDrawCtx()
  overlay(motionCtx, { ...fresh, motionPresetId: motionPreset.id, words }, 0.7)
  assert.ok(motionCtx.ops.includes('fillText'))
  assert.equal(motionCtx.ops.includes('roundRect'), false, 'Default motion preset must NOT draw background plates')

  // 4. Viral ig-story-gooey preset (previously forced merged pill bg)
  const gooeyPreset = CURATED_PRESET_CATALOG.find((p) => p.layoutEngine === 'ig-story-gooey')
  assert.ok(gooeyPreset)
  const gooeyCtx = createSpyDrawCtx()
  overlay(gooeyCtx, { ...fresh, motionPresetId: gooeyPreset.id, words }, 0.7)
  assert.ok(gooeyCtx.ops.includes('fillText'))
  assert.equal(gooeyCtx.ops.includes('arcTo'), false, 'Default ig-story-gooey must NOT draw gooey background')
  assert.equal(gooeyCtx.ops.includes('roundRect'), false, 'Default ig-story-gooey must NOT draw box background')

  // 5. Kinetic karaoke-pill & typewriter-beam (previously forced pill/box bg)
  const kineticCtx = createSpyDrawCtx()
  overlay(kineticCtx, { ...fresh, kinetic: createKineticPreset('karaoke-pill'), words }, 0.7)
  assert.ok(kineticCtx.ops.includes('fillText'))
  assert.equal(kineticCtx.ops.includes('roundRect'), false, 'Default kinetic karaoke-pill must NOT draw background pill')
})

test('Enabling user captionBg renders customized background and persists cleanly via readEdit', () => {
  const words = [
    { text: 'Build', start: 0.0, end: 0.35 },
    { text: 'the', start: 0.36, end: 0.55 },
    { text: 'FUTURE', start: 0.56, end: 1.2 },
    { text: 'now', start: 1.21, end: 1.6 },
  ]
  const customBg = {
    enabled: true,
    mode: 'word',
    style: 'brutalist',
    color: '#FACC15',
    opacity: 0.92,
    paddingX: 0.65,
    paddingY: 0.35,
    radius: 0.4,
    borderWidth: 2.5,
    borderColor: '#09090B',
  }

  const payload = {
    ...newEdit(10),
    words,
    captionBg: customBg,
  }
  const persisted = readEdit(JSON.stringify(payload), 10)
  assert.deepEqual(persisted.captionBg, customBg)

  // Signature style with user bg enabled draws background
  const ctx1 = createSpyDrawCtx()
  overlay(ctx1, persisted, 0.7)
  assert.ok(ctx1.ops.includes('roundRect'), 'Enabled captionBg must paint background rect')
  assert.ok(ctx1.ops.includes('stroke'), 'Brutalist/bordered captionBg must stroke border')

  // Motion preset with phrase glass bg enabled draws background
  const motionPreset = CURATED_PRESET_CATALOG.find((p) => p.layoutEngine === 'karaoke-2line')
  const ctx2 = createSpyDrawCtx()
  overlay(
    ctx2,
    {
      ...persisted,
      motionPresetId: motionPreset.id,
      captionBg: { ...customBg, mode: 'phrase', style: 'glass' },
    },
    0.7,
  )
  assert.ok(ctx2.ops.includes('roundRect'), 'Motion preset with enabled captionBg must draw backdrop')

  // Viral ig-story-gooey with solid line bg enabled draws merged arcTo polygon
  const gooeyPreset = CURATED_PRESET_CATALOG.find((p) => p.layoutEngine === 'ig-story-gooey')
  const ctx3 = createSpyDrawCtx()
  overlay(
    ctx3,
    {
      ...persisted,
      motionPresetId: gooeyPreset.id,
      captionBg: { ...customBg, mode: 'line', style: 'solid' },
    },
    0.7,
  )
  assert.ok(ctx3.ops.includes('arcTo'), 'Enabled solid line captionBg on ig-story-gooey must trace merged polygon')
})

test('Studio matte refinement despeckles noise, fills holes, stabilizes temporally, and extracts subject focus', () => {
  const mw = 32
  const mh = 32
  const raw = new Float32Array(mw * mh).fill(0.05)

  // Place a solid person silhouette centered around x=22 (right side of frame), y=8..28
  for (let y = 8; y <= 28; y++) {
    for (let x = 18; x <= 26; x++) {
      raw[y * mw + x] = 0.94
    }
  }
  // Inject an isolated background speckle at (2, 2) and an interior pinhole at (22, 16)
  raw[2 * mw + 2] = 0.88
  raw[16 * mw + 22] = 0.12

  const pass1 = refineSubjectConfidenceMask(raw, mw, mh)
  // Isolated speckle must be suppressed
  assert.equal(pass1.alphaBytes[2 * mw + 2], 0, 'isolated background speckle should be removed')
  // Interior pinhole must be filled
  assert.ok(pass1.alphaBytes[16 * mw + 22] > 200, 'interior clothing pinhole should be filled')
  // Focus centroid must track the right-side person cleanly
  assert.ok(pass1.focus, 'subject focus must be detected')
  assert.ok(pass1.focus.x > 0.62 && pass1.focus.x < 0.78, `expected right-side focus x, got ${pass1.focus.x}`)

  // Temporal stabilization dampens slight frame-to-frame edge jitter
  const jittered = new Float32Array(raw)
  jittered[10 * mw + 18] = 0.55
  const pass2 = refineSubjectConfidenceMask(jittered, mw, mh, pass1.stabilized)
  assert.ok(
    pass2.stabilized[10 * mw + 18] > 0.6,
    'temporal EMA should stabilize small edge confidence dips against previous frame',
  )

  // Behind-subject mode should NOT strobe Vocal Echo on normal words unless explicitly enabled
  const baseEdit = {
    ...newEdit(10),
    captions: true,
    motionPresetOverrides: { occlusionMode: 'behind-subject' },
    words: [{ text: 'Studio', start: 0.2, end: 1.2 }],
  }
  const cleanEval = evaluateDepthCaptionState(baseEdit, 0.6)
  assert.equal(cleanEval.renderBehindSubject, true)
  assert.equal(cleanEval.isVocalEchoActive, false, 'behind-subject should not strobe fonts unless vocalEcho is explicitly enabled')
})

test('Smart 2D saliency reframing detects off-center subject and Blur framing mode preserves full video', () => {
  // Build a synthetic 64x36 frame with a warm skin-tone textured face on the far right (x=48..58, y=8..20)
  const w = 64
  const h = 36
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = 28
    rgba[i * 4 + 1] = 32
    rgba[i * 4 + 2] = 44
    rgba[i * 4 + 3] = 255
  }
  for (let y = 8; y <= 20; y++) {
    for (let x = 46; x <= 58; x++) {
      const off = (y * w + x) * 4
      const checker = (x + y) % 2 === 0 ? 18 : -12
      rgba[off] = 210 + checker
      rgba[off + 1] = 152 + checker
      rgba[off + 2] = 120 + checker
      rgba[off + 3] = 255
    }
  }

  const focus = computeSaliencyFocusFromRgba(rgba, w, h)
  assert.ok(focus.focusX > 0.65, `expected right-biased focusX, got ${focus.focusX}`)
  assert.ok(focus.focusY < 0.55, `expected upper-half focusY, got ${focus.focusY}`)

  // Convert focus into 9:16 crop pan coordinates for a 1920x1080 landscape source
  const pan = focusToPanCoords(focus.focusX, focus.focusY, 1920, 1080, 608, 1080, 1)
  assert.ok(pan.x > 0.7, `pan.x should shift right to frame right-side subject, got ${pan.x}`)

  // Blur framing mode keeps entire video uncropped inside 9:16 while cover box fills full canvas
  const info = { width: 1920, height: 1080, duration: 10, focus: [0.5] }
  const blurFrame = { ratio: '9:16', mode: 'Blur', x: 0.5, y: 0.5, zoom: 1 }
  const dims = dimensions(info, blurFrame)
  const fg = place(info, blurFrame, 2, dims.w, dims.h)
  const bgCover = computeCoverBox(info, dims.w, dims.h, 1)
  assert.equal(Math.round(fg.dw), dims.w, 'Blur mode foreground must fit full source width')
  assert.ok(fg.dh < dims.h, 'Blur mode foreground must not hard-crop landscape video in 9:16')
  assert.ok(bgCover.dw >= dims.w && bgCover.dh >= dims.h, 'Blur cover backdrop must fill full viewport')

  // readEdit persists Blur mode cleanly
  const saved = readEdit(JSON.stringify({ ...newEdit(10), frame: blurFrame }), 10)
  assert.equal(saved.frame.mode, 'Blur')
})

