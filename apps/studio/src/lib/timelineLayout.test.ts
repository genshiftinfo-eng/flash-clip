import test from 'node:test'
import assert from 'node:assert/strict'
import { computeTimelineLayout, TIMELINE_EMPTY_HEIGHT } from './timelineLayout'

test('empty project returns slim 88px timeline bar with 0 tracks', () => {
  const res = computeTimelineLayout(
    { hasVideo: false, hasSocialOverlays: false, hasCaptions: false, activeAudioTrackCount: 0 },
    900,
  )
  assert.equal(res.visibleTrackCount, 0)
  assert.equal(res.recommendedHeight, TIMELINE_EMPTY_HEIGHT)
})

test('single video renders 1 track and stays compact (~142px, well under 35% of 900px viewport)', () => {
  const res = computeTimelineLayout(
    { hasVideo: true, hasSocialOverlays: false, hasCaptions: false, activeAudioTrackCount: 0 },
    900,
  )
  assert.equal(res.visibleTrackCount, 1)
  assert.ok(res.recommendedHeight <= 160, `expected <=160, got ${res.recommendedHeight}`)
  assert.ok(res.recommendedHeight <= 900 * 0.35)
})

test('multi-track timeline caps height at 35% of viewport so canvas preserves >= 60%', () => {
  const res = computeTimelineLayout(
    { hasVideo: true, hasSocialOverlays: true, hasCaptions: true, activeAudioTrackCount: 6 },
    900,
  )
  assert.equal(res.visibleTrackCount, 9)
  assert.equal(res.recommendedHeight, Math.round(900 * 0.35))
})
