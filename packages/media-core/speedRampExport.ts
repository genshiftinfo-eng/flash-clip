import {
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  CanvasSink,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_MEDIUM,
  QUALITY_VERY_HIGH,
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
import { probeEncoderSupport, recommendedBitrateMbps, resolveAacLcAudioConfig } from './capabilities'
import { buildTimeRemapLUT, speedAtSourceTime, timeStretchAudioChunk } from './speedRamp'
import { applySidechainDuckingToPcm, computeDuckingEnvelope } from './audioPro'
import { WebGL2Compositor } from './compositor'
import { generatePresetLut3D, isColorGradeActive, loadStoredCubeLut } from './colorStudio'
import { read } from '../storage'
import type { OverlayVideo } from './layer'
import type { Progress } from './client'

// Offline Speed-Ramped Exporter with Temporal Shutter-Angle Accumulation & WSOLA Pitch-Preserved Audio
export async function exportSpeedRamped(
  input: Input,
  c: Render,
  target: Target,
  report: Progress,
  layer?: OverlayVideo,
) {
  const {
    edit: e,
    asset: { info },
    format,
    quality,
  } = c
  const ramp = e.speedRamp!
  const isAlpha = format === 'WebMAlpha' || Boolean(c.alpha)
  const webm = format === 'WebM' || format === 'WebMAlpha'
  if (!webm && format !== 'MP4') {
    throw Error('Choose MP4, WebM, or WebM Alpha when exporting with a speed ramp.')
  }

  const vt = await input.getPrimaryVideoTrack()
  const at = await input.getPrimaryAudioTrack()
  if (!vt) throw Error('No video track found for speed ramp export.')

  const { w, h } = dimensions(info, e.frame, c.resolution)
  const effectiveFps = clamp(c.fps && c.fps > 0 ? c.fps : Math.round(info.fps) || 30, 15, 60)
  const sourceDur = Math.max(0.05, e.range.end - e.range.start)
  const lut = buildTimeRemapLUT(ramp, sourceDur, 512)
  const totalOutFrames = Math.max(1, Math.round(lut.outputDuration * effectiveFps))
  const frameDur = 1 / effectiveFps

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
  let segmenter: SubjectSegmenterEngine | null = null
  let bgSnapshotCanvas: OffscreenCanvas | null = null
  let bgSnapshotCtx: OffscreenCanvasRenderingContext2D | null = null
  if (!overlayOnly && isDepthModeActive(e)) {
    segmenter = new SubjectSegmenterEngine()
    bgSnapshotCanvas = new OffscreenCanvas(w, h)
    bgSnapshotCtx = bgSnapshotCanvas.getContext('2d')
  }
  const gradeActive = !overlayOnly && isColorGradeActive(e.colorGrade)
  let glCanvas: OffscreenCanvas | null = null
  let glComp: WebGL2Compositor | null = null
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
  const audioSource =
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
  output.addVideoTrack(videoSource)
  if (audioSource) output.addAudioTrack(audioSource)

  await output.start()
  try {
    const drawVideo = async () => {
      const sink = new CanvasSink(vt)
      const firstTs = await vt.getFirstTimestamp()
      const maxTs = Math.max(firstTs, info.duration - 1 / Math.max(24, info.fps))

      // Pre-compute exact sample timestamps including temporal shutter accumulation sub-samples
      type FrameSpec = {
        outIndex: number
        outTime: number
        centerSrcTime: number
        subTimes: number[]
      }
      const specs: FrameSpec[] = []
      const flatTimestamps: number[] = []

      for (let i = 0; i < totalOutFrames; i++) {
        const outTime = i * frameDur
        const { sourceOffset, speed, blur } = lut.sourceTimeAtOutput(outTime)
        const centerSrcTime = clamp(e.range.start + sourceOffset, firstTs, maxTs)
        const subCount = blur > 0.12 && !overlayOnly ? (blur > 0.55 ? 5 : 3) : 1
        const subTimes: number[] = []
        if (subCount === 1) {
          subTimes.push(centerSrcTime)
        } else {
          // Shutter window spans proportional to instantaneous speed and shutterAngle / 360
          const windowSec = Math.min(0.18, frameDur * speed * (ramp.shutterAngle / 360))
          for (let s = 0; s < subCount; s++) {
            const frac = s / (subCount - 1) - 0.5
            subTimes.push(clamp(centerSrcTime + frac * windowSec, firstTs, maxTs))
          }
        }
        specs.push({ outIndex: i, outTime, centerSrcTime, subTimes })
        for (const ts of subTimes) flatTimestamps.push(ts)
      }

      // Stream canvases in chronological timestamp order for zero-reseek decoding speed
      const iter = sink.canvasesAtTimestamps(flatTimestamps)[Symbol.asyncIterator]()
      try {
        for (let i = 0; i < specs.length; i++) {
          const spec = specs[i]
          const subCanvases: (OffscreenCanvas | HTMLCanvasElement)[] = []
          for (let s = 0; s < spec.subTimes.length; s++) {
            const next = await iter.next()
            if (next.value?.canvas) subCanvases.push(next.value.canvas)
          }

          const { x, y, dw, dh } = place(info, e.frame, spec.centerSrcTime, w, h)
          const targetCtx = glComp && stageCtx ? stageCtx : ctx
          if (isAlpha) {
            targetCtx.clearRect(0, 0, w, h)
            if (targetCtx !== ctx) ctx.clearRect(0, 0, w, h)
          } else {
            targetCtx.fillStyle = 'black'
            targetCtx.fillRect(0, 0, w, h)
            if (targetCtx !== ctx) {
              ctx.fillStyle = 'black'
              ctx.fillRect(0, 0, w, h)
            }
          }

          if (!overlayOnly && subCanvases.length) {
            if (subCanvases.length === 1) {
              targetCtx.globalAlpha = 1
              targetCtx.drawImage(subCanvases[0], x, y, dw, dh)
            } else {
              // Equal-weight optical shutter frame accumulation
              targetCtx.save()
              for (let s = 0; s < subCanvases.length; s++) {
                targetCtx.globalAlpha = s === 0 ? 1 : 1 / (s + 1)
                targetCtx.drawImage(subCanvases[s], x, y, dw, dh)
              }
              targetCtx.restore()
            }
          }

          if (glComp && glCanvas && stageCanvas && targetCtx !== ctx && e.colorGrade) {
            const rendered = glComp.renderFrame(stageCanvas, {
              boxX: 0,
              boxY: 0,
              boxW: 1,
              boxH: 1,
              alphaCheckerboard: false,
              overlayOnly: false,
              colorGrade: e.colorGrade,
              splitWipe: -1,
              timeSec: spec.centerSrcTime,
            })
            ctx.drawImage(rendered ? glCanvas : stageCanvas, 0, 0)
          }

          await layer?.draw(ctx, spec.centerSrcTime)
          if (
            segmenter &&
            bgSnapshotCanvas &&
            bgSnapshotCtx &&
            !overlayOnly &&
            evaluateDepthCaptionState(e, spec.centerSrcTime).renderBehindSubject
          ) {
            bgSnapshotCtx.clearRect(0, 0, w, h)
            bgSnapshotCtx.drawImage(ctx.canvas, 0, 0)
            await renderOccludedCaptionFrameAsync({
              ctx,
              videoSource: bgSnapshotCanvas,
              placement: { x: 0, y: 0, dw: w, dh: h },
              edit: e,
              timeSec: spec.centerSrcTime,
              segmenter,
              cacheNamespace: c.asset.id || 'speed-ramp',
              skipBackgroundPass: true,
              paintForegroundCaption: overlay,
            })
          } else {
            overlay(ctx, e, spec.centerSrcTime)
          }
          if (socialClips.length) {
            renderSocialOverlaysFrame(ctx, socialClips, spec.centerSrcTime)
          }

          await videoSource.add(spec.outTime, frameDur, { keyFrame: i % Math.round(effectiveFps * 2) === 0 })
          if (i % 4 === 0 || i === specs.length - 1) {
            report('Rendering speed ramp', (i + 1) / specs.length)
          }
        }
      } finally {
        await iter.return?.()
      }
    }

    const mixAudio = async () => {
      if (!audioSource || !at) return
      let channels = 2
      let sampleRate = 48000
      const rawBuffers: Float32Array[] = []
      let totalInFrames = 0

      for await (const s of new AudioSampleSink(at).samples(e.range.start, e.range.end)) {
        try {
          channels = Math.min(2, s.numberOfChannels)
          sampleRate = s.sampleRate
          const frameIndex = (t: number) => clamp(Math.round((t - s.timestamp) * sampleRate), 0, s.numberOfFrames)
          const frameOffset = frameIndex(e.range.start)
          const frameCount = frameIndex(e.range.end) - frameOffset
          if (frameCount <= 0) continue

          const interleaved = new Float32Array(channels * frameCount)
          if (s.numberOfChannels === channels) {
            s.copyTo(interleaved, { format: 'f32', planeIndex: 0, frameOffset, frameCount })
          } else {
            const full = new Float32Array(s.numberOfChannels * frameCount)
            s.copyTo(full, { format: 'f32', planeIndex: 0, frameOffset, frameCount })
            for (let i = 0; i < frameCount; i++) {
              interleaved[i * channels] = full[i * s.numberOfChannels]
              if (channels === 2) interleaved[i * 2 + 1] = full[i * s.numberOfChannels + 1]
            }
          }
          rawBuffers.push(interleaved)
          totalInFrames += frameCount
        } finally {
          s.close()
        }
      }

      if (!totalInFrames) return
      const fullIn = new Float32Array(totalInFrames * channels)
      let cursor = 0
      for (const b of rawBuffers) {
        fullIn.set(b, cursor)
        cursor += b.length
      }

      const duckEnvelope = e.audioPro?.ducking?.enabled
        ? computeDuckingEnvelope(info.peaks, info.duration, e.audioPro.ducking, e.words)
        : null

      // Process in ~160ms source windows so WSOLA time-stretching follows the speed curve smoothly
      const windowFrames = Math.max(2048, Math.round(sampleRate * 0.16))
      let outTimestamp = 0
      for (let startFrame = 0; startFrame < totalInFrames; startFrame += windowFrames) {
        const endFrame = Math.min(totalInFrames, startFrame + windowFrames)
        const rawSlice = fullIn.subarray(startFrame * channels, endFrame * channels)
        const sliceStartSec = e.range.start + startFrame / sampleRate
        const slice = duckEnvelope
          ? applySidechainDuckingToPcm(rawSlice, channels, sampleRate, sliceStartSec, info.duration, duckEnvelope)
          : rawSlice
        const midSrcSec = e.range.start + ((startFrame + endFrame) * 0.5) / sampleRate
        const localSpeed = speedAtSourceTime(ramp, e.range, midSrcSec)
        const stretched = timeStretchAudioChunk(slice, channels, localSpeed, ramp.preservePitch)
        const outFrames = Math.floor(stretched.length / channels)
        if (outFrames <= 0) continue

        const chunk = new AudioSample({
          data: stretched,
          format: 'f32',
          numberOfChannels: channels,
          sampleRate,
          timestamp: outTimestamp,
        })
        try {
          await audioSource.add(chunk)
        } finally {
          chunk.close()
        }
        outTimestamp += outFrames / sampleRate
      }
    }

    await Promise.all([drawVideo(), mixAudio()])
    videoSource.close()
    audioSource?.close()
    await output.finalize()
  } catch (err) {
    await output.cancel().catch(() => {})
    throw err
  } finally {
    segmenter?.dispose()
    glComp?.dispose()
  }
}
