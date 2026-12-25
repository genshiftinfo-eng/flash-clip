import assert from 'node:assert/strict'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'

const outDir = path.resolve('test-results')
mkdirSync(outDir, { recursive: true })
const bundlePath = path.join(outDir, 'audio-engine.mjs')

await build({
  stdin: {
    contents: `
      export * from './apps/studio/src/lib/audio/types.ts';
      export * from './apps/studio/src/lib/audio/analysis-core.ts';
      export * from './apps/studio/src/lib/audio/audio-store.ts';
      export * from './apps/studio/src/lib/audio/audio-graph.ts';
      export { encodeChannelsToWav } from './apps/studio/src/lib/audio/audio-decoder.ts';
    `,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  outfile: bundlePath,
  logLevel: 'silent',
})

const audioMod = await import(bundlePath)

test('Gate 1: Zero `as any` casts across apps/studio/src/lib/audio/', () => {
  const dir = path.resolve('apps/studio/src/lib/audio')
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
  assert.ok(files.length >= 8, 'Expected all audio core modules to exist')
  for (const file of files) {
    const src = readFileSync(path.join(dir, file), 'utf8')
    assert.equal(/\bas\s+any\b/.test(src), false, `Found forbidden "as any" in ${file}`)
  }
})

test('Gate 1: Multi-LOD waveform peaks, 20ms RMS envelope, and K-weighted LUFS', () => {
  const sampleRate = 48000
  const duration = 2
  const len = sampleRate * duration
  const ch = new Float32Array(len)
  for (let i = 0; i < len; i++) {
    ch[i] = 0.25 * Math.sin((2 * Math.PI * 1000 * i) / sampleRate)
  }

  const peaks = audioMod.computeWaveformPeaks([ch, ch], sampleRate, duration, false)
  assert.equal(peaks.lodLow.length, duration * audioMod.LOD_LOW_RATE * 2)
  assert.equal(peaks.lodMed.length, duration * audioMod.LOD_MED_RATE * 2)
  assert.equal(peaks.lodHigh.length, duration * audioMod.LOD_HIGH_RATE * 2)
  assert.equal(peaks.rmsEnvelope.length, Math.ceil(duration / audioMod.RMS_HOP_SEC))

  const lufs = audioMod.computeIntegratedLufs([ch, ch], sampleRate)
  assert.ok(lufs > -20 && lufs < -8, `Expected realistic LUFS for -12 dBFS sine, got ${lufs}`)

  const normGain = audioMod.computeNormalizeGain(lufs, -14)
  assert.ok(normGain > 0.2 && normGain < 5, `Unexpected normalize gain: ${normGain}`)
})

test('Gate 1: Beat onset detection finds periodic 120 BPM impulses', () => {
  const sampleRate = 24000
  const duration = 4
  const mono = new Float32Array(sampleRate * duration)
  const beatInterval = 0.5
  for (let b = 0.5; b < duration - 0.1; b += beatInterval) {
    const startIdx = Math.floor(b * sampleRate)
    for (let k = 0; k < 600 && startIdx + k < mono.length; k++) {
      mono[startIdx + k] = Math.exp(-k / 150) * Math.sin((2 * Math.PI * 110 * k) / sampleRate)
    }
  }
  const beats = audioMod.detectBeatsFromMono(mono, sampleRate)
  assert.ok(beats.length >= 5, `Expected at least 5 detected beats, got ${beats.length}`)
})

test('Gate 2 & 3: Track solo/mute rules and gapless splitClipAt continuity', () => {
  const store = new audioMod.AudioEngineStore()
  const voiceTrack = store.ensureTrackForRole('voice')
  const musicTrack = store.ensureTrackForRole('music')

  assert.equal(audioMod.isTrackAudible(voiceTrack, store.getTracks()), true)
  store.updateTrack(voiceTrack.id, { solo: true })
  const updatedTracks = store.getTracks()
  assert.equal(
    audioMod.isTrackAudible(updatedTracks.find((t) => t.id === voiceTrack.id), updatedTracks),
    true,
  )
  assert.equal(
    audioMod.isTrackAudible(updatedTracks.find((t) => t.id === musicTrack.id), updatedTracks),
    false,
  )

  const dummyPeaks = {
    lodLow: new Float32Array(200),
    lodMed: new Float32Array(800),
    lodHigh: new Float32Array(3200),
    rmsEnvelope: new Float32Array(100),
    beatTimestamps: [],
  }
  store.addAsset({
    id: 'asset-1',
    name: 'Voiceover.wav',
    mimeType: 'audio/wav',
    duration: 10,
    sampleRate: 48000,
    channels: 2,
    storageKey: 'audio-asset-1',
    peaks: dummyPeaks,
  })
  const clip = store.addClip({
    assetId: 'asset-1',
    trackId: voiceTrack.id,
    startTime: 2,
    duration: 8,
    sourceOffset: 1,
  })
  assert.ok(clip)
  store.updateClip(clip.id, { playbackRate: 1.5 })

  const pair = store.splitClipAt(clip.id, 6)
  assert.ok(pair)
  const [left, right] = pair
  assert.equal(left.startTime, 2)
  assert.equal(left.duration, 4)
  assert.equal(right.startTime, 6)
  assert.equal(right.duration, 4)
  assert.equal(right.sourceOffset, 1 + 4 * 1.5)
})

test('Gate 5: Smart Silence Remover preserves padding and ripple-cuts gaps', () => {
  const rms = new Float32Array(200)
  for (let i = 0; i < 200; i++) {
    const t = i * audioMod.RMS_HOP_SEC
    const speaking = (t >= 0 && t < 1.0) || (t >= 2.5 && t <= 4.0)
    rms[i] = speaking ? 0.3 : 0.0005
  }
  const silences = audioMod.detectSilencesFromRms(rms, 0, 4.0, 1, {
    thresholdDb: -38,
    minSilenceMs: 400,
    paddingMs: 100,
  })
  assert.equal(silences.length, 1)
  assert.ok(silences[0].start >= 1.08 && silences[0].start <= 1.15)
  assert.ok(silences[0].end >= 2.35 && silences[0].end <= 2.45)

  const store = new audioMod.AudioEngineStore()
  const voiceTrack = store.ensureTrackForRole('voice')
  store.addAsset({
    id: 'voice-s',
    name: 'Speech.wav',
    mimeType: 'audio/wav',
    duration: 4,
    sampleRate: 48000,
    channels: 1,
    storageKey: 'audio-voice-s',
    peaks: {
      lodLow: new Float32Array(10),
      lodMed: new Float32Array(10),
      lodHigh: new Float32Array(10),
      rmsEnvelope: rms,
      beatTimestamps: [],
    },
  })
  const clip = store.addClip({ assetId: 'voice-s', trackId: voiceTrack.id, startTime: 0, duration: 4 })
  const kept = store.removeSilencesRipple(clip.id, silences)
  assert.equal(kept.length, 2)
  const clipsAfter = store.getClips()
  assert.equal(clipsAfter.length, 2)
  assert.ok(Math.abs(clipsAfter[1].startTime - clipsAfter[0].duration) < 0.002)
})

test('Gate 5: Deterministic auto-ducking dips music gain under active voice and restores cleanly', () => {
  const rms = new Float32Array(250)
  for (let i = 0; i < 250; i++) {
    const t = i * audioMod.RMS_HOP_SEC
    rms[i] = t >= 1.0 && t <= 2.5 ? 0.4 : 0.001
  }
  const tracks = audioMod.createDefaultAudioTracks()
  const voiceTrack = tracks.find((t) => t.role === 'voice')
  const asset = {
    id: 'vo-1',
    name: 'VO',
    mimeType: 'audio/wav',
    duration: 5,
    sampleRate: 48000,
    channels: 1,
    storageKey: 'audio-vo-1',
    peaks: {
      lodLow: new Float32Array(10),
      lodMed: new Float32Array(10),
      lodHigh: new Float32Array(10),
      rmsEnvelope: rms,
      beatTimestamps: [],
    },
  }
  const voiceClip = {
    id: 'c-vo',
    trackId: voiceTrack.id,
    assetId: 'vo-1',
    startTime: 0,
    duration: 5,
    sourceOffset: 0,
    playbackRate: 1,
    volume: 1,
    pan: 0,
    fadeInSec: 0,
    fadeOutSec: 0,
    fadeCurve: 'equal-power',
    muted: false,
    dsp: { ...audioMod.DEFAULT_DSP_SETTINGS },
  }
  const curve = audioMod.computeDuckingGainCurve({
    tracks,
    clips: [voiceClip],
    assets: new Map([['vo-1', asset]]),
    config: { ...audioMod.DEFAULT_DUCKING_CONFIG, enabled: true, duckAmountDb: -12 },
    startTime: 0,
    duration: 5,
  })
  assert.ok(curve[10] > 0.98, 'Music should start at full gain before voice enters')
  assert.ok(curve[90] < 0.35, `Music should duck under voice (got ${curve[90]})`)
  assert.ok(curve[curve.length - 1] > 0.95, 'Music should smoothly release back to unity after voice stops')
})

test('Gate 6: Shared buildAudioGraph constructs identical DSP + limiter topology & WAV header is valid RIFF PCM', async () => {
  const createdNodes = []
  const makeParam = () => ({
    value: 1,
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    setValueCurveAtTime() {},
    cancelScheduledValues() {},
  })
  const makeNode = (kind) => {
    const n = {
      kind,
      type: '',
      gain: makeParam(),
      frequency: makeParam(),
      Q: makeParam(),
      threshold: makeParam(),
      knee: makeParam(),
      ratio: makeParam(),
      attack: makeParam(),
      release: makeParam(),
      pan: makeParam(),
      playbackRate: makeParam(),
      connect() {},
      disconnect() {},
      start() {},
      stop() {},
    }
    createdNodes.push(kind)
    return n
  }
  const mockCtx = {
    currentTime: 0,
    destination: makeNode('destination'),
    createGain: () => makeNode('gain'),
    createDynamicsCompressor: () => makeNode('compressor'),
    createBiquadFilter: () => makeNode('biquad'),
    createStereoPanner: () => makeNode('panner'),
    createBufferSource: () => makeNode('source'),
    createAnalyser: () => makeNode('analyser'),
  }
  const tracks = audioMod.createDefaultAudioTracks()
  const voiceTrack = tracks.find((t) => t.role === 'voice')
  const asset = {
    id: 'a-1',
    name: 'VO',
    mimeType: 'audio/wav',
    duration: 3,
    sampleRate: 48000,
    channels: 2,
    storageKey: 'audio-a-1',
    peaks: {
      lodLow: new Float32Array(10),
      lodMed: new Float32Array(10),
      lodHigh: new Float32Array(10),
      rmsEnvelope: new Float32Array(10),
      beatTimestamps: [],
    },
  }
  const clip = {
    id: 'clip-1',
    trackId: voiceTrack.id,
    assetId: 'a-1',
    startTime: 0,
    duration: 3,
    sourceOffset: 0,
    playbackRate: 1,
    volume: 1,
    pan: 0.25,
    fadeInSec: 0.2,
    fadeOutSec: 0.2,
    fadeCurve: 'equal-power',
    muted: false,
    dsp: {
      ...audioMod.DEFAULT_DSP_SETTINGS,
      ...audioMod.VOICE_PRESET_DSP['podcast-pro'],
    },
  }
  const built = audioMod.buildAudioGraph(mockCtx, {
    tracks,
    clips: [clip],
    assets: new Map([['a-1', asset]]),
    buffers: new Map([['a-1', { duration: 3 }]]),
    duckingConfig: { ...audioMod.DEFAULT_DUCKING_CONFIG },
    startTime: 0,
    endTime: 3,
    contextStartTime: 0,
    includeAnalyser: true,
  })
  assert.equal(built.sources.length, 1)
  assert.ok(createdNodes.filter((n) => n === 'biquad').length >= 3, 'Expected HPF + Presence + De-Ess biquads')
  assert.ok(createdNodes.filter((n) => n === 'compressor').length >= 2, 'Expected clip compressor + master limiter')
  assert.ok(createdNodes.includes('panner'), 'Expected stereo panner')

  const wavBlob = audioMod.encodeChannelsToWav([new Float32Array(480), new Float32Array(480)], 48000)
  const buf = await wavBlob.arrayBuffer()
  const header = new TextDecoder().decode(new Uint8Array(buf, 0, 12))
  assert.equal(header.slice(0, 4), 'RIFF')
  assert.equal(header.slice(8, 12), 'WAVE')
  assert.equal(buf.byteLength, 44 + 480 * 2 * 2)
})
