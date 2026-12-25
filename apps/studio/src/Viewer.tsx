import { LayerPreview } from './Layer'
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject, type WheelEvent as ReactWheelEvent } from 'react'
import { ArrowCounterClockwise, ArrowsLeftRight, Columns, Crosshair } from '@phosphor-icons/react'
import { clamp, computeCoverBox, dimensions, place, type FramingMode } from '../../../packages/shared/model'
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
import { detectSmartFrameFocus, focusToPanCoords } from '../../../packages/media-core/smartReframe'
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
    [segmenterReady, setSegmenterReady] = useState(false),
    [frameDragState, setFrameDragState] = useState<{ active: boolean; snapX: boolean; snapY: boolean }>({
      active: false,
      snapX: false,
      snapY: false,
    })
  const lastLutKeyRef = useRef<string>('')
  const frameDragRef = useRef<{
    pointerId: number
    startClientX: number
    startClientY: number
    startPanX: number
    startPanY: number
    excessX: number
    excessY: number
    boxW: number
    boxH: number
    moved: boolean
    modeWasAuto: boolean
  } | null>(null)
  const suppressNextClickRef = useRef(false)

  const { info } = asset
  const { w, h } = dimensions(info, e.frame),
    { x, y, dw, dh } = place(info, e.frame, t, w, h)
  const coverBox = computeCoverBox(info, w, h, 1)
  const blurBackdrop = e.frame.mode === 'Blur' && (Math.abs(dw - w) > 2 || Math.abs(dh - h) > 2)
  const canPanFrame = !alphaPreview && (dw > w + 1 || dh > h + 1)
  const frameAdjusted =
    Math.abs(e.frame.x - 0.5) > 0.008 || Math.abs(e.frame.y - 0.5) > 0.008 || e.frame.zoom > 1.01
  const showFramingControls = e.frame.ratio !== 'Source' || e.frame.mode !== 'Auto' || frameAdjusted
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
    blurBackdrop,
    coverBox,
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
    blurBackdrop,
    coverBox,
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
        blurBackdrop: layout.blurBackdrop,
        coverBoxX: layout.coverBox.x / layout.w,
        coverBoxY: layout.coverBox.y / layout.h,
        coverBoxW: layout.coverBox.dw / layout.w,
        coverBoxH: layout.coverBox.dh / layout.h,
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
      if (layout.blurBackdrop) {
        ctx.save()
        if ('filter' in ctx) ctx.filter = 'blur(24px) brightness(0.58)'
        ctx.drawImage(v, layout.coverBox.x, layout.coverBox.y, layout.coverBox.dw, layout.coverBox.dh)
        ctx.restore()
      }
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
    blurBackdrop,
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
    if (!c || c.width <= 0 || c.height <= 0) return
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

    try {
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
          const layout = latestLayout.current
          const geomKey = useGlSource
            ? `${asset.id}:gl:${layout.w}x${layout.h}:${Math.round(layout.x)},${Math.round(layout.y)},${Math.round(layout.dw)}x${Math.round(layout.dh)}`
            : `${asset.id}:raw:${layout.w}x${layout.h}`
          renderOccludedCaptionFrame({
            ctx,
            videoSource: source,
            placement: useGlSource
              ? { x: 0, y: 0, dw: layout.w, dh: layout.h }
              : { x: layout.x, y: layout.y, dw: layout.dw, dh: layout.dh },
            edit,
            timeSec: sampleT,
            segmenter: getSharedSubjectSegmenter(),
            cacheNamespace: geomKey,
            skipBackgroundPass: true,
            paintForegroundCaption: overlay,
          })
          return
        }
      }
      overlay(ctx, edit, sampleT)
    } catch {
      /* isolate transient caption/canvas errors so stage playback never crashes */
    }
  }

  // Dedicated one-shot font preloader (NEVER runs on playback time ticks `t`)
  const needsCaptionFonts = Boolean(e.words.length || e.title || previewOverride?.motionPresetId)
  useEffect(() => {
    if (!needsCaptionFonts) return
    let canceled = false
    const loaders: Promise<unknown>[] = [loadAllCaptionFonts(document.fonts, '/runtime/'), document.fonts.ready]
    if (e.kinetic?.customFontId && e.kinetic.customFontName) {
      loaders.push(loadStoredCustomFont(e.kinetic.customFontId, e.kinetic.customFontName, read, document.fonts))
    }
    if (e.customFont?.id && e.customFont.name) {
      loaders.push(loadStoredCustomFont(e.customFont.id, e.customFont.name, read, document.fonts))
    }
    void Promise.all(loaders)
      .then(() => document.fonts.ready)
      .then(() => {
        if (!canceled) paintCaptionRef.current()
      })
    return () => {
      canceled = true
    }
  }, [
    needsCaptionFonts,
    e.kinetic?.customFontId,
    e.kinetic?.customFontName,
    e.customFont?.id,
    e.customFont?.name,
  ])

  // Paint captions immediately when paused/scrubbing or when caption styling/frame geometry changes.
  // During active playback, the rVFC/rAF loop above drives synchronized 60fps painting without React thrash.
  useEffect(() => {
    if (playing) return
    paintCaptionRef.current()
  }, [
    playing,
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
  ])

  const handleSmartReframe = useCallback(() => {
    const v = video.current
    const focus = detectSmartFrameFocus(v, {
      segmenter: getSharedSubjectSegmenter(),
      namespace: `${asset.id}:smart`,
      timeSec: v?.currentTime ?? t,
    })
    const pan = focusToPanCoords(focus.focusX, focus.focusY, info.width, info.height, w, h, e.frame.zoom)
    const nextMode: FramingMode =
      e.frame.mode === 'Fit' || e.frame.mode === 'Blur' ? 'Fill' : 'Fill'
    set({
      frame: {
        ...e.frame,
        mode: nextMode,
        x: pan.x,
        y: pan.y,
      },
    })
    toast(focus.method === 'person' ? 'Framed on person' : 'Smart-centered on subject')
  }, [asset.id, e.frame, h, info.height, info.width, set, t, toast, video, w])

  const handleScreenPointerDown = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (!canPanFrame || ev.button !== 0) return
    // Ignore drags starting on interactive overlays (wipe handle, caption drag, social transform handles)
    const target = ev.target as HTMLElement | null
    if (target?.closest('.wipe-overlay, .caption-drag, .social-transform-box, button')) return

    const box = ev.currentTarget.getBoundingClientRect()
    const excessX = Math.max(0, dw - w)
    const excessY = Math.max(0, dh - h)
    if (excessX < 1 && excessY < 1) return

    const currentPanX = excessX > 0.5 ? clamp(-x / excessX, 0, 1) : e.frame.x
    const currentPanY = excessY > 0.5 ? clamp(-y / excessY, 0, 1) : e.frame.y

    frameDragRef.current = {
      pointerId: ev.pointerId,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      startPanX: currentPanX,
      startPanY: currentPanY,
      excessX,
      excessY,
      boxW: Math.max(1, box.width),
      boxH: Math.max(1, box.height),
      moved: false,
      modeWasAuto: e.frame.mode === 'Auto',
    }
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId)
    } catch {
      /* ignore */
    }
  }

  const handleScreenPointerMove = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const st = frameDragRef.current
    if (!st || st.pointerId !== ev.pointerId) return
    const dxPx = ev.clientX - st.startClientX
    const dyPx = ev.clientY - st.startClientY
    if (!st.moved && Math.hypot(dxPx, dyPx) < 4) return

    st.moved = true
    // Convert screen-pixel drag into canvas-pixel offset, then into normalized [0..1] pan
    const canvasDx = (dxPx / st.boxW) * w
    const canvasDy = (dyPx / st.boxH) * h

    let nx = st.excessX > 0.5 ? clamp(st.startPanX - canvasDx / st.excessX, 0, 1) : st.startPanX
    let ny = st.excessY > 0.5 ? clamp(st.startPanY - canvasDy / st.excessY, 0, 1) : st.startPanY

    const snapX = !ev.altKey && st.excessX > 0.5 && Math.abs(nx - 0.5) < 0.02
    const snapY = !ev.altKey && st.excessY > 0.5 && Math.abs(ny - 0.5) < 0.02
    if (snapX) nx = 0.5
    if (snapY) ny = 0.5

    setFrameDragState({ active: true, snapX, snapY })
    set(
      {
        frame: {
          ...e.frame,
          mode: st.modeWasAuto ? 'Fill' : e.frame.mode,
          x: Math.round(nx * 1000) / 1000,
          y: Math.round(ny * 1000) / 1000,
        },
      },
      true,
    )
  }

  const handleScreenPointerUp = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const st = frameDragRef.current
    if (!st || st.pointerId !== ev.pointerId) return
    frameDragRef.current = null
    if (ev.currentTarget.hasPointerCapture(ev.pointerId)) {
      ev.currentTarget.releasePointerCapture(ev.pointerId)
    }
    if (st.moved) {
      suppressNextClickRef.current = true
      setFrameDragState({ active: false, snapX: false, snapY: false })
      // Commit final pan to undo history cleanly
      set({ frame: { ...e.frame } }, false)
    }
  }

  const handleScreenWheel = (ev: ReactWheelEvent<HTMLDivElement>) => {
    if (!ev.altKey && !ev.ctrlKey && !ev.metaKey) return
    ev.preventDefault()
    const factor = ev.deltaY < 0 ? 1.06 : 1 / 1.06
    const nextZoom = clamp(Math.round(e.frame.zoom * factor * 100) / 100, 1, 4)
    if (nextZoom !== e.frame.zoom) {
      set({ frame: { ...e.frame, zoom: nextZoom } }, true)
    }
  }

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

          {showFramingControls && (
            <div className="stage-hud-seg" role="group" aria-label="Video framing mode">
              {(['Auto', 'Fill', 'Fit', 'Blur'] as const).map((mode) => {
                const activeMode = e.frame.mode === mode
                return (
                  <button
                    key={mode}
                    type="button"
                    className={'stage-hud-btn' + (activeMode ? ' on' : '')}
                    aria-pressed={activeMode}
                    onClick={() => set({ frame: { ...e.frame, mode } })}
                    title={
                      mode === 'Auto'
                        ? 'Auto-track subject across timeline'
                        : mode === 'Fill'
                          ? 'Fill frame (drag video on stage to adjust)'
                          : mode === 'Fit'
                            ? 'Show entire uncropped frame'
                            : 'Show full video over blurred backdrop'
                    }
                  >
                    {mode}
                  </button>
                )
              })}
              <button
                type="button"
                className="stage-hud-btn stage-hud-action"
                onClick={handleSmartReframe}
                title="Detect person/subject and center crop automatically"
              >
                <Crosshair size={12} weight="bold" />
                Smart
              </button>
              {frameAdjusted && (
                <button
                  type="button"
                  className="stage-hud-btn"
                  onClick={() => set({ frame: { ...e.frame, x: 0.5, y: 0.5, zoom: 1 } })}
                  title="Reset video pan and zoom"
                >
                  <ArrowCounterClockwise size={12} weight="bold" />
                </button>
              )}
            </div>
          )}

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
              className={
                'screen' +
                (alphaPreview || vis?.bgRemoval || vis?.chromaKey.enabled ? ' alpha-stage' : '') +
                (canPanFrame ? ' pannable' : '') +
                (frameDragState.active ? ' panning' : '')
              }
              style={screenStyle}
              onClick={() => {
                if (suppressNextClickRef.current) {
                  suppressNextClickRef.current = false
                  return
                }
                toggle()
              }}
              onDoubleClick={onFullscreen}
              onPointerDown={handleScreenPointerDown}
              onPointerMove={handleScreenPointerMove}
              onPointerUp={handleScreenPointerUp}
              onPointerCancel={handleScreenPointerUp}
              onWheel={handleScreenWheel}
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
              {frameDragState.active && (
                <div className="frame-guide-overlay" aria-hidden="true">
                  <div className="frame-thirds-v left" />
                  <div className="frame-thirds-v right" />
                  <div className="frame-thirds-h top" />
                  <div className="frame-thirds-h bottom" />
                  {frameDragState.snapX && <div className="frame-snap-line v" />}
                  {frameDragState.snapY && <div className="frame-snap-line h" />}
                  <span className="frame-pan-badge tabular">
                    {Math.round(e.frame.x * 100)}% · {Math.round(e.frame.y * 100)}% · {e.frame.zoom.toFixed(2)}×
                  </span>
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
                    ev.stopPropagation()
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
