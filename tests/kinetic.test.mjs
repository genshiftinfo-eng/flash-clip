import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'

mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents: [
      "export * from './packages/caption-engine/kinetic'",
      "export { subtitles, phrase } from './packages/caption-engine/index'",
      "export { sanitizeFontFamily } from './packages/caption-engine/customFonts'",
      "export { readEdit, newEdit } from './packages/shared/model'",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  outfile: 'test-results/kinetic.mjs',
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
})

const {
  KINETIC_PRESETS,
  createKineticPreset,
  springResponse,
  easeOutCubic,
  evaluateKineticWord,
  parseSubtitlesUniversal,
  exportSubtitlesUniversal,
  subtitles,
  phrase,
  sanitizeFontFamily,
  readEdit,
  newEdit,
} = await import('../test-results/kinetic.mjs')

test('KINETIC_PRESETS defines 6 deterministic presets with zero emojis', () => {
  assert.equal(KINETIC_PRESETS.length, 6)
  const ids = KINETIC_PRESETS.map((p) => p.id)
  assert.deepEqual(ids, [
    'spring-pop',
    'karaoke-pill',
    'punch-scale',
    'slide-snap',
    'typewriter-beam',
    'word-glow',
  ])
  assert.equal(/\p{Extended_Pictographic}/u.test(JSON.stringify(KINETIC_PRESETS)), false)
})

test('springResponse and easeOutCubic are pure deterministic functions of time', () => {
  assert.equal(springResponse(0, 11, 26), 0)
  assert.equal(springResponse(-0.5, 11, 26), 0)
  const s1 = springResponse(0.12, 11, 26)
  const s2 = springResponse(0.12, 11, 26)
  assert.equal(s1, s2)
  assert.ok(s1 > 1, 'underdamped spring should overshoot 1.0 near first peak')
  assert.ok(Math.abs(springResponse(2.0, 11, 26) - 1) < 0.001, 'spring settles to 1.0')
  assert.equal(easeOutCubic(0), 0)
  assert.equal(easeOutCubic(1), 1)
  assert.ok(easeOutCubic(0.5) > 0.8)
})

test('evaluateKineticWord is bit-identical across calls and bounded for every preset', () => {
  for (const meta of KINETIC_PRESETS) {
    const input = {
      preset: meta.id,
      wordIndex: 1,
      activeIndex: 1,
      elapsed: 0.14,
      progress: 0.42,
      damping: meta.defaultDamping,
      stiffness: meta.defaultStiffness,
      activeScale: meta.defaultScale,
    }
    const a = evaluateKineticWord(input)
    const b = evaluateKineticWord(input)
    assert.deepEqual(a, b)
    assert.ok(a.scale >= 0.7 && a.scale <= 1.85, `${meta.id} scale bounded`)
    assert.ok(a.opacity >= 0 && a.opacity <= 1, `${meta.id} opacity bounded`)
  }

  // Karaoke pill illuminates only active word
  const activePill = evaluateKineticWord({
    preset: 'karaoke-pill',
    wordIndex: 1,
    activeIndex: 1,
    elapsed: 0.2,
    progress: 0.5,
    damping: 15,
    stiffness: 28,
    activeScale: 1.08,
  })
  const futurePill = evaluateKineticWord({
    preset: 'karaoke-pill',
    wordIndex: 2,
    activeIndex: 1,
    elapsed: 0.2,
    progress: 0.5,
    damping: 15,
    stiffness: 28,
    activeScale: 1.08,
  })
  assert.ok(activePill.pillAlpha > 0.9)
  assert.equal(futurePill.pillAlpha, 0)

  // Typewriter hides future words and reveals active word progressively
  const twFuture = evaluateKineticWord({
    preset: 'typewriter-beam',
    wordIndex: 2,
    activeIndex: 1,
    elapsed: 0.1,
    progress: 0.3,
    damping: 18,
    stiffness: 24,
    activeScale: 1.04,
  })
  const twActive = evaluateKineticWord({
    preset: 'typewriter-beam',
    wordIndex: 1,
    activeIndex: 1,
    elapsed: 0.1,
    progress: 0.3,
    damping: 18,
    stiffness: 24,
    activeScale: 1.04,
  })
  assert.equal(twFuture.opacity, 0)
  assert.ok(twActive.revealRatio > 0.2 && twActive.revealRatio < 0.6)
})

test('parseSubtitlesUniversal parses SRT, ASS (stripping override tags), and WebVTT inline word cues', () => {
  const srt = [
    '1',
    '00:00:01,000 --> 00:00:03,000',
    'Hello kinetic world',
    '',
    '2',
    '00:00:03,500 --> 00:00:05,500',
    'Zero watermark',
    '',
  ].join('\n')
  const parsedSrt = parseSubtitlesUniversal(srt, 30, subtitles)
  assert.equal(parsedSrt.detectedFormat, 'srt')
  assert.equal(parsedSrt.words.length, 5)
  assert.equal(parsedSrt.words[0].text, 'Hello')
  assert.ok(Math.abs(parsedSrt.words[0].start - 1) < 0.01)

  const ass = [
    '[Script Info]',
    'Title: Test',
    'ScriptType: v4.00+',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    'Dialogue: 0,0:00:00.50,0:00:02.50,Default,,0,0,0,,{\\an8\\b1}Cinema\\NGrade',
  ].join('\n')
  const parsedAss = parseSubtitlesUniversal(ass, 30, subtitles)
  assert.equal(parsedAss.words.length, 2)
  assert.deepEqual(
    parsedAss.words.map((w) => w.text),
    ['Cinema', 'Grade'],
  )

  const inlineVtt = [
    'WEBVTT',
    '',
    '00:00:01.000 --> 00:00:03.000',
    'Frame <00:00:01.600>accurate <00:00:02.200>sync',
  ].join('\n')
  const parsedVtt = parseSubtitlesUniversal(inlineVtt, 30, subtitles)
  assert.equal(parsedVtt.detectedFormat, 'vtt')
  assert.equal(parsedVtt.words.length, 3)
  assert.ok(Math.abs(parsedVtt.words[1].start - 1.6) < 0.01)
})

test('exportSubtitlesUniversal emits valid SRT, VTT, ASS, and LRC clipped to selection range', () => {
  const words = [
    { text: 'Before', start: 0.2, end: 0.8 },
    { text: 'Frame', start: 2.0, end: 2.5 },
    { text: 'accurate', start: 2.5, end: 3.1 },
    { text: 'export', start: 3.1, end: 3.8 },
    { text: 'After', start: 9.0, end: 9.8 },
  ]
  const range = { start: 2.0, end: 5.0 }

  const srt = exportSubtitlesUniversal(words, range, 'srt', phrase, 3)
  assert.ok(srt.includes('Frame accurate export'))
  assert.ok(!srt.includes('Before'))
  assert.ok(!srt.includes('After'))

  const vtt = exportSubtitlesUniversal(words, range, 'vtt', phrase, 3)
  assert.ok(vtt.startsWith('WEBVTT'))
  assert.ok(vtt.includes('Frame accurate export'))

  const ass = exportSubtitlesUniversal(words, range, 'ass', phrase, 3)
  assert.ok(ass.includes('Dialogue:'))
  assert.ok(ass.includes('Frame accurate export'))

  const lrc = exportSubtitlesUniversal(words, range, 'lrc', phrase, 3)
  assert.ok(lrc.includes('Frame accurate export'))
})

test('sanitizeFontFamily and readEdit validate and preserve kinetic state cleanly', () => {
  const fam = sanitizeFontFamily('My Custom_Font-Bold.woff2')
  assert.match(fam, /^FlashCustom_[A-Za-z0-9_-]+$/)
  assert.ok(!fam.includes('.woff2'))
  const base = newEdit(30)
  const kinetic = createKineticPreset('punch-scale', {
    accentColor: '#38BDF8',
    customFontId: 'font-123',
    customFontName: 'Custom-Display',
    customFontLabel: 'Display.woff2',
  })
  const parsed = readEdit(JSON.stringify({ ...base, kinetic }), 30)
  assert.equal(parsed.kinetic?.preset, 'punch-scale')
  assert.equal(parsed.kinetic?.accentColor, '#38BDF8')
  assert.equal(parsed.kinetic?.customFontId, 'font-123')
})
