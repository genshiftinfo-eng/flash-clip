'use client'
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  CircleNotch,
  ClosedCaptioning,
  Export,
  FilmSlate,
  FolderSimple,
  Key,
  MagicWand,
  Plus,
  Rows,
  Scissors,
  SidebarSimple,
  SlidersHorizontal,
  TerminalWindow,
  Waveform,
  X,
} from '@phosphor-icons/react'
import { download } from '../../../packages/storage'
import { task } from '../../../packages/media-core/client'
import { createColorPreset, DEFAULT_COLOR_GRADE } from '../../../packages/media-core/colorStudio'
import { createSpeedRampPreset } from '../../../packages/media-core/speedRamp'
import { splitWords } from '../../../packages/caption-engine'
import { basename, clamp, type Format, type Range } from '../../../packages/shared/model'
import { Icon, Modal, type Controls, type Popup, type RailTool, type Tool } from './common'
import { extension, useMedia } from './useMedia'
import { QlipixLogo } from './components/QlipixLogo'
import { consumePendingIntent } from './lib/pendingMedia'
import { Viewer } from './Viewer'
import { Timeline } from './Timeline'
import { Downloads } from './Downloads'
import { Media, Trim, SavedClips, AudioPanel, Frame } from './Tools'
import { Captions } from './Captions'
import { ColorStudioPanel } from './ColorStudioPanel'
import { VisualsPanel } from './VisualsPanel'
import { DirectorPanel } from './DirectorPanel'
import { parseLocalDirectorPrompt } from '../../../packages/ai/director'
import { ExportDialog, ImportDialog, Record, CommandMenu } from './Dialogs'
import { getToolBySlug, resolveToolSlugFromLocation } from './seo/toolsRegistry'
import { useSeoHead } from './seo/SeoEngine'
import type { ExportPreset } from '../../../packages/media-core/capabilities'

const RAIL_TOOLS: readonly { id: RailTool; label: string; icon: typeof FolderSimple }[] = [
  { id: 'Media', label: 'Media', icon: FolderSimple },
  { id: 'Trim', label: 'Edit', icon: Scissors },
  { id: 'Captions', label: 'Captions', icon: ClosedCaptioning },
  { id: 'Visuals', label: 'Visuals', icon: MagicWand },
  { id: 'Color', label: 'Color', icon: SlidersHorizontal },
  { id: 'Audio', label: 'Audio', icon: Waveform },
]

const DRAWER_DEFAULT = 272
const DRAWER_MIN = 220
const DRAWER_MAX = 420
const TIMELINE_DEFAULT = 220
const TIMELINE_MIN = 140
const TIMELINE_MAX = 440
const TIMELINE_COLLAPSED_HEIGHT = 40
const SPEED_OPTIONS = ['0.5', '1', '1.5', '2'] as const

function readStoredNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
    if (!raw) return fallback
    const n = Number(raw)
    return Number.isFinite(n) ? clamp(Math.round(n), min, max) : fallback
  } catch {
    return fallback
  }
}

function readStoredBool(key: string, fallback: boolean): boolean {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
    if (raw === 'true') return true
    if (raw === 'false') return false
    return fallback
  } catch {
    return fallback
  }
}

function writeStorage(key: string, value: string) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
  } catch {
    /* ignore restricted storage */
  }
}

function mapToRailTool(tab: Tool): RailTool {
  if (tab === 'Downloads') return 'Media'
  if (tab === 'AI Clips') return 'Director'
  if (tab === 'Exports') return 'Trim'
  return tab
}

export default function Studio({ initialToolSlug }: { initialToolSlug?: string } = {}) {
  const [message, notify] = useState(''),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const toast = useCallback((s: string) => {
    notify(s)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => notify(''), 5000)
  }, [])

  const m = useMedia(toast),
    asset = m.project?.asset,
    e = m.project?.edit

  const initialTool = getToolBySlug(initialToolSlug)
  const [activeToolSlug, setActiveToolSlug] = useState<string | null>(initialTool?.slug ?? null)
  const activeTool = getToolBySlug(activeToolSlug)
  useSeoHead(activeTool)

  const [railTab, setRailTab] = useState<RailTool>(
    initialTool ? mapToRailTool(initialTool.railTab) : 'Trim',
  )
  const [drawerOpen, setDrawerOpen] = useState<boolean>(true)
  const [drawerWidth, setDrawerWidth] = useState<number>(DRAWER_DEFAULT)
  const [timelineHeight, setTimelineHeight] = useState<number>(TIMELINE_DEFAULT)
  const [timelineCollapsed, setTimelineCollapsed] = useState<boolean>(false)
  const [draggingV, setDraggingV] = useState<boolean>(false)
  const [draggingH, setDraggingH] = useState<boolean>(false)

  const [mediaSubTab, setMediaSubTab] = useState<'files' | 'links'>('files')
  const [captionsInitialTab, setCaptionsInitialTab] = useState<string | undefined>(
    initialTool?.inspectorTarget === 'kinetic-captions' ? 'Kinetic' : undefined,
  )
  const [exportInitialTab, setExportInitialTab] = useState<'export' | 'history'>('export')

  const [popup, modal] = useState<Popup>(null)
  const [loop, setLoop] = useState(false)
  const [t, update] = useState(0)
  const [playing, play] = useState(false)
  const [speed, setSpeed] = useState<(typeof SPEED_OPTIONS)[number]>('1')
  const [stageZoom, setStageZoom] = useState<'fit' | '100'>('fit')
  const [drop, drag] = useState(false)
  const [format, output] = useState<Format>('MP4')
  const [exportPreset, setExportPreset] = useState<ExportPreset | null>(null)
  const [alphaPreview, setAlphaPreview] = useState(false)
  const [splitCompare, setSplitCompare] = useState(false)
  const [eraseId, erase] = useState('')
  const [titleDraft, setTitleDraft] = useState('')
  const [commandInput, setCommandInput] = useState('')

  const commandRef = useRef<HTMLInputElement>(null)
  const viewerRef = useRef<HTMLElement>(null)
  const workspaceRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLDivElement>(null)

  const [isMobile, setIsMobile] = useState<boolean>(false)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    const sync = () => setIsMobile(mq.matches)
    sync()
    mq.addEventListener('change', sync)

    setDrawerWidth(readStoredNumber('flash-clip-drawer-width', DRAWER_DEFAULT, DRAWER_MIN, DRAWER_MAX))
    const params = new URLSearchParams(window.location.search)
    const hasExplicitDrawer = Boolean(
      params.get('tool') || params.get('panel') || params.get('template') || window.location.hash === '#captions',
    )
    if (mq.matches) {
      setDrawerOpen(hasExplicitDrawer)
      setTimelineHeight(176)
      setTimelineCollapsed(false)
    } else {
      setDrawerOpen(readStoredBool('flash-clip-drawer-open', true))
      setTimelineHeight(
        readStoredNumber('flash-clip-timeline-height', TIMELINE_DEFAULT, TIMELINE_MIN, TIMELINE_MAX),
      )
      setTimelineCollapsed(readStoredBool('flash-clip-timeline-collapsed', false))
    }

    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (asset?.name) setTitleDraft(basename(asset.name))
  }, [asset?.id, asset?.name])

  const updateDrawerOpen = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setDrawerOpen((prev) => {
      const value = typeof next === 'function' ? next(prev) : next
      writeStorage('flash-clip-drawer-open', String(value))
      return value
    })
  }, [])

  const updateTimelineCollapsed = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setTimelineCollapsed((prev) => {
      const value = typeof next === 'function' ? next(prev) : next
      writeStorage('flash-clip-timeline-collapsed', String(value))
      return value
    })
  }, [])

  const enterEditor = useCallback(() => {
    /* Dedicated /editor route is always in editor mode */
  }, [])

  const exitToHome = useCallback(() => {
    if (!extension && typeof window !== 'undefined') {
      window.location.href = '/'
    }
  }, [])

  const showExport = useCallback(
    (f: Format = 'MP4', preset: ExportPreset | null = null, tab: 'export' | 'history' = 'export') => {
      video.current?.pause()
      setExportPreset(preset)
      output(preset?.format ?? f)
      setExportInitialTab(tab)
      modal('export')
    },
    [],
  )

  const openToolTab = useCallback(
    (nextTab: Tool) => {
      if (nextTab === 'Exports') {
        showExport('MP4', null, 'export')
        return
      }
      if (nextTab === 'Downloads') {
        setRailTab('Media')
        setMediaSubTab('links')
        updateDrawerOpen(true)
        return
      }
      if (nextTab === 'AI Clips') {
        setRailTab('Director')
        updateDrawerOpen(true)
        return
      }
      setRailTab(mapToRailTool(nextTab))
      updateDrawerOpen(true)
    },
    [showExport, updateDrawerOpen],
  )

  const pendingTemplateRef = useRef<number | null>(null)
  const intentHandledRef = useRef(false)

  useEffect(() => {
    if (extension && location.hash === '#youtube' && asset) {
      modal('import')
    }
  }, [asset?.id])

  useEffect(() => {
    function applyPillarParam(raw: string | null) {
      if (!raw) return false
      const key = raw.toLowerCase()
      const pillarMap: Record<string, RailTool> = {
        director: 'Director',
        ai: 'Director',
        timeline: 'Trim',
        trim: 'Trim',
        edit: 'Trim',
        visuals: 'Visuals',
        effects: 'Visuals',
        frame: 'Frame',
        color: 'Color',
        captions: 'Captions',
        audio: 'Audio',
        export: 'Audio',
        media: 'Media',
        clips: 'Clips',
      }
      if (key === 'downloads') {
        setRailTab('Media')
        setMediaSubTab('links')
        updateDrawerOpen(true)
        return true
      }
      const mapped = pillarMap[key]
      if (mapped) {
        setRailTab(mapped)
        updateDrawerOpen(true)
        return true
      }
      return false
    }

    function syncLocation() {
      const params = new URLSearchParams(window.location.search)
      const toolParam = params.get('tool')
      const panelParam = params.get('panel')

      if (applyPillarParam(toolParam) || applyPillarParam(panelParam)) {
        return
      }

      const resolved = resolveToolSlugFromLocation(window.location.pathname, window.location.search)
      if (resolved) {
        const found = getToolBySlug(resolved)
        if (found) {
          setActiveToolSlug(found.slug)
          if (found.railTab === 'Exports') {
            setRailTab('Trim')
            updateDrawerOpen(true)
            modal('export')
          } else {
            openToolTab(found.railTab)
          }
        }
      } else if (!initialToolSlug) {
        setActiveToolSlug(null)
      }
    }

    function route() {
      const h = window.location.hash
      if (h === '#captions') {
        setCaptionsInitialTab('Style')
        openToolTab('Captions')
      } else if (h === '#downloads') {
        openToolTab('Downloads')
      } else if (h === '#youtube') {
        modal('import')
      }
    }

    syncLocation()
    route()

    if (!intentHandledRef.current) {
      intentHandledRef.current = true
      const params = new URLSearchParams(window.location.search)
      const intent = consumePendingIntent()

      const tplParam = params.get('template')
      const tplId =
        intent?.kind === 'template'
          ? intent.styleId
          : tplParam !== null && Number.isInteger(Number(tplParam))
            ? Number(tplParam)
            : null
      if (tplId !== null) {
        pendingTemplateRef.current = tplId
        setCaptionsInitialTab('Style')
        setRailTab('Captions')
        updateDrawerOpen(true)
      }

      const actionParam = params.get('action')
      if (intent?.kind === 'action' && intent.action === 'record') {
        modal('record')
      } else if (actionParam === 'record') {
        modal('record')
      } else if (intent?.kind === 'files' && intent.files.length) {
        void ingest(intent.files)
      } else if (intent?.kind === 'url' && intent.url) {
        void ingest([intent.url])
      } else if (params.get('url')) {
        void ingest([params.get('url')!])
      } else if (intent?.kind === 'project') {
        if (intent.projectId === 'sample') void m.loadSample(false)
        else void m.open(intent.projectId).catch((err) => toast(String(err)))
      } else if (params.get('project')) {
        const pid = params.get('project')!
        if (pid === 'sample') void m.loadSample(false)
        else void m.open(pid).catch((err) => toast(String(err)))
      }
    }

    window.addEventListener('hashchange', route)
    window.addEventListener('popstate', syncLocation)
    return () => {
      window.removeEventListener('hashchange', route)
      window.removeEventListener('popstate', syncLocation)
    }
  }, [initialToolSlug, openToolTab, updateDrawerOpen])

  useEffect(() => {
    if (pendingTemplateRef.current === null || !asset || !e) return
    const styleId = pendingTemplateRef.current
    pendingTemplateRef.current = null
    const seededWords = e.words.length
      ? e.words
      : splitWords('Above the horizon. Chase the light.', {
          start: Math.max(0, e.range.start),
          end: Math.min(e.range.end, Math.max(e.range.start + 4, 12)),
        })
    m.patch({
      words: seededWords,
      style: styleId,
      captions: true,
      kinetic: undefined,
    })
  }, [asset?.id, e])

  const video = useRef<HTMLVideoElement>(null),
    files = useRef<HTMLInputElement>(null),
    end = useRef(0),
    start = useRef(0),
    loopRef = useRef(loop)
  end.current = e?.range.end || 0
  start.current = e?.range.start || 0
  loopRef.current = loop

  const seek = (x: number) => {
    const v = video.current
    if (v && asset) {
      v.pause()
      v.currentTime = clamp(x, 0, asset.info.duration)
      update(v.currentTime)
    }
  }

  const frameCache = useRef<{ asset: string; times: number[] }>({ asset: '', times: [] })
  const steps = useRef(Promise.resolve())
  function step(direction: number) {
    const v = video.current
    if (!v || !asset) return
    v.pause()
    steps.current = steps.current
      .then(async () => {
        if (video.current !== v || !v.paused) return
        const stamp = v.currentTime
        const lookup = (times: number[]) =>
          direction > 0 ? times.find((x) => x > stamp + 0.00005) : times.findLast((x) => x < stamp - 0.00005)
        let next = frameCache.current.asset === asset.id ? lookup(frameCache.current.times) : undefined
        if (next === undefined) {
          const times = await task<number[]>({ op: 'frames', file: await m.getFile(), stamp })
          frameCache.current = { asset: asset.id, times }
          next = lookup(times)
        }
        if (video.current === v && v.paused && v.currentTime === stamp)
          seek(next ?? (direction > 0 ? asset.info.duration : 0))
      })
      .catch(() => {
        if (video.current === v) {
          seek(v.currentTime + direction / asset.info.fps)
        }
      })
  }

  const select = ({ start, end }: Range) => {
    m.patch({ range: { start, end } })
    seek(start)
  }

  const toggle = () => {
    const v = video.current
    if (!v || !e) return
    if (!v.paused) {
      v.pause()
      return
    }
    if (v.currentTime < e.range.start || v.currentTime >= e.range.end - 0.001) v.currentTime = e.range.start
    v.play().catch((err) => {
      if (err.name !== 'AbortError') toast('Cannot play this media format.')
    })
  }

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(speed)
    setSpeed(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length])
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen()
    } else {
      viewerRef.current?.requestFullscreen().catch(() => toast('Fullscreen unavailable.'))
    }
  }

  useEffect(() => {
    const v = video.current
    if (!v || !asset) return
    let frame = 0
    const init = () => {
      const time = asset.id === 'sample' ? 8.2 : start.current
      v.currentTime = time
      update(time)
    }
    const run = () => {
      if (v.paused) return
      if (v.currentTime >= end.current) {
        if (loopRef.current) v.currentTime = start.current
        else {
          v.pause()
          v.currentTime = end.current
          update(v.currentTime)
          return
        }
      }
      update(v.currentTime)
      frame = requestAnimationFrame(run)
    }
    const begin = () => {
      play(true)
      cancelAnimationFrame(frame)
      run()
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      play(false)
      update(v.currentTime)
    }
    const ended = () => {
      if (loopRef.current) {
        v.currentTime = start.current
        void v.play()
      }
    }
    v.addEventListener('play', begin)
    v.addEventListener('pause', stop)
    v.addEventListener('ended', ended)
    if (v.readyState >= 1) init()
    else v.addEventListener('loadedmetadata', init)
    play(false)
    return () => {
      cancelAnimationFrame(frame)
      v.removeEventListener('play', begin)
      v.removeEventListener('pause', stop)
      v.removeEventListener('loadedmetadata', init)
      v.removeEventListener('ended', ended)
    }
  }, [asset?.id])

  useEffect(() => {
    const audio = () => showExport('M4A')
    window.addEventListener('extract-audio', audio)
    return () => window.removeEventListener('extract-audio', audio)
  }, [showExport])

  const pick = () => files.current?.click()
  const ingest = (items: (File | string)[]) => {
    if (!items.length || m.busy) return
    video.current?.pause()
    enterEditor()
    modal(null)
    openToolTab('Trim')
    return m.importMedia(items)
  }

  function mark(side: keyof Range) {
    if (!e || !asset) return
    const r = { ...e.range, [side]: t }
    if (r.end - r.start < 1 / asset.info.fps - 0.0001) return toast('Start must precede end.')
    m.patch({ range: r })
  }

  const save = (split = false) => {
    if (!e || !asset) return
    const { start, end } = e.range
    if (split && Math.min(t - start, end - t) < 1 / asset.info.fps - 0.0001)
      return toast('Place playhead inside selection.')
    const ranges = split
      ? [
          { start, end: t },
          { start: t, end },
        ]
      : [e.range]
    const clips = ranges.map((r, i) => ({
      ...r,
      name: 'Clip ' + String(e.clips.length + i + 1).padStart(2, '0'),
      id: crypto.randomUUID(),
    }))
    m.patch({ clips: [...e.clips, ...clips] })
    toast(split ? 'Split into two clips.' : 'Saved to clips.')
  }

  const runDirectorCommand = (raw: string) => {
    const q = raw.trim().toLowerCase()
    if (!q || !e || !asset) return
    const parsed = parseLocalDirectorPrompt(raw, e, asset.info.duration)
    if (parsed) {
      m.patch(parsed.patch)
      toast(`${parsed.summary} (Ctrl+Z to undo)`)
      setCommandInput('')
      return
    }
    if (q.includes('9:16') || q.includes('vertical') || q.includes('reel') || q.includes('short')) {
      m.patch({ frame: { ...e.frame, ratio: '9:16', mode: 'Fill' } })
      setRailTab('Frame')
      updateDrawerOpen(true)
      toast('Framed to 9:16 vertical.')
    } else if (q.includes('16:9') || q.includes('landscape') || q.includes('wide')) {
      m.patch({ frame: { ...e.frame, ratio: '16:9' } })
      setRailTab('Frame')
      updateDrawerOpen(true)
      toast('Framed to 16:9.')
    } else if (q.includes('1:1') || q.includes('square')) {
      m.patch({ frame: { ...e.frame, ratio: '1:1', mode: 'Fill' } })
      setRailTab('Frame')
      updateDrawerOpen(true)
      toast('Framed to 1:1 square.')
    } else if (q.includes('kodak') || q.includes('film') || q.includes('cinema')) {
      m.patch({ colorGrade: createColorPreset('kodak-500t') })
      setRailTab('Color')
      updateDrawerOpen(true)
      toast('Applied Kodak 500T grade.')
    } else if (q.includes('noir') || q.includes('b&w') || q.includes('mono')) {
      m.patch({ colorGrade: createColorPreset('noir-tri-x') })
      setRailTab('Color')
      updateDrawerOpen(true)
      toast('Applied Noir Tri-X grade.')
    } else if (q.includes('teal') || q.includes('orange') || q.includes('fuji')) {
      m.patch({ colorGrade: createColorPreset('fuji-2383') })
      setRailTab('Color')
      updateDrawerOpen(true)
      toast('Applied Fuji 2383 grade.')
    } else if (q.includes('color') || q.includes('lut') || q.includes('grade')) {
      setRailTab('Color')
      updateDrawerOpen(true)
    } else if (q.includes('whip') || q.includes('ramp') || q.includes('speed')) {
      m.patch({ speedRamp: createSpeedRampPreset('flash-whip') })
      setRailTab('Trim')
      updateDrawerOpen(true)
      toast('Applied Flash Whip speed ramp.')
    } else if (q.includes('slow')) {
      m.patch({ speedRamp: createSpeedRampPreset('hero-slowmo') })
      setRailTab('Trim')
      updateDrawerOpen(true)
      toast('Applied Hero Slow-Mo ramp.')
    } else if (q.includes('split')) {
      save(true)
    } else if (q.includes('mute') || q.includes('unmute')) {
      if (asset.info.audio) {
        const nextMuted = q.includes('unmute') ? false : !e.muted
        m.patch({ muted: nextMuted })
        toast(nextMuted ? 'Audio muted.' : 'Audio unmuted.')
      }
    } else if (q.includes('caption') || q.includes('subtitle') || q.includes('transcribe')) {
      setRailTab('Captions')
      updateDrawerOpen(true)
    } else if (q.includes('audio') || q.includes('beat') || q.includes('voice')) {
      setRailTab('Audio')
      updateDrawerOpen(true)
    } else if (q.includes('export') || q.includes('render') || q.includes('4k')) {
      showExport('MP4', null, 'export')
    } else if (q.includes('reset')) {
      m.patch({
        colorGrade: DEFAULT_COLOR_GRADE,
        frame: { ...e.frame, ratio: 'Original', zoom: 1, x: 0, y: 0 },
      })
      toast('Reset frame and color.')
    } else {
      setRailTab('Director')
      updateDrawerOpen(true)
      toast('Opened AI Director.')
    }
    setCommandInput('')
    commandRef.current?.blur()
  }

  const startVerticalResize = (ev: ReactPointerEvent<HTMLDivElement>) => {
    ev.preventDefault()
    const el = ev.currentTarget
    el.setPointerCapture(ev.pointerId)
    setDraggingV(true)
    if (!drawerOpen) updateDrawerOpen(true)

    const onMove = (moveEv: PointerEvent) => {
      const box = workspaceRef.current?.getBoundingClientRect()
      if (!box) return
      const next = clamp(Math.round(moveEv.clientX - box.left - 52), DRAWER_MIN, DRAWER_MAX)
      setDrawerWidth(next)
    }
    const onEnd = () => {
      setDraggingV(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      setDrawerWidth((w) => {
        writeStorage('flash-clip-drawer-width', String(w))
        return w
      })
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
  }

  const startHorizontalResize = (ev: ReactPointerEvent<HTMLDivElement>) => {
    ev.preventDefault()
    const el = ev.currentTarget
    el.setPointerCapture(ev.pointerId)
    setDraggingH(true)
    if (timelineCollapsed) updateTimelineCollapsed(false)

    const onMove = (moveEv: PointerEvent) => {
      const box = mainRef.current?.getBoundingClientRect()
      if (!box) return
      const maxH = Math.min(TIMELINE_MAX, Math.max(TIMELINE_MIN, Math.round(box.height * 0.58)))
      const next = clamp(Math.round(box.bottom - moveEv.clientY), TIMELINE_MIN, maxH)
      setTimelineHeight(next)
    }
    const onEnd = () => {
      setDraggingH(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      setTimelineHeight((h) => {
        writeStorage('flash-clip-timeline-height', String(h))
        return h
      })
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
  }

  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || !asset || !e || popup || m.busy) return
      const k = ev.key.toLowerCase(),
        mod = ev.ctrlKey || ev.metaKey
      if (mod && k === 'k') {
        ev.preventDefault()
        commandRef.current?.focus()
        commandRef.current?.select()
        return
      }
      if (ev.target instanceof HTMLElement && ev.target.matches('input,textarea,select,[contenteditable]'))
        return
      if (mod) {
        if (k === 'z') m.history(!ev.shiftKey)
        else if (k === 'i') modal('import')
        else if (k === 'e') showExport()
        else return
      } else if (k === '\\') {
        updateDrawerOpen((v) => !v)
      } else if (k === 't') {
        updateTimelineCollapsed((v) => !v)
      } else if (k === ' ') {
        if (ev.target instanceof HTMLButtonElement && ev.target.matches(':focus-visible')) return
        toggle()
      } else if (k === 'arrowleft' || k === 'arrowright') {
        if (ev.shiftKey) seek(t + (k === 'arrowleft' ? -5 : 5))
        else step(k === 'arrowleft' ? -1 : 1)
      } else if (k === 'i' || k === 'o') mark(k === 'i' ? 'start' : 'end')
      else if (k === 'home' || k === 'end') seek(k === 'home' ? e.range.start : e.range.end)
      else if (k === 'm' && asset.info.audio) m.patch({ muted: !e.muted })
      else if (k === 'l') setLoop(!loop)
      else if (k === 'a' || k === 's') save(k === 's')
      else if (k === '?') modal('command')
      else return
      ev.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const hiddenFileInput = (
    <input
      type="file"
      ref={files}
      hidden
      multiple
      accept="video/*,.mov,.mkv,.m4v,.ts"
      onChange={(ev) => {
        ingest([...(ev.target.files || [])])
        ev.target.value = ''
      }}
    />
  )

  const busyModal = m.busy && (
    <Modal title={m.busy.status} close={m.cancel}>
      <div className="row">
        <CircleNotch size={18} weight="regular" className="spin" />
        {m.busy.fraction !== undefined && (
          <>
            <progress aria-label={m.busy.status} max="1" value={m.busy.fraction} />
            <span>{Math.round(m.busy.fraction * 100)}%</span>
          </>
        )}
      </div>
      <button type="button" className="secondary wide" onClick={m.cancel}>
        Cancel
      </button>
    </Modal>
  )

  const toastBanner = message && (
    <div role="status" className="toast">
      <span>{message}</span>
      <Icon label="Dismiss" onClick={() => notify('')}>
        <X size={14} weight="regular" />
      </Icon>
    </div>
  )

  if (!asset || !e) {
    return (
      <main className="editor-shell">
        {hiddenFileInput}
        <header className="editor-topbar">
          <div className="topbar-left">
            <a href="/" className="editor-brand-link" aria-label="Qlipix home">
              <QlipixLogo size={18} />
            </a>
          </div>
          <div />
          <div />
        </header>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 16,
          }}
        >
          <CircleNotch size={20} weight="regular" className="spin" />
          <button type="button" className="secondary" onClick={pick}>
            Open video
          </button>
        </div>
        {busyModal}
        {toastBanner}
      </main>
    )
  }

  const c: Controls = { asset, e, t, seek, set: m.patch, select, tool: openToolTab, toast, modal }

  const previewRange = (r: Range) => {
    select(r)
    end.current = r.end
    start.current = r.start
    const v = video.current
    if (v) {
      v.currentTime = r.start
      void v.play().catch(() => toast('Press Space to play.'))
    }
  }

  const exportJobs = m.jobs.filter((j) => j.source !== 'download')
  const effectiveTimelineHeight = timelineCollapsed ? TIMELINE_COLLAPSED_HEIGHT : timelineHeight

  return (
    <main
      className="editor-shell"
      onDragOver={(ev) => {
        ev.preventDefault()
        drag(true)
      }}
      onDragLeave={(ev) => {
        if (!ev.relatedTarget) drag(false)
      }}
      onDrop={(ev) => {
        ev.preventDefault()
        drag(false)
        ingest([...ev.dataTransfer.files])
      }}
    >
      {hiddenFileInput}

      <header className="editor-topbar">
        <div className="topbar-left">
          <a
            href="/"
            className="editor-brand-link"
            aria-label="Qlipix home"
            onClick={(ev) => {
              if (!extension) {
                ev.preventDefault()
                video.current?.pause()
                exitToHome()
              }
            }}
          >
            <QlipixLogo size={18} />
          </a>
          <span className="editor-crumb-sep" aria-hidden="true">
            /
          </span>
          <input
            type="text"
            aria-label="Project title"
            className="topbar-title-input"
            size={Math.max(8, titleDraft.length + 1)}
            value={titleDraft}
            onChange={(ev) => setTitleDraft(ev.target.value)}
            onBlur={() => {
              if (titleDraft.trim()) m.rename(titleDraft)
              else setTitleDraft(basename(asset.name))
            }}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') ev.currentTarget.blur()
              if (ev.key === 'Escape') {
                setTitleDraft(basename(asset.name))
                ev.currentTarget.blur()
              }
            }}
          />
        </div>

        <form
          className="topbar-command"
          onSubmit={(ev) => {
            ev.preventDefault()
            runDirectorCommand(commandInput)
          }}
        >
          <TerminalWindow size={15} weight="regular" color="#7E8890" />
          <input
            ref={commandRef}
            type="text"
            aria-label="Ask AI to edit"
            placeholder="Ask AI to edit..."
            value={commandInput}
            onChange={(ev) => setCommandInput(ev.target.value)}
            onKeyDown={(ev) => {
              if (ev.key === 'Escape') {
                setCommandInput('')
                ev.currentTarget.blur()
              }
            }}
          />
          <kbd>⌘K</kbd>
        </form>

        <div className="topbar-right">
          <Icon
            label="Toggle drawer (\)"
            on={drawerOpen}
            onClick={() => updateDrawerOpen((v) => !v)}
          >
            <SidebarSimple
              size={18}
              weight={drawerOpen ? 'duotone' : 'regular'}
              color={drawerOpen ? '#F1F4F6' : '#7E8890'}
            />
          </Icon>
          <Icon
            label="Toggle timeline (T)"
            on={!timelineCollapsed}
            onClick={() => updateTimelineCollapsed((v) => !v)}
          >
            <Rows
              size={18}
              weight={!timelineCollapsed ? 'duotone' : 'regular'}
              color={!timelineCollapsed ? '#F1F4F6' : '#7E8890'}
            />
          </Icon>
          <Icon label="Workspace & shortcuts" onClick={() => modal('command')}>
            <Key size={18} weight="regular" color="#7E8890" />
          </Icon>
          <button type="button" className="topbar-ghost-btn" onClick={() => modal('import')}>
            <Plus size={15} weight="regular" />
            Import
          </button>
          <button
            type="button"
            className="topbar-export-btn"
            onClick={() => showExport('MP4', null, 'export')}
          >
            <Export size={15} weight="regular" />
            Export
          </button>
        </div>
      </header>

      <div className="editor-workspace" ref={workspaceRef}>
        <nav className="editor-rail" aria-label="Tools">
          {RAIL_TOOLS.map(({ id, label, icon: Glyph }) => {
            const isEditGroup = id === 'Trim' && (railTab === 'Trim' || railTab === 'Frame' || railTab === 'Clips')
            const active = drawerOpen && (railTab === id || isEditGroup)
            return (
              <button
                key={id}
                type="button"
                className={'editor-rail-btn' + (active ? ' current' : '')}
                aria-expanded={active}
                aria-controls="editor-drawer"
                title={label}
                onClick={() => {
                  if (active) {
                    updateDrawerOpen(false)
                  } else {
                    setRailTab(id)
                    updateDrawerOpen(true)
                  }
                }}
              >
                <Glyph
                  size={18}
                  weight={active ? 'duotone' : 'regular'}
                  color={active ? '#F1F4F6' : '#7E8890'}
                />
                <span>{label}</span>
              </button>
            )
          })}
        </nav>

        {isMobile && drawerOpen && (
          <div
            className="editor-drawer-backdrop"
            aria-hidden="true"
            onClick={() => updateDrawerOpen(false)}
          />
        )}

        <aside
          id="editor-drawer"
          className={
            'editor-drawer' + (draggingV ? ' dragging' : '') + (!drawerOpen ? ' collapsed' : '')
          }
          style={isMobile ? undefined : { width: drawerOpen ? drawerWidth : 0 }}
          aria-label={railTab}
          aria-hidden={!drawerOpen}
        >
          {isMobile && drawerOpen && (
            <div className="editor-mobile-sheet-bar">
              <span className="editor-mobile-sheet-pill" aria-hidden="true" />
              <button
                type="button"
                className="ed-icon-btn"
                aria-label="Close panel"
                onClick={() => updateDrawerOpen(false)}
              >
                <X size={16} weight="regular" />
              </button>
            </div>
          )}
          <div className="editor-drawer-inner">
            {railTab === 'Media' && (
              <>
                <div className="panel-head">
                  <h2>Media</h2>
                </div>
                <div className="tabs">
                  <button
                    type="button"
                    aria-pressed={mediaSubTab === 'files'}
                    className={mediaSubTab === 'files' ? 'on' : ''}
                    onClick={() => setMediaSubTab('files')}
                  >
                    Files
                  </button>
                  <button
                    type="button"
                    aria-pressed={mediaSubTab === 'links'}
                    className={mediaSubTab === 'links' ? 'on' : ''}
                    onClick={() => setMediaSubTab('links')}
                  >
                    Links
                  </button>
                </div>
                {mediaSubTab === 'files' ? (
                  <Media
                    c={c}
                    projects={m.projects}
                    pick={pick}
                    open={(id) => {
                      video.current?.pause()
                      m.open(id)
                        .then(() => setRailTab('Trim'))
                        .catch((err) => toast(String(err)))
                    }}
                    erase={(id) => {
                      erase(id)
                      modal('delete')
                    }}
                  />
                ) : (
                  <Downloads
                    work={m.work}
                    c={c}
                    ingest={ingest}
                    jobs={m.jobs}
                    erase={m.removeJob}
                    refresh={m.refresh}
                  />
                )}
              </>
            )}

            {(railTab === 'Trim' || railTab === 'Frame' || railTab === 'Clips') && (
              <div className="ed-subtabs" role="tablist" aria-label="Edit tools">
                {(
                  [
                    ['Trim', 'Trim'],
                    ['Frame', 'Frame'],
                    ['Clips', 'Clips'],
                  ] as const
                ).map(([tabId, tabLabel]) => (
                  <button
                    key={tabId}
                    type="button"
                    role="tab"
                    aria-selected={railTab === tabId}
                    className={'ed-subtab' + (railTab === tabId ? ' on' : '')}
                    onClick={() => setRailTab(tabId)}
                  >
                    {tabLabel}
                  </button>
                ))}
              </div>
            )}

            {railTab === 'Trim' && (
              <Trim c={c} mark={mark} add={() => save(false)} preview={previewRange} />
            )}

            {railTab === 'Captions' && (
              <Captions
                key={asset.id + (captionsInitialTab || '')}
                c={c}
                file={m.getFile}
                work={m.work}
                initialTab={captionsInitialTab}
              />
            )}

            {railTab === 'Clips' && (
              <>
                <div className="panel-head">
                  <h2>Clips</h2>
                </div>
                <SavedClips c={c} preview={previewRange} />
              </>
            )}

            {railTab === 'Frame' && <Frame projects={m.projects} c={c} />}

            {railTab === 'Visuals' && <VisualsPanel c={c} />}

            {railTab === 'Color' && (
              <ColorStudioPanel
                c={c}
                splitCompare={splitCompare}
                onToggleSplitCompare={(next) =>
                  setSplitCompare((prev) => (typeof next === 'boolean' ? next : !prev))
                }
              />
            )}

            {railTab === 'Audio' && (
              <AudioPanel c={c} file={m.getFile} work={m.work} extract={() => showExport('M4A')} />
            )}

            {railTab === 'Director' && (
              <DirectorPanel
                c={c}
                file={m.getFile}
                work={m.work}
                onDone={() => setRailTab('Clips')}
                onRunCommand={runDirectorCommand}
              />
            )}
          </div>
        </aside>

        {drawerOpen && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize tool drawer"
            className={'splitter-v' + (draggingV ? ' dragging' : '')}
            onPointerDown={startVerticalResize}
            onDoubleClick={() => {
              setDrawerWidth(DRAWER_DEFAULT)
              writeStorage('flash-clip-drawer-width', String(DRAWER_DEFAULT))
            }}
          />
        )}

        <div className="editor-main" ref={mainRef}>
          <Viewer
            key={asset.id}
            {...c}
            stageRef={viewerRef}
            moveCaptions={drawerOpen && railTab === 'Captions'}
            video={video}
            url={m.url}
            toggle={toggle}
            playing={playing}
            speed={+speed}
            stageZoom={stageZoom}
            onToggleZoom={() => setStageZoom((z) => (z === 'fit' ? '100' : 'fit'))}
            onQuickAspect={(ratio) => m.patch({ frame: { ...e.frame, ratio } })}
            onFullscreen={toggleFullscreen}
            alphaPreview={alphaPreview}
            splitCompare={splitCompare}
            setSplitCompare={setSplitCompare}
          />

          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize timeline"
            className={'splitter-h' + (draggingH ? ' dragging' : '')}
            onPointerDown={startHorizontalResize}
            onDoubleClick={() => {
              updateTimelineCollapsed(false)
              setTimelineHeight(TIMELINE_DEFAULT)
              writeStorage('flash-clip-timeline-height', String(TIMELINE_DEFAULT))
            }}
          />

          <Timeline
            {...c}
            height={effectiveTimelineHeight}
            collapsed={timelineCollapsed}
            dragging={draggingH}
            playing={playing}
            toggle={toggle}
            speed={speed}
            onCycleSpeed={cycleSpeed}
            onFullscreen={toggleFullscreen}
            undo={() => m.history(true)}
            redo={() => m.history(false)}
            canUndo={m.canUndo}
            canRedo={m.canRedo}
            split={() => save(true)}
            mark={mark}
          />
        </div>
      </div>

      {popup === 'import' && (
        <ImportDialog
          c={c}
          submit={(url) => ingest([url])}
          pick={pick}
          record={() => modal('record')}
        />
      )}

      {popup === 'export' && (
        <ExportDialog
          c={c}
          initial={format}
          initialPreset={exportPreset}
          initialTab={exportInitialTab}
          jobs={exportJobs}
          retry={m.retry}
          erase={m.removeJob}
          alphaPreview={alphaPreview}
          onToggleAlphaPreview={() => setAlphaPreview((v) => !v)}
          submit={(s) => {
            setExportPreset(null)
            modal(null)
            void Promise.resolve(m.output(s)).then(() => {
              setExportInitialTab('history')
              modal('export')
            })
          }}
        />
      )}

      {popup === 'record' && <Record c={c} importFile={(f) => ingest([f])} />}
      {(popup === 'command' || popup === 'help' || popup === 'settings') && <CommandMenu c={c} />}

      {popup === 'delete' && (
        <Modal close={() => modal(null)} title="Delete project?">
          <button
            type="button"
            className="primary wide"
            onClick={() => {
              modal(null)
              void m.erase(eraseId)
            }}
          >
            Delete
          </button>
        </Modal>
      )}

      {busyModal}

      {drop && (
        <div className="drag">
          <FilmSlate size={28} weight="regular" />
          <span>Drop video to import</span>
        </div>
      )}

      {m.saveError && (
        <section className="save-warning" role="alert">
          <strong>{m.saveError}</strong>
          <button
            type="button"
            className="secondary"
            onClick={() =>
              download(
                new Blob([JSON.stringify(e, null, 2)], { type: 'application/json' }),
                basename(asset.name) + '.flash.json',
              )
            }
          >
            Save edit list
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              if (window.confirm('Reload saved version?')) void m.discardChanges()
            }}
          >
            Reload
          </button>
        </section>
      )}

      {toastBanner}
    </main>
  )
}
