export interface TimelineTrackCounts {
  hasVideo: boolean
  hasSocialOverlays: boolean
  hasCaptions: boolean
  activeAudioTrackCount: number
}

export interface TimelineLayoutResult {
  visibleTrackCount: number
  idealHeight: number
  minHeight: number
  maxHeight: number
  recommendedHeight: number
}

export const TIMELINE_EMPTY_HEIGHT = 88
export const TIMELINE_COLLAPSED_HEIGHT = 44
export const TIMELINE_TOOLBAR_AND_RULER_PX = 68
export const VIDEO_LANE_PX = 58
export const COMPACT_LANE_PX = 34
export const AUDIO_LANE_PX = 46
export const VA_DIVIDER_PX = 4

export function computeTimelineLayout(
  counts: TimelineTrackCounts,
  viewportHeight: number,
  userPreferredHeight?: number,
): TimelineLayoutResult {
  const safeVh = Math.max(480, Number.isFinite(viewportHeight) ? viewportHeight : 900)
  // Keep video preview canvas >= 60% of main workspace height (timeline <= 35% of viewport)
  const cap35 = Math.round(safeVh * 0.35)

  if (!counts.hasVideo && !counts.hasSocialOverlays && !counts.hasCaptions && counts.activeAudioTrackCount === 0) {
    return {
      visibleTrackCount: 0,
      idealHeight: TIMELINE_EMPTY_HEIGHT,
      minHeight: TIMELINE_EMPTY_HEIGHT,
      maxHeight: Math.max(TIMELINE_EMPTY_HEIGHT, cap35),
      recommendedHeight: TIMELINE_EMPTY_HEIGHT,
    }
  }

  let visibleTrackCount = 0
  let lanesHeight = 0

  if (counts.hasSocialOverlays) {
    visibleTrackCount += 1
    lanesHeight += COMPACT_LANE_PX
  }
  if (counts.hasCaptions) {
    visibleTrackCount += 1
    lanesHeight += COMPACT_LANE_PX
  }
  if (counts.hasVideo) {
    visibleTrackCount += 1
    lanesHeight += VIDEO_LANE_PX
  }
  if (counts.activeAudioTrackCount > 0) {
    visibleTrackCount += counts.activeAudioTrackCount
    lanesHeight += VA_DIVIDER_PX + counts.activeAudioTrackCount * AUDIO_LANE_PX
  }

  const idealHeight = TIMELINE_TOOLBAR_AND_RULER_PX + lanesHeight + 16
  const minHeight = Math.min(idealHeight, 140)
  const maxHeight = Math.max(minHeight, Math.min(460, cap35))
  const clampedIdeal = Math.max(minHeight, Math.min(maxHeight, idealHeight))

  const recommendedHeight =
    typeof userPreferredHeight === 'number' && Number.isFinite(userPreferredHeight)
      ? Math.max(minHeight, Math.min(maxHeight, Math.round(userPreferredHeight)))
      : clampedIdeal

  return {
    visibleTrackCount,
    idealHeight,
    minHeight,
    maxHeight,
    recommendedHeight,
  }
}
