import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'

mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents: [
      "export * from './packages/media-core/speedRamp'",
      "export { readEdit, newEdit } from './packages/shared/model'",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  outfile: 'test-results/speed-ramp.mjs',
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
})

const {
  SPEED_RAMP_PRESETS,
  createSpeedRampPreset,
  evaluateSpeedAtNormalized,
  buildTimeRemapLUT,
  computeShutterBlur,
  speedToGraphY,
  graphYToSpeed,
  timeStretchAudioChunk,
  isSpeedRampActive,
  readEdit,
  newEdit,
} = await import('../test-results/speed-ramp.mjs')

test('SPEED_RAMP_PRESETS includes Montage, Hero Slow-Mo, Bullet Time, and Flash Whip with zero emojis', () => {
  assert.deepEqual(
    SPEED_RAMP_PRESETS.map((p) => p.id),
    ['montage', 'hero-slowmo', 'bullet-time', 'flash-whip'],
  )
  assert.equal(/\p{Extended_Pictographic}/u.test(JSON.stringify(SPEED_RAMP_PRESETS)), false)
})

test('evaluateSpeedAtNormalized matches exact endpoints and smooth Bezier transitions within [0.1, 8.0]', () => {
  const ramp = createSpeedRampPreset('flash-whip')
  assert.ok(Math.abs(evaluateSpeedAtNormalized(ramp, 0) - 0.8) < 0.001)
  assert.ok(Math.abs(evaluateSpeedAtNormalized(ramp, 0.52) - 6.0) < 0.01)
  assert.ok(Math.abs(evaluateSpeedAtNormalized(ramp, 1) - 1.0) < 0.001)

  for (let i = 0; i <= 50; i++) {
    const v = evaluateSpeedAtNormalized(ramp, i / 50)
    assert.ok(v >= 0.1 && v <= 8.0)
  }
})

test('buildTimeRemapLUT is strictly monotonic and exact for constant 1x, 2x, and 0.5x speeds', () => {
  const linear = {
    enabled: true,
    preset: 'custom',
    points: [
      { x: 0, speed: 1 },
      { x: 1, speed: 1 },
    ],
    curveTension: 0.7,
    shutterAngle: 0,
    preservePitch: true,
  }
  assert.equal(isSpeedRampActive(linear), false)

  const fast2x = { ...linear, points: [{ x: 0, speed: 2 }, { x: 1, speed: 2 }] }
  assert.equal(isSpeedRampActive(fast2x), true)
  const lut2x = buildTimeRemapLUT(fast2x, 10, 256)
  assert.ok(Math.abs(lut2x.outputDuration - 5.0) < 0.01)
  assert.ok(Math.abs(lut2x.sourceTimeAtOutput(2.5).sourceOffset - 5.0) < 0.02)

  const slowHalf = { ...linear, points: [{ x: 0, speed: 0.5 }, { x: 1, speed: 0.5 }] }
  const lutHalf = buildTimeRemapLUT(slowHalf, 10, 256)
  assert.ok(Math.abs(lutHalf.outputDuration - 20.0) < 0.02)

  const montage = createSpeedRampPreset('montage')
  const lutM = buildTimeRemapLUT(montage, 20, 512)
  let prev = -1
  for (let i = 0; i <= 100; i++) {
    const outT = (i / 100) * lutM.outputDuration
    const { sourceOffset } = lutM.sourceTimeAtOutput(outT)
    assert.ok(sourceOffset >= prev, 'sourceOffset must be strictly monotonic non-decreasing')
    prev = sourceOffset
  }
  assert.ok(Math.abs(prev - 20) < 0.02)
})

test('computeShutterBlur scales monotonically with velocity and shutter angle', () => {
  const ramp180 = createSpeedRampPreset('montage')
  const ramp0 = { ...ramp180, shutterAngle: 0 }
  const ramp360 = { ...ramp180, shutterAngle: 360 }

  assert.equal(computeShutterBlur(ramp0, 4.0), 0)
  assert.equal(computeShutterBlur(ramp180, 1.0), 0)
  const b2 = computeShutterBlur(ramp180, 2.0)
  const b4 = computeShutterBlur(ramp180, 4.0)
  const b4Wide = computeShutterBlur(ramp360, 4.0)
  assert.ok(b2 > 0)
  assert.ok(b4 > b2)
  assert.ok(b4Wide > b4)
  assert.ok(b4Wide <= 1.5)
})

test('timeStretchAudioChunk supports both WSOLA pitch preservation (soundtouchjs) and varispeed resampling', () => {
  const frames = 8192
  const stereo = new Float32Array(frames * 2)
  for (let i = 0; i < frames; i++) {
    const sample = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5
    stereo[i * 2] = sample
    stereo[i * 2 + 1] = sample
  }

  const wsolaFast = timeStretchAudioChunk(stereo, 2, 2.0, true)
  assert.ok(wsolaFast.length > 0)
  assert.ok(Math.abs(wsolaFast.length / 2 - frames / 2) < 256)
  assert.ok(wsolaFast.every((v) => Number.isFinite(v)))

  const wsolaSlow = timeStretchAudioChunk(stereo, 2, 0.5, true)
  assert.ok(wsolaSlow.length / 2 > frames * 1.5)
  assert.ok(wsolaSlow.every((v) => Number.isFinite(v)))

  const varispeed = timeStretchAudioChunk(stereo, 2, 2.0, false)
  assert.equal(varispeed.length / 2, frames / 2)
})

test('speedToGraphY/graphYToSpeed round-trip and readEdit preserves speedRamp config', () => {
  for (const s of [0.1, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0]) {
    const rt = graphYToSpeed(speedToGraphY(s))
    assert.ok(Math.abs(rt - s) <= 0.02, `expected ${s}, got ${rt}`)
  }

  const base = newEdit(30)
  const speedRamp = createSpeedRampPreset('hero-slowmo')
  const parsed = readEdit(JSON.stringify({ ...base, speedRamp }), 30)
  assert.equal(parsed.speedRamp?.enabled, true)
  assert.equal(parsed.speedRamp?.preset, 'hero-slowmo')
  assert.equal(parsed.speedRamp?.shutterAngle, 210)
  assert.equal(parsed.speedRamp?.points.length, 5)
})
