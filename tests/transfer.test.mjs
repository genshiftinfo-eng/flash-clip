import { test } from 'node:test'
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents: ['media-core/transfer', 'ai/providers', 'shared/youtube', 'storage/downloads']
      .map((s) => "export * from './packages/" + s + "'")
      .join('\n'),
    resolveDir: process.cwd(),
  },
  outfile: 'test-results/transfers.mjs',
  bundle: true,
  format: 'esm',
  platform: 'browser',
})
const { monitoredStream, parseLinks, variants, analyze, youtubePage } =
  await import('../test-results/transfers.mjs')
test('Premium navigation stays with YouTube and drops tracking data', () => {
  assert.equal(
    youtubePage('https://youtube.com/shorts/abcdefghijk?ref=x').watch,
    'https://www.youtube.com/watch?v=abcdefghijk',
  )
  assert.equal(youtubePage('https://notyoutube.com/shorts/abcdefghijk'), undefined)
  assert.throws(() => parseLinks('https://youtu.be/abcdefghijk'))
  assert.deepEqual(parseLinks('https://example.org/v.mp4#time=5\nhttps://example.org/v.mp4'), [
    'https://example.org/v.mp4',
  ])
})
test('variant list includes muxed same-origin sources, excludes locked and separate audio', () => {
  const src =
    '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=500000,RESOLUTION=640x360\nsmall.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=1200000,AUDIO="other"\nlarge.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\nhttps://other.example/other.m3u8'
  assert.deepEqual(variants(src, 'https://origin.example/dir/master.m3u8'), {
    'https://origin.example/dir/small.m3u8': '640 × 360 · 500 kb/s',
  })
  assert.throws(() =>
    variants(src + '\n#EXT-X-SESSION-KEY:METHOD=AES-128', 'https://origin.example/master.m3u8'),
  )
})
test('interrupted media resumes with exact ranges and refuses changed entities', async (t) => {
  const previous = globalThis.fetch
  t.after(() => {
    globalThis.fetch = previous
  })
  for (const mismatch of [false, true]) {
    const first = new Response('abc', {
      headers: { 'Content-Length': '6', 'Accept-Ranges': 'bytes', ETag: '"one"' },
    })
    Object.defineProperty(first, 'url', { value: 'https://media.example/movie.mp4' })
    let called = false
    globalThis.fetch = async (url, opts) => {
      called = true
      assert.equal(opts.headers.Range, 'bytes=3-')
      assert.equal(opts.headers['If-Range'], '"one"')
      const r = new Response('def', {
        status: 206,
        headers: { ETag: mismatch ? '"two"' : '"one"', 'Content-Range': 'bytes 3-5/6' },
      })
      Object.defineProperty(r, 'url', { value: url })
      return r
    }
    const received = new Response(monitoredStream(first, new AbortController().signal, () => {})).text()
    if (mismatch) await assert.rejects(received, /source changed/i)
    else assert.equal(await received, 'abcdef')
    assert(called)
  }
})
test('hour transcript is divided, timestamps stay absolute and highest scoring clips are retained', async (t) => {
  const previous = globalThis.fetch
  t.after(() => {
    globalThis.fetch = previous
  })
  let requests = 0
  globalThis.fetch = async (url, init) => {
    const payload = JSON.parse(init.body)
    assert(payload.messages[0].content.length < 45000)
    const content = JSON.stringify([
      { first: 0, last: 2, score: ++requests, name: 'Moment', reason: 'Sentence' },
    ])
    return Response.json({ choices: [{ message: { content } }] })
  }
  const words = Array.from({ length: 7200 }, (_, i) => ({
    text: 'hello',
    start: i * 0.5,
    end: i * 0.5 + 0.5,
  }))
  const clips = await analyze(
    words,
    { name: 'Ollama', key: '', model: 'llama', endpoint: 'http://localhost:11434/v1' },
    'test',
    2,
    4,
    new AbortController().signal,
  )
  assert(requests >= 6 && clips.length === 2 && clips[0].start > clips[1].start && clips[0].start > 2900)
})
