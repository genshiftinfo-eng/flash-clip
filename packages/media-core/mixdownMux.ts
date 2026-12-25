import {
  ALL_FORMATS,
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  BlobSource,
  CanvasSource,
  Conversion,
  HLS,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_MEDIUM,
  QUALITY_VERY_HIGH,
  VideoSampleSink,
  WavOutputFormat,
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
import { read } from '../storage'
import { probeEncoderSupport, recommendedBitrateMbps, resolveAacLcAudioConfig } from './capabilities'
import { generatePresetLut3D, isColorGradeActive, loadStoredCubeLut } from './colorStudio'
import { WebGL2Compositor } from './compositor'
import type { OverlayVideo } from './layer'
import type { Progress } from './client'

export async function muxWithPreRenderedMixdown(
  videoInput: Input,
  mixdownWavBlob: Blob,
  c: Render,
  target: Target,
  report: Progress,
  layer?: OverlayVideo,
): Promise<void> {
  const {
    format,
    quality,
    edit: e,
    asset: { info },
  } = c
  const audioOnly = format === 'WAV' || format === 'M4A'
  const isAlpha = format === 'WebMAlpha' || Boolean(c.alpha)
  const webm = format === 'WebM' || format === 'WebMAlpha'

  const mixdownInput = new Input({
    source: new BlobSource(mixdownWavBlob),
    formats: ALL_FORMATS.filter((f) => f !== HLS),
  })

  let glComp: WebGL2Compositor | null = null
  let segmenter: SubjectSegmenterEngine | null = null

  try {
    if (audioOnly) {
      const output = new Output({
        target,
        format: format === 'WAV' ? new WavOutputFormat() : new Mp4OutputFormat({ fastStart: false }),
      })
      const aacCfg = format === 'M4A' ? await resolveAacLcAudioConfig(48000) : null
      const conversion = await Conversion.init({
        input: mixdownInput,
        output,
        video: { discard: true },
        audio:
          format === 'WAV'
            ? { codec: 'pcm-s16', forceTranscode: true }
            : {
                codec: aacCfg!.codec,
                sampleRate: aacCfg!.sampleRate,
                bitrate: aacCfg!.bitrate,
                forceTranscode: true,
              },
      })
      if (!conversion.isValid) {
        throw Error('Could not encode audio mixdown in the selected format.')
      }
      conversion.onProgress = (f) => report('Encoding ' + format + ' mixdown', 0.3 + f * 0.7)
      await conversion.execute()
      return
    }

    const vt = await videoInput.getPrimaryVideoTrack()
    const mixAudioTrack = await mixdownInput.getPrimaryAudioTrack()
    if (!vt) throw Error('No video track found for multi-track export.')
    if (!mixAudioTrack) throw Error('Pre-rendered audio mixdown track is missing.')

    const { w, h } = dimensions(info, e.frame, c.resolution)
    const effectiveFps = c.fps && c.fps > 0 ? c.fps : info.fps || 30
    const targetMbps = c.bitrateMbps || recommendedBitrateMbps(w, h, effectiveFps, quality)
    const probe = await probeEncoderSupport({
      format,
      width: w,
      height: h,
      fps: effectiveFps,
      bitrateMbps: targetMbps,
      preferredCodec: c.codec,
      alpha: isAlpha,
    })

    const canvas = new OffscreenCanvas(w, h)
    const ctx = canvas.getContext('2d', { alpha: isAlpha })!
    const overlayOnly = isAlpha && Boolean(c.alphaOverlayOnly)
    const socialClips = e.socialOverlays?.length ? await hydrateSocialOverlayClips(e.socialOverlays) : []

    let bgSnapshotCanvas: OffscreenCanvas | null = null
    let bgSnapshotCtx: OffscreenCanvasRenderingContext2D | null = null
    if (!overlayOnly && isDepthModeActive(e)) {
      segmenter = new SubjectSegmenterEngine()
      bgSnapshotCanvas = new OffscreenCanvas(w, h)
      bgSnapshotCtx = bgSnapshotCanvas.getContext('2d')
    }

    const gradeActive = !overlayOnly && isColorGradeActive(e.colorGrade)
    let glCanvas: OffscreenCanvas | null = null
    let stageCanvas: OffscreenCanvas | null = null
    let stageCtx: OffscreenCanvasRenderingContext2D | null = null
    if (gradeActive && e.colorGrade) {
      try {
        glCanvas = new OffscreenCanvas(w, h)
        glComp = WebGL2Compositor.create(glCanvas)
        if (glComp) {
          stageCanvas = new OffscreenCanvas(w, h)
          stageCtx = stageCanvas.getContext('2d', { alpha: isAlpha })
          if (e.colorGrade.customLutId) {
            const lut = await loadStoredCubeLut(
              e.colorGrade.customLutId,
              e.colorGrade.customLutName || 'Custom LUT',
              read,
            )
            if (lut) glComp.setLut3D(lut, e.colorGrade.customLutId)
          } else if (e.colorGrade.preset !== 'none') {
            glComp.setLut3D(generatePresetLut3D(e.colorGrade.preset, 17), 'preset:' + e.colorGrade.preset)
          }
        }
      } catch {
        glComp?.dispose()
        glComp = null
        glCanvas = null
      }
    }

    const videoSource = new CanvasSource(canvas, {
      codec: isAlpha ? 'vp9' : probe.codec,
      bitrate: c.bitrateMbps
        ? Math.round(clamp(c.bitrateMbps, 1, 80) * 1_000_000)
        : quality === 'Medium'
          ? QUALITY_MEDIUM
          : quality === 'High'
            ? QUALITY_HIGH
            : QUALITY_VERY_HIGH,
      ...(isAlpha ? { alpha: 'keep' as const } : {}),
      hardwareAcceleration: c.hardwareAcceleration || probe.accelerationMode,
    })

    const aacCfg = !webm ? await resolveAacLcAudioConfig(48000) : null
    const audioSource = new AudioSampleSource({
      codec: webm ? 'opus' : aacCfg!.codec,
      bitrate: webm ? 192000 : aacCfg!.bitrate,
    })

    const output = new Output({
      target,
      format: webm ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: false }),
    })
    output.addVideoTrack(videoSource)
    output.addAudioTrack(audioSource)

    const ranges = c.joined && e.clips.length >= 2 ? e.clips : [e.range]
    const totalDuration = Math.max(
      0.1,
      ranges.reduce((sum, r) => sum + Math.max(0, r.end - r.start), 0),
    )

    await output.start()
    try {
      const renderVideo = async () => {
        let offset = 0
        for (const [idx, range] of ranges.entries()) {
          const { start, end } = range
          const editAtRange = { ...e, range }
          let frames = 0
          const sink = new VideoSampleSink(vt)
          for await (const s of sink.samples(start, end)) {
            try {
              const t = Math.max(s.timestamp, start)
              const frameDur = Math.min(end, s.timestamp + (s.duration || 1 / effectiveFps)) - t
              if (frameDur <= 0) continue

              const { x, y, dw, dh } = place(info, e.frame, t, w, h)
              if (glComp && glCanvas && stageCanvas && stageCtx && !overlayOnly && e.colorGrade) {
                if (isAlpha) {
                  stageCtx.clearRect(0, 0, w, h)
                  ctx.clearRect(0, 0, w, h)
                } else {
                  stageCtx.fillStyle = 'black'
                  stageCtx.fillRect(0, 0, w, h)
                  ctx.fillStyle = 'black'
                  ctx.fillRect(0, 0, w, h)
                }
                s.draw(stageCtx, x, y, dw, dh)
                const rendered = glComp.renderFrame(stageCanvas, {
                  boxX: 0,
                  boxY: 0,
                  boxW: 1,
                  boxH: 1,
                  alphaCheckerboard: false,
                  overlayOnly: false,
                  colorGrade: e.colorGrade,
                  splitWipe: -1,
                  timeSec: t,
                })
                ctx.drawImage(rendered ? glCanvas : stageCanvas, 0, 0)
              } else if (isAlpha) {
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
                evaluateDepthCaptionState(editAtRange, t).renderBehindSubject
              ) {
                bgSnapshotCtx.clearRect(0, 0, w, h)
                bgSnapshotCtx.drawImage(ctx.canvas, 0, 0)
                await renderOccludedCaptionFrameAsync({
                  ctx,
                  videoSource: bgSnapshotCanvas,
                  placement: { x: 0, y: 0, dw: w, dh: h },
                  edit: editAtRange,
                  timeSec: t,
                  segmenter,
                  cacheNamespace: c.asset.id || 'mixdown',
                  skipBackgroundPass: true,
                  paintForegroundCaption: overlay,
                })
              } else {
                overlay(ctx, editAtRange, t)
              }

              if (socialClips.length) {
                renderSocialOverlaysFrame(ctx, socialClips, t)
              }

              await videoSource.add(offset + t - start, frameDur, { keyFrame: frames === 0 })
              if (frames++ % 5 === 0) {
                const progress = clamp((offset + t - start) / totalDuration, 0, 1)
                const label =
                  ranges.length > 1
                    ? `Muxing clip ${idx + 1} of ${ranges.length}`
                    : `Muxing ${format === 'WebMAlpha' ? 'WebM Alpha' : format} + Audio`
                report(label, 0.3 + progress * 0.68)
              }
            } finally {
              s.close()
            }
          }
          offset += Math.max(0, end - start)
        }
      }

      const pipeAudio = async () => {
        const audioSink = new AudioSampleSink(mixAudioTrack)
        for await (const sample of audioSink.samples(0, totalDuration + 0.05)) {
          try {
            const { numberOfChannels, sampleRate, numberOfFrames } = sample
            if (numberOfFrames <= 0) continue
            const interleaved = new Float32Array(numberOfChannels * numberOfFrames)
            sample.copyTo(interleaved, { format: 'f32', planeIndex: 0 })
            const chunk = new AudioSample({
              data: interleaved,
              format: 'f32',
              numberOfChannels,
              sampleRate,
              timestamp: sample.timestamp,
            })
            try {
              await audioSource.add(chunk)
            } finally {
              chunk.close()
            }
          } finally {
            sample.close()
          }
        }
      }

      await Promise.all([renderVideo(), pipeAudio()])
      videoSource.close()
      audioSource.close()
      await output.finalize()
    } catch (err) {
      await output.cancel().catch(() => {})
      throw err
    }
  } finally {
    segmenter?.dispose()
    glComp?.dispose()
    mixdownInput.dispose()
  }
}
