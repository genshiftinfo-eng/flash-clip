import { LayerPreview } from './Layer'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ArrowsLeftRight, Columns } from '@phosphor-icons/react'
import { clamp, dimensions, place } from '../../../packages/shared/model'
import {
  active,
  evaluateDepthCaptionState,
  getMotionPresetById,
  getSharedSubjectSegmenter,
  isDepthModeActive,
  loadAllCaptionFonts,
  overlay,
  renderOccludedCaptionFrame,
} from '../../../packages/caption-engine'
import { SocialStageOverlay } from './SocialStageOverlay'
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
import { evaluateKeyframes } from '../../../packages/media-core/sceneTools'
import {
  DEFAULT_VISUAL_EFFECTS,
  MOTION_TEMPLATES_30,
  OVERLAYS_24,
  SVG_STICKERS_60,
  evaluateTransitionStyle,
  getFilterCss,
  getMaskClipPath,
} from '../../../packages/media-core/visualEffects'
import type { Controls, StagePreviewOverride } from './common'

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
  onQuickAspect: (ratio: '16:9' | '9:16' | '1:1' | 'Source') => void
  onFullscreen: () => void
  alphaPreview?: boolean
  splitCompare?: boolean
  setSplitCompare?: (b: boolean) => void
  previewOverride?: StagePreviewOverride
  onSelectSocialOverlay?: (clipId: string) => void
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
  previewOverride = null,
  onSelectSocialOverlay,
  toast,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null),
    glCanvas = useRef<HTMLCanvasElement>(null),
    fallback2dCanvas = useRef<HTMLCanvasElement>(null),
    stageBoxRef = useRef<HTMLDivElement>(null),
    compositorRef = useRef<WebGL2Compositor | null>(null)
  const [loaded, ready] = useState(false),
    [glActive, setGlActive] = useState(false),
    [glPainted, setGlPainted] = useState(false),
    [wipePos, setWipePos] = useState(0.5),
    [lutVersion, setLutVersion] = useState(0),
    [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 }),
    [hoverTransProgress, setHoverTransProgress] = useState(1),
    [segmenterReady, setSegmenterReady] = useState(false)
  const lastLutKeyRef = useRef<string>('')

  const { info } = asset
  const { w, h } = dimensions(info, e.frame),
    { x, y, dw, dh } = place(info, e.frame, t, w, h)
  const rampSpeed = speedAtSourceTime(e.speedRamp, e.range, t)
  const motionBlur = computeShutterBlur(e.speedRamp, rampSpeed)

  // Merge ephemeral zero-click hover preview without mutating committed project state
  const effectiveColorGrade = previewOverride?.colorGrade ?? e.colorGrade
  const effectiveVisuals = useMemo(() => {
    if (!previewOverride?.visuals) return e.visuals
    return {
      ...(e.visuals ?? DEFAULT_VISUAL_EFFECTS),
      ...previewOverride.visuals,
    }
  }, [e.visuals, previewOverride?.visuals])

  const gradeActive = isColorGradeActive(effectiveColorGrade)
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
    colorGrade: effectiveColorGrade,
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
    colorGrade: effectiveColorGrade,
    splitWipe: showWipe ? wipePos : -1,
    timeSec: t,
  }

  // Live animated transition preview on the main stage when hovering a Transition card
  useEffect(() => {
    const transId = previewOverride?.transitionPreviewId
    if (!transId || transId === 'none') {
      setHoverTransProgress(1)
      return
    }
    let raf = 0
    const startAt = performance.now()
    const tick = (now: number) => {
      const cycle = ((now - startAt) % 1400) / 1400
      const p = Math.min(1, cycle / 0.75)
      setHoverTransProgress(p)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [previewOverride?.transitionPreviewId])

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
    if (duckEnvelope) {
      const targetVol = gainAtTime(duckEnvelope, info.duration, t)
      if (Math.abs(v.volume - targetVol) > 0.01) {
        v.volume = clamp(targetVol, 0.03, 1)
      }
    }
  }, [speed, rampSpeed, e.speedRamp?.enabled, e.speedRamp?.preservePitch, duckEnvelope, info.duration, t, video, url])

  useEffect(() => {
    const el = glCanvas.current
    if (!el) return
    let wasPlayingOnHide = false

    const mountCompositor = () => {
      if (compositorRef.current) return
      try {
        const comp = WebGL2Compositor.create(el)
        if (!comp) {
          setGlActive(false)
          return
        }
        compositorRef.current = comp
        lastLutKeyRef.current = ''
        setGlActive(true)
        setLutVersion((v) => v + 1)
      } catch {
        setGlActive(false)
      }
    }

    const teardownCompositor = () => {
      compositorRef.current?.dispose()
      compositorRef.current = null
      lastLutKeyRef.current = ''
      setGlActive(false)
      setGlPainted(false)
    }

    mountCompositor()

    const onLost = (ev: Event) => {
      ev.preventDefault()
      setGlActive(false)
      setGlPainted(false)
    }
    const onRestored = () => {
      teardownCompositor()
      mountCompositor()
    }
    const onVisibilityChange = () => {
      const v = video.current
      if (document.hidden) {
        wasPlayingOnHide = Boolean(v && !v.paused)
        if (v && !v.paused) v.pause()
        teardownCompositor()
      } else {
        mountCompositor()
        if (wasPlayingOnHide && v && v.paused) {
          wasPlayingOnHide = false
          void v.play().catch(() => {})
        }
      }
    }

    el.addEventListener('webglcontextlost', onLost)
    el.addEventListener('webglcontextrestored', onRestored)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      el.removeEventListener('webglcontextlost', onLost)
      el.removeEventListener('webglcontextrestored', onRestored)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      teardownCompositor()
    }
  }, [video])

  useEffect(() => {
    const v = video.current
    setGlPainted(false)
    if (v && v.readyState >= 2 && v.videoWidth > 0) {
      ready(true)
    } else {
      ready(false)
    }
  }, [url, video])

  useEffect(() => {
    const comp = compositorRef.current
    if (!comp || !glActive) return
    const g = effectiveColorGrade
    const desiredKey = !g?.enabled
      ? ''
      : g.customLutId
        ? 'custom:' + g.customLutId
        : g.preset !== 'none'
          ? 'preset:' + g.preset
          : ''
    if (!g?.enabled || desiredKey === '') {
      comp.setLut3D(null, '')
      if (lastLutKeyRef.current !== '') {
        lastLutKeyRef.current = ''
        setLutVersion((v) => v + 1)
      }
      return
    }
    if (lastLutKeyRef.current === desiredKey) return
    let canceled = false
    if (g.customLutId) {
      void loadStoredCubeLut(g.customLutId, g.customLutName || 'Custom LUT', read).then((lut) => {
        if (!canceled && compositorRef.current === comp) {
          comp.setLut3D(lut, desiredKey)
          lastLutKeyRef.current = desiredKey
          setLutVersion((v) => v + 1)
        }
      })
    } else if (g.preset !== 'none') {
      const lut = generatePresetLut3D(g.preset, 17)
      comp.setLut3D(lut, desiredKey)
      lastLutKeyRef.current = desiredKey
      setLutVersion((v) => v + 1)
    }
    return () => {
      canceled = true
    }
  }, [
    glActive,
    effectiveColorGrade?.enabled,
    effectiveColorGrade?.preset,
    effectiveColorGrade?.customLutId,
    effectiveColorGrade?.customLutName,
  ])

  const drawCurrentRef = useRef<() => void>(() => {})
  drawCurrentRef.current = () => {
    const comp = compositorRef.current
    const v = video.current
    if (!v) return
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
    }

    if (comp && glActive) {
      comp.resize(layout.w, layout.h)
      const ok = comp.renderFrame(v, {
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
      if (ok) {
        if (v.readyState >= 2 || layout.alphaPreview) {
          setGlPainted((p) => (p ? p : true))
        }
        return
      }
      setGlPainted((p) => (p ? false : p))
    }

    // Clean 2D canvas fallback when WebGL2 is unavailable
    const c2d = fallback2dCanvas.current
    if (!c2d || layout.alphaPreview || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return
    if (c2d.width !== layout.w || c2d.height !== layout.h) {
      c2d.width = layout.w
      c2d.height = layout.h
    }
    const ctx = c2d.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, layout.w, layout.h)
    try {
      ctx.drawImage(v, layout.x, layout.y, layout.dw, layout.dh)
    } catch {
      /* video still decoding */
    }
  }

  // Persistent playback frame loop & video readiness listeners (never torn down on time ticks)
  useEffect(() => {
    const v = video.current as VideoWithRVFC | null
    if (!v) return

    const onMediaReady = () => {
      if (v.readyState >= 2 && v.videoWidth > 0) ready((p) => (p ? p : true))
      drawCurrentRef.current()
    }
    const onSeeked = () => {
      drawCurrentRef.current()
    }

    v.addEventListener('loadedmetadata', onMediaReady)
    v.addEventListener('loadeddata', onMediaReady)
    v.addEventListener('canplay', onMediaReady)
    v.addEventListener('seeked', onSeeked)

    let canceled = false
    let rvfcId = 0
    let rafId = 0

    if (playing) {
      if (typeof v.requestVideoFrameCallback === 'function') {
        const onFrame = () => {
          if (canceled) return
          drawCurrentRef.current()
          paintCaptionRef.current(v.currentTime)
          rvfcId = v.requestVideoFrameCallback!(onFrame)
        }
        rvfcId = v.requestVideoFrameCallback(onFrame)
      } else {
        const tick = () => {
          if (canceled) return
          drawCurrentRef.current()
          paintCaptionRef.current(v.currentTime)
          rafId = requestAnimationFrame(tick)
        }
        rafId = requestAnimationFrame(tick)
      }
    }

    return () => {
      canceled = true
      v.removeEventListener('loadedmetadata', onMediaReady)
      v.removeEventListener('loadeddata', onMediaReady)
      v.removeEventListener('canplay', onMediaReady)
      v.removeEventListener('seeked', onSeeked)
      if (rvfcId) v.cancelVideoFrameCallback?.(rvfcId)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [playing, url, video])

  // Redraw static/scrubbed frame whenever visual properties or paused seek position change
  useEffect(() => {
    if (playing) return
    drawCurrentRef.current()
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
    effectiveColorGrade,
    effectiveVisuals,
    e.transform,
    showWipe,
    wipePos,
    lutVersion,
    stageBox.w,
    stageBox.h,
    url,
  ])

  // Dynamic ResizeObserver measuring the exact padded inner stage bounds
  useEffect(() => {
    const el = stageBoxRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let raf = 0
    const measure = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const target = stageBoxRef.current
        if (!target) return
        const cs = getComputedStyle(target)
        const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
        const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
        const innerW = Math.max(0, Math.floor(target.clientWidth - padX))
        const innerH = Math.max(0, Math.floor(target.clientHeight - padY))
        setStageBox((prev) =>
          Math.abs(prev.w - innerW) <= 1 && Math.abs(prev.h - innerH) <= 1
            ? prev
            : { w: innerW, h: innerH },
        )
      })
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  const depthModeNeeded = useMemo(() => {
    if (isDepthModeActive(e)) return true
    if (previewOverride?.motionPresetId) {
      return isDepthModeActive({
        ...e,
        captions: true,
        motionPresetId: previewOverride.motionPresetId,
        motionPresetOverrides: previewOverride.motionPresetOverrides,
      })
    }
    return false
  }, [e, previewOverride?.motionPresetId, previewOverride?.motionPresetOverrides])

  // Lazily initialize MediaPipe ImageSegmenter (GPU delegate) only when a depth preset or behind-subject word is active
  useEffect(() => {
    if (!depthModeNeeded) return
    const seg = getSharedSubjectSegmenter()
    if (seg.isReady) {
      setSegmenterReady(true)
      return
    }
    let canceled = false
    void seg.ensureReady('/runtime/mediapipe').then((ok) => {
      if (!canceled && ok) setSegmenterReady(true)
    })
    return () => {
      canceled = true
    }
  }, [depthModeNeeded])

  const paintCaptionRef = useRef<(overrideT?: number) => void>(() => {})
  paintCaptionRef.current = (overrideT?: number) => {
    const c = canvas.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    const sampleTime = typeof overrideT === 'number' && Number.isFinite(overrideT) ? overrideT : t

    const buildCaptionEdit = () => {
      if (!previewOverride?.motionPresetId) return { edit: e, sampleT: sampleTime }
      const hasActive = e.words.length > 0 && active(e.words, sampleTime) >= 0
      if (hasActive) {
        return {
          edit: {
            ...e,
            captions: true,
            motionPresetId: previewOverride.motionPresetId,
            motionPresetOverrides: previewOverride.motionPresetOverrides,
            kinetic: undefined,
          },
          sampleT: sampleTime,
        }
      }
      const baseT = Math.max(0, sampleTime - 0.64)
      const previewWords = [
        { text: 'Build', start: baseT, end: baseT + 0.32 },
        { text: 'the', start: baseT + 0.32, end: baseT + 0.48 },
        { text: 'FUTURE', start: baseT + 0.48, end: baseT + 1.18 },
        { text: 'for', start: baseT + 1.18, end: baseT + 1.34 },
        { text: '$10M', start: baseT + 1.34, end: baseT + 1.92 },
      ]
      return {
        edit: {
          ...e,
          captions: true,
          words: previewWords,
          range: { start: baseT, end: baseT + 2.0 },
          motionPresetId: previewOverride.motionPresetId,
          motionPresetOverrides: previewOverride.motionPresetOverrides,
          kinetic: undefined,
        },
        sampleT: baseT + 0.64,
      }
    }

    ctx.clearRect(0, 0, c.width, c.height)
    const { edit, sampleT } = buildCaptionEdit()
    const basePreset =
      edit.captions && !edit.kinetic && edit.motionPresetId
        ? getMotionPresetById(edit.motionPresetId)
        : null
    const activeLayout = edit.motionPresetOverrides?.layoutEngine ?? basePreset?.layoutEngine
    const domIgGooeyActive =
      activeLayout === 'ig-story-gooey' &&
      Boolean(edit.captionBg?.enabled) &&
      edit.captionBg?.mode === 'line' &&
      edit.captionBg?.style === 'solid' &&
      (edit.captionBg?.borderWidth ?? 0) === 0 &&
      e.words.length > 0 &&
      !evaluateDepthCaptionState(edit, sampleT).renderBehindSubject
    if (domIgGooeyActive) {
      return
    }
    const depthEval = evaluateDepthCaptionState(edit, sampleT)
    if (depthEval.renderBehindSubject && !alphaPreview) {
      const v = video.current
      const useGlSource = Boolean(glActive && glPainted && glCanvas.current)
      const source = useGlSource
        ? glCanvas.current
        : v && v.readyState >= 2 && v.videoWidth > 0
          ? v
          : null
      if (source) {
        renderOccludedCaptionFrame({
          ctx,
          videoSource: source,
          placement: useGlSource ? { x: 0, y: 0, dw: w, dh: h } : { x, y, dw, dh },
          edit,
          timeSec: sampleT,
          segmenter: getSharedSubjectSegmenter(),
          cacheNamespace: `${asset.id}:${useGlSource ? 'gl' : 'raw'}`,
          skipBackgroundPass: true,
          paintForegroundCaption: overlay,
        })
        return
      }
    }
    overlay(ctx, edit, sampleT)
  }

  useEffect(() => {
    paintCaptionRef.current()
    if (e.words.length || e.title || previewOverride?.motionPresetId) {
      let canceled = false
      const loaders: Promise<unknown>[] = [loadAllCaptionFonts(document.fonts, '/runtime/'), document.fonts.ready]
      if (e.kinetic?.customFontId && e.kinetic.customFontName) {
        loaders.push(loadStoredCustomFont(e.kinetic.customFontId, e.kinetic.customFontName, read, document.fonts))
      }
      if (e.customFont?.id && e.customFont.name) {
        loaders.push(loadStoredCustomFont(e.customFont.id, e.customFont.name, read, document.fonts))
      }
      Promise.all(loaders)
        .then(() => document.fonts.ready)
        .then(() => {
          if (!canceled) paintCaptionRef.current()
        })
      return () => {
        canceled = true
      }
    }
  }, [
    t,
    e,
    previewOverride?.motionPresetId,
    previewOverride?.motionPresetOverrides,
    segmenterReady,
    alphaPreview,
    glActive,
    glPainted,
    w,
    h,
    x,
    y,
    dw,
    dh,
    asset.id,
    video,
  ])

  const ratio = w / Math.max(1, h)
  const fittedSize = useMemo(() => {
    if (stageZoom === '100') {
      return { width: w, height: h }
    }
    if (stageBox.w > 16 && stageBox.h > 16) {
      const fitW = Math.floor(Math.min(stageBox.w, stageBox.h * ratio))
      const fitH = Math.floor(fitW / ratio)
      return { width: Math.max(64, fitW), height: Math.max(64, fitH) }
    }
    return null
  }, [stageZoom, stageBox.w, stageBox.h, ratio, w, h])

  return (
    <section className="viewer" ref={stageRef}>
      <div className="stage-hud-bar" aria-label="Stage view controls">
        <div className="stage-hud-group">
          <button
            type="button"
            className={'stage-hud-btn stage-hud-solo' + (stageZoom === '100' ? ' on' : '')}
            onClick={onToggleZoom}
            title="Toggle Fit / 100% zoom"
          >
            {stageZoom === 'fit' ? 'Fit' : '100%'}
          </button>

          <div className="stage-hud-seg" role="group" aria-label="Aspect ratio">
            {(['Source', '16:9', '9:16', '1:1'] as const).map((aspect) => {
              const activeAspect =
                aspect === 'Source'
                  ? e.frame.ratio === 'Source' || e.frame.ratio === 'Original'
                  : e.frame.ratio === aspect
              return (
                <button
                  key={aspect}
                  type="button"
                  className={'stage-hud-btn' + (activeAspect ? ' on' : '')}
                  aria-pressed={activeAspect}
                  onClick={() => onQuickAspect(aspect)}
                >
                  {aspect}
                </button>
              )
            })}
          </div>

          <div className="stage-hud-seg" role="group" aria-label="Platform safe zone guides">
            {(
              [
                { id: 'none', label: 'Safe Off' },
                { id: 'tiktok', label: 'TikTok' },
                { id: 'reels', label: 'Reels' },
                { id: 'shorts', label: 'Shorts' },
              ] as const
            ).map((sz) => {
              const activeSz = (e.safeZone ?? 'none') === sz.id
              return (
                <button
                  key={sz.id}
                  type="button"
                  className={'stage-hud-btn' + (activeSz ? ' on' : '')}
                  aria-pressed={activeSz}
                  onClick={() => set({ safeZone: sz.id })}
                  title={`Toggle ${sz.label} safe zone guide`}
                >
                  {sz.label}
                </button>
              )
            })}
          </div>

          {setSplitCompare && gradeActive && (
            <button
              type="button"
              className={'stage-hud-btn stage-hud-solo' + (splitCompare ? ' on' : '')}
              aria-pressed={splitCompare}
              onClick={() => setSplitCompare(!splitCompare)}
            >
              <Columns size={13} weight={splitCompare ? 'duotone' : 'regular'} />
              Split
            </button>
          )}
        </div>

        <div className="stage-hud-spec tabular">
          {previewOverride?.label && (
            <>
              <span className="stage-preview-readout">Preview · {previewOverride.label}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>
            {w} × {h}
          </span>
          <span aria-hidden="true">·</span>
          <span>{+info.fps.toFixed(2)} fps</span>
        </div>
      </div>

      <div ref={stageBoxRef} className={'stage' + (stageZoom === '100' ? ' zoom-100' : '')}>
        {(() => {
          const kf = evaluateKeyframes(e.keyframes, t)
          const tr = e.transform
          const vis = effectiveVisuals
          const hoverTransId = previewOverride?.transitionPreviewId
          const trans =
            hoverTransId && hoverTransId !== 'none'
              ? evaluateTransitionStyle(
                  {
                    ...(vis ?? DEFAULT_VISUAL_EFFECTS),
                    transitionIn: hoverTransId,
                    transitionDuration: 1,
                  },
                  hoverTransProgress,
                  0,
                  5,
                )
              : evaluateTransitionStyle(vis, t, e.range.start, e.range.end)
          const filterParts = [
            getFilterCss(vis?.filterId ?? 'none', vis?.filterStrength ?? 0.75, vis?.skinSmooth ?? 0),
            trans.filter,
          ]
            .filter(Boolean)
            .join(' ')
          const stabScale = vis?.stabilization ? 1 + vis.stabilization * 0.14 : 1
          const totalScale = kf.scale * stabScale
          const totalRot = (tr?.rotation ?? 0) + kf.rotation
          const sx = (tr?.flipH ? -1 : 1) * totalScale
          const sy = (tr?.flipV ? -1 : 1) * totalScale
          const combinedTransform = [
            kf.x || kf.y ? `translate(${(kf.x * 100).toFixed(1)}%, ${(kf.y * 100).toFixed(1)}%)` : '',
            totalRot ? `rotate(${totalRot.toFixed(1)}deg)` : '',
            sx !== 1 || sy !== 1 ? `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})` : '',
            trans.transform,
          ]
            .filter(Boolean)
            .join(' ')
          const cropClip =
            tr && (tr.cropTop || tr.cropRight || tr.cropBottom || tr.cropLeft)
              ? `inset(${tr.cropTop}% ${tr.cropRight}% ${tr.cropBottom}% ${tr.cropLeft}%)`
              : undefined
          const maskClip = trans.clipPath || (vis ? getMaskClipPath(vis.mask) : undefined) || cropClip
          const overlaySpec = vis?.overlayId && vis.overlayId !== 'none' ? OVERLAYS_24.find((o) => o.id === vis.overlayId) : null
          const activeTemplate =
            vis?.motionTemplateId && vis.motionTemplateId !== 'none'
              ? MOTION_TEMPLATES_30.find((m) => m.id === vis.motionTemplateId)
              : null
          const activeStickers = (vis?.stickers ?? []).filter((s) => t >= s.start && t <= s.end)

          const screenStyle = fittedSize
            ? {
                width: `${fittedSize.width}px`,
                height: `${fittedSize.height}px`,
              }
            : {
                aspectRatio: String(ratio),
                width: 'min(100cqw, ' + ratio * 100 + 'cqh)',
              }

          return (
            <div
              className={'screen' + (alphaPreview || vis?.bgRemoval || vis?.chromaKey.enabled ? ' alpha-stage' : '')}
              style={screenStyle}
              onClick={toggle}
              onDoubleClick={onFullscreen}
            >
              <div
                className="stage-media-fx"
                style={{
                  position: 'absolute',
                  inset: 0,
                  transform: combinedTransform || undefined,
                  opacity: Math.max(0, Math.min(1, kf.opacity * trans.opacity)),
                  filter: filterParts || undefined,
                  clipPath: maskClip,
                  mixBlendMode: vis?.blendMode && vis.blendMode !== 'normal' ? (vis.blendMode as never) : undefined,
                }}
              >
                <video
                  ref={video}
                  src={url || undefined}
                  crossOrigin="anonymous"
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
                    opacity: (glActive && glPainted) || alphaPreview ? 0 : 1,
                  }}
                />
                <canvas
                  ref={glCanvas}
                  className="gl-stage"
                  width={w}
                  height={h}
                  data-webgl2={glActive ? 'active' : 'fallback'}
                  aria-hidden="true"
                  style={{ opacity: glActive && (glPainted || alphaPreview) ? 1 : 0 }}
                />
                {!glActive && (
                  <canvas
                    ref={fallback2dCanvas}
                    className="gl-stage fallback-2d-stage"
                    width={w}
                    height={h}
                    aria-hidden="true"
                    style={{ opacity: loaded && !alphaPreview ? 1 : 0 }}
                  />
                )}
                {!loaded && !alphaPreview && (
                  <img className="poster" src={asset.id === 'sample' ? '/lunar.jpg' : info.thumbs[0]} alt="" />
                )}
              </div>
              {overlaySpec && (
                <div
                  className="stage-overlay-layer"
                  style={{
                    backgroundImage: overlaySpec.gradient,
                    opacity: vis?.overlayOpacity ?? 0.45,
                  }}
                  aria-hidden="true"
                />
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
              <canvas
                ref={canvas}
                width={w}
                height={h}
                aria-hidden="true"
                style={
                  e.captionExtras?.glow
                    ? { filter: `drop-shadow(0 0 ${Math.round(e.captionExtras.glow * 14)}px rgba(141,181,253,0.9))` }
                    : undefined
                }
              />
              <SocialStageOverlay
                e={e}
                t={t}
                w={w}
                h={h}
                safeZone={e.safeZone ?? 'none'}
                previewPresetId={previewOverride?.motionPresetId}
                previewPresetOverrides={previewOverride?.motionPresetOverrides}
                onCommitClips={(clips) => set({ socialOverlays: clips })}
                onSelectClip={(clipId) => onSelectSocialOverlay?.(clipId)}
              />
              {activeStickers.map((stk) => {
                const def = SVG_STICKERS_60.find((s) => s.id === stk.stickerId)
                if (!def) return null
                const px = stk.pinnedToTrack && vis?.motionTrack.enabled ? vis.motionTrack.x : stk.x
                const py = stk.pinnedToTrack && vis?.motionTrack.enabled ? vis.motionTrack.y : stk.y
                return (
                  <div
                    key={stk.id}
                    className="stage-sticker"
                    style={{
                      left: px * 100 + '%',
                      top: py * 100 + '%',
                      transform: `translate(-50%, -50%) scale(${stk.scale}) rotate(${stk.rotation}deg)`,
                    }}
                    dangerouslySetInnerHTML={{ __html: def.svg }}
                  />
                )
              })}
              {vis?.motionTrack.enabled && (
                <div
                  className="stage-track-pin"
                  style={{ left: vis.motionTrack.x * 100 + '%', top: vis.motionTrack.y * 100 + '%' }}
                >
                  <span className="stage-track-dot" />
                  <span>{vis.motionTrack.label || 'Tracked'}</span>
                </div>
              )}
              {activeTemplate && (
                <div className="stage-motion-tpl" data-cat={activeTemplate.category}>
                  <strong>{e.title || activeTemplate.name}</strong>
                  <small>{activeTemplate.subtitle}</small>
                </div>
              )}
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
          )
        })()}
      </div>
    </section>
  )
}
