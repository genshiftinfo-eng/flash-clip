import { useEffect, useRef, useState } from 'react'
import { clamp, layerBox, type Layer, type Project } from '../../../packages/shared/model'
import { read } from '../../../packages/storage'
import { Clock, Select, Slider, type Controls } from './common'

export function LayerControls({ c, projects }: { c: Controls; projects: Project[] }) {
  const options = projects.filter((p) => p.asset.id !== c.asset.id)
  const layer = c.e.layer
  const selected = options.find((p) => p.asset.id === layer?.id)
  const r = c.e.range

  const patch = (change: Partial<Layer>) => {
    if (!layer || !selected) return
    const d = selected.asset.info.duration
    const v = { ...layer, ...change }
    v.start = clamp(v.start, 0, c.asset.info.duration - 0.001)
    v.offset = clamp(v.offset, 0, d - 0.001)
    v.end = clamp(v.end, v.start + 0.001, Math.min(c.asset.info.duration, v.start + d - v.offset))
    c.set({ layer: v })
  }

  return (
    <div className="panel-section">
      <span className="section-title">Overlay</span>
      <Select
        label="Overlay source"
        options={{
          '': 'None',
          ...(layer && !selected ? { [layer.id]: 'Missing source' } : {}),
          ...Object.fromEntries(options.map((p) => [p.asset.id, p.asset.name])),
        }}
        value={layer?.id || ''}
        change={(id) => {
          const p = options.find((p) => p.asset.id === id)
          c.set({
            layer: p
              ? {
                  id,
                  start: r.start,
                  end: Math.min(r.end, r.start + p.asset.info.duration),
                  offset: 0,
                  x: 0.94,
                  y: 0.08,
                  scale: 0.35,
                  opacity: 1,
                }
              : undefined,
          })
          if (p) c.seek(r.start)
        }}
      />
      {layer && selected && (
        <>
          {(['start', 'end'] as const).map((k) => (
            <div className="scrub-time-row" key={k}>
              <span className="scrub-time-label">{k === 'start' ? 'In' : 'Out'}</span>
              <div className="scrub-time-right">
                <Clock label={'Overlay ' + k} value={layer[k]} onChange={(v) => patch({ [k]: v })} />
              </div>
            </div>
          ))}
          <div className="scrub-time-row">
            <span className="scrub-time-label">Offset</span>
            <div className="scrub-time-right">
              <Clock label="Overlay offset" value={layer.offset} onChange={(offset) => patch({ offset })} />
            </div>
          </div>
          {(['scale', 'x', 'y', 'opacity'] as const).map((k) => (
            <div className="setting" key={k}>
              <span>{{ scale: 'Size', x: 'Horizontal', y: 'Vertical', opacity: 'Opacity' }[k]}</span>
              <Slider
                label={'Overlay ' + k}
                min={k === 'scale' ? 0.05 : 0}
                max={1}
                step={0.01}
                value={layer[k]}
                change={(v) => patch({ [k]: v })}
              />
              <output>{Math.round(layer[k] * 100)}%</output>
            </div>
          ))}
        </>
      )}
    </div>
  )
}

export function LayerPreview({
  layer,
  t,
  playing,
  speed,
  w,
  h,
}: {
  layer: Layer
  t: number
  playing: boolean
  speed: number
  w: number
  h: number
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const [url, set] = useState(''),
    [ratio, aspect] = useState(0)
  useEffect(() => {
    let live = true,
      object = ''
    read(layer.id)
      .then((file) => {
        if (live) {
          object = URL.createObjectURL(file)
          set(object)
        }
      })
      .catch(() => set(''))
    return () => {
      live = false
      if (object) URL.revokeObjectURL(object)
    }
  }, [layer.id])
  const visible = t >= layer.start && t < layer.end
  useEffect(() => {
    const v = ref.current
    if (!v || !ratio) return
    if (!visible) {
      v.pause()
      return
    }
    const target = t - layer.start + layer.offset
    v.playbackRate = speed
    if (Math.abs(v.currentTime - target) > (playing ? 0.09 : 0.001)) v.currentTime = target
    if (playing && v.paused) void v.play().catch(() => {})
    if (!playing && !v.paused) v.pause()
  }, [t, layer, visible, playing, speed, ratio])
  if (!url) return null
  const box = layerBox(layer, ratio || 1, w, h)
  return (
    <video
      ref={ref}
      src={url}
      muted
      playsInline
      preload="auto"
      onLoadedMetadata={(ev) => aspect(ev.currentTarget.videoWidth / ev.currentTarget.videoHeight)}
      style={{
        visibility: visible && ratio ? 'visible' : 'hidden',
        left: (100 * box.x) / w + '%',
        top: (100 * box.y) / h + '%',
        width: (100 * box.w) / w + '%',
        height: (100 * box.h) / h + '%',
        opacity: layer.opacity,
      }}
    />
  )
}
