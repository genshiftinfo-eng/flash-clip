import { useRef, useState, useEffect, type PointerEvent } from 'react'
import {
  Scissors,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Scaling,
  Volume2,
  VolumeX,
  Video,
  Brackets,
  PanelLeftClose,
  PanelRightClose,
  Magnet,
} from 'lucide-react'
import { clamp, time } from '../../../packages/shared/model'
import { getBeatTargets, snapTimeToBeats } from '../../../packages/media-core/audioPro'
import { Icon, Slider, type Controls } from './common'

function Wave({ peaks, width }: { peaks: number[]; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext('2d')!
    canvas.width = Math.min(16000, width * 2)
    canvas.height = 96
    ctx.fillStyle = '#ababab'
    for (let i = 0; i < canvas.width; i += 6) {
      const section = peaks.slice(
        Math.floor((i / canvas.width) * peaks.length),
        Math.ceil(((i + 6) / canvas.width) * peaks.length),
      )
      const h = Math.max(1, Math.max(...section) * 46)
      ctx.fillRect(i, 48 - h, 3.1, h * 2)
    }
  }, [width, peaks])
  return <canvas ref={ref} />
}
type Props = Controls & {
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  split: () => void
  mark: (side: 'start' | 'end') => void
}
export function Timeline(c: Props) {
  const {
      e,
      t,
      asset: { info },
      set,
      seek,
    } = c,
    { duration: d, fps } = info,
    { start, end } = e.range
  const [zoom, setZoom] = useState(1),
    [width, measure] = useState(900),
    [drag, dragging] = useState('')
  const el = useRef<HTMLDivElement>(null),
    scroll = useRef<HTMLDivElement>(null)
  const initial = useRef({ x: 0, start: 0, end: 0 })
  const pct = (n: number) => (n / d) * 100 + '%'
  useEffect(() => {
    const observer = new ResizeObserver(() => measure(el.current?.clientWidth ?? 900))
    observer.observe(el.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (zoom <= 1 || drag || !el.current || !scroll.current) return
    const s = scroll.current,
      x = (el.current.clientWidth * t) / d
    if (x < s.scrollLeft || x > s.scrollLeft + s.clientWidth - 14) s.scrollLeft = x - s.clientWidth * 0.25
  }, [t, zoom, drag, d])
  const tick =
    [0.05, 0.1, 0.2, 0.5, 1, 2, 3, 5, 10, 15, 20, 30, 60, 90, 120, 300, 600, 1200, 1800, 3600, 7200].find(
      (v) => (v / d) * width >= 72,
    ) || d / 8
  const snapThresholdSec = clamp((10 / Math.max(120, width)) * d, 0.04, 0.22)
  const rectTime = (ev: PointerEvent, allowSnap = false) => {
    const box = el.current!.getBoundingClientRect()
    const raw = clamp(Math.round(((ev.clientX - box.left) / box.width) * d * fps) / fps, 0, d)
    if (allowSnap && !ev.altKey && e.audioPro?.snapToBeats) {
      const snapped = snapTimeToBeats(raw, e.audioPro, snapThresholdSec)
      if (snapped.snapped) return clamp(snapped.time, 0, d)
    }
    return raw
  }
  function startDrag(ev: PointerEvent, mode: string) {
    ev.preventDefault()
    ev.stopPropagation()
    el.current!.setPointerCapture(ev.pointerId)
    const clicked = rectTime(ev, mode === 'seek')
    initial.current = { x: clicked, start, end }
    dragging(mode)
    if (mode === 'seek') seek(clicked)
  }
  function move(ev: PointerEvent) {
    if (!drag) return
    const n = rectTime(ev, true),
      first = initial.current
    if (drag === 'seek') return seek(n)
    let r = { start, end }
    if (drag === 'start') r.start = clamp(n, 0, Math.max(0, end - 1 / fps))
    if (drag === 'end') r.end = clamp(n, Math.min(start + 1 / fps, d), d)
    if (drag === 'slide') {
      const delta = clamp(rectTime(ev, false) - first.x, -first.start, d - first.end)
      let nextStart = first.start + delta
      if (!ev.altKey && e.audioPro?.snapToBeats) {
        const snapped = snapTimeToBeats(nextStart, e.audioPro, snapThresholdSec)
        if (snapped.snapped) nextStart = clamp(snapped.time, 0, d - (first.end - first.start))
      }
      r = { start: nextStart, end: nextStart + (first.end - first.start) }
    }
    seek(drag === 'end' ? r.end : r.start)
    set({ range: r }, true)
  }
  const zoomTo = (z: number) => {
    setZoom(clamp(z, 1, 12))
    requestAnimationFrame(() => {
      if (scroll.current && el.current)
        scroll.current.scrollLeft = (el.current.clientWidth * t) / d - scroll.current.clientWidth / 2
    })
  }
  const count = Math.max(2, Math.round(width / 104))
  return (
    <section className="timeline">
      <div className="toolbar">
        <Icon label="Undo (Ctrl Z)" onClick={c.undo} disabled={!c.canUndo}>
          <Undo2 />
        </Icon>
        <Icon label="Redo (Ctrl Shift Z)" onClick={c.redo} disabled={!c.canRedo}>
          <Redo2 />
        </Icon>
        <i />
        <button title="Split into two saved clips (S)" onClick={c.split}>
          <Scissors />
          Split
        </button>
        <i />
        <button title="Set in point (I)" onClick={() => c.mark('start')}>
          <PanelLeftClose />
          Set in
        </button>
        <button title="Set out point (O)" onClick={() => c.mark('end')}>
          <PanelRightClose />
          Set out
        </button>
        {e.audioPro && e.audioPro.beats.length > 0 && (
          <>
            <i />
            <button
              className={'beat-snap-toggle' + (e.audioPro.snapToBeats ? ' on' : '')}
              aria-pressed={e.audioPro.snapToBeats}
              title="Toggle magnetic beat snapping (hold Alt while dragging to bypass)"
              onClick={() =>
                set({
                  audioPro: {
                    ...e.audioPro!,
                    snapToBeats: !e.audioPro!.snapToBeats,
                  },
                })
              }
            >
              <Magnet />
              {Math.round(e.audioPro.bpm)} BPM
            </button>
          </>
        )}
        <div className="spacer" />
        <Icon label="Select entire video" onClick={() => set({ range: { start: 0, end: d } })}>
          <Brackets />
        </Icon>
        <i />
        <Icon label="Zoom out" onClick={() => zoomTo(zoom - 1)} disabled={zoom === 1}>
          <ZoomOut />
        </Icon>
        <Slider label="Timeline zoom" min={1} max={12} step={0.25} value={zoom} change={zoomTo} />
        <Icon label="Zoom in" onClick={() => zoomTo(zoom + 1)} disabled={zoom === 12}>
          <ZoomIn />
        </Icon>
        <Icon label="Fit timeline" onClick={() => zoomTo(1)}>
          <Scaling />
        </Icon>
      </div>
      <div className="tracks">
        <div className="labels">
          <span />
          <div>
            <Video />
          </div>
          <Icon
            disabled={!info.audio}
            label={e.muted ? 'Include audio' : 'Mute audio'}
            onClick={() => set({ muted: !e.muted })}
          >
            {e.muted ? <VolumeX /> : <Volume2 />}
          </Icon>
        </div>
        <div className="scroller" ref={scroll}>
          <div
            className="lanes"
            ref={el}
            style={{ width: zoom * 100 + '%' }}
            onPointerDown={(ev) => startDrag(ev, 'seek')}
            onPointerMove={move}
            onLostPointerCapture={() => dragging('')}
          >
            <div className="ruler" style={{ backgroundSize: pct(tick / 5) + ' 5px' }}>
              {Array.from({ length: Math.floor(d / tick) + 1 }, (_, i) => i * tick).map((n) => (
                <span key={n} style={{ left: pct(n) }}>
                  {tick < 1 ? time(n).slice(3, -2) : time(n, false)}
                </span>
              ))}
              {e.audioPro &&
                e.audioPro.beats.length > 0 &&
                getBeatTargets(e.audioPro).map((bt) => {
                  const isBar = e.audioPro!.bars.some((b) => Math.abs(b - bt) < 0.02)
                  return (
                    <i
                      key={bt}
                      className={'beat-mark' + (isBar ? ' bar' : '')}
                      style={{ left: pct(bt) }}
                      aria-hidden="true"
                    />
                  )
                })}
            </div>
            <div className="strip">
              {Array.from({ length: count }, (_, i) => (
                <img
                  key={i}
                  alt=""
                  draggable={false}
                  src={info.thumbs[Math.floor(((i + 0.5) / count) * info.thumbs.length)]}
                />
              ))}
            </div>
            <div className={'wave' + (e.muted ? ' muted' : '')}>
              {info.peaks.length ? (
                <Wave peaks={info.peaks} width={width} />
              ) : (
                <small>{info.audio ? 'No waveform' : 'No audio track'}</small>
              )}
            </div>
            <div className="shade" style={{ width: pct(start) }} />
            <div className="shade right" style={{ width: pct(d - end) }} />
            <div className="selection" style={{ left: pct(start), width: pct(end - start) }}>
              <div className="grip" title="Move selection" onPointerDown={(ev) => startDrag(ev, 'slide')} />
              {(['start', 'end'] as const).map((s) => (
                <button
                  role="slider"
                  aria-orientation="horizontal"
                  aria-label={'Drag ' + s}
                  aria-valuemin={s === 'start' ? 0 : start + 1 / fps}
                  aria-valuemax={s === 'start' ? end - 1 / fps : d}
                  aria-valuenow={e.range[s]}
                  aria-valuetext={time(e.range[s])}
                  key={s}
                  className={'handle ' + s}
                  onPointerDown={(ev) => startDrag(ev, s)}
                  onKeyDown={(ev) => {
                    if (
                      [
                        'ArrowLeft',
                        'ArrowRight',
                        'Home',
                        'End',
                        'ArrowUp',
                        'ArrowDown',
                        'PageUp',
                        'PageDown',
                      ].includes(ev.key)
                    ) {
                      ev.preventDefault()
                      ev.stopPropagation()
                      const v =
                        ev.key === 'Home'
                          ? 0
                          : ev.key === 'End'
                            ? d
                            : e.range[s] +
                              (['ArrowLeft', 'ArrowDown', 'PageDown'].includes(ev.key) ? -1 : 1) *
                                (ev.key.startsWith('Page') ? 5 : 1 / fps)
                      set({
                        range: {
                          ...e.range,
                          [s]: s === 'start' ? clamp(v, 0, end - 1 / fps) : clamp(v, start + 1 / fps, d),
                        },
                      })
                    }
                  }}
                />
              ))}
            </div>
            {e.clips.map((r, i) => (
              <button
                key={r.id}
                className="cut-mark"
                aria-label={'Select saved clip ' + (i + 1) + ' ' + r.name}
                title={r.name}
                style={{ left: pct(r.start), width: pct(r.end - r.start) }}
                onPointerDown={(ev) => ev.stopPropagation()}
                onClick={() => c.select(r)}
              />
            ))}
            <div className="head" style={{ left: pct(t) }}>
              <div />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
