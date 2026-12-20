import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'

mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents: [
      "export * from './packages/media-core/audioPro'",
      "export { STUDIO_FONTS, fonts } from './packages/caption-engine/index'",
      "export { newEdit, readEdit } from './packages/shared/model'",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  outfile: 'test-results/audio-pro.mjs',
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
})

const {
  DEFAULT_AUDIO_PRO,
  DEFAULT_DUCKING,
  applySidechainDuckingToPcm,
  computeDuckingEnvelope,
  detectBeatsFromMonoPcm,
  gainAtTime,
  snapTimeToBeats,
  STUDIO_FONTS,
  fonts,
  newEdit,
  readEdit,
} = await import('../test-results/audio-pro.mjs')

function makeClickTrack(bpm, durationSec, sampleRate = 22050) {
  const total = Math.floor(durationSec * sampleRate)
  const pcm = new Float32Array(total)
  const period = 60 / bpm
  for (let i = 0; i * period < durationSec; i++) {
    const start = Math.floor(i * period * sampleRate)
    const accent = i % 4 === 0 ? 1.0 : 0.65
    for (let k = 0; k < 420 && start + k < total; k++) {
      pcm[start + k] += accent * Math.sin((2 * Math.PI * 160 * k) / sampleRate) * Math.exp(-k / 75)
    }
  }
  return pcm
}

test('detectBeatsFromMonoPcm accurately detects 120 BPM click track and musical bars', () => {
  const sr = 22050
  const dur = 8
  const pcm = makeClickTrack(120, dur, sr)
  const res = detectBeatsFromMonoPcm(pcm, sr, dur)
  assert.ok(res.bpm >= 118 && res.bpm <= 122, `Expected ~120 BPM, got ${res.bpm}`)
  assert.ok(res.beats.length >= 12, `Expected >= 12 beats in 8s at 120 BPM, got ${res.beats.length}`)
  assert.ok(res.bars.length >= 3, `Expected >= 3 bars in 8s, got ${res.bars.length}`)
  for (let i = 1; i < res.beats.length; i++) {
    const dt = res.beats[i] - res.beats[i - 1]
    assert.ok(dt > 0.2 && dt < 0.8, `Unexpected beat gap ${dt}`)
  }
})

test('detectBeatsFromMonoPcm handles silence cleanly without NaNs', () => {
  const silent = new Float32Array(22050 * 2)
  const res = detectBeatsFromMonoPcm(silent, 22050, 2)
  assert.equal(res.bpm, 0)
  assert.deepEqual(res.beats, [])
  assert.deepEqual(res.bars, [])
})

test('snapTimeToBeats respects density, threshold, and toggle state', () => {
  const audioPro = {
    ...DEFAULT_AUDIO_PRO,
    bpm: 120,
    beats: [0.5, 1.0, 1.5, 2.0, 2.5],
    bars: [0.5, 2.5],
    onsets: [0.25, 0.75, 1.25],
    snapToBeats: true,
    beatDensity: 'beats',
  }

  const nearBeat = snapTimeToBeats(1.06, audioPro, 0.1)
  assert.equal(nearBeat.snapped, true)
  assert.equal(nearBeat.time, 1.0)

  const far = snapTimeToBeats(1.25, audioPro, 0.1)
  assert.equal(far.snapped, false)
  assert.equal(far.time, 1.25)

  const allHits = snapTimeToBeats(1.27, { ...audioPro, beatDensity: 'all' }, 0.05)
  assert.equal(allHits.snapped, true)
  assert.equal(allHits.time, 1.25)

  const barsOnly = snapTimeToBeats(1.02, { ...audioPro, beatDensity: 'bars' }, 0.1)
  assert.equal(barsOnly.snapped, false)

  const disabled = snapTimeToBeats(1.02, { ...audioPro, snapToBeats: false }, 0.1)
  assert.equal(disabled.snapped, false)
})

test('computeDuckingEnvelope & applySidechainDuckingToPcm attenuate speech windows and recover smoothly', () => {
  const dur = 10
  const peaks = Array.from({ length: 100 }, () => 0.2)
  const words = [{ start: 2.0, end: 5.0, text: 'Voiceover' }]
  const env = computeDuckingEnvelope(
    peaks,
    dur,
    { ...DEFAULT_DUCKING, enabled: true, reductionDb: -12, attackMs: 40, releaseMs: 250, useTranscript: true },
    words,
    512,
  )

  const preGain = gainAtTime(env, dur, 0.5)
  const midSpeechGain = gainAtTime(env, dur, 3.5)
  const postRecoveryGain = gainAtTime(env, dur, 8.5)

  assert.ok(preGain > 0.95, `Expected ~1.0 before speech, got ${preGain}`)
  assert.ok(midSpeechGain < 0.35, `Expected strong ducking (~0.25) during speech, got ${midSpeechGain}`)
  assert.ok(postRecoveryGain > 0.9, `Expected recovery after speech, got ${postRecoveryGain}`)

  const stereo = new Float32Array(2 * 1000).fill(0.8)
  const ducked = applySidechainDuckingToPcm(stereo, 2, 1000, 3.0, dur, env)
  assert.equal(ducked.length, stereo.length)
  assert.ok(ducked.every((v) => Number.isFinite(v) && Math.abs(v) <= 1))
  assert.ok(Math.abs(ducked[500]) < 0.3, `Expected PCM attenuated during speech, got ${ducked[500]}`)
})

test('STUDIO_FONTS map to registered caption-engine fonts and readEdit round-trips captionFont & audioPro', () => {
  for (const item of STUDIO_FONTS) {
    if (item.id) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(fonts, item.id),
        `Studio font ${item.id} must be registered in caption-engine fonts map`,
      )
    }
  }
  const edit = {
    ...newEdit(30),
    captionFont: 'BebasNeue',
    audioPro: {
      ...DEFAULT_AUDIO_PRO,
      bpm: 124.5,
      confidence: 0.92,
      beats: [0.48, 0.96, 1.44],
      bars: [0.48],
      onsets: [0.24, 0.48],
      ducking: { ...DEFAULT_DUCKING, enabled: true, reductionDb: -14 },
    },
  }
  const parsed = readEdit(JSON.stringify(edit), 30)
  assert.equal(parsed.captionFont, 'BebasNeue')
  assert.equal(parsed.audioPro?.bpm, 124.5)
  assert.equal(parsed.audioPro?.ducking.enabled, true)
  assert.equal(parsed.audioPro?.ducking.reductionDb, -14)
})
