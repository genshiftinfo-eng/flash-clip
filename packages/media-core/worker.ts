import {
  ALL_FORMATS,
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
  type ConversionVideoOptions,
  type InputAudioTrack,
} from 'mediabunny'
import { loadLayer, type OverlayVideo } from './layer'
import { registerAacEncoder } from '@mediabunny/aac-encoder'
import { clamp, dimensions, place, validMediaUrl, type Info, type Render } from '../shared/model'
import { directory, store } from '../storage'
import { sequence } from './sequence'
import { fonts, overlay } from '../caption-engine'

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
async function convert(file: Blob, c: Render, id?: string, pcm = false) {
  const {
    format,
    quality,
    edit: e,
    asset: { info },
  } = c
  const audio = pcm || format === 'WAV' || format === 'M4A',
    webm = format === 'WebM',
    copy = format === 'Copy'
  const input = inputFor(file)
  let layer: OverlayVideo | undefined
  try {
    if (e.layer && !copy && !audio) layer = await loadLayer(e.layer)
    const hasAudio = !!(await input.getPrimaryAudioTrack())
    if (audio && !hasAudio) throw Error('This file has no audio.')
    if (hasAudio && !copy && !webm && !pcm && format !== 'WAV') await ensureAudio()
    if (!copy && !audio && (e.title || (e.captions && e.words.length)))
      await Promise.all(
        Object.entries(fonts).map(async ([name, weight]) => {
          const face = new FontFace(name, 'url(/runtime/' + name + '.woff2)', { weight })
          scope.fonts.add(await face.load())
        }),
      )
    if (c.joined && !pcm) {
      const dest = await targetFor(id)
      await sequence(input, c, dest.target, report, layer)
      return await dest.result()
    }
    const draw =
      !copy &&
      !audio &&
      (!!layer ||
        !!e.title ||
        (e.captions && e.words.length > 0) ||
        e.frame.ratio !== 'Source' ||
        e.frame.zoom !== 1 ||
        c.resolution !== 0)
    let video: ConversionVideoOptions = audio
      ? { discard: true }
      : copy
        ? {}
        : {
            codec: webm ? 'vp9' : 'avc',
            forceTranscode: true,
            quality:
              quality === 'High'
                ? QUALITY_HIGH
                : quality === 'Very high'
                  ? QUALITY_VERY_HIGH
                  : QUALITY_MEDIUM,
          }
    if (draw) {
      const { w, h } = dimensions(info, e.frame, c.resolution)
      const ctx = new OffscreenCanvas(w, h).getContext('2d', { alpha: false })!
      video = {
        ...video,
        processedWidth: w,
        processedHeight: h,
        async process(sample) {
          const t = sample.timestamp + e.range.start
          const { x, y, dw, dh } = place(info, e.frame, t, w, h)
          ctx.fillStyle = 'black'
          ctx.fillRect(0, 0, w, h)
          sample.draw(ctx, x, y, dw, dh)
          await layer?.draw(ctx, t)
          overlay(ctx, e, t)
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
    const conversion = await Conversion.init({
      input,
      output,
      video,
      tracks: 'primary',
      tags: {},
      audio: !useAudio
        ? { discard: true }
        : copy
          ? {}
          : pcm
            ? { codec: 'pcm-s16', numberOfChannels: 1, sampleRate: 16000 }
            : { codec: format === 'WAV' ? 'pcm-s16' : webm ? 'opus' : 'aac', forceTranscode: true },
      trim: e.range,
      copy: copy ? { mode: 'forced', shiftTolerance: Infinity } : false,
    })
    if (!conversion.isValid || conversion.utilizedTracks.length < Number(!audio) + Number(useAudio)) {
      throw Error(
        copy
          ? 'Cannot copy these tracks into MP4. Try precise MP4 or WebM.'
          : 'The selected encoder is unavailable. Try another format.',
      )
    }
    conversion.onProgress = (fraction) =>
      report(pcm ? 'Preparing audio' : copy ? 'Copying streams' : 'Rendering ' + format, fraction)
    await conversion.execute()
    return await dest.result()
  } finally {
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
  data: { op, file, config, id, url, stamp },
}: MessageEvent<{ stamp: number; op: string; file: Blob; config: Render; id: string; url: string }>) => {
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
    let result: Info | Blob
    if (op === 'inspect') result = await inspect(file)
    else if (op === 'hls') result = await hls(url, id)
    else if (op === 'pcm') result = await convert(file, config, undefined, true)
    else {
      const e = config.edit,
        audio = ['M4A', 'WAV'].includes(config.format)
      try {
        result = await convert(file, config, id)
      } catch (err) {
        if (
          config.joined ||
          config.format === 'Copy' ||
          (!audio &&
            (e.layer ||
              e.title ||
              (e.captions && e.words.length) ||
              e.frame.ratio !== 'Source' ||
              config.resolution ||
              e.frame.zoom !== 1))
        )
          throw err
        result = await fallback(file, config, id)
      }
      await check(
        result,
        audio,
        config.format === 'Copy'
          ? undefined
          : config.joined
            ? e.clips.reduce((n, r) => n + r.end - r.start, 0)
            : e.range.end - e.range.start,
        config.asset.info.audio && !e.muted,
      )
    }
    postMessage({ result })
  } catch (err) {
    postMessage({ error: err instanceof Error ? err.message : String(err) })
  }
}
