'use client'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  CaretLeft,
  CircleNotch,
  ClosedCaptioning,
  Export,
  FilmSlate,
  FolderSimple,
  GearSix,
  PlayCircle,
  Scissors,
  ShareNetwork,
  SlidersHorizontal,
  SquaresFour,
  Stack,
  UploadSimple,
  X,
} from '@phosphor-icons/react'
import { download } from '../../../packages/storage'
import { task } from '../../../packages/media-core/client'
import { getSharedSubjectSegmenter, splitWords } from '../../../packages/caption-engine'
import { detectSmartFrameFocus, focusToPanCoords } from '../../../packages/media-core/smartReframe'
import { basename, clamp, dimensions, type Format, type Range } from '../../../packages/shared/model'
import { Icon, Modal, type Controls, type Popup, type RailTool, type StagePreviewOverride, type Tool } from './common'
import { useMedia } from './useMedia'
import { QlipixLogo } from './components/QlipixLogo'
import { consumePendingIntent } from './lib/pendingMedia'
import { Viewer } from './Viewer'
import { PlayerTransportBar, Timeline } from './Timeline'
import { Trim, type EditSubTab } from './Tools'
import { Captions } from './Captions'
import { ColorStudioPanel } from './ColorStudioPanel'
import { VisualsPanel } from './VisualsPanel'
import { SocialPanel } from './SocialPanel'
import { ProjectsPanel } from './ProjectsPanel'
import { UnifiedMediaPanel, categorizeMediaFile, type LocalImageAsset } from './UnifiedMediaPanel'
import { TranscriptionProgressPopover } from './TranscriptionProgressPopover'
import { computeTimelineLayout, TIMELINE_COLLAPSED_HEIGHT } from './lib/timelineLayout'
import { ExportDialog, ImportDialog, Record, CommandMenu } from './Dialogs'
import { SettingsModal } from './SettingsModal'
import { getToolBySlug, resolveToolSlugFromLocation } from './seo/toolsRegistry'
import { useSeoHead } from './seo/SeoEngine'
import type { ExportPreset } from '../../../packages/media-core/capabilities'
import {
  hydrateSocialOverlayClips,
  serializeSocialClip,
  socialBrandKitStore,
  socialOverlayStore,
} from '../../../packages/social-overlays'
import {
  extractAudioFromVideoBlob,
  hydrateStoredAudioAsset,
  importAudioBlob,
} from './lib/audio/audio-decoder'
import { audioScheduler } from './lib/audio/audio-scheduler'
import { audioEngineStore } from './lib/audio/audio-store'
import type { AudioTrackRole } from './lib/audio/types'
import { apiKeyStore, sanitizeEditForExport } from './lib/api-keys/store'
import { applyTheme } from './lib/theme'

const STUDIO_AUDIO_FILE_RE = /\.(mp3|wav|m4a|aac|ogg|flac|webm)$/i
function isDroppedAudioFile(file: File): boolean {
  return file.type.startsWith('audio/') || STUDIO_AUDIO_FILE_RE.test(file.name)
}
function inferDroppedAudioRole(name: string, duration: number): AudioTrackRole {
  const lower = name.toLowerCase()
  if (/(sfx|whoosh|pop|click|hit|impact|bell|ping|riser|bleep)/.test(lower) || duration < 4.5) return 'sfx'
  if (/(voice|vocal|narration|mic|podcast|speech|vo_)/.test(lower)) return 'voice'
  return 'music'
}

const RAIL_TOOLS: readonly { id: RailTool; label: string; icon: typeof FolderSimple }[] = [
  { id: 'Projects', label: 'Projects', icon: SquaresFour },
  { id: 'Media', label: 'Media', icon: FolderSimple },
  { id: 'Trim', label: 'Edit', icon: Scissors },
  { id: 'Captions', label: 'Captions', icon: ClosedCaptioning },
  { id: 'Social', label: 'Social', icon: ShareNetwork },
  { id: 'Visuals', label: 'Visuals', icon: Stack },
  { id: 'Color', label: 'Color', icon: SlidersHorizontal },
]

const DRAWER_DEFAULT = 312
const DRAWER_MIN = 280
const DRAWER_MAX = 440
const TIMELINE_MIN = 124
const TIMELINE_MAX = 460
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
  if (tab === 'AI Clips') return 'Captions'
  if (tab === 'Exports' || tab === 'Frame' || tab === 'Clips') return 'Trim'
  if (tab === 'Audio') return 'Media'
  return tab
}

function getDrawerTitle(tab: RailTool): string {
  if (tab === 'Trim') return 'Edit'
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
  const [userTimelineHeight, setUserTimelineHeight] = useState<number | undefined>(undefined)
  const [viewportHeight, setViewportHeight] = useState<number>(900)
  const [timelineCollapsed, setTimelineCollapsed] = useState<boolean>(false)
  const [draggingV, setDraggingV] = useState<boolean>(false)
  const [draggingH, setDraggingH] = useState<boolean>(false)

  const [editSubTab, setEditSubTab] = useState<EditSubTab>('trim')
  const [stagePreview, setStagePreview] = useState<StagePreviewOverride>(null)
  const [captionsInitialTab, setCaptionsInitialTab] = useState<string | undefined>(
    initialTool?.inspectorTarget === 'kinetic-captions' ? 'Kinetic' : undefined,
  )
  const [exportInitialTab, setExportInitialTab] = useState<'export' | 'history'>('export')
  const [localImages, setLocalImages] = useState<LocalImageAsset[]>([])
  const [voiceoverToken, setVoiceoverToken] = useState<number>(0)
  const [masterVolume, setMasterVolume] = useState<number>(1)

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

  const apiSnap = useSyncExternalStore(
    apiKeyStore.subscribe,
    apiKeyStore.getSnapshot,
    apiKeyStore.getSnapshot,
  )

  const viewerRef = useRef<HTMLElement>(null)
  const workspaceRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLDivElement>(null)

  const [isMobile, setIsMobile] = useState<boolean>(false)

  useEffect(() => {
    void apiKeyStore.hydrate()
    applyTheme()
  }, [])

  const audioSnap = useSyncExternalStore(
    audioEngineStore.subscribeUI,
    audioEngineStore.getSnapshot,
    audioEngineStore.getSnapshot,
  )

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    const sync = () => {
      setIsMobile(mq.matches)
      setViewportHeight(window.innerHeight || 900)
    }
    sync()
    mq.addEventListener('change', sync)
    window.addEventListener('resize', sync)

    setDrawerWidth(readStoredNumber('qlipix.drawerWidth', DRAWER_DEFAULT, DRAWER_MIN, DRAWER_MAX))
    const params = new URLSearchParams(window.location.search)
    const hasExplicitDrawer = Boolean(
      params.get('tool') || params.get('panel') || params.get('template') || window.location.hash === '#captions',
    )
    if (mq.matches) {
      setDrawerOpen(hasExplicitDrawer)
      setTimelineCollapsed(false)
    } else {
      setDrawerOpen(readStoredBool('qlipix.drawerOpen', true))
      const savedTl = readStoredNumber('qlipix.timelineHeight', 0, 0, TIMELINE_MAX)
      if (savedTl >= TIMELINE_MIN) setUserTimelineHeight(savedTl)
      setTimelineCollapsed(readStoredBool('qlipix.timelineCollapsed', false))
    }

    return () => {
      mq.removeEventListener('change', sync)
      window.removeEventListener('resize', sync)
    }
  }, [])

  useEffect(() => {
    if (asset?.name) setTitleDraft(basename(asset.name))
  }, [asset?.id, asset?.name])

  useEffect(() => {
    setStagePreview(null)
  }, [railTab, asset?.id])

  useEffect(() => {
    void socialBrandKitStore.hydrate()
  }, [])

  const lastSocialHydrationSigRef = useRef<string>('')
  useEffect(() => {
    let canceled = false
    const serialized = e?.socialOverlays ?? []
    const sig = `${asset?.id ?? ''}::${JSON.stringify(serialized)}`
    if (sig === lastSocialHydrationSigRef.current) return
    lastSocialHydrationSigRef.current = sig
    void hydrateSocialOverlayClips(serialized, socialOverlayStore.getClips()).then((hydrated) => {
      if (!canceled) {
        socialOverlayStore.setClipsFromProject(hydrated)
      }
    })
    return () => {
      canceled = true
    }
  }, [asset?.id, e?.socialOverlays])

  const hydratedAudioProjectRef = useRef<string | null>(null)
  useEffect(() => {
    const projectId = asset?.id ?? null
    if (projectId === hydratedAudioProjectRef.current) return
    hydratedAudioProjectRef.current = projectId
    audioScheduler.pause()

    const saved = e?.multiTrackAudio
    audioEngineStore.loadSerializedState(saved)
    if (!saved || saved.assets.length === 0) return

    let canceled = false
    audioEngineStore.setHydrating(true)
    void Promise.all(
      saved.assets.map(async (meta) => {
        if (audioEngineStore.getBuffer(meta.id)) return
        const hydrated = await hydrateStoredAudioAsset(meta)
        if (!canceled && hydrated) {
          audioEngineStore.addAsset(hydrated.asset, hydrated.buffer)
        }
      }),
    ).finally(() => {
      if (!canceled) audioEngineStore.setHydrating(false)
    })

    return () => {
      canceled = true
    }
  }, [asset?.id, e?.multiTrackAudio])

  useEffect(() => {
    return () => {
      audioScheduler.pause()
    }
  }, [])

  const persistAudio = useCallback(() => {
    m.patch({ multiTrackAudio: audioEngineStore.serialize() })
  }, [m])

  const updateDrawerOpen = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setDrawerOpen((prev) => {
      const value = typeof next === 'function' ? next(prev) : next
      writeStorage('qlipix.drawerOpen', String(value))
      return value
    })
  }, [])

  const handleDetachVideoAudio = useCallback(async () => {
    if (!asset || !e || !asset.info.audio) {
      toast('This video has no embedded audio track to detach.')
      return
    }
    try {
      const videoBlob = await m.getFile()
      const { asset: audioAsset, buffer } = await extractAudioFromVideoBlob(videoBlob, asset.name, asset.id)
      audioEngineStore.addAsset(audioAsset, buffer)
      const track = audioEngineStore.ensureTrackForRole('video-extracted')
      audioEngineStore.addClip({
        assetId: audioAsset.id,
        trackId: track.id,
        startTime: 0,
        duration: Math.min(asset.info.duration, audioAsset.duration),
      })
      m.patch({
        muted: true,
        multiTrackAudio: audioEngineStore.serialize(),
      })
      audioScheduler.scheduleRebuildIfPlaying()
      setRailTab('Media')
      updateDrawerOpen(true)
      toast('Detached video audio to dedicated timeline track.')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to detach video audio.')
    }
  }, [asset, e, m, toast, updateDrawerOpen])

  const handleDropAudioFiles = useCallback(
    async (droppedFiles: File[], dropTimeSec: number) => {
      if (!droppedFiles.length) return
      let added = 0
      try {
        for (const file of droppedFiles) {
          const { asset: audioAsset, buffer } = await importAudioBlob({
            blob: file,
            name: file.name,
            mimeType: file.type,
            includeBeats: true,
          })
          audioEngineStore.addAsset(audioAsset, buffer)
          const role = inferDroppedAudioRole(file.name, audioAsset.duration)
          const track = audioEngineStore.ensureTrackForRole(role)
          audioEngineStore.addClip({
            assetId: audioAsset.id,
            trackId: track.id,
            startTime: Math.max(0, dropTimeSec),
          })
          added++
        }
        if (added > 0) {
          audioScheduler.scheduleRebuildIfPlaying()
          persistAudio()
          setRailTab('Media')
          updateDrawerOpen(true)
          toast(`Added ${added} audio track${added > 1 ? 's' : ''} at ${dropTimeSec.toFixed(1)}s.`)
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : 'Could not decode dropped audio file.')
      }
    },
    [persistAudio, toast, updateDrawerOpen],
  )

  const handleUnifiedFiles = useCallback(
    async (pickedFiles: File[]) => {
      const videos: File[] = []
      const audios: File[] = []
      const imgs: File[] = []
      for (const f of pickedFiles) {
        const kind = categorizeMediaFile(f)
        if (kind === 'video') videos.push(f)
        else if (kind === 'audio') audios.push(f)
        else if (kind === 'image') imgs.push(f)
      }
      if (videos.length) {
        void m.importMedia(videos)
      }
      if (audios.length) {
        await handleDropAudioFiles(audios, t)
      }
      if (imgs.length) {
        const added: LocalImageAsset[] = []
        for (const imgFile of imgs) {
          const objUrl = URL.createObjectURL(imgFile)
          const dims = await new Promise<{ width: number; height: number }>((resolve) => {
            const el = new Image()
            el.onload = () => resolve({ width: el.naturalWidth || 0, height: el.naturalHeight || 0 })
            el.onerror = () => resolve({ width: 0, height: 0 })
            el.src = objUrl
          })
          added.push({
            id: 'img-' + crypto.randomUUID(),
            name: imgFile.name,
            url: objUrl,
            width: dims.width,
            height: dims.height,
            bytes: imgFile.size,
          })
        }
        setLocalImages((prev) => [...added, ...prev])
        toast(`Added ${added.length} image${added.length > 1 ? 's' : ''} to Media.`)
      }
    },
    [handleDropAudioFiles, m, t, toast],
  )

  const handleApplyLinkedVideoCuts = useCallback(
    (keptSpans: { start: number; end: number }[]) => {
      if (!e || keptSpans.length === 0) return
      const nextClips = keptSpans.map((span, idx) => ({
        id: crypto.randomUUID(),
        name: `Jump Cut ${String(idx + 1).padStart(2, '0')}`,
        start: clamp(span.start, 0, asset?.info.duration ?? span.end),
        end: clamp(span.end, 0, asset?.info.duration ?? span.end),
      }))
      m.patch({
        clips: nextClips,
        multiTrackAudio: audioEngineStore.serialize(),
      })
      toast(`Synced ${nextClips.length} jump-cut video clips (export as Joined clips).`)
    },
    [asset?.info.duration, e, m, toast],
  )

  const handleDeleteSelected = useCallback(() => {
    const selectedAudio = audioEngineStore.getSelectedClip()
    if (selectedAudio) {
      audioEngineStore.deleteClip(selectedAudio.id)
      audioScheduler.scheduleRebuildIfPlaying()
      persistAudio()
      toast('Removed audio clip.')
      return
    }
    const selectedSocialId = socialOverlayStore.getSelectedId()
    if (selectedSocialId) {
      socialOverlayStore.deleteClip(selectedSocialId)
      m.patch({ socialOverlays: socialOverlayStore.getClips().map(serializeSocialClip) })
      toast('Removed social overlay.')
      return
    }
    if (asset && e && (e.range.start > 0 || e.range.end < asset.info.duration)) {
      m.patch({ range: { start: 0, end: asset.info.duration } })
      toast('Reset video trim range.')
    }
  }, [asset, e, m, persistAudio, toast])

  const handleDuplicateSelected = useCallback(() => {
    const selectedAudio = audioEngineStore.getSelectedClip()
    if (selectedAudio) {
      const dup = audioEngineStore.addClip({
        assetId: selectedAudio.assetId,
        trackId: selectedAudio.trackId,
        startTime: Number((selectedAudio.startTime + selectedAudio.duration + 0.1).toFixed(3)),
        sourceOffset: selectedAudio.sourceOffset,
        duration: selectedAudio.duration,
      })
      if (!dup) return
      audioEngineStore.updateClip(dup.id, {
        volume: selectedAudio.volume,
        playbackRate: selectedAudio.playbackRate,
        fadeInSec: selectedAudio.fadeInSec,
        fadeOutSec: selectedAudio.fadeOutSec,
        fadeCurve: selectedAudio.fadeCurve,
      })
      audioEngineStore.setSelectedClipId(dup.id)
      audioScheduler.scheduleRebuildIfPlaying()
      persistAudio()
      toast('Duplicated audio clip.')
      return
    }
    const selectedSocialId = socialOverlayStore.getSelectedId()
    if (selectedSocialId) {
      const orig = socialOverlayStore.getClips().find((cl) => cl.id === selectedSocialId)
      if (orig && asset) {
        const nextStart = clamp(orig.startTime + orig.duration + 0.1, 0, Math.max(0, asset.info.duration - 0.5))
        socialOverlayStore.insertDraftClip({
          ...orig,
          id: 'soc-' + crypto.randomUUID(),
          startTime: nextStart,
          props: { ...orig.props, comments: orig.props.comments.map((cm) => ({ ...cm })) },
        })
        m.patch({ socialOverlays: socialOverlayStore.getClips().map(serializeSocialClip) })
        toast('Duplicated social overlay.')
        return
      }
    }
    if (e) {
      const nextClip = {
        ...e.range,
        name: 'Clip ' + String(e.clips.length + 1).padStart(2, '0'),
        id: crypto.randomUUID(),
      }
      m.patch({ clips: [...e.clips, nextClip] })
      toast('Duplicated range to saved clips.')
    }
  }, [asset, e, m, persistAudio, toast])

  const handleOpenVoiceoverRecord = useCallback(() => {
    audioEngineStore.setSelectedClipId(null)
    setRailTab('Media')
    updateDrawerOpen(true)
    setVoiceoverToken((n) => n + 1)
  }, [updateDrawerOpen])

  const handleAddAudioTrack = useCallback(
    (role: AudioTrackRole) => {
      const tr = audioEngineStore.addTrack(role)
      persistAudio()
      toast(`Added ${tr.name} track.`)
    },
    [persistAudio, toast],
  )

  const handleChangeMasterVolume = useCallback(
    (vol: number) => {
      const clamped = clamp(vol, 0, 1.5)
      setMasterVolume(clamped)
      audioScheduler.setMasterVolume(clamped)
      if (video.current) {
        video.current.volume = clamp(clamped, 0, 1)
      }
    },
    [],
  )

  const updateTimelineCollapsed = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setTimelineCollapsed((prev) => {
      const value = typeof next === 'function' ? next(prev) : next
      writeStorage('qlipix.timelineCollapsed', String(value))
      return value
    })
  }, [])

  const enterEditor = useCallback(() => {
    /* Dedicated /editor route is always in editor mode */
  }, [])

  const exitToHome = useCallback(() => {
    if (typeof window !== 'undefined') {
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
      if (nextTab === 'AI Clips') {
        setRailTab('Captions')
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
    function applyPillarParam(raw: string | null) {
      if (!raw) return false
      const key = raw.toLowerCase()
      const pillarMap: Record<string, RailTool> = {
        projects: 'Projects',
        timeline: 'Trim',
        trim: 'Trim',
        edit: 'Trim',
        visuals: 'Visuals',
        effects: 'Visuals',
        frame: 'Trim',
        color: 'Color',
        captions: 'Captions',
        social: 'Social',
        overlays: 'Social',
        audio: 'Media',
        export: 'Trim',
        media: 'Media',
        clips: 'Trim',
      }
      if (key === 'settings' || key === 'byok') {
        modal('settings')
        return true
      }
      const mapped = pillarMap[key]
      if (mapped) {
        if (key === 'frame') setEditSubTab('frame')
        else if (key === 'clips') setEditSubTab('clips')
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
      } else if (h === '#settings') {
        modal('settings')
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
    durationRef = useRef(0),
    loopRef = useRef(loop),
    lastUiTimeRef = useRef(0),
    lastUiCommitAtRef = useRef(0)
  end.current = e?.range.end ?? asset?.info.duration ?? 0
  start.current = e?.range.start ?? 0
  durationRef.current = asset?.info.duration ?? 0
  loopRef.current = loop

  const commitTime = useCallback((nextTime: number, force = false) => {
    const safeTime = Number.isFinite(nextTime) ? Math.max(0, nextTime) : 0
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (
      !force &&
      Math.abs(safeTime - lastUiTimeRef.current) < 0.05 &&
      now - lastUiCommitAtRef.current < 50
    ) {
      return
    }
    if (Math.abs(safeTime - lastUiTimeRef.current) < 0.0005 && !force) {
      return
    }
    lastUiTimeRef.current = safeTime
    lastUiCommitAtRef.current = now
    update((prev) => (Math.abs(prev - safeTime) < 0.0005 ? prev : safeTime))
  }, [])

  const seek = (x: number) => {
    const v = video.current
    if (v && asset) {
      v.pause()
      const clamped = clamp(x, 0, asset.info.duration)
      v.currentTime = clamped
      audioScheduler.seek(clamped, +speed)
      commitTime(clamped, true)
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

  const commitTimeRef = useRef(commitTime)
  commitTimeRef.current = commitTime

  useEffect(() => {
    const v = video.current
    const assetId = asset?.id
    if (!v || !assetId) return
    let frame = 0
    let disposed = false

    const stopLoop = () => {
      if (frame) {
        cancelAnimationFrame(frame)
        frame = 0
      }
    }

    const init = () => {
      if (disposed) return
      const initialTime = assetId === 'sample' ? 8.2 : start.current
      if (Math.abs(v.currentTime - initialTime) > 0.001) {
        v.currentTime = initialTime
      }
      commitTimeRef.current(initialTime, true)
    }

    const run = () => {
      frame = 0
      if (disposed || v.paused || v.ended) return
      const rangeStart = start.current
      const rangeEnd = end.current > rangeStart + 0.01 ? end.current : durationRef.current
      if (rangeEnd > rangeStart + 0.01 && v.currentTime >= rangeEnd) {
        if (loopRef.current) {
          v.currentTime = rangeStart
          audioScheduler.play(rangeStart, v.playbackRate || 1)
          commitTimeRef.current(rangeStart, true)
        } else {
          v.currentTime = rangeEnd
          audioScheduler.pause()
          commitTimeRef.current(rangeEnd, true)
          v.pause()
          return
        }
      }
      audioScheduler.syncWithVideo(v.currentTime, !v.paused, v.playbackRate || 1)
      commitTimeRef.current(v.currentTime, false)
      if (!disposed && !v.paused) {
        frame = requestAnimationFrame(run)
      }
    }

    const scheduleRun = () => {
      stopLoop()
      if (!disposed && !v.paused) {
        frame = requestAnimationFrame(run)
      }
    }

    const begin = () => {
      if (disposed) return
      play(true)
      audioScheduler.play(v.currentTime, v.playbackRate || 1)
      scheduleRun()
    }

    const stop = () => {
      stopLoop()
      audioScheduler.pause()
      if (!disposed) {
        play(false)
        commitTimeRef.current(v.currentTime, true)
      }
    }

    const ended = () => {
      stopLoop()
      if (disposed) return
      if (loopRef.current) {
        v.currentTime = start.current
        commitTimeRef.current(start.current, true)
        void v.play().catch(() => {})
      } else {
        audioScheduler.pause()
        play(false)
        commitTimeRef.current(v.currentTime, true)
      }
    }

    v.addEventListener('play', begin)
    v.addEventListener('pause', stop)
    v.addEventListener('ended', ended)
    if (v.readyState >= 1) init()
    else v.addEventListener('loadedmetadata', init)
    play(false)
    return () => {
      disposed = true
      stopLoop()
      audioScheduler.pause()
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
  const ingest = (items: File[]) => {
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
    if (split) {
      const selectedAudio = audioEngineStore.getSelectedClip()
      if (
        selectedAudio &&
        t > selectedAudio.startTime + 0.05 &&
        t < selectedAudio.startTime + selectedAudio.duration - 0.05
      ) {
        const pair = audioEngineStore.splitClipAt(selectedAudio.id, t)
        if (pair) {
          audioScheduler.scheduleRebuildIfPlaying()
          persistAudio()
          toast('Split audio clip at playhead.')
          return
        }
      }
    }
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


  const startVerticalResize = (ev: ReactPointerEvent<HTMLDivElement>) => {
    ev.preventDefault()
    const el = ev.currentTarget
    el.setPointerCapture(ev.pointerId)
    setDraggingV(true)
    if (!drawerOpen) updateDrawerOpen(true)

    const onMove = (moveEv: PointerEvent) => {
      const box = workspaceRef.current?.getBoundingClientRect()
      if (!box) return
      const next = clamp(Math.round(moveEv.clientX - box.left - 72), DRAWER_MIN, DRAWER_MAX)
      setDrawerWidth(next)
    }
    const onEnd = () => {
      setDraggingV(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      setDrawerWidth((w) => {
        writeStorage('qlipix.drawerWidth', String(w))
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
      const maxH = Math.min(TIMELINE_MAX, Math.max(TIMELINE_MIN, Math.round(box.height * 0.45)))
      const next = clamp(Math.round(box.bottom - moveEv.clientY), TIMELINE_MIN, maxH)
      setUserTimelineHeight(next)
    }
    const onEnd = () => {
      setDraggingH(false)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      setUserTimelineHeight((h) => {
        if (typeof h === 'number') writeStorage('qlipix.timelineHeight', String(h))
        return h
      })
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
  }

  const keyHandlerRef = useRef<(ev: KeyboardEvent) => void>(() => {})
  keyHandlerRef.current = (ev: KeyboardEvent) => {
    if (ev.defaultPrevented || !asset || !e || popup || m.busy) return
    const k = ev.key.toLowerCase(),
      mod = ev.ctrlKey || ev.metaKey
    if (mod && k === 'k') {
      ev.preventDefault()
      modal('command')
      return
    }
    if (mod && k === 'b') {
      ev.preventDefault()
      updateDrawerOpen((v) => !v)
      return
    }
    if (mod && k === '\\') {
      ev.preventDefault()
      updateTimelineCollapsed((v) => !v)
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
    else if (k === 'delete' || k === 'backspace') {
      const selectedAudio = audioEngineStore.getSelectedClip()
      if (!selectedAudio) return
      audioEngineStore.deleteClip(selectedAudio.id)
      audioScheduler.scheduleRebuildIfPlaying()
      persistAudio()
      toast('Removed audio clip.')
    } else if (k === '?') modal('command')
    else return
    ev.preventDefault()
  }

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => keyHandlerRef.current(ev)
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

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
            <a href="/" className="editor-brand-link" aria-label="Qlipix home">
              <QlipixLogo size={18} />
            </a>
          </div>
          <div className="topbar-right">
            <button
              type="button"
              className="topbar-theme-btn"
              aria-label="Settings"
              title="Settings · AI & API Keys"
              onClick={() => modal('settings')}
            >
              <GearSix size={16} weight="bold" />
            </button>
          </div>
        </header>
        <div className="editor-empty-stage">
          <div className={'editor-empty-dropzone' + (drop ? ' active' : '')}>
            <button type="button" className="editor-empty-dropzone-trigger" onClick={pick}>
              <UploadSimple size={26} weight="bold" />
              <strong>Drop a video file or click to open</strong>
              <span>100% local — your video never leaves your device.</span>
            </button>
            <div className="editor-empty-actions">
              <button type="button" className="primary" onClick={pick}>
                <UploadSimple size={15} weight="bold" />
                Open video
              </button>
              <button type="button" className="secondary" onClick={() => void m.loadSample(false)}>
                <PlayCircle size={15} weight="bold" />
                Try sample clip
              </button>
            </div>
          </div>
        </div>
        <div className="timeline-empty-bar" role="button" tabIndex={0} onClick={pick}>
          <UploadSimple size={15} weight="regular" />
          <span>Drop a video, audio, or image file to start your timeline</span>
        </div>
        {popup === 'settings' && <SettingsModal close={() => modal(null)} toast={toast} />}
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
  const occupiedAudioTrackCount = audioSnap.tracks.filter((tr) =>
    audioSnap.clips.some((cl) => cl.trackId === tr.id),
  ).length
  const timelineLayout = computeTimelineLayout(
    {
      hasVideo: Boolean(asset),
      hasSocialOverlays: (e.socialOverlays?.length ?? 0) > 0,
      hasCaptions: e.words.length > 0,
      activeAudioTrackCount: occupiedAudioTrackCount,
    },
    viewportHeight,
    userTimelineHeight,
  )
  const effectiveTimelineHeight = timelineCollapsed
    ? TIMELINE_COLLAPSED_HEIGHT
    : timelineLayout.recommendedHeight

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
        const dropped = [...ev.dataTransfer.files]
        const audioOnly = dropped.filter(isDroppedAudioFile)
        const videoFiles = dropped.filter((f) => !isDroppedAudioFile(f))
        if (audioOnly.length > 0 && videoFiles.length === 0) {
          void handleDropAudioFiles(audioOnly, t)
          return
        }
        ingest(videoFiles.length > 0 ? videoFiles : dropped)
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
              ev.preventDefault()
              video.current?.pause()
              exitToHome()
            }}
          >
            <QlipixLogo size={18} />
          </a>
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

        <div className="topbar-right">
          <button
            type="button"
            className="topbar-theme-btn"
            aria-label="Settings"
            title="Settings · AI & API Keys"
            onClick={() => modal('settings')}
          >
            <GearSix size={16} weight="bold" />
          </button>
          <button
            type="button"
            className="topbar-export-btn"
            onClick={() => showExport('MP4', null, 'export')}
          >
            <Export size={16} weight="bold" />
            Export
          </button>
        </div>
      </header>

      {apiSnap.lastFailover && (
        <div className="failover-notice" role="status">
          <span>{apiSnap.lastFailover.message}</span>
          <div className="failover-notice-actions">
            {(apiSnap.lastFailover.kind === 'all-failed' || apiSnap.lastFailover.localFallback) && (
              <button
                type="button"
                className="failover-notice-btn"
                onClick={() => {
                  modal('settings')
                  apiKeyStore.setFailoverNotice(null)
                }}
              >
                Open Settings
              </button>
            )}
            <Icon label="Dismiss notice" onClick={() => apiKeyStore.setFailoverNotice(null)}>
              <X size={14} weight="bold" />
            </Icon>
          </div>
        </div>
      )}

      <div className="editor-workspace" ref={workspaceRef}>
        <nav className="editor-rail" aria-label="Tools">
          <div className="editor-rail-top">
            {RAIL_TOOLS.map(({ id, label, icon: Glyph }) => {
              const active = drawerOpen && railTab === id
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
                  <Glyph size={20} weight="bold" />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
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
          {!isMobile && (
            <div className="drawer-header-bar">
              <h2 className="drawer-header-title">{getDrawerTitle(railTab)}</h2>
              <button
                type="button"
                className="ghost-icon-btn"
                aria-label="Collapse panel (⌘B)"
                title="Collapse panel (⌘B)"
                onClick={() => updateDrawerOpen(false)}
              >
                <CaretLeft size={15} weight="bold" />
              </button>
            </div>
          )}
          <div className="editor-drawer-inner">
            {railTab === 'Projects' && (
              <ProjectsPanel
                projects={m.projects}
                currentId={asset.id}
                onOpen={(id) => {
                  video.current?.pause()
                  m.open(id)
                    .then(() => setRailTab('Trim'))
                    .catch((err) => toast(String(err)))
                }}
                onNewProject={pick}
                onRename={(id, nextBase) => m.renameProject(id, nextBase)}
                onDuplicate={(id) => m.duplicateProject(id)}
                onDelete={(id) => {
                  erase(id)
                  modal('delete')
                }}
              />
            )}

            {railTab === 'Media' && (
              <UnifiedMediaPanel
                c={c}
                projects={m.projects}
                images={localImages}
                onOpenProject={(id) => {
                  video.current?.pause()
                  m.open(id)
                    .then(() => setRailTab('Trim'))
                    .catch((err) => toast(String(err)))
                }}
                onFilesSelected={handleUnifiedFiles}
                onRemoveImage={(id) => {
                  setLocalImages((prev) => {
                    const found = prev.find((img) => img.id === id)
                    if (found) URL.revokeObjectURL(found.url)
                    return prev.filter((img) => img.id !== id)
                  })
                }}
                onDetachVideoAudio={handleDetachVideoAudio}
                onPersistAudio={persistAudio}
                onApplyLinkedVideoCuts={handleApplyLinkedVideoCuts}
                onRecordScreen={() => modal('record')}
                autoStartVoiceoverToken={voiceoverToken}
              />
            )}

            {railTab === 'Trim' && (
              <Trim
                c={c}
                mark={mark}
                add={() => save(false)}
                preview={previewRange}
                projects={m.projects}
                subTab={editSubTab}
                onSubTab={(next) => {
                  setEditSubTab(next)
                  setRailTab('Trim')
                }}
              />
            )}

            {railTab === 'Captions' && (
              <Captions
                key={asset.id + (captionsInitialTab || '')}
                c={c}
                file={m.getFile}
                work={m.work}
                initialTab={captionsInitialTab}
                videoRef={video}
                onPreview={setStagePreview}
              />
            )}

            {railTab === 'Social' && <SocialPanel c={c} />}

            {railTab === 'Visuals' && (
              <VisualsPanel c={c} videoRef={video} onPreview={setStagePreview} />
            )}

            {railTab === 'Color' && (
              <ColorStudioPanel
                c={c}
                videoRef={video}
                onPreview={setStagePreview}
                splitCompare={splitCompare}
                onToggleSplitCompare={(next) =>
                  setSplitCompare((prev) => (typeof next === 'boolean' ? next : !prev))
                }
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
              writeStorage('qlipix.drawerWidth', String(DRAWER_DEFAULT))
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
            onQuickAspect={(ratio) => {
              if (ratio === 'Source') {
                m.patch({ frame: { ratio: 'Source', mode: 'Auto', x: 0.5, y: 0.5, zoom: 1 } })
                return
              }
              const nextFrame = { ...e.frame, ratio }
              const { w: outW, h: outH } = dimensions(asset.info, nextFrame)
              const v = video.current
              if (v && v.readyState >= 2 && (e.frame.mode === 'Auto' || e.frame.mode === 'Fill')) {
                const focus = detectSmartFrameFocus(v, {
                  segmenter: getSharedSubjectSegmenter(),
                  namespace: `${asset.id}:smart`,
                  timeSec: v.currentTime || t,
                })
                const pan = focusToPanCoords(
                  focus.focusX,
                  focus.focusY,
                  asset.info.width,
                  asset.info.height,
                  outW,
                  outH,
                  e.frame.zoom,
                )
                m.patch({ frame: { ...nextFrame, mode: 'Fill', x: pan.x, y: pan.y } })
                toast(
                  focus.method === 'person'
                    ? `Smart-framed ${ratio} on person — drag video to adjust`
                    : `Smart-framed ${ratio} — drag video to adjust`,
                )
              } else {
                m.patch({ frame: nextFrame })
              }
            }}
            onFullscreen={toggleFullscreen}
            alphaPreview={alphaPreview}
            splitCompare={splitCompare}
            setSplitCompare={setSplitCompare}
            previewOverride={stagePreview}
            onSelectSocialOverlay={(clipId) => {
              socialOverlayStore.openInspectorFor(clipId, false)
              setRailTab('Social')
              updateDrawerOpen(true)
            }}
          />

          <PlayerTransportBar
            currentTime={t}
            duration={asset.info.duration}
            playing={playing}
            speed={speed}
            muted={e.muted}
            hasAudio={asset.info.audio}
            masterVolume={masterVolume}
            timelineCollapsed={timelineCollapsed}
            onToggleTimeline={() => updateTimelineCollapsed((v) => !v)}
            onTogglePlay={toggle}
            onStepFrame={(dir) => step(dir)}
            onCycleSpeed={cycleSpeed}
            onToggleMute={() => m.patch({ muted: !e.muted })}
            onChangeMasterVolume={handleChangeMasterVolume}
            onFullscreen={toggleFullscreen}
          />

          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize timeline"
            className={'splitter-h' + (draggingH ? ' dragging' : '')}
            onPointerDown={startHorizontalResize}
            onDoubleClick={() => {
              updateTimelineCollapsed(false)
              setUserTimelineHeight(undefined)
              writeStorage('qlipix.timelineHeight', '')
            }}
          />

          <Timeline
            {...c}
            height={effectiveTimelineHeight}
            collapsed={timelineCollapsed}
            dragging={draggingH}
            undo={() => m.history(true)}
            redo={() => m.history(false)}
            canUndo={m.canUndo}
            canRedo={m.canRedo}
            split={() => save(true)}
            mark={mark}
            onDeleteSelected={handleDeleteSelected}
            onDuplicateSelected={handleDuplicateSelected}
            onOpenVoiceoverRecord={handleOpenVoiceoverRecord}
            onAddAudioTrack={handleAddAudioTrack}
            onSelectSocialOverlay={(clipId) => {
              socialOverlayStore.openInspectorFor(clipId, false)
              setRailTab('Social')
              updateDrawerOpen(true)
            }}
            onSelectAudioClip={(clipId) => {
              audioEngineStore.setSelectedClipId(clipId)
              setRailTab('Media')
              updateDrawerOpen(true)
            }}
            onOpenCaptions={() => {
              setRailTab('Captions')
              updateDrawerOpen(true)
            }}
            onPersistAudio={persistAudio}
            onDetachVideoAudio={() => void handleDetachVideoAudio()}
            onDropAudioFiles={(dropped, dropSec) => void handleDropAudioFiles(dropped, dropSec)}
          />
        </div>
      </div>

      {popup === 'import' && (
        <ImportDialog
          c={c}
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
      {popup === 'settings' && <SettingsModal close={() => modal(null)} toast={toast} />}
      {(popup === 'command' || popup === 'help') && <CommandMenu c={c} />}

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
                new Blob([JSON.stringify(sanitizeEditForExport(e), null, 2)], { type: 'application/json' }),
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

      <TranscriptionProgressPopover />
      {toastBanner}
    </main>
  )
}
