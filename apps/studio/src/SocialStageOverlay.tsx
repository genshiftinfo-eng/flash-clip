'use client'
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowClockwise } from '@phosphor-icons/react'
import { clamp, type Edit } from '../../../packages/shared/model'
import {
  computeIgStoryGooeyModel,
  getCachedEnrichedTranscript,
  getMotionPresetById,
  type IgStoryGooeyModel,
} from '../../../packages/caption-engine'
import {
  computeOverlayDisplaySize,
  getSafeZoneBounds,
  getSocialTemplateById,
  renderSocialOverlaysFrame,
  serializeSocialClip,
  socialOverlayStore,
  type AspectSafeZone,
  type SocialOverlayClip,
} from '../../../packages/social-overlays'

type Props = {
  e: Edit
  t: number
  w: number
  h: number
  safeZone: AspectSafeZone
  previewPresetId?: string
  previewPresetOverrides?: Edit['motionPresetOverrides']
  onCommitClips: (clips: ReturnType<typeof serializeSocialClip>[]) => void
  onSelectClip: (clipId: string) => void
}

type DragMode = 'move' | 'scale-nw' | 'scale-ne' | 'scale-sw' | 'scale-se' | 'rotate'

let sharedMeasureCtx: CanvasRenderingContext2D | null = null
function getSharedMeasureCtx(): CanvasRenderingContext2D | null {
  if (sharedMeasureCtx) return sharedMeasureCtx
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 2
  c.height = 2
  sharedMeasureCtx = c.getContext('2d')
  return sharedMeasureCtx
}

function getActiveIgGooeyModel(
  e: Edit,
  t: number,
  w: number,
  h: number,
  previewPresetId?: string,
  previewPresetOverrides?: Edit['motionPresetOverrides'],
): IgStoryGooeyModel | null {
  if (w <= 0 || h <= 0) return null
  const effectiveEdit: Edit = previewPresetId
    ? {
        ...e,
        captions: true,
        motionPresetId: previewPresetId,
        motionPresetOverrides: previewPresetOverrides,
        kinetic: undefined,
      }
    : e

  if (!effectiveEdit.captions || effectiveEdit.kinetic || !effectiveEdit.motionPresetId) return null
  if (
    !effectiveEdit.captionBg?.enabled ||
    effectiveEdit.captionBg.mode !== 'line' ||
    effectiveEdit.captionBg.style !== 'solid' ||
    (effectiveEdit.captionBg.borderWidth ?? 0) > 0
  ) {
    return null
  }
  const basePreset = getMotionPresetById(effectiveEdit.motionPresetId)
  if (!basePreset) return null
  const layoutEngine = effectiveEdit.motionPresetOverrides?.layoutEngine ?? basePreset.layoutEngine
  if (layoutEngine !== 'ig-story-gooey') return null
  const preset = {
    ...basePreset,
    layoutEngine: 'ig-story-gooey' as const,
    palette: effectiveEdit.motionPresetOverrides?.accentColor
      ? { ...basePreset.palette, heroAccent: effectiveEdit.motionPresetOverrides.accentColor }
      : basePreset.palette,
  }
  if (!effectiveEdit.words.length) return null

  const enriched = getCachedEnrichedTranscript(effectiveEdit.words, 5, effectiveEdit.range)
  const phrase = enriched.phrases.find((p) => t >= p.start && t <= p.end + 0.08)
  if (!phrase || !phrase.words.length) return null

  const ctx = getSharedMeasureCtx()
  if (!ctx) return null
  return computeIgStoryGooeyModel(ctx, effectiveEdit, t, preset, phrase, { w, h })
}

export function SocialStageOverlay({
  e,
  t,
  w,
  h,
  safeZone,
  previewPresetId,
  previewPresetOverrides,
  onCommitClips,
  onSelectClip,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [uiTick, setUiTick] = useState(0)
  const [snapGuide, setSnapGuide] = useState<{ x: boolean; y: boolean }>({ x: false, y: false })
  const tRef = useRef(t)
  tRef.current = t

  const dragRef = useRef<{
    mode: DragMode
    clipId: string
    startClientX: number
    startClientY: number
    startX: number
    startY: number
    startScale: number
    startRotation: number
    centerClientX: number
    centerClientY: number
    startDist: number
    startAngle: number
  } | null>(null)

  const paintOverlays = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    renderSocialOverlaysFrame(ctx, socialOverlayStore.getClips(), tRef.current)
  }, [])

  // Subscribe to 60fps frame updates without triggering Studio/Timeline re-renders
  useEffect(() => {
    paintOverlays()
    const unsubFrame = socialOverlayStore.subscribeFrame(paintOverlays)
    const unsubUI = socialOverlayStore.subscribeUI(() => {
      paintOverlays()
      setUiTick((n) => n + 1)
    })
    return () => {
      unsubFrame()
      unsubUI()
    }
  }, [paintOverlays])

  useEffect(() => {
    paintOverlays()
  }, [t, w, h, paintOverlays])

  const selectedClip: SocialOverlayClip | null = useMemo(() => {
    void uiTick
    const sel = socialOverlayStore.getSelectedClip()
    if (!sel) return null
    if (t < sel.startTime || t > sel.startTime + sel.duration) return null
    return sel
  }, [t, uiTick])

  const selectedBox = useMemo(() => {
    if (!selectedClip) return null
    const tpl = getSocialTemplateById(selectedClip.templateId)
    if (!tpl) return null
    const { drawW, drawH } = computeOverlayDisplaySize(tpl, w, h, selectedClip.scale)
    return {
      leftPct: selectedClip.x * 100,
      topPct: selectedClip.y * 100,
      widthPct: (drawW / Math.max(1, w)) * 100,
      heightPct: (drawH / Math.max(1, h)) * 100,
      rotation: selectedClip.rotation,
    }
  }, [selectedClip, w, h])

  const onCommitClipsRef = useRef(onCommitClips)
  onCommitClipsRef.current = onCommitClips

  // Keyboard nudging & deletion for selected social overlay
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLElement && ev.target.matches('input,textarea,select,[contenteditable]')) {
        return
      }
      const sel = socialOverlayStore.getSelectedClip()
      if (!sel) return
      if (tRef.current < sel.startTime || tRef.current > sel.startTime + sel.duration) return

      const step = ev.shiftKey ? 0.03 : 0.01
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown' || ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        if (!ev.altKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
          // Let Studio frame-step unless Alt or Up/Down is used, OR when inspector is actively open
          if (!socialOverlayStore.getInspectorSession()) return
        }
        ev.preventDefault()
        ev.stopPropagation()
        const dx = ev.key === 'ArrowLeft' ? -step : ev.key === 'ArrowRight' ? step : 0
        const dy = ev.key === 'ArrowUp' ? -step : ev.key === 'ArrowDown' ? step : 0
        socialOverlayStore.updateTransformLive(sel.id, {
          x: clamp(sel.x + dx, 0.05, 0.95),
          y: clamp(sel.y + dy, 0.05, 0.95),
        })
        onCommitClipsRef.current(socialOverlayStore.getClips().map(serializeSocialClip))
        setUiTick((n) => n + 1)
      } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
        if (!socialOverlayStore.getInspectorSession()) return
        ev.preventDefault()
        ev.stopPropagation()
        socialOverlayStore.deleteClip(sel.id)
        onCommitClipsRef.current(socialOverlayStore.getClips().map(serializeSocialClip))
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  const beginTransformDrag = (ev: ReactPointerEvent, mode: DragMode, clip: SocialOverlayClip) => {
    ev.stopPropagation()
    ev.preventDefault()
    const box = containerRef.current?.getBoundingClientRect()
    if (!box) return
    const centerClientX = box.left + clip.x * box.width
    const centerClientY = box.top + clip.y * box.height
    const startDist = Math.max(12, Math.hypot(ev.clientX - centerClientX, ev.clientY - centerClientY))
    const startAngle = Math.atan2(ev.clientY - centerClientY, ev.clientX - centerClientX)

    dragRef.current = {
      mode,
      clipId: clip.id,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      startX: clip.x,
      startY: clip.y,
      startScale: clip.scale,
      startRotation: clip.rotation,
      centerClientX,
      centerClientY,
      startDist,
      startAngle,
    }

    const onMove = (moveEv: PointerEvent) => {
      const st = dragRef.current
      const curBox = containerRef.current?.getBoundingClientRect()
      if (!st || !curBox) return

      if (st.mode === 'move') {
        const dx = (moveEv.clientX - st.startClientX) / Math.max(1, curBox.width)
        const dy = (moveEv.clientY - st.startClientY) / Math.max(1, curBox.height)
        let nx = clamp(st.startX + dx, 0.05, 0.95)
        let ny = clamp(st.startY + dy, 0.05, 0.95)
        const snapX = !moveEv.altKey && Math.abs(nx - 0.5) < 0.018
        const snapY = !moveEv.altKey && Math.abs(ny - 0.5) < 0.018
        if (snapX) nx = 0.5
        if (snapY) ny = 0.5
        setSnapGuide({ x: snapX, y: snapY })
        socialOverlayStore.updateTransformLive(st.clipId, { x: nx, y: ny })
        setUiTick((n) => n + 1)
      } else if (st.mode === 'rotate') {
        const curAngle = Math.atan2(moveEv.clientY - st.centerClientY, moveEv.clientX - st.centerClientX)
        let deg = st.startRotation + ((curAngle - st.startAngle) * 180) / Math.PI
        if (!moveEv.altKey && Math.abs(deg) < 3) deg = 0
        deg = clamp(deg, -60, 60)
        socialOverlayStore.updateTransformLive(st.clipId, { rotation: Math.round(deg * 2) / 2 })
        setUiTick((n) => n + 1)
      } else {
        const curDist = Math.max(12, Math.hypot(moveEv.clientX - st.centerClientX, moveEv.clientY - st.centerClientY))
        const nextScale = clamp(st.startScale * (curDist / st.startDist), 0.45, 2.2)
        socialOverlayStore.updateTransformLive(st.clipId, { scale: Math.round(nextScale * 100) / 100 })
        setUiTick((n) => n + 1)
      }
    }

    const onUp = () => {
      dragRef.current = null
      setSnapGuide({ x: false, y: false })
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      onCommitClips(socialOverlayStore.getClips().map(serializeSocialClip))
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  // Hit-test active social overlays so clicking directly on any overlay selects it cleanly
  const handleStageClick = (ev: ReactPointerEvent<HTMLDivElement>) => {
    const clips = socialOverlayStore.getClips()
    if (!clips.length) return
    const box = containerRef.current?.getBoundingClientRect()
    if (!box) return
    const relX = (ev.clientX - box.left) / Math.max(1, box.width)
    const relY = (ev.clientY - box.top) / Math.max(1, box.height)

    // Reverse order so top-most overlay wins
    for (let i = clips.length - 1; i >= 0; i--) {
      const cl = clips[i]
      if (t < cl.startTime || t > cl.startTime + cl.duration) continue
      const tpl = getSocialTemplateById(cl.templateId)
      if (!tpl) continue
      const { drawW, drawH } = computeOverlayDisplaySize(tpl, w, h, cl.scale)
      const halfW = (drawW / Math.max(1, w)) * 0.5
      const halfH = (drawH / Math.max(1, h)) * 0.5
      if (
        Math.abs(relX - cl.x) <= halfW + 0.015 &&
        Math.abs(relY - cl.y) <= halfH + 0.015
      ) {
        ev.stopPropagation()
        onSelectClip(cl.id)
        beginTransformDrag(ev, 'move', cl)
        return
      }
    }
  }

  const gooeyModel = useMemo(
    () => getActiveIgGooeyModel(e, t, w, h, previewPresetId, previewPresetOverrides),
    [e, t, w, h, previewPresetId, previewPresetOverrides],
  )

  const safeBounds = safeZone !== 'none' ? getSafeZoneBounds(safeZone) : null

  return (
    <div
      ref={containerRef}
      className="social-stage-layer"
      onPointerDown={handleStageClick}
    >
      {/* Inline SVG Gooey Filter DOM Preview for Engine 3 (ig-story-gooey) */}
      {gooeyModel && (
        <div className="ig-gooey-dom-stage" aria-hidden="true">
          <svg className="ig-gooey-svg-defs" width="0" height="0" aria-hidden="true">
            <defs>
              <filter id="qlipix-ig-gooey">
                <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur" />
                <feColorMatrix
                  in="blur"
                  mode="matrix"
                  values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -9"
                  result="goo"
                />
                <feComposite in="SourceGraphic" in2="goo" operator="atop" />
              </filter>
            </defs>
          </svg>
          <div
            className="ig-gooey-cluster"
            style={{
              left: `${(gooeyModel.anchorX / Math.max(1, w)) * 100}%`,
              top: `${(gooeyModel.anchorY / Math.max(1, h)) * 100}%`,
            }}
          >
            <svg
              viewBox={`${-w * 0.5} ${-h * 0.5} ${w} ${h}`}
              style={{ width: '100%', height: '100%', overflow: 'visible' }}
            >
              <g transform={`scale(${gooeyModel.fitScale})`}>
                <g filter="url(#qlipix-ig-gooey)">
                  {gooeyModel.lines.map((line, i) => (
                    <rect
                      key={i}
                      x={line.x}
                      y={line.y}
                      width={line.w}
                      height={line.h}
                      rx={gooeyModel.borderRadius}
                      ry={gooeyModel.borderRadius}
                      fill={gooeyModel.surfaceFill}
                    />
                  ))}
                </g>
                {gooeyModel.lines.map((line, li) =>
                  line.words.map((item, wi) => (
                    <text
                      key={`${li}-${wi}`}
                      x={item.cx}
                      y={line.y + line.h * 0.5}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={item.isActive ? gooeyModel.accentColor : gooeyModel.inkColor}
                      style={{
                        fontFamily: `"${gooeyModel.fontFamily}", "Plus Jakarta Sans", sans-serif`,
                        fontWeight: gooeyModel.fontWeight,
                        fontSize: `${gooeyModel.px * (item.isActive ? 1.06 : 1)}px`,
                      }}
                    >
                      {item.display}
                    </text>
                  )),
                )}
              </g>
            </svg>
          </div>
        </div>
      )}

      {/* High-DPI 2x Supersampled Social Overlay Canvas */}
      <canvas
        ref={canvasRef}
        className="social-stage-canvas"
        width={w}
        height={h}
        aria-hidden="true"
      />

      {/* Non-exported Platform Safe Zone Guides (TikTok / Reels / Shorts) */}
      {safeBounds && (
        <div className="safe-zone-overlay" aria-hidden="true">
          <div className="safe-zone-dead top" style={{ height: `${safeBounds.top * 100}%` }} />
          <div
            className="safe-zone-dead bottom"
            style={{ height: `${safeBounds.bottom * 100}%` }}
          >
            <span>{safeBounds.label.toUpperCase()}</span>
          </div>
          <div
            className="safe-zone-dead right"
            style={{
              top: `${safeBounds.rightRailTop * 100}%`,
              bottom: `${safeBounds.bottom * 100}%`,
              width: `${safeBounds.right * 100}%`,
            }}
          />
          <div
            className="safe-zone-frame"
            style={{
              left: `${safeBounds.left * 100}%`,
              top: `${safeBounds.top * 100}%`,
              right: `${safeBounds.right * 100}%`,
              bottom: `${safeBounds.bottom * 100}%`,
            }}
          />
        </div>
      )}

      {/* Magnetic Center-Line Snap Guides */}
      {snapGuide.x && <div className="social-snap-guide v" aria-hidden="true" />}
      {snapGuide.y && <div className="social-snap-guide h" aria-hidden="true" />}

      {/* Interactive Direct-Manipulation Transform Box */}
      {selectedClip && selectedBox && (
        <div
          className="social-transform-box"
          style={{
            left: `${selectedBox.leftPct}%`,
            top: `${selectedBox.topPct}%`,
            width: `${selectedBox.widthPct}%`,
            height: `${selectedBox.heightPct}%`,
            transform: `translate(-50%, -50%) rotate(${selectedBox.rotation}deg)`,
          }}
          onClick={(ev) => ev.stopPropagation()}
          onDoubleClick={(ev) => ev.stopPropagation()}
          onPointerDown={(ev) => beginTransformDrag(ev, 'move', selectedClip)}
        >
          <button
            type="button"
            className="social-rotate-handle"
            aria-label="Rotate social overlay"
            title="Drag to rotate"
            onPointerDown={(ev) => beginTransformDrag(ev, 'rotate', selectedClip)}
          >
            <ArrowClockwise size={12} weight="bold" />
          </button>
          <span
            className="social-handle nw"
            onPointerDown={(ev) => beginTransformDrag(ev, 'scale-nw', selectedClip)}
          />
          <span
            className="social-handle ne"
            onPointerDown={(ev) => beginTransformDrag(ev, 'scale-ne', selectedClip)}
          />
          <span
            className="social-handle sw"
            onPointerDown={(ev) => beginTransformDrag(ev, 'scale-sw', selectedClip)}
          />
          <span
            className="social-handle se"
            onPointerDown={(ev) => beginTransformDrag(ev, 'scale-se', selectedClip)}
          />
        </div>
      )}
    </div>
  )
}
