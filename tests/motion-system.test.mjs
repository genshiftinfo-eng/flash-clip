import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdirSync } from 'node:fs'

mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents: [
      "export * from './apps/studio/src/lib/motion/tokens'",
      "export * from './apps/studio/src/lib/motion/fluidBus'",
      "export * from './apps/studio/src/lib/motion/urlValidation'",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  outfile: 'test-results/motion-system.mjs',
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
})

const {
  MOTION_DURATION,
  MOTION_EASE,
  HERO_CHOREOGRAPHY,
  downgradeMotionQuality,
  fluidBus,
  validateVideoUrl,
  isSupportedMediaFile,
  formatByteSize,
} = await import('../test-results/motion-system.mjs')

test('Unified motion tokens and homepage choreography adhere to specification', () => {
  assert.equal(MOTION_DURATION.immediate, 80)
  assert.equal(MOTION_DURATION.hover, 120)
  assert.equal(MOTION_DURATION.micro, 180)
  assert.equal(MOTION_DURATION.standard, 240)
  assert.equal(MOTION_DURATION.transform, 320)
  assert.equal(MOTION_DURATION.page, 450)
  assert.equal(MOTION_DURATION.entrance, 600)
  assert.ok(MOTION_DURATION.ambient >= 24000 && MOTION_DURATION.ambient <= 32000)

  assert.equal(MOTION_EASE.standard, 'cubic-bezier(0.2, 0, 0, 1)')
  assert.equal(MOTION_EASE.entrance, 'cubic-bezier(0.16, 1, 0.3, 1)')
  assert.equal(MOTION_EASE.exit, 'cubic-bezier(0.4, 0, 1, 1)')
  assert.equal(MOTION_EASE.emphasized, 'cubic-bezier(0.22, 1, 0.36, 1)')

  assert.deepEqual(HERO_CHOREOGRAPHY.background, { delay: 0, duration: 600 })
  assert.deepEqual(HERO_CHOREOGRAPHY.navigation, { delay: 0, duration: 350 })
  assert.deepEqual(HERO_CHOREOGRAPHY.tagline, { delay: 30, duration: 350 })
  assert.deepEqual(HERO_CHOREOGRAPHY.heading, { delay: 60, duration: 450 })
  assert.deepEqual(HERO_CHOREOGRAPHY.linkInput, { delay: 100, duration: 450 })
  assert.deepEqual(HERO_CHOREOGRAPHY.secondaryActions, { delay: 140, duration: 350 })
  assert.deepEqual(HERO_CHOREOGRAPHY.templates, { delay: 180, duration: 400 })

  assert.equal(downgradeMotionQuality('high'), 'balanced')
  assert.equal(downgradeMotionQuality('balanced'), 'essential')
  assert.equal(downgradeMotionQuality('essential'), 'essential')
})

test('validateVideoUrl accurately classifies direct media, platforms, and invalid inputs', () => {
  assert.equal(validateVideoUrl('').status, 'empty')

  const direct = validateVideoUrl('https://cdn.example.com/reel.mp4?token=1')
  assert.equal(direct.status, 'valid-direct')
  assert.equal(direct.platform, 'direct')
  assert.equal(direct.platformLabel, 'Direct media')

  const yt = validateVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  assert.equal(yt.status, 'valid-platform')
  assert.equal(yt.platform, 'youtube')
  assert.equal(yt.platformLabel, 'YouTube')

  const tt = validateVideoUrl('tiktok.com/@creator/video/12345')
  assert.equal(tt.status, 'valid-platform')
  assert.equal(tt.platform, 'tiktok')

  const bad = validateVideoUrl('not a url at all')
  assert.equal(bad.status, 'invalid')

  const badProto = validateVideoUrl('javascript:alert(1)')
  assert.equal(badProto.status, 'invalid')
})

test('isSupportedMediaFile and formatByteSize validate media files cleanly', () => {
  assert.equal(isSupportedMediaFile({ name: 'clip.mp4', type: 'video/mp4' }), true)
  assert.equal(isSupportedMediaFile({ name: 'voice.wav', type: 'audio/wav' }), true)
  assert.equal(isSupportedMediaFile({ name: 'clip.mkv', type: '' }), true)
  assert.equal(isSupportedMediaFile({ name: 'notes.pdf', type: 'application/pdf' }), false)
  assert.equal(formatByteSize(1536), '1.5 KB')
  assert.equal(formatByteSize(5 * 1024 * 1024), '5.0 MB')
})

test('fluidBus delivers impulses, focus, and drag state and unsubscribes cleanly', () => {
  let impulses = 0
  let focused = false
  let dragging = false

  const offI = fluidBus.subscribeImpulse(() => impulses++)
  const offF = fluidBus.subscribeFocus((s) => {
    focused = s.active
  })
  const offD = fluidBus.subscribeDrag((d) => {
    dragging = d
  })

  fluidBus.emitImpulse({ clientX: 120, clientY: 200, strength: 0.8 })
  fluidBus.setFocusState({ active: true, clientX: 120, clientY: 200 })
  fluidBus.setDragActive(true)
  assert.equal(impulses, 1)
  assert.equal(focused, true)
  assert.equal(dragging, true)

  offI()
  offF()
  offD()
  fluidBus.emitImpulse({ clientX: 10, clientY: 10, strength: 0.5 })
  assert.equal(impulses, 1)
})
