import {
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_MEDIUM,
  QUALITY_HIGH,
  QUALITY_VERY_HIGH,
  VideoSampleSink,
  WebMOutputFormat,
  type Target,
} from 'mediabunny'
import { clamp, dimensions, place, type Render } from '../shared/model'
import {
  SubjectSegmenterEngine,
  evaluateDepthCaptionState,
  isDepthModeActive,
  overlay,
  renderOccludedCaptionFrameAsync,
} from '../caption-engine'
import { hydrateSocialOverlayClips, renderSocialOverlaysFrame } from '../social-overlays'
import { resolveAacLcAudioConfig } from './capabilities'
import type { OverlayVideo } from './layer'
import type { Progress } from './client'

// Decode cuts in presentation order. Each new cut starts at the accumulated exact
// duration, with one continuous encoder per track to avoid per-cut AAC padding.
export async function sequence(
  input: Input,
  c: Render,
  target: Target,
  report: Progress,
  layer?: OverlayVideo,
) {
  const {
    edit: e,
    asset: { info },
  } = c
  const isAlpha = c.format === 'WebMAlpha' || Boolean(c.alpha)
  const webm = c.format === 'WebM' || c.format === 'WebMAlpha'
  if (!webm && c.format !== 'MP4') throw Error('Choose MP4, WebM, or WebM Alpha for a sequence.')
  const vt = await input.getPrimaryVideoTrack(),
    at = await input.getPrimaryAudioTrack()
  if (!vt || e.clips.length < 2) throw Error('A sequence needs a video with at least two saved clips.')
  const { w, h } = dimensions(info, e.frame, c.resolution)
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d', { alpha: isAlpha })!
  const overlayOnly = isAlpha && Boolean(c.alphaOverlayOnly)
  const socialClips = e.socialOverlays?.length ? await hydrateSocialOverlayClips(e.socialOverlays) : []
  let segmenter: SubjectSegmenterEngine | null = null
  let bgSnapshotCanvas: OffscreenCanvas | null = null
  let bgSnapshotCtx: OffscreenCanvasRenderingContext2D | null = null
  if (!overlayOnly && isDepthModeActive(e)) {
    segmenter = new SubjectSegmenterEngine()
    bgSnapshotCanvas = new OffscreenCanvas(w, h)
    bgSnapshotCtx = bgSnapshotCanvas.getContext('2d')
  }
  const video = new CanvasSource(canvas, {
    codec: isAlpha ? 'vp9' : c.codec || (webm ? 'vp9' : 'avc'),
    bitrate: c.bitrateMbps
      ? Math.round(clamp(c.bitrateMbps, 1, 80) * 1_000_000)
      : c.quality === 'Medium'
        ? QUALITY_MEDIUM
        : c.quality === 'High'
          ? QUALITY_HIGH
          : QUALITY_VERY_HIGH,
    ...(isAlpha ? { alpha: 'keep' as const } : {}),
    ...(c.hardwareAcceleration ? { hardwareAcceleration: c.hardwareAcceleration } : {}),
  })
  const aacCfg = !webm ? await resolveAacLcAudioConfig(48000) : null
  const audio =
    at && !e.muted
      ? new AudioSampleSource({
          codec: webm ? 'opus' : aacCfg!.codec,
          bitrate: webm ? 192000 : aacCfg!.bitrate,
        })
      : null
  const output = new Output({
    target,
    format: webm ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: false }),
  })
  output.addVideoTrack(video)
  if (audio) output.addAudioTrack(audio)
  const total = e.clips.reduce((n, r) => n + r.end - r.start, 0)
  let offset = 0
  await output.start()
  try {
    for (const [i, range] of e.clips.entries()) {
      const { start, end } = range,
        edit = { ...e, range }
      const draw = async () => {
        let frames = 0
        const sink = new VideoSampleSink(vt)
        for await (const s of sink.samples(start, end)) {
          try {
            const t = Math.max(s.timestamp, start)
            const duration = Math.min(end, s.timestamp + (s.duration || 1 / info.fps)) - t
            if (duration <= 0) continue
            const { x, y, dw, dh } = place(info, e.frame, t, w, h)
            if (isAlpha) {
              ctx.clearRect(0, 0, w, h)
              if (!overlayOnly) s.draw(ctx, x, y, dw, dh)
            } else {
              ctx.fillStyle = 'black'
              ctx.fillRect(0, 0, w, h)
              s.draw(ctx, x, y, dw, dh)
            }
            await layer?.draw(ctx, t)
            if (
              segmenter &&
              bgSnapshotCanvas &&
              bgSnapshotCtx &&
              !overlayOnly &&
              evaluateDepthCaptionState(edit, t).renderBehindSubject
            ) {
              bgSnapshotCtx.clearRect(0, 0, w, h)
              bgSnapshotCtx.drawImage(ctx.canvas, 0, 0)
              await renderOccludedCaptionFrameAsync({
                ctx,
                videoSource: bgSnapshotCanvas,
                placement: { x: 0, y: 0, dw: w, dh: h },
                edit,
                timeSec: t,
                segmenter,
                cacheNamespace: c.asset.id || 'sequence',
                skipBackgroundPass: true,
                paintForegroundCaption: overlay,
              })
            } else {
              overlay(ctx, edit, t)
            }
            if (socialClips.length) {
              renderSocialOverlaysFrame(ctx, socialClips, t)
            }
            await video.add(offset + t - start, duration, { keyFrame: frames === 0 })
            if (frames++ % 5 === 0)
              report('Joining clip ' + (i + 1) + ' of ' + e.clips.length, (offset + t - start) / total)
          } finally {
            s.close()
          }
        }
        if (!frames) throw Error('Could not decode frames for clip ' + (i + 1) + '. Adjust its selection.')
      }
      const mix = async () => {
        if (!audio || !at) return
        for await (const s of new AudioSampleSink(at).samples(start, end)) {
          try {
            const { numberOfChannels, sampleRate, numberOfFrames } = s
            const frameIndex = (t: number) =>
              clamp(Math.round((t - s.timestamp) * sampleRate), 0, numberOfFrames)
            const frameOffset = frameIndex(start),
              frameCount = frameIndex(end) - frameOffset
            if (frameCount <= 0) continue
            const data = new Float32Array(numberOfChannels * frameCount)
            s.copyTo(data, { format: 'f32', planeIndex: 0, frameOffset, frameCount })
            const chunk = new AudioSample({
              data,
              format: 'f32',
              numberOfChannels,
              sampleRate,
              timestamp: offset + Math.max(0, s.timestamp + frameOffset / sampleRate - start),
            })
            try {
              await audio.add(chunk)
            } finally {
              chunk.close()
            }
          } finally {
            s.close()
          }
        }
      }
      await Promise.all([draw(), mix()])
      offset += end - start
    }
    video.close()
    audio?.close()
    await output.finalize()
  } catch (e) {
    await output.cancel().catch(() => {})
    throw e
  } finally {
    segmenter?.dispose()
  }
}
