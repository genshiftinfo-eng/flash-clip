import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react'
import {
  ArrowsOutLineHorizontal,
  ArrowUUpLeft,
  ArrowUUpRight,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  ClosedCaptioning,
  Copy,
  CornersOut,
  Eye,
  EyeSlash,
  FilmStrip,
  LockSimple,
  LockSimpleOpen,
  Magnet,
  Microphone,
  Minus,
  MusicNotes,
  Pause,
  Play,
  Plus,
  Scissors,
  ShareNetwork,
  SpeakerHigh,
  SpeakerSlash,
  Trash,
  Waveform,
} from '@phosphor-icons/react'
import { basename, clamp, time, type Word } from '../../../packages/shared/model'
import { getBeatTargets, snapTimeToBeats } from '../../../packages/media-core/audioPro'
import { getSocialTemplateById, socialOverlayStore } from '../../../packages/social-overlays'
import { AudioTrackHeaders, AudioTrackLanes } from './AudioTimelineLanes'
import { audioEngineStore } from './lib/audio/audio-store'
import type { AudioTrackRole } from './lib/audio/types'
import { Icon, Slider, type Controls } from './common'

const AUDIO_FILE_RE = /\.(mp3|wav|m4a|aac|ogg|flac|webm)$/i

function isAudioFile(file: File): boolean {
  return file.type.startsWith('audio/') || AUDIO_FILE_RE.test(file.name)
}

function formatMonoTimecode(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0)
  const mins = Math.floor(safe / 60)
  const rem = safe - mins * 60
  const whole = Math.floor(rem)
  const hundredths = Math.floor((rem - whole) * 100)
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`
}

function formatRulerLabel(sec: number, showDecimals: boolean): string {
  const safe = Math.max(0, sec)
  const mins = Math.floor(safe / 60)
  const rem = safe - mins * 60
  if (showDecimals) {
    return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`
  }
  return `${String(mins).padStart(2, '0')}:${String(Math.round(rem)).padStart(2, '0')}`
}

interface CaptionPhraseBlock {
  id: string
  start: number
  end: number
  text: string
}

function groupWordsToPhrases(words: readonly Word[]): CaptionPhraseBlock[] {
  if (!words.length) return []
  const phrases: CaptionPhraseBlock[] = []
  let bucket: Word[] = []

  const flush = () => {
    if (!bucket.length) return
    const start = bucket[0].start
    const end = Math.max(start + 0.2, bucket[bucket.length - 1].end)
    const text = bucket.map((w) => w.text).join(' ')
    phrases.push({ id: `cc-${phrases.length}-${start.toFixed(2)}`, start, end, text })
    bucket = []
  }

  for (const w of words) {
    if (bucket.length > 0) {
      const prev = bucket[bucket.length - 1]
      const gap = w.start - prev.end
      const endsSentence = /[.!?]$/.test(prev.text)
      if (gap > 0.35 || endsSentence || bucket.length >= 6) {
        flush()
      }
    }
    bucket.push(w)
  }
  flush()
  return phrases
}

function MasterVuMeter() {
  const segCount = 12
  const leftSegs = useRef<(HTMLSpanElement | null)[]>([])
  const rightSegs = useRef<(HTMLSpanElement | null)[]>([])

  useEffect(() => {
    const sync = () => {
      const m = audioEngineStore.getMeter()
      const normL = clamp((m.leftDb + 54) / 54, 0, 1)
      const normR = clamp((m.rightDb + 54) / 54, 0, 1)
      const activeL = Math.round(normL * segCount)
      const activeR = Math.round(normR * segCount)
      for (let i = 0; i < segCount; i++) {
        const lEl = leftSegs.current[i]
        if (lEl) lEl.dataset.lit = i < activeL ? '1' : '0'
        const rEl = rightSegs.current[i]
        if (rEl) rEl.dataset.lit = i < activeR ? '1' : '0'
      }
    }
    sync()
    return audioEngineStore.subscribeFrame(sync)
  }, [])

  const segZone = (idx: number) => (idx >= 10 ? 'red' : idx >= 8 ? 'amber' : 'green')

  return (
    <div className="ptb-vu" title="Master audio output meter">
      <div className="ptb-vu-row">
        {Array.from({ length: segCount }, (_, i) => (
          <span
            key={i}
            ref={(el) => {
              leftSegs.current[i] = el
            }}
            className={'ptb-vu-seg ' + segZone(i)}
            data-lit="0"
          />
        ))}
      </div>
      <div className="ptb-vu-row">
        {Array.from({ length: segCount }, (_, i) => (
          <span
            key={i}
            ref={(el) => {
              rightSegs.current[i] = el
            }}
            className={'ptb-vu-seg ' + segZone(i)}
            data-lit="0"
          />
        ))}
      </div>
    </div>
  )
}

export interface PlayerTransportBarProps {
  currentTime: number
  duration: number
  playing: boolean
  speed: string
  muted: boolean
  hasAudio: boolean
  masterVolume: number
  timelineCollapsed?: boolean
  onToggleTimeline?: () => void
  onTogglePlay: () => void
  onStepFrame: (dir: -1 | 1) => void
  onCycleSpeed: () => void
  onToggleMute: () => void
  onChangeMasterVolume: (vol: number) => void
  onFullscreen: () => void
}

export function PlayerTransportBar({
  currentTime,
  duration,
  playing,
  speed,
  muted,
  hasAudio,
  masterVolume,
  timelineCollapsed = false,
  onToggleTimeline,
  onTogglePlay,
  onStepFrame,
  onCycleSpeed,
  onToggleMute,
  onChangeMasterVolume,
  onFullscreen,
}: PlayerTransportBarProps) {
  const [volOpen, setVolOpen] = useState(false)
  const popRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!volOpen) return
    const onDown = (ev: globalThis.PointerEvent) => {
      if (popRef.current && !popRef.current.contains(ev.target as Node)) {
        setVolOpen(false)
      }
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [volOpen])

  return (
    <div className="player-transport-bar" role="region" aria-label="Player transport controls">
      <div className="ptb-left">
        <div className="ptb-timecode tabular">
          <strong>{formatMonoTimecode(currentTime)}</strong>
          <span className="ptb-sep" aria-hidden="true">·</span>
          <span>{formatMonoTimecode(duration)}</span>
        </div>
      </div>

      <div className="ptb-center">
        <button
          type="button"
          className="ptb-icon-btn"
          aria-label="Previous frame"
          title="Previous frame (←)"
          onClick={() => onStepFrame(-1)}
        >
          <CaretLeft size={15} weight="bold" />
        </button>
        <button
          type="button"
          className="ptb-play-btn"
          aria-label={playing ? 'Pause (Space)' : 'Play (Space)'}
          title={playing ? 'Pause (Space)' : 'Play (Space)'}
          onClick={onTogglePlay}
        >
          {playing ? <Pause size={15} weight="fill" /> : <Play size={15} weight="fill" />}
        </button>
        <button
          type="button"
          className="ptb-icon-btn"
          aria-label="Next frame"
          title="Next frame (→)"
          onClick={() => onStepFrame(1)}
        >
          <CaretRight size={15} weight="bold" />
        </button>
        <button
          type="button"
          className="ptb-speed-btn tabular"
          aria-label="Playback speed"
          title="Cycle playback speed"
          onClick={onCycleSpeed}
        >
          {speed}x
        </button>
      </div>

      <div className="ptb-right">
        <MasterVuMeter />
        <div className="ptb-vol-wrap" ref={popRef}>
          <button
            type="button"
            className={'ptb-icon-btn' + (muted ? ' active' : '')}
            disabled={!hasAudio && audioEngineStore.getSnapshot().clips.length === 0}
            aria-label={muted ? 'Unmute audio' : 'Audio volume'}
            title={muted ? 'Unmute (M)' : 'Volume & Mute'}
            onClick={() => setVolOpen((v) => !v)}
            onDoubleClick={onToggleMute}
          >
            {muted || masterVolume <= 0.01 ? (
              <SpeakerSlash size={15} weight="duotone" />
            ) : (
              <SpeakerHigh size={15} weight="regular" />
            )}
          </button>
          {volOpen && (
            <div className="ptb-vol-popover">
              <button type="button" className="ptb-vol-mute-btn" onClick={onToggleMute}>
                {muted ? 'Unmute Video' : 'Mute Video'}
              </button>
              <div className="ptb-vol-slider-row">
                <input
                  type="range"
                  aria-label="Master audio volume"
                  min={0}
                  max={1.5}
                  step={0.02}
                  value={masterVolume}
                  onChange={(ev) => onChangeMasterVolume(Number(ev.target.value))}
                />
                <span className="tabular">{Math.round(masterVolume * 100)}%</span>
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          className="ptb-icon-btn"
          aria-label="Fullscreen preview"
          title="Fullscreen"
          onClick={onFullscreen}
        >
          <CornersOut size={15} weight="regular" />
        </button>
        {onToggleTimeline && (
          <button
            type="button"
            className="ptb-icon-btn"
            aria-expanded={!timelineCollapsed}
            aria-controls="editor-timeline"
            aria-label={timelineCollapsed ? 'Expand timeline (⌘\\)' : 'Collapse timeline (⌘\\)'}
            title={timelineCollapsed ? 'Expand timeline (⌘\\)' : 'Collapse timeline (⌘\\)'}
            onClick={onToggleTimeline}
          >
            {timelineCollapsed ? <CaretUp size={15} weight="bold" /> : <CaretDown size={15} weight="bold" />}
          </button>
        )}
      </div>
    </div>
  )
}

function DenseVideoWave({
  peaks,
  width,
  muted,
}: {
  peaks: number[]
  width: number
  muted: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const clampedW = Math.max(16, Math.min(4096, Math.round(width)))

  const [themeTick, setThemeTick] = useState(0)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const obs = new MutationObserver(() => setThemeTick((n) => n + 1))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
    const heightPx = 16
    canvas.width = Math.max(1, Math.round(clampedW * dpr))
    canvas.height = Math.max(1, Math.round(heightPx * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, clampedW, heightPx)

    if (!peaks.length) return

    const isLight = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light'
    const baselineY = heightPx
    const maxWaveH = heightPx - 2
    const stepX = clampedW > 1400 ? 2 : 1
    const fillPath = new Path2D()
    const strokePath = new Path2D()
    let started = false

    for (let x = 0; x <= clampedW; x += stepX) {
      const i0 = Math.max(0, Math.floor((x / clampedW) * peaks.length))
      const i1 = Math.min(peaks.length - 1, Math.max(i0, Math.floor(((x + stepX) / clampedW) * peaks.length)))
      let peak = 0
      for (let i = i0; i <= i1; i++) {
        if (peaks[i] > peak) peak = peaks[i]
      }
      const ampH = Math.min(maxWaveH, Math.max(1.2, Math.pow(peak, 0.85) * maxWaveH))
      const y = baselineY - ampH
      if (!started) {
        fillPath.moveTo(x, baselineY)
        fillPath.lineTo(x, y)
        strokePath.moveTo(x, y)
        started = true
      } else {
        fillPath.lineTo(x, y)
        strokePath.lineTo(x, y)
      }
    }

    if (started) {
      fillPath.lineTo(clampedW, baselineY)
      fillPath.closePath()
      ctx.fillStyle = isLight
        ? muted
          ? 'rgba(26, 26, 26, 0.14)'
          : 'rgba(26, 26, 26, 0.28)'
        : muted
          ? 'rgba(230, 230, 230, 0.14)'
          : 'rgba(230, 230, 230, 0.30)'
      ctx.fill(fillPath)

      ctx.strokeStyle = isLight
        ? muted
          ? 'rgba(26, 26, 26, 0.35)'
          : '#1A1A1A'
        : muted
          ? 'rgba(230, 230, 230, 0.35)'
          : '#A8A8A8'
      ctx.lineWidth = 1
      ctx.lineJoin = 'round'
      ctx.stroke(strokePath)
    }
  }, [peaks, clampedW, muted, themeTick])

  return <canvas ref={ref} className="va-wave-canvas" />
}

function PrecisionTimeRuler({
  duration,
  width,
  tick,
  beats,
  bars,
}: {
  duration: number
  width: number
  tick: number
  beats?: number[]
  bars?: number[]
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const safeDur = Math.max(0.1, duration)
  const clampedW = Math.max(60, Math.min(8192, Math.round(width)))
  const showDecimals = tick < 1

  const [themeTick, setThemeTick] = useState(0)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const obs = new MutationObserver(() => setThemeTick((n) => n + 1))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
    const heightPx = 26
    canvas.width = Math.max(1, Math.round(clampedW * dpr))
    canvas.height = Math.max(1, Math.round(heightPx * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, clampedW, heightPx)

    const isLight = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light'
    const minorColor = isLight ? '#C0C0C0' : '#2E2E2E'
    const majorColor = isLight ? '#737373' : '#555555'
    const labelColor = isLight ? '#525252' : '#A8A8A8'
    const barColor = isLight ? '#1A1A1A' : '#E6E6E6'
    const beatColor = isLight ? 'rgba(26, 26, 26, 0.4)' : 'rgba(230, 230, 230, 0.4)'

    const minorStep = tick / 5
    const totalMinor = Math.ceil(safeDur / minorStep)

    ctx.fillStyle = minorColor
    for (let i = 0; i <= totalMinor; i++) {
      if (i % 5 === 0) continue
      const sec = i * minorStep
      if (sec > safeDur) break
      const x = Math.round((sec / safeDur) * clampedW)
      ctx.fillRect(x, heightPx - 4, 1, 4)
    }

    ctx.fillStyle = majorColor
    ctx.font = '500 11px "SF Mono", ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textBaseline = 'top'

    const totalMajor = Math.floor(safeDur / tick)
    for (let i = 0; i <= totalMajor; i++) {
      const sec = i * tick
      const x = Math.round((sec / safeDur) * clampedW)
      ctx.fillStyle = majorColor
      ctx.fillRect(x, heightPx - 9, 1, 9)

      const label = formatRulerLabel(sec, showDecimals)
      ctx.fillStyle = labelColor
      if (i === 0) {
        ctx.textAlign = 'left'
        ctx.fillText(label, 4, 4)
      } else if (x > clampedW - 36) {
        ctx.textAlign = 'right'
        ctx.fillText(label, clampedW - 3, 4)
      } else {
        ctx.textAlign = 'center'
        ctx.fillText(label, x, 4)
      }
    }

    if (beats && beats.length > 0) {
      for (const bt of beats) {
        const isBar = bars?.some((b) => Math.abs(b - bt) < 0.02) ?? false
        const bx = Math.round((bt / safeDur) * clampedW)
        ctx.fillStyle = isBar ? barColor : beatColor
        ctx.fillRect(bx, heightPx - (isBar ? 8 : 5), 1, isBar ? 8 : 5)
      }
    }
  }, [clampedW, safeDur, tick, showDecimals, beats, bars, themeTick])

  return <canvas ref={canvasRef} className="tl-ruler-canvas" aria-hidden="true" />
}

type Props = Controls & {
  height: number
  collapsed: boolean
  dragging: boolean
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  split: () => void
  mark: (side: 'start' | 'end') => void
  onDeleteSelected: () => void
  onDuplicateSelected: () => void
  onOpenVoiceoverRecord: () => void
  onAddAudioTrack: (role: AudioTrackRole) => void
  onSelectSocialOverlay?: (clipId: string) => void
  onSelectAudioClip?: (clipId: string) => void
  onOpenCaptions?: () => void
  onPersistAudio?: () => void
  onDetachVideoAudio?: () => void
  onDropAudioFiles?: (files: File[], dropTimeSec: number) => void
}

export function Timeline(c: Props) {
  const {
      e,
      t,
      asset,
      set,
      seek,
      height,
      collapsed,
      dragging: resizing,
    } = c,
    { info } = asset,
    { duration: d, fps } = info,
    { start, end } = e.range

  const [zoom, setZoom] = useState(1)
  const [width, measure] = useState(900)
  const [drag, dragging] = useState('')
  const [gridSnap, setGridSnap] = useState(true)
  const [audioDropActive, setAudioDropActive] = useState(false)
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null)
  const [addTrackOpen, setAddTrackOpen] = useState(false)
  const [videoSelected, setVideoSelected] = useState(true)
  const [socialHidden, setSocialHidden] = useState(false)
  const [socialLocked, setSocialLocked] = useState(false)
  const [captionsLocked, setCaptionsLocked] = useState(false)
  const [videoLocked, setVideoLocked] = useState(false)
  const [videoHidden, setVideoHidden] = useState(false)

  const el = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const labelsRef = useRef<HTMLDivElement>(null)
  const addMenuRef = useRef<HTMLDivElement>(null)
  const initial = useRef({ x: 0, start: 0, end: 0, socialId: '', socialStart: 0, socialDur: 0 })

  const pct = (n: number) => (n / Math.max(0.01, d)) * 100 + '%'
  const socialOverlays = e.socialOverlays ?? []
  const captionPhrases = useMemo(() => groupWordsToPhrases(e.words), [e.words])
  const audioSnap = useSyncExternalStore(
    audioEngineStore.subscribeUI,
    audioEngineStore.getSnapshot,
    audioEngineStore.getSnapshot,
  )
  const hasSocialTrack = socialOverlays.length > 0
  const hasCaptionsTrack = captionPhrases.length > 0
  const hasOccupiedAudioTracks = audioSnap.tracks.some((tr) =>
    audioSnap.clips.some((cl) => cl.trackId === tr.id),
  )

  useEffect(() => {
    if (!ctxMenu) return
    const close = () => setCtxMenu(null)
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setCtxMenu(null)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [ctxMenu])

  useEffect(() => {
    if (!addTrackOpen) return
    const onDown = (ev: globalThis.PointerEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(ev.target as Node)) {
        setAddTrackOpen(false)
      }
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [addTrackOpen])

  const openVideoContextMenu = (ev: MouseEvent) => {
    ev.preventDefault()
    ev.stopPropagation()
    setCtxMenu({ x: ev.clientX, y: ev.clientY })
  }

  const handleTimelineDragOver = (ev: DragEvent<HTMLDivElement>) => {
    if (!ev.dataTransfer.types.includes('Files')) return
    ev.preventDefault()
    ev.stopPropagation()
    setAudioDropActive(true)
  }

  const handleTimelineDrop = (ev: DragEvent<HTMLDivElement>) => {
    setAudioDropActive(false)
    const dropped = Array.from(ev.dataTransfer.files || []).filter(isAudioFile)
    if (dropped.length === 0 || !c.onDropAudioFiles) return
    ev.preventDefault()
    ev.stopPropagation()
    const box = el.current?.getBoundingClientRect()
    const dropTime = box ? clamp(((ev.clientX - box.left) / Math.max(1, box.width)) * d, 0, d) : t
    c.onDropAudioFiles(dropped, dropTime)
  }

  const hasBeats = Boolean(e.audioPro && e.audioPro.beats.length > 0)
  const snapOn = hasBeats ? Boolean(e.audioPro?.snapToBeats) : gridSnap

  useEffect(() => {
    if (collapsed || !el.current) return
    let raf = 0
    const syncWidth = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const next = Math.round(el.current?.clientWidth ?? 900)
        if (next > 0) {
          measure((prev) => (Math.abs(prev - next) > 1 ? next : prev))
        }
      })
    }
    const observer = new ResizeObserver(syncWidth)
    observer.observe(el.current)
    syncWidth()
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [collapsed])

  useEffect(() => {
    if (collapsed || zoom <= 1 || drag || !el.current || !scroll.current) return
    const s = scroll.current
    const x = (el.current.clientWidth * t) / d
    if (x < s.scrollLeft || x > s.scrollLeft + s.clientWidth - 14) {
      s.scrollLeft = x - s.clientWidth * 0.25
    }
  }, [collapsed, t, zoom, drag, d])

  const tick =
    [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 20, 30, 60, 90, 120, 300, 600, 1200, 1800, 3600].find(
      (v) => (v / d) * width >= 68,
    ) || d / 8

  const snapThresholdSec = clamp((10 / Math.max(120, width)) * d, 0.04, 0.22)
  const rectTime = (ev: PointerEvent, allowSnap = false) => {
    const box = el.current!.getBoundingClientRect()
    const raw = clamp(Math.round(((ev.clientX - box.left) / box.width) * d * fps) / fps, 0, d)
    if (allowSnap && !ev.altKey && hasBeats && e.audioPro?.snapToBeats) {
      const snapped = snapTimeToBeats(raw, e.audioPro, snapThresholdSec)
      if (snapped.snapped) return clamp(snapped.time, 0, d)
    }
    return raw
  }

  function startDrag(ev: PointerEvent, mode: string) {
    if ((mode === 'start' || mode === 'end' || mode === 'slide') && videoLocked) return
    ev.preventDefault()
    ev.stopPropagation()
    el.current!.setPointerCapture(ev.pointerId)
    const clicked = rectTime(ev, mode === 'seek')
    initial.current = { x: clicked, start, end, socialId: '', socialStart: 0, socialDur: 0 }
    dragging(mode)
    if (mode === 'seek') seek(clicked)
    if (mode === 'start' || mode === 'end' || mode === 'slide') {
      setVideoSelected(true)
      audioEngineStore.setSelectedClipId(null)
    }
  }

  function startSocialDrag(
    ev: PointerEvent,
    mode: 'social-move' | 'social-start' | 'social-end',
    clipId: string,
    clipStart: number,
    clipDur: number,
  ) {
    if (socialLocked) return
    ev.preventDefault()
    ev.stopPropagation()
    el.current!.setPointerCapture(ev.pointerId)
    const clicked = rectTime(ev, false)
    initial.current = { x: clicked, start, end, socialId: clipId, socialStart: clipStart, socialDur: clipDur }
    dragging(mode)
    setVideoSelected(false)
    audioEngineStore.setSelectedClipId(null)
    c.onSelectSocialOverlay?.(clipId)
  }

  function move(ev: PointerEvent) {
    if (!drag) return
    const n = rectTime(ev, true)
    const first = initial.current
    if (drag === 'seek') return seek(n)
    if (drag.startsWith('social-') && first.socialId) {
      const delta = rectTime(ev, false) - first.x
      const nextList = socialOverlays.map((ov) => {
        if (ov.id !== first.socialId) return ov
        if (drag === 'social-move') {
          const nextStart = clamp(first.socialStart + delta, 0, Math.max(0, d - first.socialDur))
          socialOverlayStore.updateTransformLive(ov.id, { startTime: nextStart })
          return { ...ov, startTime: nextStart }
        }
        if (drag === 'social-start') {
          const origEnd = first.socialStart + first.socialDur
          const nextStart = clamp(first.socialStart + delta, 0, origEnd - 0.5)
          const nextDur = Math.max(0.5, origEnd - nextStart)
          socialOverlayStore.updateTransformLive(ov.id, { startTime: nextStart, duration: nextDur })
          return { ...ov, startTime: nextStart, duration: nextDur }
        }
        const nextDur = clamp(first.socialDur + delta, 0.5, Math.max(0.5, d - first.socialStart))
        socialOverlayStore.updateTransformLive(ov.id, { duration: nextDur })
        return { ...ov, duration: nextDur }
      })
      set({ socialOverlays: nextList }, true)
      return
    }
    let r = { start, end }
    if (drag === 'start') r.start = clamp(n, 0, Math.max(0, end - 1 / fps))
    if (drag === 'end') r.end = clamp(n, Math.min(start + 1 / fps, d), d)
    if (drag === 'slide') {
      const delta = clamp(rectTime(ev, false) - first.x, -first.start, d - first.end)
      let nextStart = first.start + delta
      if (!ev.altKey && hasBeats && e.audioPro?.snapToBeats) {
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
      if (scroll.current && el.current) {
        scroll.current.scrollLeft = (el.current.clientWidth * t) / d - scroll.current.clientWidth / 2
      }
    })
  }

  const onWheelTracks = (ev: WheelEvent<HTMLDivElement>) => {
    if (ev.ctrlKey || ev.metaKey) {
      ev.preventDefault()
      zoomTo(zoom + (ev.deltaY < 0 ? 0.5 : -0.5))
    }
  }

  const toggleSnap = () => {
    if (hasBeats && e.audioPro) {
      set({
        audioPro: {
          ...e.audioPro,
          snapToBeats: !e.audioPro.snapToBeats,
        },
      })
    } else {
      setGridSnap((v) => !v)
    }
  }

  const thumbCount = Math.max(4, Math.round((width * ((end - start) / Math.max(0.1, d))) / 86))
  const clipDurLabel = `${(end - start).toFixed(1)}s`
  const clipNameLabel = basename(asset.name)
  const beatTargets = e.audioPro && e.audioPro.beats.length > 0 ? getBeatTargets(e.audioPro) : undefined

  return (
    <section
      id="editor-timeline"
      className={'timeline' + (collapsed ? ' collapsed' : '') + (resizing ? ' dragging' : '')}
      style={{ height }}
    >
      {collapsed ? (
        <div className="timeline-collapsed-bar">
          <div
            className="timeline-collapsed-scrubber"
            role="slider"
            tabIndex={0}
            aria-label="Scrub timeline"
            aria-valuemin={0}
            aria-valuemax={d}
            aria-valuenow={t}
            onPointerDown={(ev) => {
              const box = ev.currentTarget.getBoundingClientRect()
              const ratio = clamp((ev.clientX - box.left) / Math.max(1, box.width), 0, 1)
              seek(ratio * d)
            }}
          >
            <div className="timeline-collapsed-track">
              <div
                className="timeline-collapsed-range"
                style={{ left: pct(start), width: pct(Math.max(0.05, end - start)) }}
              />
            </div>
            <div className="timeline-collapsed-playhead" style={{ left: pct(t) }} />
          </div>
        </div>
      ) : (
        <>
          {/* Timeline Action Toolbar (36px, full width directly above Time Ruler) */}
          <div className="tl-toolbar" role="toolbar" aria-label="Timeline editing actions">
        <div className="tl-tb-left">
          <Icon label="Undo (⌘Z)" onClick={c.undo} disabled={!c.canUndo}>
            <ArrowUUpLeft size={16} weight="regular" />
          </Icon>
          <Icon label="Redo (⇧⌘Z)" onClick={c.redo} disabled={!c.canRedo}>
            <ArrowUUpRight size={16} weight="regular" />
          </Icon>

          <span className="tl-tb-sep" aria-hidden="true" />

          <Icon label="Split at Playhead (S)" onClick={c.split}>
            <Scissors size={16} weight="regular" />
          </Icon>
          <Icon label="Delete selected (Del)" onClick={c.onDeleteSelected}>
            <Trash size={16} weight="regular" />
          </Icon>
          <Icon label="Duplicate clip" onClick={c.onDuplicateSelected}>
            <Copy size={16} weight="regular" />
          </Icon>
          <Icon
            label="Detach video audio"
            disabled={!info.audio}
            onClick={() => c.onDetachVideoAudio?.()}
          >
            <Waveform size={16} weight="regular" />
          </Icon>
          <Icon label="Record voiceover" onClick={c.onOpenVoiceoverRecord}>
            <Microphone size={16} weight="regular" />
          </Icon>

          <div className="tl-add-track-wrap" ref={addMenuRef}>
            <Icon
              label="Add audio track"
              on={addTrackOpen}
              onClick={() => setAddTrackOpen((v) => !v)}
            >
              <Plus size={16} weight="regular" />
            </Icon>
            {addTrackOpen && (
              <div className="tl-add-track-menu" role="menu">
                <button
                  type="button"
                  onClick={() => {
                    c.onAddAudioTrack('voice')
                    setAddTrackOpen(false)
                  }}
                >
                  <Microphone size={13} weight="bold" />
                  <span>Voice Track</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    c.onAddAudioTrack('music')
                    setAddTrackOpen(false)
                  }}
                >
                  <MusicNotes size={13} weight="bold" />
                  <span>Music Track</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    c.onAddAudioTrack('sfx')
                    setAddTrackOpen(false)
                  }}
                >
                  <SpeakerHigh size={13} weight="bold" />
                  <span>SFX Track</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="tl-tb-right">
          <Icon
            label={hasBeats ? `Beat Snap (${Math.round(e.audioPro!.bpm)} BPM)` : 'Magnetic Snap'}
            on={snapOn}
            onClick={toggleSnap}
          >
            <Magnet size={16} weight="bold" />
          </Icon>
          <Icon label="Fit timeline to view" onClick={() => zoomTo(1)}>
            <ArrowsOutLineHorizontal size={16} weight="regular" />
          </Icon>
          <span className="tl-tb-sep" aria-hidden="true" />
          <Icon label="Zoom out" onClick={() => zoomTo(zoom - 0.75)}>
            <Minus size={14} weight="bold" />
          </Icon>
          <div className="tl-zoom-slider">
            <Slider label="Timeline zoom" min={1} max={12} step={0.25} value={zoom} change={zoomTo} />
          </div>
          <Icon label="Zoom in" onClick={() => zoomTo(zoom + 0.75)}>
            <Plus size={14} weight="bold" />
          </Icon>
        </div>
      </div>

        <div
          className={'tl-body' + (audioDropActive ? ' audio-drop-active' : '')}
          onWheel={onWheelTracks}
          onDragOver={handleTimelineDragOver}
          onDragLeave={(ev) => {
            if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) {
              setAudioDropActive(false)
            }
          }}
          onDrop={handleTimelineDrop}
        >
          {/* Flush Left Track Headers Column (pixel-matched to every lane) */}
          <div className="tl-headers" ref={labelsRef}>
            <div className="tl-hdr-ruler-corner" aria-hidden="true" />

            {/* Social Overlay Header — strictly on demand */}
            {hasSocialTrack && (
              <div className={'tl-hdr-row compact' + (socialHidden ? ' muted' : '')}>
                <span className="tl-hdr-glyph" aria-hidden="true">
                  <ShareNetwork size={13} weight="bold" />
                </span>
                <span className="tl-hdr-label">Social</span>
                <div className="tl-hdr-actions">
                  <button
                    type="button"
                    className={'tl-hdr-icon' + (socialHidden ? ' off' : '')}
                    title={socialHidden ? 'Show social lane' : 'Hide social lane'}
                    onClick={() => setSocialHidden((v) => !v)}
                  >
                    {socialHidden ? <EyeSlash size={12} /> : <Eye size={12} />}
                  </button>
                  <button
                    type="button"
                    className={'tl-hdr-icon' + (socialLocked ? ' on' : '')}
                    title={socialLocked ? 'Unlock social lane' : 'Lock social lane'}
                    onClick={() => setSocialLocked((v) => !v)}
                  >
                    {socialLocked ? <LockSimple size={12} weight="fill" /> : <LockSimpleOpen size={12} />}
                  </button>
                </div>
              </div>
            )}

            {/* Captions Header — strictly on demand */}
            {hasCaptionsTrack && (
              <div className={'tl-hdr-row compact' + (!e.captions ? ' muted' : '')}>
                <span className="tl-hdr-glyph" aria-hidden="true">
                  <ClosedCaptioning size={13} weight="bold" />
                </span>
                <span className="tl-hdr-label">Captions</span>
                <div className="tl-hdr-actions">
                  <button
                    type="button"
                    className={'tl-hdr-icon' + (!e.captions ? ' off' : '')}
                    title={e.captions ? 'Hide captions' : 'Show captions'}
                    onClick={() => set({ captions: !e.captions })}
                  >
                    {e.captions ? <Eye size={12} /> : <EyeSlash size={12} />}
                  </button>
                  <button
                    type="button"
                    className={'tl-hdr-icon' + (captionsLocked ? ' on' : '')}
                    title={captionsLocked ? 'Unlock captions' : 'Lock captions'}
                    onClick={() => setCaptionsLocked((v) => !v)}
                  >
                    {captionsLocked ? <LockSimple size={12} weight="fill" /> : <LockSimpleOpen size={12} />}
                  </button>
                </div>
              </div>
            )}

            {/* Main Video Header */}
            <div
              className={'tl-hdr-row video' + (videoHidden ? ' muted' : '')}
              onContextMenu={openVideoContextMenu}
            >
              <span className="tl-hdr-glyph" aria-hidden="true">
                <FilmStrip size={13} weight="bold" />
              </span>
              <span className="tl-hdr-label" title={clipNameLabel}>Video</span>
              <div className="tl-hdr-actions">
                <button
                  type="button"
                  className={'tl-hdr-icon' + (videoHidden ? ' off' : '')}
                  title={videoHidden ? 'Show video lane' : 'Dim video lane'}
                  onClick={() => setVideoHidden((v) => !v)}
                >
                  {videoHidden ? <EyeSlash size={12} /> : <Eye size={12} />}
                </button>
                <button
                  type="button"
                  className={'tl-hdr-icon' + (videoLocked ? ' on' : '')}
                  title={videoLocked ? 'Unlock video track' : 'Lock video track'}
                  onClick={() => setVideoLocked((v) => !v)}
                >
                  {videoLocked ? <LockSimple size={12} weight="fill" /> : <LockSimpleOpen size={12} />}
                </button>
                <button
                  type="button"
                  disabled={!info.audio}
                  className={'tl-hdr-icon' + (e.muted ? ' off' : '')}
                  title={e.muted ? 'Unmute video audio' : 'Mute video audio'}
                  onClick={() => set({ muted: !e.muted })}
                >
                  {e.muted ? <SpeakerSlash size={12} weight="duotone" /> : <SpeakerHigh size={12} />}
                </button>
              </div>
            </div>

            {/* Audio divider & occupied audio track headers — strictly on demand */}
            {hasOccupiedAudioTracks && (
              <>
                <div className="tl-va-divider" aria-hidden="true" />
                <AudioTrackHeaders onPersistAudio={() => c.onPersistAudio?.()} />
              </>
            )}
          </div>

          {/* Scrollable Timeline Lanes Viewport */}
          <div
            className="tl-scroller"
            ref={scroll}
            onScroll={() => {
              if (labelsRef.current && scroll.current) {
                labelsRef.current.scrollTop = scroll.current.scrollTop
              }
            }}
          >
            <div
              className="tl-lanes"
              ref={el}
              style={{ width: zoom * 100 + '%' }}
              onPointerDown={(ev) => startDrag(ev, 'seek')}
              onPointerMove={move}
              onLostPointerCapture={() => {
                if (drag.startsWith('social-') && socialOverlays.length) {
                  set({ socialOverlays })
                }
                dragging('')
              }}
            >
              {/* Sticky Precision Time Ruler (26px) */}
              <div className="tl-ruler" onPointerDown={(ev) => startDrag(ev, 'seek')}>
                <PrecisionTimeRuler
                  duration={d}
                  width={width}
                  tick={tick}
                  beats={beatTargets}
                  bars={e.audioPro?.bars}
                />
              </div>

              {/* Social Overlays Lane — strictly on demand */}
              {hasSocialTrack && (
                <div
                  className={'tl-lane-row compact' + (socialHidden ? ' muted' : '')}
                  aria-label="Social overlay track"
                >
                  {socialOverlays.map((ov) => {
                    const tpl = getSocialTemplateById(ov.templateId)
                    const selected = socialOverlayStore.getSelectedId() === ov.id
                    return (
                      <div
                        key={ov.id}
                        className={'tl-pill-clip social' + (selected ? ' selected' : '')}
                        style={{
                          left: pct(ov.startTime),
                          width: pct(Math.min(ov.duration, Math.max(0.2, d - ov.startTime))),
                        }}
                        title={`${tpl?.name ?? ov.templateId} (${ov.duration.toFixed(1)}s)`}
                        onPointerDown={(ev) =>
                          startSocialDrag(ev, 'social-move', ov.id, ov.startTime, ov.duration)
                        }
                        onClick={(ev) => {
                          ev.stopPropagation()
                          setVideoSelected(false)
                          seek(ov.startTime + Math.min(ov.duration * 0.4, 0.5))
                          c.onSelectSocialOverlay?.(ov.id)
                        }}
                      >
                        <ShareNetwork size={12} weight="bold" className="shrink-0" />
                        <span className="tl-pill-clip-title">{tpl?.name ?? 'Social Overlay'}</span>
                        <span
                          className="tl-clip-handle left"
                          onPointerDown={(ev) =>
                            startSocialDrag(ev, 'social-start', ov.id, ov.startTime, ov.duration)
                          }
                        />
                        <span
                          className="tl-clip-handle right"
                          onPointerDown={(ev) =>
                            startSocialDrag(ev, 'social-end', ov.id, ov.startTime, ov.duration)
                          }
                        />
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Captions Lane — strictly on demand */}
              {hasCaptionsTrack && (
                <div
                  className={'tl-lane-row compact' + (!e.captions ? ' muted' : '')}
                  aria-label="Captions track"
                >
                  {captionPhrases.map((phrase) => (
                    <button
                      key={phrase.id}
                      type="button"
                      className="tl-pill-clip caption"
                      style={{
                        left: pct(phrase.start),
                        width: pct(Math.min(phrase.end - phrase.start, Math.max(0.2, d - phrase.start))),
                      }}
                      title={phrase.text}
                      onPointerDown={(ev) => ev.stopPropagation()}
                      onClick={(ev) => {
                        ev.stopPropagation()
                        if (captionsLocked) return
                        setVideoSelected(false)
                        seek(phrase.start + 0.05)
                        c.onOpenCaptions?.()
                      }}
                    >
                      <ClosedCaptioning size={12} weight="bold" className="shrink-0" />
                      <span className="tl-pill-clip-title">&ldquo;{phrase.text}&rdquo;</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Row 3: V1 Main Video Lane (56px) — Independent Video Clip Block (NO multi-track white box!) */}
              <div
                className={'tl-lane-row video' + (videoHidden ? ' muted' : '')}
                onContextMenu={openVideoContextMenu}
              >
                {/* Dimmed full-source filmstrip reference under trimmed regions */}
                <div className="tl-v1-source-ghost" aria-hidden="true" />

                {/* Independent V1 Clip Block (h-[52px] centered inside 56px lane) */}
                <div
                  className={'tl-video-clip' + (videoSelected ? ' selected' : '')}
                  style={{ left: pct(start), width: pct(Math.max(0.05, end - start)) }}
                  onPointerDown={(ev) => startDrag(ev, 'slide')}
                  onClick={(ev) => {
                    ev.stopPropagation()
                    setVideoSelected(true)
                    audioEngineStore.setSelectedClipId(null)
                  }}
                >
                  <div className="tl-video-thumbs">
                    {Array.from({ length: thumbCount }, (_, i) => {
                      const ratio = (start + ((i + 0.5) / thumbCount) * (end - start)) / Math.max(0.01, d)
                      const idx = clamp(Math.floor(ratio * info.thumbs.length), 0, Math.max(0, info.thumbs.length - 1))
                      return (
                        <img
                          key={i}
                          alt=""
                          draggable={false}
                          src={info.thumbs[idx]}
                        />
                      )
                    })}
                  </div>

                  {/* Subtle 16px top translucent header strip */}
                  <div className="tl-video-clip-bar">
                    <span className="tl-video-clip-name">{clipNameLabel}</span>
                    <span className="tl-video-clip-dur tabular">{clipDurLabel}</span>
                  </div>

                  {/* Inline embedded audio waveform inside video clip (right-click to detach) */}
                  {info.audio && info.peaks.length > 0 && (
                    <div className="tl-video-inline-wave" aria-hidden="true">
                      <DenseVideoWave
                        peaks={info.peaks}
                        width={(width * (end - start)) / Math.max(0.1, d)}
                        muted={e.muted}
                      />
                    </div>
                  )}

                  {/* Embedded 7px slim vertical trim handles (left & right) */}
                  {(['start', 'end'] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      role="slider"
                      aria-orientation="horizontal"
                      aria-label={side === 'start' ? 'Trim video start' : 'Trim video end'}
                      aria-valuemin={side === 'start' ? 0 : start + 1 / fps}
                      aria-valuemax={side === 'start' ? end - 1 / fps : d}
                      aria-valuenow={e.range[side]}
                      aria-valuetext={time(e.range[side])}
                      className={'tl-clip-handle ' + (side === 'start' ? 'left' : 'right')}
                      onPointerDown={(ev) => startDrag(ev, side)}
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
                                : e.range[side] +
                                  (['ArrowLeft', 'ArrowDown', 'PageDown'].includes(ev.key) ? -1 : 1) *
                                    (ev.key.startsWith('Page') ? 5 : 1 / fps)
                          set({
                            range: {
                              ...e.range,
                              [side]:
                                side === 'start'
                                  ? clamp(v, 0, end - 1 / fps)
                                  : clamp(v, start + 1 / fps, d),
                            },
                          })
                        }
                      }}
                    />
                  ))}
                </div>

                {/* Saved sub-clip jump marks scoped cleanly inside V1 */}
                {e.clips.map((r, i) => (
                  <button
                    key={r.id}
                    type="button"
                    className="tl-v1-cut-mark"
                    aria-label={'Select saved clip ' + (i + 1) + ' ' + r.name}
                    title={r.name}
                    style={{ left: pct(r.start), width: pct(r.end - r.start) }}
                    onPointerDown={(ev) => ev.stopPropagation()}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      c.select(r)
                    }}
                  />
                ))}
              </div>

              {/* Divider & occupied audio lanes — strictly on demand */}
              {hasOccupiedAudioTracks && (
                <>
                  <div className="tl-va-divider" aria-hidden="true" />
                  <AudioTrackLanes
                    duration={d}
                    width={width}
                    playhead={t}
                    rangeStart={start}
                    rangeEnd={end}
                    snapEnabled={snapOn}
                    onSelectClip={(clipId) => {
                      setVideoSelected(false)
                      c.onSelectAudioClip?.(clipId)
                    }}
                    onPersistAudio={() => c.onPersistAudio?.()}
                  />
                </>
              )}

              {/* Pro Playhead: 11x13 inverted-pentagon cap + razor-sharp 1px vertical line */}
              <div className="tl-playhead" style={{ left: pct(t) }}>
                <div
                  className="tl-playhead-cap"
                  onPointerDown={(ev) => startDrag(ev, 'seek')}
                  title="Drag playhead"
                />
                <div className="tl-playhead-line" aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>
        </>
      )}

      {ctxMenu && (
        <div
          className="timeline-ctx-menu"
          role="menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onPointerDown={(ev) => ev.stopPropagation()}
        >
          <button
            type="button"
            disabled={!info.audio}
            onClick={() => {
              setCtxMenu(null)
              c.onDetachVideoAudio?.()
            }}
          >
            <Waveform size={14} weight="regular" />
            <span>Detach Audio to Track</span>
          </button>
          <button
            type="button"
            disabled={!info.audio}
            onClick={() => {
              setCtxMenu(null)
              set({ muted: !e.muted })
            }}
          >
            {e.muted ? <SpeakerHigh size={14} /> : <SpeakerSlash size={14} />}
            <span>{e.muted ? 'Unmute Video Audio' : 'Mute Video Audio'}</span>
          </button>
        </div>
      )}
    </section>
  )
}
