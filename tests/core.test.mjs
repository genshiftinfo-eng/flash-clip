import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'
mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents: ['shared/model', 'caption-engine/index', 'ai/local', 'ai/providers']
      .map((x) => "export * from './packages/" + x + "'")
      .join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  outfile: 'test-results/core.mjs',
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
})
const {
  time,
  parse,
  asSubtitle,
  subtitles,
  splitWords,
  active,
  readEdit,
  newEdit,
  dimensions,
  place,
  localHighlights,
  presets,
  phrase,
  romanize,
  bound,
  safeName,
  languages,
} = await import('../test-results/core.mjs')
test('timecodes round-trip milliseconds, including long videos', () => {
  for (const n of [0, 1.007, 3599.999, 3600, 360000.002]) assert.equal(parse(time(n)), n)
  assert.equal(parse('1:08,22'), 68.22)
  assert(Number.isNaN(parse('not a time')))
  assert.deepEqual(bound({ start: -1, end: 420 }, 13), { start: 0, end: 13 })
})
test('subtitle interchange clips timestamps to the selection', () => {
  const r = { start: 0, end: 4 },
    words = splitWords('one two three four', r)
  assert.equal(active(words, 1), 1)
  assert.equal(active(words, 4), -1)
  for (const vtt of [false, true]) {
    const out = asSubtitle(words, { start: 1.3, end: 2.7 }, vtt)
    assert.deepEqual(subtitles(out, 2), [
      { start: 0, end: 0.7, text: 'two' },
      { start: 0.7, end: 1.4, text: 'three' },
    ])
  }
})
test('import rejects invalid edits', () => {
  const e = newEdit(20)
  assert.deepEqual(readEdit(JSON.stringify(e), 20), e)
  assert.throws(() => readEdit(JSON.stringify(e), 1))
  assert.throws(() => readEdit('{"words":[]}', 10))
  e.style = presets.length
  assert.throws(() => readEdit(JSON.stringify(e), 20))
})
test('filename boundaries strip path separators', () => {
  assert(!/[\\/]/.test(safeName('../../clip\\foo')))
})
test('smart fill follows horizontal detail and preserves coverage', () => {
  const f = { ...newEdit(1).frame, ratio: '9:16' },
    info = { width: 1920, height: 1080, focus: [0.2, 0.9], duration: 10 }
  const { w, h } = dimensions(info, f)
  assert.equal(h, 1080)
  assert.equal(w, 608)
  const a = place(info, f, 0, w, h),
    b = place(info, f, 8, w, h)
  assert(a.x > b.x && a.x <= 0 && b.x + b.dw >= w)
})
test('caption set has unique rendered combinations and supports Urdu', () => {
  assert.equal(new Set(presets.map((x) => [x.font, x.anim, x.weight, x.scale, x.box].join('/'))).size, 72)
  assert(Object.keys(languages).length >= 14)
  assert.equal(romanize('پاکستان'), 'Pakistan')
})
test('local ranking reacts to audio and produces non-overlapping clips', () => {
  const info = { duration: 10, peaks: Array(100).fill(0) }
  assert.throws(() => localHighlights(info, [], 2, 2))
  info.peaks.fill(0.95, 70, 90)
  const clips = localHighlights(info, [], 3, 2)
  assert(Math.abs(clips[0].start - 7) < 0.5)
  for (const c of clips)
    assert(c.start >= 0 && c.end <= 10 && clips.every((x) => c === x || c.end <= x.start || x.end <= c.start))
})

test('import boundaries preserve ordered words and romanization', () => {
  const e = newEdit(20)
  e.words = [
    { text: 'later', start: 5, end: 6 },
    { text: 'earlier', start: 2, end: 4 },
  ]
  assert.throws(() => readEdit(JSON.stringify(e), 20))
  assert.equal(romanize('آپ کیسے ہیں؟'), 'aap kaise hain?')
})
test('provider formats, native browser-direct Gemini REST, OpenRouter headers, and invalid responses', async (t) => {
  const { analyze, makeProvider, reasoning, timedWords } = await import('../test-results/core.mjs')
  assert.deepEqual(
    timedWords(
      [
        { text: 'bad', start: NaN, end: 2 },
        { text: 'valid', start: 0, end: 10 },
      ],
      { start: 7, end: 9 },
      'en',
    ),
    [{ text: 'valid', start: 7, end: 9 }],
  )
  const old = globalThis.fetch
  t.after(() => {
    globalThis.fetch = old
  })
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push([String(url), init])
    if (String(url).includes('generativelanguage.googleapis.com/v1beta/models/')) {
      assert.equal(init.credentials, 'omit')
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify([
                    { first: 0, last: 1, name: 'Line', score: 85, reason: 'Complete sentence.' },
                  ]),
                },
              ],
            },
          },
        ],
      })
    }
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'omit')
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify([
              { first: 0, last: 1, name: 'Line', score: 85, reason: 'Complete sentence.' },
            ]),
          },
        },
      ],
    })
  }
  const signal = new AbortController().signal
  const range = { start: 5, end: 7 }
  const words = splitWords('Hello world', range)

  // Gemini requires a BYOK key (no server proxy)
  const gemNoKey = makeProvider('Gemini', reasoning)
  await assert.rejects(analyze(words, gemNoKey, 'hook', 1, 10, signal))
  assert.equal(calls.length, 0)

  // Gemini calls native v1beta generateContent directly and strips untrusted non-base64 frames
  const gem = { ...gemNoKey, key: 'AIza-test-key' }
  const result = await analyze(words, gem, 'hook', 1, 10, signal, {
    duration: 10,
    thumbs: ['data:image/jpeg;base64,QQ==', 'https://untrusted.test/photo'],
  })
  assert.match(calls[0][0], /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-2\.5-flash:generateContent\?key=/)
  assert.ok(!calls[0][0].includes('/v1beta/openai'))
  const sentParts = JSON.parse(calls[0][1].body).contents[0].parts
  assert.equal(sentParts.length, 2)
  assert.equal(sentParts[1].inline_data.data, 'QQ==')
  assert.ok(!calls[0][1].body.includes('untrusted.test'))
  assert.equal(result[0].start, 5)
  assert.equal(result[0].end, 7)

  // OpenRouter sends HTTP-Referer and X-Title headers
  const or = { ...makeProvider('OpenRouter', reasoning), key: 'sk-or-test' }
  const orResult = await analyze(words, or, 'hook', 1, 10, signal)
  assert.equal(calls[1][0], 'https://openrouter.ai/api/v1/chat/completions')
  assert.equal(calls[1][1].headers['X-Title'], 'Qlipix')
  assert.ok(calls[1][1].headers['HTTP-Referer'])
  assert.equal(orResult[0].start, 5)

  // Non-HTTPS custom endpoints are rejected before fetch
  await assert.rejects(
    analyze(words, { ...gem, name: 'Custom chat', endpoint: 'http://remote.example' }, '', 1, 1, signal),
  )
  assert.equal(calls.length, 2)

  // Out-of-range word indices are rejected cleanly
  globalThis.fetch = async () =>
    Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify([{ first: 1, last: 999, name: 'Bad', reason: 'x', score: 10 }]) }] } }],
    })
  await assert.rejects(analyze(words, gem, '', 1, 1, signal))
})
test('caption phrases restart at sentences, pauses and clip boundaries', () => {
  const all = { start: 0, end: 8 }
  const words = splitWords('Hello. There are four words. Then we go.', all)
  assert.deepEqual(phrase(words, 4, 4, all), { first: 1, end: 5 })
  assert.deepEqual(phrase(words, 2, 4, { start: 2, end: 4 }), { first: 2, end: 4 })
  assert.deepEqual(phrase(words, 3, 2, all), { first: 3, end: 5 })
  assert.deepEqual(
    phrase(
      [
        { text: 'one', start: 0, end: 1 },
        { text: 'two', start: 2, end: 3 },
      ],
      1,
      3,
      all,
    ),
    { first: 1, end: 2 },
  )
  for (let style = 60; style < presets.length; style++)
    assert.equal(readEdit(JSON.stringify({ ...newEdit(8), style, phraseLength: 3 }), 8).style, style)
})
test('pause cuts preserve padding and stay inside selection', async () => {
  const { audibleRanges } = await import('../test-results/core.mjs')
  const info = {
    fps: 30,
    duration: 6,
    peaks: Array.from({ length: 60 }, (_, i) => ((i >= 10 && i < 20) || (i >= 32 && i < 47) ? 1 : 0)),
  }
  const segments = audibleRanges(info, { start: 0.2, end: 5.7 }, 0.12, 0.5)
  assert.equal(segments.length, 2)
  assert.equal(segments[0].start, 0.9)
  assert.equal(segments[0].end, 2.1)
  assert.equal(segments[1].start, 3.1)
  assert.equal(audibleRanges({ ...info, peaks: [0, 0, 0] }, { start: 0, end: 6 }, 0.08, 0.5).length, 0)
})
test('WebVTT anchors survive import and readable phrase export', () => {
  const words = subtitles(
    'WEBVTT\n\n00:00.000 --> 00:04.000\n<v A>Ready <00:00.300><c>to</c> <00:01.250>go.</v>',
    5,
  )
  assert.equal(words[1].start, 0.3)
  assert.equal(words[2].start, 1.25)
  assert.match(
    asSubtitle(words, { start: 0.2, end: 3 }, true, 4),
    /00:00:00\.000 --> 00:00:02\.800\nReady to go\./,
  )
  assert.equal(subtitles('00:00.000 --> 00:02.000\nOne two', 1).length, 1)
})
