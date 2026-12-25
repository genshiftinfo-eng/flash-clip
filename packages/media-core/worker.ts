import {
  ALL_FORMATS,
  AudioSample,
  AudioSampleSink,
  VideoSampleSink,
  BlobSource,
  BufferTarget,
  CanvasSink,
  Conversion,
  HLS,
  HLS_FORMATS,
  Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_MEDIUM,
  QUALITY_VERY_HIGH,
  StreamTarget,
  UrlSource,
  WavOutputFormat,
  WebMOutputFormat,
  canEncodeAudio,
  type ConversionAudioOptions,
  type ConversionVideoOptions,
  type InputAudioTrack,
} from 'mediabunny'
import { loadLayer, type OverlayVideo } from './layer'
import { registerAacEncoder } from '@mediabunny/aac-encoder'
import { clamp, dimensions, place, validMediaUrl, type Info, type Render } from '../shared/model'
import { directory, read, store } from '../storage'
import { sequence } from './sequence'
import { muxWithPreRenderedMixdown } from './mixdownMux'
import {
  SubjectSegmenterEngine,
  evaluateDepthCaptionState,
  isDepthModeActive,
  loadAllCaptionFonts,
  overlay,
  renderOccludedCaptionFrameAsync,
} from '../caption-engine'
import { loadStoredCustomFont } from '../caption-engine/customFonts'
import { hydrateSocialOverlayClips, renderSocialOverlaysFrame } from '../social-overlays'
import { probeEncoderSupport, recommendedBitrateMbps } from './capabilities'
import { buildTimeRemapLUT, isSpeedRampActive } from './speedRamp'
import { exportSpeedRamped } from './speedRampExport'
import {
  applySidechainDuckingToPcm,
  computeDuckingEnvelope,
  detectBeatsFromMonoPcm,
  type BeatDetectionResult,
} from './audioPro'
import { WebGL2Compositor } from './compositor'
import { generatePresetLut3D, isColorGradeActive, loadStoredCubeLut } from './colorStudio'

const report = (status: string, fraction?: number) => postMessage({ status, fraction })
const inputFor = (blob: Blob) =>
  new Input({ source: new BlobSource(blob), formats: ALL_FORMATS.filter((f) => f !== HLS) })
const scope = globalThis as typeof globalThis & {
  fonts: FontFaceSet
  importScripts: (script: string) => void
  createFFmpegCore: (x: { wasmBinary: ArrayBuffer }) => Promise<{
    FS: {
      writeFile: (name: string, data: Uint8Array) => void
      readFile: (name: string) => Uint8Array<ArrayBuffer>
    }
    setProgress: (fn: (info: { time: number }) => void) => void
    exec: (...args: string[]) => number
  }>
}
async function waveform(a: InputAudioTrack, d: number) {
  const out = Array<number>(2048).fill(0),
    sink = new AudioSampleSink(a)
  let last = 0
  for await (const s of sink.samples()) {
    try {
      const samples = new Float32Array(s.numberOfFrames)
      s.copyTo(samples, { planeIndex: 0, format: 'f32-planar' })
      for (let i = 0; i < samples.length; i += 4) {
        const k = Math.floor(((s.timestamp + i / s.sampleRate) / d) * out.length)
        if (k >= 0 && k < out.length) out[k] = Math.max(out[k], Math.abs(samples[i]))
      }
      if (s.timestamp > last + d / 30) {
        last = s.timestamp
        report('Reading audio', last / d)
      }
    } finally {
      s.close()
    }
  }
  const max = Math.max(0.0001, ...out)
  return out.map((n) => n / max)
}
function focusPoint(canvas: OffscreenCanvas) {
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  const { data } = c.getImageData(0, 0, canvas.width, canvas.height)
  let sum = 0,
    n = 0
  for (let y = 4; y < canvas.height - 4; y += 2)
    for (let x = 4; x < canvas.width - 4; x += 2) {
      const i = (y * canvas.width + x) * 4 + 1
      const weight = Math.abs(data[i] - data[i - 8]) + Math.abs(data[i] - data[i - canvas.width * 8])
      sum += (weight * x) / canvas.width
      n += weight
    }
  return n ? clamp(sum / n, 0.18, 0.82) : 0.5
}
async function inspect(file: Blob): Promise<Info> {
  const input = inputFor(file)
  try {
    report('Checking media')
    const v = await input.getPrimaryVideoTrack(),
      a = await input.getPrimaryAudioTrack()
    if (!v) throw Error('No supported video track. Choose a video file.')
    const d = (await input.getDurationFromMetadata()) || (await input.computeDuration())
    if (!Number.isFinite(d) || d <= 0 || (await v.isLive()))
      throw Error('A finite video recording is required.')
    if (!(await v.canDecode())) throw Error('This browser cannot decode the video. Try converting it to MP4.')
    const fps = (await v.computePacketStats(120)).averagePacketRate || 30
    const info: Info = {
      duration: d,
      width: await v.getDisplayWidth(),
      height: await v.getDisplayHeight(),
      audio: !!a,
      fps,
      codec: ((await v.getCodec()) || '').toUpperCase(),
      thumbs: [],
      peaks: [],
      focus: [],
    }
    const sink = new CanvasSink(v, { width: 176, height: 100, fit: 'cover' })
    const count = clamp(Math.ceil(d * 1.2), 16, 72)
    const first = await v.getFirstTimestamp()
    const times = Array.from({ length: count }, (_, i) => Math.max(first, ((i + 0.5) * d) / count))
    for await (const sample of sink.canvasesAtTimestamps(times)) {
      const c = sample?.canvas as OffscreenCanvas | undefined
      if (!c) continue
      info.focus.push(focusPoint(c))
      const jpeg = await c.convertToBlob({ type: 'image/jpeg', quality: 0.77 })
      info.thumbs.push(
        'data:image/jpeg;base64,' + btoa(String.fromCharCode(...new Uint8Array(await jpeg.arrayBuffer()))),
      )
      report('Building timeline', info.thumbs.length / count)
    }
    if (!info.thumbs.length) throw Error('No frames could be read. Choose a browser-compatible source.')
    info.focus = info.focus.map((x, i, p) => (x * 2 + (p[i - 1] ?? x) + (p[i + 1] ?? x)) / 4)
    if (a && (await a.canDecode())) info.peaks = await waveform(a, d).catch(() => [])
    return info
  } finally {
    input.dispose()
  }
}
async function targetFor(id?: string) {
  const dir = id && (await directory())
  const handle = dir ? await dir.getFileHandle(id!, { create: true }) : null
  const target = handle
    ? new StreamTarget(await handle.createWritable(), { chunked: true, chunkSize: 1024 * 1024 })
    : new BufferTarget()
  return {
    target,
    async result() {
      if (handle) return handle.getFile()
      const blob = new Blob([(target as BufferTarget).buffer!])
      return id ? store(id, blob) : blob
    },
  }
}
async function ensureAudio() {
  if (!(await canEncodeAudio('aac'))) {
    Reflect.set(
      globalThis,
      Symbol.for('@mediabunny/aac-encoder:workerUrl'),
      new URL('/runtime/aac.js', location.href).href,
    )
    registerAacEncoder()
  }
}
async function convert(file: Blob, c: Render, id?: string, pcm = false, mixdownAudio?: Blob) {
  const {
    format,
    quality,
    edit: e,
    asset: { info },
  } = c
  const audio = pcm || format === 'WAV' || format === 'M4A',
    isAlpha = format === 'WebMAlpha' || Boolean(c.alpha),
    webm = format === 'WebM' || format === 'WebMAlpha',
    copy = format === 'Copy'
  const input = inputFor(file)
  let layer: OverlayVideo | undefined
  let glComp: WebGL2Compositor | null = null
  let segmenter: SubjectSegmenterEngine | null = null
  try {
    if (e.layer && !copy && !audio) layer = await loadLayer(e.layer)
    const hasAudio = Boolean(mixdownAudio) || !!(await input.getPrimaryAudioTrack())
    if (audio && !hasAudio) throw Error('This file has no audio.')
    if (hasAudio && !copy && !webm && !pcm && format !== 'WAV') await ensureAudio()
    if (!copy && !audio && (e.title || (e.captions && e.words.length) || e.socialOverlays?.length)) {
      await loadAllCaptionFonts(scope.fonts, '/runtime/')
      if (e.kinetic?.customFontId && e.kinetic.customFontName) {
        await loadStoredCustomFont(e.kinetic.customFontId, e.kinetic.customFontName, read, scope.fonts)
      }
      if (e.customFont?.id && e.customFont.name) {
        await loadStoredCustomFont(e.customFont.id, e.customFont.name, read, scope.fonts)
      }
    }
    if (mixdownAudio && !pcm && !copy) {
      const dest = await targetFor(id)
      await muxWithPreRenderedMixdown(input, mixdownAudio, c, dest.target, report, layer)
      return await dest.result()
    }
    if (c.joined && !pcm) {
      const dest = await targetFor(id)
      await sequence(input, c, dest.target, report, layer)
      return await dest.result()
    }
    if (!pcm && !audio && !copy && isSpeedRampActive(e.speedRamp)) {
      const dest = await targetFor(id)
      await exportSpeedRamped(input, c, dest.target, report, layer)
      return await dest.result()
    }
    const { w, h } = dimensions(info, e.frame, c.resolution)
    const targetFps = c.fps && c.fps > 0 ? c.fps : undefined
    const effectiveFps = targetFps || info.fps || 30
    const gradeActive = !copy && !audio && isColorGradeActive(e.colorGrade)
    const hasSocialOverlays = Boolean(e.socialOverlays?.length)
    const draw =
      !copy &&
      !audio &&
      (isAlpha ||
        gradeActive ||
        hasSocialOverlays ||
        !!layer ||
        !!e.title ||
        (e.captions && e.words.length > 0) ||
        e.frame.ratio !== 'Source' ||
        e.frame.zoom !== 1 ||
        c.resolution !== 0)

    let video: ConversionVideoOptions
    if (audio) {
      video = { discard: true }
    } else if (copy) {
      video = {}
    } else {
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
      const qualityValue =
        quality === 'High'
          ? QUALITY_HIGH
          : quality === 'Very high'
            ? QUALITY_VERY_HIGH
            : QUALITY_MEDIUM
      video = {
        codec: isAlpha ? 'vp9' : probe.codec,
        forceTranscode: true,
        ...(c.bitrateMbps
          ? { bitrate: Math.round(clamp(c.bitrateMbps, 1, 80) * 1_000_000) }
          : { quality: qualityValue }),
        ...(targetFps ? { frameRate: targetFps } : {}),
        ...(isAlpha ? { alpha: 'keep' as const } : {}),
        hardwareAcceleration: c.hardwareAcceleration || probe.accelerationMode,
      }
    }
    if (draw) {
      const ctx = new OffscreenCanvas(w, h).getContext('2d', { alpha: isAlpha })!
      const overlayOnly = isAlpha && Boolean(c.alphaOverlayOnly)
      const socialClips = hasSocialOverlays ? await hydrateSocialOverlayClips(e.socialOverlays) : []
      let bgSnapshotCanvas: OffscreenCanvas | null = null
      let bgSnapshotCtx: OffscreenCanvasRenderingContext2D | null = null
      if (!overlayOnly && isDepthModeActive(e)) {
        segmenter = new SubjectSegmenterEngine()
        bgSnapshotCanvas = new OffscreenCanvas(w, h)
        bgSnapshotCtx = bgSnapshotCanvas.getContext('2d')
      }
      let glCanvas: OffscreenCanvas | null = null
      let stageCanvas: OffscreenCanvas | null = null
      let stageCtx: OffscreenCanvasRenderingContext2D | null = null
      if (gradeActive && !overlayOnly && e.colorGrade) {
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
      }
      video = {
        ...video,
        processedWidth: w,
        processedHeight: h,
        async process(sample) {
          const t = sample.timestamp + e.range.start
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
            sample.draw(stageCtx, x, y, dw, dh)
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
            if (!overlayOnly) sample.draw(ctx, x, y, dw, dh)
          } else {
            ctx.fillStyle = 'black'
            ctx.fillRect(0, 0, w, h)
            sample.draw(ctx, x, y, dw, dh)
          }
          await layer?.draw(ctx, t)
          if (
            segmenter &&
            bgSnapshotCanvas &&
            bgSnapshotCtx &&
            !overlayOnly &&
            evaluateDepthCaptionState(e, t).renderBehindSubject
          ) {
            bgSnapshotCtx.clearRect(0, 0, w, h)
            bgSnapshotCtx.drawImage(ctx.canvas, 0, 0)
            await renderOccludedCaptionFrameAsync({
              ctx,
              videoSource: bgSnapshotCanvas,
              placement: { x: 0, y: 0, dw: w, dh: h },
              edit: e,
              timeSec: t,
              segmenter,
              cacheNamespace: c.asset.id || 'export',
              skipBackgroundPass: true,
              paintForegroundCaption: overlay,
            })
          } else {
            overlay(ctx, e, t)
          }
          if (socialClips.length) {
            renderSocialOverlaysFrame(ctx, socialClips, t)
          }
          return ctx.canvas
        },
      }
    }
    const dest = await targetFor(id)
    const output = new Output({
      target: dest.target,
      format: webm
        ? new WebMOutputFormat()
        : format === 'WAV' || pcm
          ? new WavOutputFormat()
          : new Mp4OutputFormat({ fastStart: false }),
    })
    const useAudio = audio || (!e.muted && hasAudio)
    const duckingOn = Boolean(!pcm && !copy && useAudio && e.audioPro?.ducking?.enabled)
    const duckEnvelope = duckingOn
      ? computeDuckingEnvelope(info.peaks, info.duration, e.audioPro!.ducking, e.words)
      : null
    let audioOptions: ConversionAudioOptions
    if (!useAudio) {
      audioOptions = { discard: true }
    } else if (copy) {
      audioOptions = {}
    } else if (pcm) {
      audioOptions = { codec: 'pcm-s16', numberOfChannels: 1, sampleRate: 16000 }
    } else {
      audioOptions = {
        codec: format === 'WAV' ? 'pcm-s16' : webm ? 'opus' : 'aac',
        forceTranscode: true,
        ...(duckEnvelope
          ? {
              process(sample: AudioSample) {
                const channels = sample.numberOfChannels
                const frames = sample.numberOfFrames
                const interleaved = new Float32Array(channels * frames)
                sample.copyTo(interleaved, { format: 'f32', planeIndex: 0 })
                const ducked = applySidechainDuckingToPcm(
                  interleaved,
                  channels,
                  sample.sampleRate,
                  sample.timestamp + e.range.start,
                  info.duration,
                  duckEnvelope,
                )
                return new AudioSample({
                  data: ducked,
                  format: 'f32',
                  numberOfChannels: channels,
                  sampleRate: sample.sampleRate,
                  timestamp: sample.timestamp,
                })
              },
            }
          : {}),
      }
    }
    const conversion = await Conversion.init({
      input,
      output,
      video,
      tracks: 'primary',
      tags: {},
      audio: audioOptions,
      trim: e.range,
      copy: copy ? { mode: 'forced', shiftTolerance: Infinity } : false,
    })
    if (!conversion.isValid || conversion.utilizedTracks.length < Number(!audio) + Number(useAudio)) {
      throw Error(
        copy
          ? 'Cannot copy these tracks into MP4. Try precise MP4 or WebM.'
          : isAlpha
            ? 'Transparent VP9 Alpha encoding is unavailable on this browser.'
            : 'The selected encoder is unavailable. Try another format or codec.',
      )
    }
    const label = format === 'WebMAlpha' ? 'WebM Alpha' : format
    conversion.onProgress = (fraction) =>
      report(pcm ? 'Preparing audio' : copy ? 'Copying streams' : 'Rendering ' + label, fraction)
    await conversion.execute()
    return await dest.result()
  } finally {
    segmenter?.dispose()
    glComp?.dispose()
    await layer?.dispose()
    input.dispose()
  }
}
async function check(file: Blob, audio: boolean, expected?: number, needAudio = false) {
  report('Validating output')
  const input = inputFor(file)
  try {
    const track = audio ? await input.getPrimaryAudioTrack() : await input.getPrimaryVideoTrack()
    if (!track || !file.size || (needAudio && !(await input.getPrimaryAudioTrack())))
      throw Error('Missing output track.')
    const d = (await input.getDurationFromMetadata()) || (await input.computeDuration())
    if (!d || !Number.isFinite(d) || (expected && Math.abs(d - expected) > 0.25))
      throw Error('Export duration check failed.')
  } finally {
    input.dispose()
  }
  return file
}
async function fallback(file: Blob, c: Render, id: string) {
  report('Loading FFmpeg compatibility engine')
  scope.importScripts('/runtime/ffmpeg-core.js')
  const core = await scope.createFFmpegCore({
    wasmBinary: await (await fetch('/runtime/ffmpeg-core.wasm')).arrayBuffer(),
  })
  core.FS.writeFile('input', new Uint8Array(await file.arrayBuffer()))
  const { range: r, muted } = c.edit,
    duration = r.end - r.start
  core.setProgress(({ time }) => report('Encoding with FFmpeg', clamp(time / 1e6 / duration, 0, 1)))
  const name = 'output.' + c.format.toLowerCase()
  const args =
    c.format === 'WAV'
      ? ['-vn', '-c:a', 'pcm_s16le']
      : c.format === 'M4A'
        ? ['-vn', '-c:a', 'aac']
        : [
            '-c:v',
            c.format === 'MP4' ? 'libx264' : 'libvpx-vp9',
            ...(c.format === 'MP4' ? ['-preset', 'veryfast'] : ['-b:v', '0']),
            '-crf',
            c.quality === 'High' ? '20' : c.quality === 'Medium' ? '25' : '16',
            ...(muted ? ['-an'] : ['-c:a', c.format === 'MP4' ? 'aac' : 'libopus']),
          ]
  const code = core.exec(
    '-protocol_whitelist',
    'file',
    '-ss',
    String(r.start),
    '-i',
    'input',
    '-t',
    String(duration),
    ...args,
    name,
  )
  if (code !== 0) throw Error('FFmpeg could not convert these tracks. Try another format.')
  return store(id, new Blob([core.FS.readFile(name)]))
}
async function hls(url: string, id: string) {
  const origin = new URL(validMediaUrl(url)).origin
  const input = new Input({
    formats: HLS_FORMATS,
    formatOptions: { hls: { offsetTimestampsByDateTime: false } },
    source: new UrlSource(url, {
      // Mediabunny expects seconds. Policy rejections must never enter the retry loop.
      getRetryDelay: (n, error) => (n < 3 && error instanceof TypeError ? 0.5 * n : null),
      fetchFn: async (u, init) => {
        const href = validMediaUrl(u instanceof Request ? u.url : String(u))
        if (new URL(href).origin !== origin) throw Error('Only same-origin HLS segments are supported.')
        const res = await fetch(href, {
          ...init,
          credentials: 'omit',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
        })
        if (
          href === url ||
          /\.m3u8($|[?#])/i.test(href) ||
          /mpegurl/i.test(res.headers.get('Content-Type') || '')
        ) {
          const body = await res.clone().text()
          if (/#EXT-X-(?:SESSION-)?KEY:/i.test(body)) throw Error('Encrypted streams are not supported.')
          if (/#EXTINF/.test(body) && !body.includes('#EXT-X-ENDLIST'))
            throw Error('Live streams are unsupported.')
        }
        return res
      },
    }),
  })
  try {
    const v = await input.getPrimaryVideoTrack()
    const a = await input.getPrimaryAudioTrack(),
      primary = v || a
    if (!primary || (await primary.isLive())) throw Error('Only unencrypted on-demand HLS is supported.')
    await ensureAudio()
    const dest = await targetFor(id)
    const conversion = await Conversion.init({
      input,
      tracks: 'primary',
      output: new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: dest.target }),
    })
    if (!conversion.isValid || !conversion.utilizedTracks.includes(primary))
      throw Error('Incompatible HLS tracks.')
    conversion.onProgress = (f) => report('Importing HLS', f)
    await conversion.execute()
    return check(await dest.result(), !v, undefined, !!a)
  } finally {
    input.dispose()
  }
}
self.onmessage = async ({
  data: { op, file, config, id, url, stamp, mixdownAudio },
}: MessageEvent<{
  stamp: number
  op: string
  file: Blob
  config: Render
  id: string
  url: string
  mixdownAudio?: Blob
}>) => {
  try {
    if (op === 'validate') {
      const input = inputFor(file)
      try {
        const v = await input.getPrimaryVideoTrack(),
          a = await input.getPrimaryAudioTrack()
        if (!v && !a) throw Error('No video or audio track.')
        const d = (await input.getDurationFromMetadata()) || (await input.computeDuration())
        if (!Number.isFinite(d) || d <= 0) throw Error('Empty or live media is unsupported.')
        const mime = (await input.getFormat()).mimeType
        const ext: Record<string, string> = {
          'video/mp4': v ? 'mp4' : 'm4a',
          'audio/mp4': 'm4a',
          'video/quicktime': 'mov',
          'video/webm': v ? 'webm' : 'weba',
          'video/x-matroska': 'mkv',
          'audio/mpeg': 'mp3',
          'audio/wav': 'wav',
          'audio/x-wav': 'wav',
          'audio/ogg': 'ogg',
          'application/ogg': 'ogg',
          'audio/flac': 'flac',
          'video/mp2t': 'ts',
          'audio/aac': 'aac',
        }
        postMessage({ result: { video: !!v, extension: ext[mime] || 'media' } })
      } finally {
        input.dispose()
      }
      return
    }
    if (op === 'frames') {
      const input = inputFor(file)
      try {
        const track = await input.getPrimaryVideoTrack()
        if (!track) throw Error('No video frames.')
        const times: number[] = []
        for await (const sample of new VideoSampleSink(track).samples(
          Math.max(0, stamp - 0.32),
          stamp + 0.36,
        )) {
          times.push(sample.timestamp)
          sample.close()
        }
        postMessage({ result: times })
      } finally {
        input.dispose()
      }
      return
    }
    if (op === 'beats') {
      const input = inputFor(file)
      try {
        report('Decoding audio for beat tracking', 0.05)
        const a = await input.getPrimaryAudioTrack()
        if (!a || !(await a.canDecode())) {
          const empty: BeatDetectionResult = { bpm: 0, confidence: 0, beats: [], bars: [], onsets: [] }
          postMessage({ result: empty })
          return
        }
        const d = (await input.getDurationFromMetadata()) || (await input.computeDuration())
        const sink = new AudioSampleSink(a)
        const chunks: Float32Array[] = []
        let total = 0
        let sampleRate = 48000
        let stride = 1
        let last = 0
        for await (const s of sink.samples()) {
          try {
            sampleRate = s.sampleRate
            stride = sampleRate > 26000 ? Math.max(2, Math.floor(sampleRate / 22050)) : 1
            const raw = new Float32Array(s.numberOfFrames)
            s.copyTo(raw, { planeIndex: 0, format: 'f32-planar' })
            if (stride === 1) {
              chunks.push(raw)
              total += raw.length
            } else {
              const outLen = Math.floor(raw.length / stride)
              const dec = new Float32Array(outLen)
              for (let i = 0; i < outLen; i++) {
                let sum = 0
                const base = i * stride
                for (let k = 0; k < stride; k++) sum += raw[base + k]
                dec[i] = sum / stride
              }
              chunks.push(dec)
              total += outLen
            }
            if (d > 0 && s.timestamp > last + d / 20) {
              last = s.timestamp
              report('Decoding audio for beat tracking', clamp((last / d) * 0.78, 0.05, 0.78))
            }
          } finally {
            s.close()
          }
        }
        report('Tracking beats & tempo', 0.86)
        const mono = new Float32Array(total)
        let offset = 0
        for (const chunk of chunks) {
          mono.set(chunk, offset)
          offset += chunk.length
        }
        const effectiveRate = sampleRate / stride
        const result = detectBeatsFromMonoPcm(mono, effectiveRate, d || total / effectiveRate)
        report('Beats ready', 1)
        postMessage({ result })
      } finally {
        input.dispose()
      }
      return
    }
    let result: Info | Blob
    if (op === 'inspect') result = await inspect(file)
    else if (op === 'hls') result = await hls(url, id)
    else if (op === 'pcm') result = await convert(file, config, undefined, true)
    else {
      const e = config.edit,
        audio = ['M4A', 'WAV'].includes(config.format)
      try {
        result = await convert(file, config, id, false, mixdownAudio)
      } catch (err) {
        if (
          mixdownAudio ||
          config.joined ||
          config.format === 'Copy' ||
          config.format === 'WebMAlpha' ||
          config.alpha ||
          isSpeedRampActive(e.speedRamp) ||
          Boolean(e.audioPro?.ducking?.enabled) ||
          (!audio &&
            (isColorGradeActive(e.colorGrade) ||
              Boolean(e.socialOverlays?.length) ||
              e.layer ||
              e.title ||
              (e.captions && e.words.length) ||
              e.frame.ratio !== 'Source' ||
              config.resolution ||
              config.fps ||
              e.frame.zoom !== 1))
        )
          throw err
        result = await fallback(file, config, id)
      }
      const expectedDuration =
        config.format === 'Copy'
          ? undefined
          : config.joined
            ? e.clips.reduce((n, r) => n + r.end - r.start, 0)
            : !audio && isSpeedRampActive(e.speedRamp)
              ? buildTimeRemapLUT(e.speedRamp!, e.range.end - e.range.start).outputDuration
              : e.range.end - e.range.start
      await check(result, audio, expectedDuration, Boolean(mixdownAudio) || (config.asset.info.audio && !e.muted))
    }
    postMessage({ result })
  } catch (err) {
    postMessage({ error: err instanceof Error ? err.message : String(err) })
  }
}
