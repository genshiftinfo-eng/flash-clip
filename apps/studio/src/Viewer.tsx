import { LayerPreview } from './Layer'
import { useEffect, useRef, useState, type RefObject } from 'react'
import {
  Maximize,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
  Repeat,
} from 'lucide-react'
import { dimensions, place, time, clamp } from '../../../packages/shared/model'
import { active, overlay } from '../../../packages/caption-engine'
import { Icon, Select, type Controls } from './common'

type Props = Controls & {
  video: RefObject<HTMLVideoElement | null>
  moveCaptions: boolean
  url: string
  step: (n: number) => void
  toggle: () => void
  playing: boolean
  loop: boolean
  setLoop: (b: boolean) => void
}
export function Viewer({
  video,
  moveCaptions,
  asset,
  url,
  e,
  t,
  seek,
  set,
  step,
  toggle,
  playing,
  loop,
  setLoop,
  toast,
}: Props) {
  const root = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const [speed, rate] = useState('1'),
    [loaded, ready] = useState(false)
  const { info } = asset
  const { w, h } = dimensions(info, e.frame),
    { x, y, dw, dh } = place(info, e.frame, t, w, h)
  useEffect(() => {
    const v = video.current
    if (v) v.playbackRate = +speed
  }, [speed, video, url])
  useEffect(() => {
    const c = canvas.current!,
      ctx = c.getContext('2d')!
    const paint = () => {
      ctx.clearRect(0, 0, c.width, c.height)
      overlay(ctx, e, t)
    }
    paint()
    if (e.words.length || e.title) {
      let canceled = false
      document.fonts.ready.then(() => {
        if (!canceled) paint()
      })
      return () => {
        canceled = true
      }
    }
  }, [t, e])
  const fullscreen = () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : root.current?.requestFullscreen().catch(() => toast('Fullscreen is unavailable in this view.'))
  const ratio = w / h
  return (
    <section className="viewer" ref={root}>
      <div className="stage">
        <div
          className="screen"
          style={{ aspectRatio: String(ratio), width: 'min(100cqw, ' + ratio * 100 + 'cqh)' }}
          onClick={toggle}
          onDoubleClick={fullscreen}
        >
          <video
            ref={video}
            src={url || undefined}
            playsInline
            muted={e.muted}
            preload="auto"
            onLoadedData={() => ready(true)}
            onError={() => {
              if (url) toast('Playback is unsupported. Import a compatible source or convert the original.')
            }}
            style={{
              left: (x / w) * 100 + '%',
              top: (y / h) * 100 + '%',
              width: (dw / w) * 100 + '%',
              height: (dh / h) * 100 + '%',
            }}
          />
          {!loaded && (
            <img className="poster" src={asset.id === 'sample' ? '/lunar.jpg' : info.thumbs[0]} alt="" />
          )}
          {e.layer && (
            <LayerPreview
              key={e.layer.id}
              layer={e.layer}
              t={t}
              playing={playing}
              speed={+speed}
              w={w}
              h={h}
            />
          )}
          <canvas ref={canvas} width={w} height={h} aria-hidden="true" />
          {moveCaptions && e.captions && active(e.words, t) >= 0 && (
            <div
              className="caption-drag"
              title="Drag vertically to position captions"
              style={{ top: e.position + '%' }}
              onDoubleClick={(ev) => ev.stopPropagation()}
              onClick={(ev) => ev.stopPropagation()}
              onPointerDown={(ev) => {
                ev.currentTarget.setPointerCapture(ev.pointerId)
                ev.preventDefault()
              }}
              onPointerMove={(ev) => {
                if (!ev.currentTarget.hasPointerCapture(ev.pointerId)) return
                const box = ev.currentTarget.parentElement!.getBoundingClientRect()
                set({ position: clamp(Math.round(((ev.clientY - box.top) * 100) / box.height), 5, 95) }, true)
              }}
            />
          )}
        </div>
      </div>
      <div className="transport">
        <div className="times">
          <b>{time(t).slice(0, -1)}</b>
          <span>/</span>
          {time(info.duration).slice(0, -1)}
        </div>
        <div className="playback">
          <Icon label="Go to in point (Home)" onClick={() => seek(e.range.start)}>
            <SkipBack fill="currentColor" />
          </Icon>
          <Icon label="Previous frame (←)" onClick={() => step(-1)}>
            <StepBack fill="currentColor" />
          </Icon>
          <Icon label={playing ? 'Pause (Space)' : 'Play (Space)'} className="play" onClick={toggle}>
            {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </Icon>
          <Icon label="Next frame (→)" onClick={() => step(1)}>
            <StepForward fill="currentColor" />
          </Icon>
          <Icon label="Go to out point (End)" onClick={() => seek(e.range.end)}>
            <SkipForward fill="currentColor" />
          </Icon>
        </div>
        <div className="view-actions">
          <Icon
            disabled={!info.audio}
            label={e.muted ? 'Unmute (M)' : 'Mute (M)'}
            onClick={() => set({ muted: !e.muted })}
          >
            {e.muted ? <VolumeX /> : <Volume2 />}
          </Icon>
          <Select
            label="Playback speed"
            options={{ '0.25': '0.25×', '0.5': '0.5×', '1': '1×', '1.5': '1.5×', '2': '2×' }}
            value={speed}
            change={rate}
          />
          <Icon label="Loop selection (L)" on={loop} onClick={() => setLoop(!loop)}>
            <Repeat />
          </Icon>
          <Icon label="Fullscreen" onClick={fullscreen}>
            <Maximize />
          </Icon>
        </div>
      </div>
    </section>
  )
}
