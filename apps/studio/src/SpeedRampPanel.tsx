'use client'
import { useMemo, useRef, useState } from 'react'
import { ChevronDown, Gauge, RotateCcw } from 'lucide-react'
import {
  DEFAULT_SPEED_RAMP,
  MAX_SPEED,
  MIN_SPEED,
  SPEED_RAMP_PRESETS,
  buildTimeRemapLUT,
  computeShutterBlur,
  createSpeedRampPreset,
  evaluateSpeedAtNormalized,
  graphYToSpeed,
  normalizeRampPoints,
  speedAtSourceTime,
  speedToGraphY,
} from '../../../packages/media-core/speedRamp'
import { clamp, time, type SpeedRamp, type SpeedRampPoint } from '../../../packages/shared/model'
import { Slider, type Controls } from './common'

const GRAPH_W = 256
const GRAPH_H = 122
const PAD_L = 8
const PAD_R = 30
const PAD_T = 10
const PAD_B = 10
const PLOT_W = GRAPH_W - PAD_L - PAD_R
const PLOT_H = GRAPH_H - PAD_T - PAD_B
const GRID_SPEEDS = [8, 4, 2, 1, 0.5, 0.1]

function toSvgX(u: number) {
  return PAD_L + clamp(u, 0, 1) * PLOT_W
}
function toSvgY(speed: number) {
  return PAD_T + speedToGraphY(speed) * PLOT_H
}

export function SpeedRampPanel({ c, defaultOpen = false }: { c: Controls; defaultOpen?: boolean }) {
  const { e, set, t, seek } = c
  const [open, setOpen] = useState(defaultOpen || Boolean(e.speedRamp?.enabled))
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const ramp: SpeedRamp = e.speedRamp ?? DEFAULT_SPEED_RAMP
  const points = useMemo(() => normalizeRampPoints(ramp.points), [ramp.points])
  const srcDur = Math.max(0.05, e.range.end - e.range.start)
  const lut = useMemo(() => buildTimeRemapLUT(ramp, srcDur, 256), [ramp, srcDur])

  const normPlayhead = clamp((t - e.range.start) / srcDur, 0, 1)
  const liveSpeed = speedAtSourceTime(ramp, e.range, t)
  const liveBlur = computeShutterBlur(ramp, liveSpeed)

  const updateRamp = (patch: Partial<SpeedRamp>, quiet = false) => {
    set(
      {
        speedRamp: {
          ...ramp,
          ...patch,
        },
      },
      quiet,
    )
  }

  // Sample smooth Bezier curve path for SVG display
  const { curvePath, areaPath } = useMemo(() => {
    const steps = 64
    const cmds: string[] = []
    for (let i = 0; i <= steps; i++) {
      const u = i / steps
      const spd = evaluateSpeedAtNormalized({ ...ramp, points }, u)
      const x = toSvgX(u).toFixed(1)
      const y = toSvgY(spd).toFixed(1)
      cmds.push(`${i === 0 ? 'M' : 'L'}${x},${y}`)
    }
    const line = cmds.join(' ')
    const baseY = (PAD_T + PLOT_H).toFixed(1)
    const area = `${line} L${toSvgX(1).toFixed(1)},${baseY} L${toSvgX(0).toFixed(1)},${baseY} Z`
    return { curvePath: line, areaPath: area }
  }, [ramp, points])

  const pointerToCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current
    if (!svg) return { u: 0.5, speed: 1 }
    const rect = svg.getBoundingClientRect()
    const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * GRAPH_W
    const sy = ((clientY - rect.top) / Math.max(1, rect.height)) * GRAPH_H
    const u = clamp((sx - PAD_L) / PLOT_W, 0, 1)
    const yNorm = clamp((sy - PAD_T) / PLOT_H, 0, 1)
    return { u, speed: graphYToSpeed(yNorm) }
  }

  const movePoint = (idx: number, clientX: number, clientY: number, quiet: boolean) => {
    const { u, speed } = pointerToCoords(clientX, clientY)
    const next: SpeedRampPoint[] = points.map((p) => ({ ...p }))
    if (idx === 0) {
      next[0] = { x: 0, speed }
    } else if (idx === next.length - 1) {
      next[idx] = { x: 1, speed }
    } else {
      const minX = next[idx - 1].x + 0.04
      const maxX = next[idx + 1].x - 0.04
      next[idx] = { x: clamp(u, minX, maxX), speed }
    }
    updateRamp({ enabled: true, preset: 'custom', points: next }, quiet)
  }

  const addPointAt = (clientX: number, clientY: number) => {
    if (points.length >= 7) return
    const { u, speed } = pointerToCoords(clientX, clientY)
    if (u < 0.05 || u > 0.95) return
    if (points.some((p) => Math.abs(p.x - u) < 0.045)) return
    const next = normalizeRampPoints([...points, { x: Number(u.toFixed(3)), speed }])
    updateRamp({ enabled: true, preset: 'custom', points: next })
  }

  const removePoint = (idx: number) => {
    if (idx <= 0 || idx >= points.length - 1 || points.length <= 2) return
    const next = points.filter((_, i) => i !== idx)
    updateRamp({ enabled: true, preset: 'custom', points: next })
  }

  const applyPreset = (id: (typeof SPEED_RAMP_PRESETS)[number]['id']) => {
    const next = createSpeedRampPreset(id, ramp)
    set({ speedRamp: next })
    // Seek playhead onto the highest-velocity peak so optical shutter blur is immediately visible
    const peak = next.points.reduce((best, p) => (p.speed > best.speed ? p : best), next.points[0])
    seek(e.range.start + peak.x * srcDur)
  }

  return (
    <section className="pause-cuts speed-ramp">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Gauge />
        Speed ramp &amp; blur
        {ramp.enabled && <span className="speed-badge">{liveSpeed.toFixed(2)}×</span>}
        <ChevronDown />
      </button>
      {open && (
        <>
          <div className="row">
            <span>Enable curve</span>
            <div className="row speed-top-actions">
              {ramp.enabled && (
                <button
                  type="button"
                  className="mini"
                  onClick={() => set({ speedRamp: undefined })}
                  title="Reset speed ramp to linear 1.0x"
                >
                  <RotateCcw />
                  Reset
                </button>
              )}
              <button
                type="button"
                role="switch"
                aria-checked={ramp.enabled}
                aria-label="Enable speed ramp curve"
                className={'switch ' + (ramp.enabled ? 'enabled' : '')}
                onClick={() =>
                  ramp.enabled
                    ? updateRamp({ enabled: false })
                    : ramp.preset === 'none'
                      ? applyPreset('montage')
                      : updateRamp({ enabled: true })
                }
              >
                <i />
              </button>
            </div>
          </div>

          <div className="speed-presets" role="group" aria-label="Speed ramp presets">
            {SPEED_RAMP_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-pressed={ramp.enabled && ramp.preset === preset.id}
                className={'speed-preset-btn' + (ramp.enabled && ramp.preset === preset.id ? ' on' : '')}
                onClick={() => applyPreset(preset.id)}
              >
                <strong>{preset.name}</strong>
                <small>{preset.tag}</small>
              </button>
            ))}
          </div>

          <div className="speed-graph-wrap">
            <svg
              ref={svgRef}
              className="speed-graph"
              viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`}
              role="img"
              aria-label="Bezier velocity speed ramp graph"
              onClick={(ev) => {
                if ((ev.target as Element).tagName === 'circle') return
                addPointAt(ev.clientX, ev.clientY)
              }}
            >
              <defs>
                <linearGradient id="speedAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              {GRID_SPEEDS.map((spd) => {
                const y = toSvgY(spd)
                return (
                  <g key={spd}>
                    <line
                      x1={PAD_L}
                      y1={y}
                      x2={PAD_L + PLOT_W}
                      y2={y}
                      stroke={spd === 1 ? '#525252' : '#242424'}
                      strokeDasharray={spd === 1 ? '3 3' : undefined}
                      strokeWidth="1"
                    />
                    <text x={PAD_L + PLOT_W + 4} y={y + 3} className="speed-axis-label">
                      {spd}×
                    </text>
                  </g>
                )
              })}

              {/* Vertical live playhead marker */}
              <line
                x1={toSvgX(normPlayhead)}
                y1={PAD_T}
                x2={toSvgX(normPlayhead)}
                y2={PAD_T + PLOT_H}
                stroke="#71717a"
                strokeWidth="1"
              />

              {/* Curve area and Bezier line */}
              <path d={areaPath} fill="url(#speedAreaGrad)" />
              <path
                d={curvePath}
                fill="none"
                stroke={ramp.enabled ? '#f5f5f5' : '#666666'}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Live playhead velocity dot */}
              {ramp.enabled && (
                <circle
                  cx={toSvgX(normPlayhead)}
                  cy={toSvgY(liveSpeed)}
                  r="3"
                  fill="#a1a1aa"
                  pointerEvents="none"
                />
              )}

              {/* Draggable Bezier keyframe nodes */}
              {points.map((pt, idx) => (
                <circle
                  key={idx}
                  cx={toSvgX(pt.x)}
                  cy={toSvgY(pt.speed)}
                  r={dragIndex === idx ? 6 : 5}
                  className={'speed-node' + (dragIndex === idx ? ' dragging' : '')}
                  onPointerDown={(ev) => {
                    ev.stopPropagation()
                    ev.currentTarget.setPointerCapture(ev.pointerId)
                    setDragIndex(idx)
                  }}
                  onPointerMove={(ev) => {
                    if (dragIndex !== idx || !ev.currentTarget.hasPointerCapture(ev.pointerId)) return
                    movePoint(idx, ev.clientX, ev.clientY, true)
                  }}
                  onPointerUp={(ev) => {
                    if (dragIndex !== idx) return
                    movePoint(idx, ev.clientX, ev.clientY, false)
                    setDragIndex(null)
                  }}
                  onDoubleClick={(ev) => {
                    ev.stopPropagation()
                    removePoint(idx)
                  }}
                >
                  <title>{`Keyframe ${idx + 1}: ${pt.speed.toFixed(2)}x (${Math.round(pt.x * 100)}%)`}</title>
                </circle>
              ))}
            </svg>
            <div className="speed-metrics">
              <span>
                Velocity <b>{liveSpeed.toFixed(2)}×</b>
              </span>
              <span>
                Out <b>{time(lut.outputDuration, false)}</b>
                {ramp.enabled && liveBlur > 0.01 ? ` · Blur ${Math.round(liveBlur * 100)}%` : ''}
              </span>
            </div>
          </div>

          <div className="row">
            <span>Shutter blur</span>
            <Slider
              label="Optical shutter angle"
              min={0}
              max={360}
              step={15}
              value={ramp.shutterAngle}
              change={(shutterAngle) => updateRamp({ enabled: true, shutterAngle })}
            />
            <output>{ramp.shutterAngle}°</output>
          </div>

          <div className="row">
            <span>Curve smooth</span>
            <Slider
              label="Bezier curve smoothness"
              min={0}
              max={1}
              step={0.02}
              value={ramp.curveTension}
              change={(curveTension) => updateRamp({ enabled: true, curveTension })}
            />
            <output>{Math.round(ramp.curveTension * 100)}%</output>
          </div>

          <div className="row">
            <span>Preserve pitch</span>
            <button
              type="button"
              role="switch"
              aria-checked={ramp.preservePitch}
              aria-label="Preserve audio pitch with WSOLA"
              className={'switch ' + (ramp.preservePitch ? 'enabled' : '')}
              onClick={() => updateRamp({ preservePitch: !ramp.preservePitch })}
            >
              <i />
            </button>
          </div>

          <p className="speed-hint">
            Drag nodes ({MIN_SPEED}×–{MAX_SPEED}×). Click curve to add, double-click interior node to remove.
          </p>
        </>
      )}
    </section>
  )
}
