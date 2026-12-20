import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'

mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents: [
      "export * from './packages/media-core/capabilities'",
      "export { initialFrame } from './packages/shared/model'",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  outfile: 'test-results/export-pro.mjs',
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
})

const {
  EXPORT_PRESETS,
  estimateOutputBytes,
  probeEncoderSupport,
  recommendedBitrateMbps,
  resolveCodecCandidates,
  resolveExportDimensions,
  initialFrame,
} = await import('../test-results/export-pro.mjs')

test('resolveCodecCandidates chooses High Level 5.2 AVC for 4K60 MP4 and VP9-only for WebMAlpha', () => {
  const mp4_4k60 = resolveCodecCandidates('MP4', 3840, 2160, 60, 'avc')
  assert.equal(mp4_4k60[0].codec, 'avc')
  assert.equal(mp4_4k60[0].fullCodecString, 'avc1.640034')

  const mp4_1080p30 = resolveCodecCandidates('MP4', 1920, 1080, 30)
  assert.equal(mp4_1080p30[0].fullCodecString, 'avc1.640028')

  const alpha = resolveCodecCandidates('WebMAlpha', 1920, 1080, 30, 'av1')
  assert.equal(alpha.length, 1)
  assert.equal(alpha[0].codec, 'vp9')
  assert.equal(alpha[0].fullCodecString, 'vp09.00.41.08')
})

test('recommendedBitrateMbps scales monotonically with resolution, fps, and quality within 2-65 Mbps', () => {
  const hd30 = recommendedBitrateMbps(1920, 1080, 30, 'High')
  const hd60 = recommendedBitrateMbps(1920, 1080, 60, 'High')
  const uhd60 = recommendedBitrateMbps(3840, 2160, 60, 'High')
  const uhd60VeryHigh = recommendedBitrateMbps(3840, 2160, 60, 'Very high')

  assert.ok(hd30 >= 6 && hd30 <= 12)
  assert.ok(hd60 > hd30)
  assert.ok(uhd60 > hd60)
  assert.ok(uhd60VeryHigh > uhd60)
  assert.ok(uhd60VeryHigh <= 65)
})

test('estimateOutputBytes computes deterministic file sizes including audio and container overhead', () => {
  const silent = estimateOutputBytes(10, 8, false)
  // 10s * 8 Mbps / 8 = 10 MB * 1.02 = 10,200,000 bytes
  assert.equal(silent, 10200000)

  const withAudio = estimateOutputBytes(10, 8, true, 192)
  assert.ok(withAudio > silent)
  assert.equal(estimateOutputBytes(0, 8, true), 0)
})

test('resolveExportDimensions outputs even 4K UHD 3840x2160 for 16:9 and 2160x3840 for 9:16 portrait', () => {
  const info = {
    duration: 30,
    width: 1920,
    height: 1080,
    fps: 30,
    audio: true,
    codec: 'AVC',
    thumbs: [],
    peaks: [],
    focus: [],
  }
  assert.deepEqual(resolveExportDimensions(info, { ...initialFrame, ratio: '16:9' }, 2160), {
    w: 3840,
    h: 2160,
  })
  assert.deepEqual(resolveExportDimensions(info, { ...initialFrame, ratio: '9:16' }, 3840), {
    w: 2160,
    h: 3840,
  })
})

test('EXPORT_PRESETS include 4K60 MP4, 1080p60 MP4, VP9 Alpha WebM, and Lossless Copy without emojis', () => {
  const ids = EXPORT_PRESETS.map((p) => p.id)
  assert.deepEqual(ids, ['4k60', '1080p60', 'alpha-overlay', 'stream-copy'])
  const alphaPreset = EXPORT_PRESETS.find((p) => p.id === 'alpha-overlay')
  assert.equal(alphaPreset?.format, 'WebMAlpha')
  assert.equal(alphaPreset?.alpha, true)
  assert.equal(/\p{Extended_Pictographic}/u.test(JSON.stringify(EXPORT_PRESETS)), false)
})

test('probeEncoderSupport gracefully degrades when VideoEncoder is absent (Node environment)', async () => {
  const result = await probeEncoderSupport({
    format: 'MP4',
    width: 3840,
    height: 2160,
    fps: 60,
    bitrateMbps: 42,
    preferredCodec: 'avc',
  })
  assert.equal(result.supported, false)
  assert.equal(result.codec, 'avc')
  assert.equal(result.fullCodecString, 'avc1.640034')
})
