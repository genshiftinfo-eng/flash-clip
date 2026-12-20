import { ALL_FORMATS, BlobSource, HLS, Input, VideoSampleSink, type VideoSample } from 'mediabunny'
import { data, read } from '../storage'
import { layerBox, type Layer } from '../shared/model'

export async function loadLayer(layer: Layer) {
  if (!(await (await data()).getKey('projects', layer.id)))
    throw Error('Overlay media was removed. Choose another video in Frame.')
  const input = new Input({
    source: new BlobSource(await read(layer.id)),
    formats: ALL_FORMATS.filter((f) => f !== HLS),
  })
  const track = await input.getPrimaryVideoTrack()
  if (!track) {
    input.dispose()
    throw Error('Overlay video is unavailable.')
  }
  const sink = new VideoSampleSink(track)
  const ratio = (await track.getDisplayWidth()) / (await track.getDisplayHeight())
  let iterator: ReturnType<typeof sink.samples> | undefined,
    frame: VideoSample | undefined,
    next: VideoSample | undefined
  let previous = -1
  async function close() {
    frame?.close()
    next?.close()
    frame = next = undefined
    await iterator?.return()
    iterator = undefined
  }
  return {
    async draw(ctx: OffscreenCanvasRenderingContext2D, t: number) {
      if (t < layer.start || t >= layer.end) return
      const time = t - layer.start + layer.offset
      if (!iterator || time < previous || time - previous > 1) {
        await close()
        iterator = sink.samples(time, layer.offset + layer.end - layer.start)
        next = (await iterator.next()).value || undefined
      }
      previous = time
      while (next && next.timestamp <= time + 0.000001) {
        frame?.close()
        frame = next
        next = (await iterator.next()).value || undefined
      }
      if (frame) {
        const { x, y, w, h } = layerBox(layer, ratio, ctx.canvas.width, ctx.canvas.height)
        ctx.save()
        ctx.globalAlpha = layer.opacity
        frame.draw(ctx, x, y, w, h)
        ctx.restore()
      }
    },
    async dispose() {
      await close()
      input.dispose()
    },
  }
}
export type OverlayVideo = Awaited<ReturnType<typeof loadLayer>>
