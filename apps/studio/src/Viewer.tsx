import { LayerPreview } from './Layer'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ArrowsLeftRight, Columns } from '@phosphor-icons/react'
import { clamp, dimensions, place } from '../../../packages/shared/model'
import { active, overlay } from '../../../packages/caption-engine'
import { loadStoredCustomFont } from '../../../packages/caption-engine/customFonts'
import { read } from '../../../packages/storage'
import { WebGL2Compositor } from '../../../packages/media-core/compositor'
import { computeShutterBlur, speedAtSourceTime } from '../../../packages/media-core/speedRamp'
import { computeDuckingEnvelope, gainAtTime } from '../../../packages/media-core/audioPro'
import {
  generatePresetLut3D,
  isColorGradeActive,
  loadStoredCubeLut,
} from '../../../packages/media-core/colorStudio'
import type { Controls } from './common'

type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: unknown) => void) => number
  cancelVideoFrameCallback?: (id: number) => void
}

type Props = Controls & {
  stageRef: RefObject<HTMLElement | null>
  video: RefObject<HTMLVideoElement | null>
  moveCaptions: boolean
  url: string
  toggle: () => void
  playing: boolean
  speed: number
  stageZoom: 'fit' | '100'
  onToggleZoom: () => void
  onQuickAspect: (ratio: '16:9' | '9:16') => void
  onFullscreen: () => void
  alphaPreview?: boolean
  splitCompare?: boolean
  setSplitCompare?: (b: boolean) => void
}

export function Viewer({
  stageRef,
  video,
  moveCaptions,
  asset,
  url,
  e,
  t,
  set,
  toggle,
  playing,
  speed,
  stageZoom,
  onToggleZoom,
  onQuickAspect,
  onFullscreen,
  alphaPreview = false,
  splitCompare = false,
  setSplitCompare,
  toast,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null),
    glCanvas = useRef<HTMLCanvasElement>(null),
    compositorRef = useRef<WebGL2Compositor | null>(null)
  const [loaded, ready] = useState(false),
    [glActive, setGlActive] = useState(false),
    [wipePos, setWipePos] = useState(0.5),
    [lutVersion, setLutVersion] = useState(0),
    [resizeTick, setResizeTick] = useState(0)
  const { info } = asset
  const { w, h } = dimensions(info, e.frame),
    { x, y, dw, dh } = place(info, e.frame, t, w, h)
  const rampSpeed = speedAtSourceTime(e.speedRamp, e.range, t)
  const motionBlur = computeShutterBlur(e.speedRamp, rampSpeed)
  const gradeActive = isColorGradeActive(e.colorGrade)
  const showWipe = Boolean(splitCompare && gradeActive && !alphaPreview)
  const duckEnvelope = useMemo(
    () =>
      e.audioPro?.ducking?.enabled
        ? computeDuckingEnvelope(info.peaks, info.duration, e.audioPro.ducking, e.words)
        : null,
    [info.peaks, info.duration, e.audioPro?.ducking, e.words],
  )

  const latestLayout = useRef({
    w,
    h,
    x,
    y,
    dw,
    dh,
    alphaPreview,
    motionBlur,
    speedRamp: e.speedRamp,
    range: e.range,
    baseSpeed: speed,
    duckEnvelope,
    duration: info.duration,
    colorGrade: e.colorGrade,
    splitWipe: showWipe ? wipePos : -1,
    timeSec: t,
  })
  latestLayout.current = {
    w,
    h,
    x,
    y,
    dw,
    dh,
    alphaPreview,
    motionBlur,
    speedRamp: e.speedRamp,
    range: e.range,
    baseSpeed: speed,
    duckEnvelope,
    duration: info.duration,
    colorGrade: e.colorGrade,
    splitWipe: showWipe ? wipePos : -1,
    timeSec: t,
  }

  useEffect(() => {
    const v = video.current
    if (!v) return
    const targetRate = clamp(rampSpeed * speed, 0.1, 8)
    if (Math.abs(v.playbackRate - targetRate) > 0.01) {
      v.playbackRate = targetRate
    }
    const wantPreserve = e.speedRamp?.enabled ? e.speedRamp.preservePitch : true
    if ('preservesPitch' in v) {
      ;(v as HTMLVideoElement & { preservesPitch: boolean }).preservesPitch = wantPreserve
    }
    const targetVol = duckEnvelope ? gainAtTime(duckEnvelope, info.duration, t) : 1
    if (Math.abs(v.volume - targetVol) > 0.01) {
      v.volume = clamp(targetVol, 0.03, 1)
    }
  }, [speed, rampSpeed, e.speedRamp?.enabled, e.speedRamp?.preservePitch, duckEnvelope, info.duration, t, video, url])

  useEffect(() => {
    const el = glCanvas.current
    if (!el) return
    const comp = WebGL2Compositor.create(el)
    if (!comp) {
      setGlActive(false)
      return
    }
    compositorRef.current = comp
    setGlActive(true)
    const onLost = (ev: Event) => {
      ev.preventDefault()
      setGlActive(false)
    }
    const onRestored = () => {
      const rebuilt = WebGL2Compositor.create(el)
      compositorRef.current = rebuilt
      setGlActive(Boolean(rebuilt))
    }
    el.addEventListener('webglcontextlost', onLost)
    el.addEventListener('webglcontextrestored', onRestored)
    return () => {
      el.removeEventListener('webglcontextlost', onLost)
      el.removeEventListener('webglcontextrestored', onRestored)
      compositorRef.current?.dispose()
      compositorRef.current = null
      setGlActive(false)
    }
  }, [])

  useEffect(() => {
    const comp = compositorRef.current
    if (!comp || !glActive) return
    const g = e.colorGrade
    if (!g?.enabled) {
      comp.setLut3D(null, '')
      return
    }
    let canceled = false
    if (g.customLutId) {
      void loadStoredCubeLut(g.customLutId, g.customLutName || 'Custom LUT', read).then((lut) => {
        if (!canceled && compositorRef.current === comp) {
          comp.setLut3D(lut, 'custom:' + g.customLutId)
          setLutVersion((v) => v + 1)
        }
      })
    } else if (g.preset !== 'none') {
      const lut = generatePresetLut3D(g.preset, 17)
      comp.setLut3D(lut, 'preset:' + g.preset)
      setLutVersion((v) => v + 1)
    } else {
      comp.setLut3D(null, '')
      setLutVersion((v) => v + 1)
    }
    return () => {
      canceled = true
    }
  }, [glActive, e.colorGrade?.enabled, e.colorGrade?.preset, e.colorGrade?.customLutId, e.colorGrade?.customLutName])

  useEffect(() => {
    const comp = compositorRef.current
    const v = video.current as VideoWithRVFC | null
    if (!comp || !glActive || !v) return

    const drawCurrent = () => {
      const layout = latestLayout.current
      let liveBlur = layout.motionBlur
      if (layout.speedRamp?.enabled) {
        const curSpeed = speedAtSourceTime(layout.speedRamp, layout.range, v.currentTime)
        const desiredRate = clamp(curSpeed * layout.baseSpeed, 0.1, 8)
        if (Math.abs(v.playbackRate - desiredRate) > 0.02) {
          v.playbackRate = desiredRate
        }
        liveBlur = computeShutterBlur(layout.speedRamp, curSpeed)
      }
      if (layout.duckEnvelope) {
        const targetVol = gainAtTime(layout.duckEnvelope, layout.duration, v.currentTime)
        if (Math.abs(v.volume - targetVol) > 0.01) {
          v.volume = clamp(targetVol, 0.03, 1)
        }
      } else if (v.volume !== 1) {
        v.volume = 1
      }
      comp.resize(layout.w, layout.h)
      comp.renderFrame(v, {
        boxX: layout.x / layout.w,
        boxY: layout.y / layout.h,
        boxW: layout.dw / layout.w,
        boxH: layout.dh / layout.h,
        alphaCheckerboard: layout.alphaPreview,
        overlayOnly: layout.alphaPreview,
        motionBlur: liveBlur,
        colorGrade: layout.colorGrade,
        splitWipe: layout.splitWipe,
        timeSec: v.currentTime || layout.timeSec,
      })
    }

    drawCurrent()

    if (!playing) return

    let canceled = false
    let rvfcId = 0
    let rafId = 0

    if (typeof v.requestVideoFrameCallback === 'function') {
      const onFrame = () => {
        if (canceled) return
        drawCurrent()
        rvfcId = v.requestVideoFrameCallback!(onFrame)
      }
      rvfcId = v.requestVideoFrameCallback(onFrame)
      return () => {
        canceled = true
        v.cancelVideoFrameCallback?.(rvfcId)
      }
    }

    const tick = () => {
      if (canceled) return
      drawCurrent()
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => {
      canceled = true
      cancelAnimationFrame(rafId)
    }
  }, [
    glActive,
    loaded,
    playing,
    t,
    w,
    h,
    x,
    y,
    dw,
    dh,
    alphaPreview,
    motionBlur,
    e.colorGrade,
    showWipe,
    wipePos,
    lutVersion,
    resizeTick,
    video,
  ])

  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let raf = 0
    const bump = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        if (!stageRef.current) return
        setResizeTick((n) => (n + 1) & 1023)
      })
    }
    const ro = new ResizeObserver(bump)
    ro.observe(el)
    bump()
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [stageRef])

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
      const loaders: Promise<unknown>[] = [document.fonts.ready]
      if (e.kinetic?.customFontId && e.kinetic.customFontName) {
        loaders.push(loadStoredCustomFont(e.kinetic.customFontId, e.kinetic.customFontName, read, document.fonts))
      }
      if (e.customFont?.id && e.customFont.name) {
        loaders.push(loadStoredCustomFont(e.customFont.id, e.customFont.name, read, document.fonts))
      }
      Promise.all(loaders)
        .then(() => document.fonts.ready)
        .then(() => {
          if (!canceled) paint()
        })
      return () => {
        canceled = true
      }
    }
  }, [t, e])

  const ratio = w / h

  return (
    <section className="viewer" ref={stageRef}>
      <span className="stage-spec-hover" aria-hidden="true">
        {w} × {h} · {+info.fps.toFixed(2)} fps
      </span>
      <div className="stage-micro-controls" aria-label="Stage view controls">
        <button
          type="button"
          className={'stage-micro-btn' + (stageZoom === '100' ? ' on' : '')}
          onClick={onToggleZoom}
        >
          {stageZoom === 'fit' ? 'Fit' : '100%'}
        </button>
        <button
          type="button"
          className={'stage-micro-btn' + (e.frame.ratio === '16:9' ? ' on' : '')}
          onClick={() => onQuickAspect('16:9')}
        >
          16:9
        </button>
        <button
          type="button"
          className={'stage-micro-btn' + (e.frame.ratio === '9:16' ? ' on' : '')}
          onClick={() => onQuickAspect('9:16')}
        >
          9:16
        </button>
        {setSplitCompare && gradeActive && (
          <button
            type="button"
            className={'stage-micro-btn' + (splitCompare ? ' on' : '')}
            aria-pressed={splitCompare}
            onClick={() => setSplitCompare(!splitCompare)}
          >
            <Columns size={13} weight={splitCompare ? 'duotone' : 'regular'} />
            Split
          </button>
        )}
      </div>

      <div className={'stage' + (stageZoom === '100' ? ' zoom-100' : '')}>
        <div
          className={'screen' + (alphaPreview ? ' alpha-stage' : '')}
          style={
            stageZoom === '100'
              ? { aspectRatio: String(ratio), width: w + 'px', maxHeight: 'none' }
              : { aspectRatio: String(ratio), width: 'min(100cqw, ' + ratio * 100 + 'cqh)' }
          }
          onClick={toggle}
          onDoubleClick={onFullscreen}
        >
          <video
            ref={video}
            src={url || undefined}
            playsInline
            muted={e.muted}
            preload="auto"
            onLoadedData={() => ready(true)}
            onError={() => {
              if (url) toast('Playback is unsupported in this browser.')
            }}
            style={{
              left: (x / w) * 100 + '%',
              top: (y / h) * 100 + '%',
              width: (dw / w) * 100 + '%',
              height: (dh / h) * 100 + '%',
              opacity: glActive && loaded ? 0 : alphaPreview ? 0 : 1,
            }}
          />
          <canvas
            ref={glCanvas}
            className="gl-stage"
            width={w}
            height={h}
            data-webgl2={glActive ? 'active' : 'fallback'}
            aria-hidden="true"
            style={{ opacity: glActive && (loaded || alphaPreview) ? 1 : 0 }}
          />
          {!loaded && !alphaPreview && (
            <img className="poster" src={asset.id === 'sample' ? '/lunar.jpg' : info.thumbs[0]} alt="" />
          )}
          {e.layer && (
            <LayerPreview
              key={e.layer.id}
              layer={e.layer}
              t={t}
              playing={playing}
              speed={speed}
              w={w}
              h={h}
            />
          )}
          <canvas ref={canvas} width={w} height={h} aria-hidden="true" />
          {showWipe && (
            <div
              className="wipe-overlay"
              onClick={(ev) => ev.stopPropagation()}
              onDoubleClick={(ev) => ev.stopPropagation()}
            >
              <span className="wipe-tag left">Before</span>
              <span className="wipe-tag right">After</span>
              <div
                className="wipe-handle"
                role="slider"
                tabIndex={0}
                aria-label="Before and after split comparison position"
                aria-valuemin={5}
                aria-valuemax={95}
                aria-valuenow={Math.round(wipePos * 100)}
                style={{ left: wipePos * 100 + '%' }}
                onPointerDown={(ev) => {
                  ev.stopPropagation()
                  ev.preventDefault()
                  ev.currentTarget.setPointerCapture(ev.pointerId)
                }}
                onPointerMove={(ev) => {
                  if (!ev.currentTarget.hasPointerCapture(ev.pointerId)) return
                  const box = ev.currentTarget.parentElement!.getBoundingClientRect()
                  setWipePos(clamp((ev.clientX - box.left) / Math.max(1, box.width), 0.05, 0.95))
                }}
                onKeyDown={(ev) => {
                  if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
                    ev.preventDefault()
                    ev.stopPropagation()
                    setWipePos((p) => clamp(p + (ev.key === 'ArrowLeft' ? -0.04 : 0.04), 0.05, 0.95))
                  }
                }}
              >
                <span className="wipe-knob">
                  <ArrowsLeftRight size={14} weight="regular" />
                </span>
              </div>
            </div>
          )}
          {moveCaptions && e.captions && active(e.words, t) >= 0 && (
            <div
              className="caption-drag"
              title="Drag to position captions"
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
    </section>
  )
}
