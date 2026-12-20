'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Scissors,
  FolderOpen,
  CloudDownload,
  Captions as CC,
  Sparkles,
  Scaling,
  AudioLines,
  Settings2,
  Keyboard,
  ArrowUpFromLine,
  Plus,
  X,
  ChevronDown,
  LoaderCircle,
  Download,
  Film,
  ShieldCheck,
  Grid2x2,
  Play,
} from 'lucide-react'
import { download } from '../../../packages/storage'
import { task } from '../../../packages/media-core/client'
import { basename, clamp, type Format, type Range } from '../../../packages/shared/model'
import { Brand, Icon, Modal, type Controls, type Tool, type Popup } from './common'
import { extension, useMedia } from './useMedia'
import { Viewer } from './Viewer'
import { Timeline } from './Timeline'
import { Downloads } from './Downloads'
import { Media, Trim, SavedClips, AudioPanel, Frame, Exports } from './Tools'
import { Captions, Highlights } from './Captions'
import { ExportDialog, ImportDialog, Record, Settings, Help } from './Dialogs'
import { getToolBySlug, resolveToolSlugFromLocation } from './seo/toolsRegistry'
import { ToolContextBanner, ToolGuideDrawer, useSeoHead } from './seo/SeoEngine'
import type { ExportPreset } from '../../../packages/media-core/capabilities'
import { DockWorkspace, type DockWorkspaceHandle } from './workspace/DockWorkspace'
import { WorkspaceMenu } from './workspace/WorkspaceMenu'
import {
  isToolBrowserTab,
  type DockPanelId,
  type WorkspacePresetId,
} from './workspace/dockLayout'

const tools = {
  Media: FolderOpen,
  Downloads: CloudDownload,
  Trim: Scissors,
  Captions: CC,
  'AI Clips': Sparkles,
  Frame: Scaling,
  Audio: AudioLines,
  Exports: Download,
}
export default function Studio({ initialToolSlug }: { initialToolSlug?: string } = {}) {
  const [message, notify] = useState(''),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const toast = useCallback((s: string) => {
    notify(s)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => notify(''), 6000)
  }, [])
  const m = useMedia(toast),
    asset = m.project?.asset,
    e = m.project?.edit
  const initialTool = getToolBySlug(initialToolSlug)
  const [activeToolSlug, setActiveToolSlug] = useState<string | null>(initialTool?.slug ?? null)
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const activeTool = getToolBySlug(activeToolSlug)
  const inspectorRef = useRef<HTMLElement>(null)
  useSeoHead(activeTool)
  const initialRailTab: Tool = initialTool?.railTab ?? 'Trim'
  const [popup, modal] = useState<Popup>(null),
    [chosen, choose] = useState<Tool>(initialRailTab),
    [inspectorTab, setInspectorTab] = useState<Tool>(isToolBrowserTab(initialRailTab) ? 'Trim' : initialRailTab),
    [browserTab, setBrowserTab] = useState<Tool>(isToolBrowserTab(initialRailTab) ? initialRailTab : 'Media'),
    [workspaceOpen, setWorkspaceOpen] = useState(false),
    [activePreset, setActivePreset] = useState<WorkspacePresetId>('default'),
    [openPanels, setOpenPanels] = useState<DockPanelId[]>(['preview', 'timeline', 'inspector', 'saved-clips']),
    [workspaceReady, setWorkspaceReady] = useState(false),
    [loop, setLoop] = useState(false)
  const dockRef = useRef<DockWorkspaceHandle>(null)
  const [t, update] = useState(0),
    [playing, play] = useState(false),
    [drop, drag] = useState(false),
    [format, output] = useState<Format>('MP4'),
    [exportPreset, setExportPreset] = useState<ExportPreset | null>(null),
    [alphaPreview, setAlphaPreview] = useState(false),
    [splitCompare, setSplitCompare] = useState(false),
    [eraseId, erase] = useState('')
  const openToolTab = useCallback((nextTab: Tool) => {
    choose(nextTab)
    if (isToolBrowserTab(nextTab)) {
      setBrowserTab(nextTab)
      dockRef.current?.openOrFocusPanel('tool-browser', nextTab)
    } else {
      setInspectorTab(nextTab)
      dockRef.current?.openOrFocusPanel('inspector', 'Inspector · ' + nextTab)
    }
  }, [])
  const navigateTool = useCallback(
    (slug: string) => {
      const next = getToolBySlug(slug)
      if (!next) return
      setActiveToolSlug(next.slug)
      setBannerDismissed(false)
      openToolTab(next.railTab)
      if (!extension && typeof window !== 'undefined') {
        const targetUrl = '/tools/' + next.slug
        if (window.location.pathname !== targetUrl) window.history.pushState({ tool: next.slug }, '', targetUrl)
      }
      inspectorRef.current?.scrollTo({ top: 0 })
    },
    [openToolTab],
  )
  useEffect(() => {
    if (extension && location.hash === '#youtube' && asset) modal('import')
  }, [asset?.id])
  useEffect(() => {
    function syncLocation() {
      const resolved = resolveToolSlugFromLocation(window.location.pathname, window.location.search)
      if (resolved) {
        const found = getToolBySlug(resolved)
        if (found) {
          setActiveToolSlug(found.slug)
          setBannerDismissed(false)
          openToolTab(found.railTab)
        }
      } else if (!initialToolSlug) {
        setActiveToolSlug(null)
      }
    }
    function route() {
      if (location.hash === '#captions') {
        openToolTab('Captions')
      }
      if (location.hash === '#downloads') {
        history.replaceState(null, '', location.pathname + location.search)
        openToolTab('Downloads')
      }
    }
    syncLocation()
    route()
    window.addEventListener('hashchange', route)
    window.addEventListener('popstate', syncLocation)
    return () => {
      window.removeEventListener('hashchange', route)
      window.removeEventListener('popstate', syncLocation)
    }
  }, [initialToolSlug, openToolTab])
  const video = useRef<HTMLVideoElement>(null),
    files = useRef<HTMLInputElement>(null),
    end = useRef(0),
    start = useRef(0),
    loopRef = useRef(loop)
  end.current = e?.range.end || 0
  start.current = e?.range.start || 0
  loopRef.current = loop
  const tool = (s: Tool) => {
    openToolTab(s)
  }
  const showExport = (f: Format = 'MP4', preset: ExportPreset | null = null) => {
    video.current?.pause()
    setExportPreset(preset)
    output(preset?.format ?? f)
    modal('export')
  }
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
          direction > 0 ? times.find((t) => t > stamp + 0.00005) : times.findLast((t) => t < stamp - 0.00005)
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
          toast('Frame lookup unavailable. Used average frame rate.')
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
      if (err.name !== 'AbortError') toast('Cannot play this media format in the current browser.')
    })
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
  }, [asset?.id, workspaceReady])
  useEffect(() => {
    const audio = () => showExport('M4A')
    window.addEventListener('extract-audio', audio)
    return () => window.removeEventListener('extract-audio', audio)
  }, [])
  const pick = () => files.current?.click()
  const ingest = (items: (File | string)[]) => {
    if (!items.length || m.busy) return
    video.current?.pause()
    modal(null)
    tool('Trim')
    return m.importMedia(items)
  }
  function mark(side: keyof Range) {
    if (!e || !asset) return
    const r = { ...e.range, [side]: t }
    if (r.end - r.start < 1 / asset.info.fps - 0.0001)
      return toast('Start must be at least one frame before end.')
    m.patch({ range: r })
  }
  const save = (split = false) => {
    if (!e || !asset) return
    const { start, end } = e.range
    if (split && Math.min(t - start, end - t) < 1 / asset.info.fps - 0.0001)
      return toast('Move the playhead inside your selection to split it.')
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
    tool('Trim')
    toast(split ? 'Two clips saved.' : 'Selection saved to clips.')
  }
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if (
        ev.defaultPrevented ||
        !asset ||
        !e ||
        popup ||
        m.busy ||
        (ev.target instanceof HTMLElement && ev.target.matches('input,textarea,select,[contenteditable]'))
      )
        return
      const k = ev.key.toLowerCase(),
        mod = ev.ctrlKey || ev.metaKey
      if (mod) {
        if (k === 'z') m.history(!ev.shiftKey)
        else if (k === 'i') modal('import')
        else if (k === 'e') showExport()
        else return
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
      else if (k === '?') modal('help')
      else return
      ev.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!asset || !e)
    return (
      <div className="loading">
        <Brand />
        <span className="loading-status">
          {message || m.busy?.status || activeTool?.dropzonePrompt || 'Open a local video'}
        </span>
        <div className="loading-actions">
          <label className="secondary button">
            Choose video files
            <input
              hidden
              type="file"
              accept="video/*"
              multiple
              disabled={!!m.busy}
              onChange={(ev) => ingest(Array.from(ev.target.files || []))}
            />
          </label>
          <button
            type="button"
            className="primary"
            disabled={!!m.busy}
            onClick={() => void m.loadSample(Boolean(activeTool?.sampleWithCaptions))}
          >
            <Play fill="currentColor" />
            Load sample project
          </button>
        </div>
      </div>
    )
  const c: Controls = { asset, e, t, seek, set: m.patch, select, tool, modal, toast }
  const previewRange = (r: Range) => {
    select(r)
    end.current = r.end
    start.current = r.start
    const v = video.current
    if (v) {
      v.currentTime = r.start
      void v.play().catch(() => toast('Press Space to preview.'))
    }
  }
  const browserOpen = openPanels.includes('tool-browser')
  const inspectorOpen = openPanels.includes('inspector')
  const renderToolContextBanner = (tab: Tool) =>
    activeTool && !bannerDismissed && tab === activeTool.railTab ? (
      <ToolContextBanner
        tool={activeTool}
        onPick={pick}
        onSample={() => {
          video.current?.pause()
          void m.loadSample(Boolean(activeTool.sampleWithCaptions)).then(() => {
            toast('Loaded sample project (Lunar Orbit.mp4).')
          })
        }}
        onOpenGuide={() => {
          setGuideOpen(true)
          requestAnimationFrame(() => {
            document.getElementById('tool-guide-content')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
          })
        }}
        onDismiss={() => setBannerDismissed(true)}
      />
    ) : null

  const renderToolGuide = (tab: Tool) =>
    activeTool && tab === activeTool.railTab ? (
      <ToolGuideDrawer
        tool={activeTool}
        open={guideOpen}
        onToggle={() => setGuideOpen((v) => !v)}
        onNavigateTool={navigateTool}
      />
    ) : null

  return (
    <main
      className="dock-shell"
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
      <header>
        <Brand />
        <i />
        <button className="project" title="Project media" onClick={() => tool('Media')}>
          <span>{basename(asset.name)}</span>
          <ChevronDown />
        </button>
        {asset.id === 'sample' && <span className="sample">Sample</span>}
        <div className="spacer" />
        <span className="gpu-pill" title="100% local processing via WebCodecs and WebGL2">
          <span className="gpu-dot" aria-hidden="true" />
          Local GPU · 0 MB Uploaded · Free 4K
        </span>
        <button className="local" title="Project and privacy" onClick={() => modal('settings')}>
          <ShieldCheck />
          Local project
        </button>
        <button className="secondary import" onClick={() => modal('import')}>
          <Plus />
          Import
        </button>
        <button className="primary export" onClick={() => showExport()}>
          <ArrowUpFromLine />
          Export
        </button>
      </header>
      <nav aria-label="Editing tools">
        {(Object.keys(tools) as Tool[]).map((s) => {
          const Glyph = tools[s]
          const isBrowser = isToolBrowserTab(s)
          const isCurrent = isBrowser
            ? browserOpen && browserTab === s && chosen === s
            : inspectorOpen && inspectorTab === s && chosen === s
          return (
            <button
              aria-expanded={isCurrent}
              aria-controls={isBrowser ? 'tool-browser-panel' : 'inspector'}
              className={isCurrent ? 'current' : ''}
              key={s}
              onClick={() => {
                if (isBrowser) {
                  if (browserOpen && browserTab === s && chosen === s) {
                    dockRef.current?.closePanel('tool-browser')
                    choose(inspectorTab)
                  } else {
                    openToolTab(s)
                  }
                } else {
                  if (inspectorOpen && inspectorTab === s && chosen === s) {
                    dockRef.current?.closePanel('inspector')
                  } else {
                    openToolTab(s)
                  }
                }
              }}
              title={s}
            >
              <Glyph />
              <span>{s}</span>
            </button>
          )
        })}
        <div className="spacer" />
        <button
          type="button"
          className={'icon rail-workspace-btn' + (workspaceOpen ? ' on' : '')}
          data-workspace-trigger="true"
          aria-label="Workspace layouts and panels"
          aria-haspopup="menu"
          aria-expanded={workspaceOpen}
          title="Workspace presets & panel layout"
          onClick={() => setWorkspaceOpen((v) => !v)}
        >
          <Grid2x2 />
        </button>
        <Icon label="Keyboard shortcuts (?)" onClick={() => modal('help')}>
          <Keyboard />
        </Icon>
        <Icon label="Project & privacy" onClick={() => modal('settings')}>
          <Settings2 />
        </Icon>
      </nav>
      <WorkspaceMenu
        open={workspaceOpen}
        activePreset={activePreset}
        openPanels={openPanels}
        showToolsLink={!extension}
        onSelectPreset={(preset) => {
          dockRef.current?.applyPreset(preset, {
            inspectorTitle: 'Inspector · ' + inspectorTab,
            toolBrowserTitle: browserTab,
            openToolBrowser: browserOpen,
          })
          toast(
            preset === 'default'
              ? 'Applied Default Workspace.'
              : preset === 'timeline-focus'
                ? 'Applied Timeline Focus layout.'
                : 'Applied Vertical / Shorts layout.',
          )
        }}
        onTogglePanel={(id) => {
          const title =
            id === 'inspector'
              ? 'Inspector · ' + inspectorTab
              : id === 'tool-browser'
                ? browserTab
                : undefined
          dockRef.current?.togglePanel(id, title)
        }}
        onResetLayout={() => {
          dockRef.current?.resetLayout({
            inspectorTitle: 'Inspector · ' + inspectorTab,
            toolBrowserTitle: browserTab,
            openToolBrowser: false,
          })
          choose(inspectorTab)
          toast('Workspace layout reset to factory defaults.')
        }}
        onClose={() => setWorkspaceOpen(false)}
      />
      <DockWorkspace
        ref={dockRef}
        videoRef={video}
        initialInspectorTitle={'Inspector · ' + inspectorTab}
        initialToolBrowserTitle={browserTab}
        initialOpenToolBrowser={isToolBrowserTab(initialRailTab)}
        onPresetChange={setActivePreset}
        onOpenPanelsChange={setOpenPanels}
        onHostsReady={() => setWorkspaceReady(true)}
        onPanelClosed={(id) => {
          if (id === 'tool-browser' && isToolBrowserTab(chosen)) {
            choose(inspectorTab)
          }
        }}
        panels={{
          preview: (
            <Viewer
              key={asset.id}
              {...c}
              moveCaptions={browserOpen && browserTab === 'Captions'}
              video={video}
              url={m.url}
              step={step}
              toggle={toggle}
              playing={playing}
              loop={loop}
              setLoop={setLoop}
              alphaPreview={alphaPreview}
              setAlphaPreview={setAlphaPreview}
              splitCompare={splitCompare}
              setSplitCompare={setSplitCompare}
            />
          ),
          timeline: (
            <Timeline
              {...c}
              undo={() => m.history(true)}
              redo={() => m.history(false)}
              canUndo={m.canUndo}
              canRedo={m.canRedo}
              split={() => save(true)}
              mark={mark}
            />
          ),
          inspector: (
            <aside
              ref={inspectorRef}
              aria-label={inspectorTab}
              id="inspector"
              className="dock-aside"
              data-tool-target={activeTool?.inspectorTarget || ''}
              key={inspectorTab + asset.id + (activeTool?.slug || '')}
            >
              {renderToolContextBanner(inspectorTab)}
              {inspectorTab === 'Trim' && (
                <Trim
                  c={c}
                  mark={mark}
                  add={() => {
                    save()
                    if (!openPanels.includes('saved-clips')) {
                      dockRef.current?.openOrFocusPanel('saved-clips')
                    }
                  }}
                  showSavedClips={false}
                  autoOpenPauses={activeTool?.inspectorTarget === 'pause-cuts'}
                  autoOpenSpeedRamp={activeTool?.inspectorTarget === 'speed-ramp'}
                  preview={previewRange}
                />
              )}
              {inspectorTab === 'Frame' && (
                <Frame
                  projects={m.projects}
                  c={c}
                  autoOpenColorStudio={activeTool?.inspectorTarget === 'color-studio'}
                  splitCompare={splitCompare}
                  onToggleSplitCompare={(next) =>
                    setSplitCompare((prev) => (typeof next === 'boolean' ? next : !prev))
                  }
                />
              )}
              {renderToolGuide(inspectorTab)}
            </aside>
          ),
          'saved-clips': (
            <aside aria-label="Saved clips" id="saved-clips-panel" className="dock-aside saved-clips-aside">
              <SavedClips c={c} preview={previewRange} />
            </aside>
          ),
          'tool-browser': (
            <aside
              aria-label={browserTab}
              id="tool-browser-panel"
              className="dock-aside tool-browser-aside"
              data-tool-target={activeTool?.inspectorTarget || ''}
              key={browserTab + asset.id + (activeTool?.slug || '')}
            >
              {renderToolContextBanner(browserTab)}
              {browserTab === 'Downloads' && (
                <Downloads
                  work={m.work}
                  c={c}
                  ingest={ingest}
                  jobs={m.jobs}
                  erase={m.removeJob}
                  refresh={m.refresh}
                />
              )}
              {browserTab === 'Media' && (
                <Media
                  c={c}
                  projects={m.projects}
                  pick={pick}
                  open={(id) => {
                    video.current?.pause()
                    m.open(id)
                      .then(() => tool('Trim'))
                      .catch((e) => toast(String(e)))
                  }}
                  erase={(id) => {
                    erase(id)
                    modal('delete')
                  }}
                />
              )}
              {browserTab === 'Audio' && (
                <AudioPanel c={c} file={m.getFile} work={m.work} extract={() => showExport('M4A')} />
              )}
              {browserTab === 'Captions' && (
                <Captions
                  c={c}
                  file={m.getFile}
                  work={m.work}
                  autoOpenKinetic={activeTool?.inspectorTarget === 'kinetic-captions'}
                />
              )}
              {browserTab === 'AI Clips' && <Highlights c={c} file={m.getFile} work={m.work} />}
              {browserTab === 'Exports' && (
                <Exports
                  retry={m.retry}
                  jobs={m.jobs.filter((j) => j.source !== 'download')}
                  erase={m.removeJob}
                  c={c}
                  onLaunchPreset={(preset) => showExport(preset.format, preset)}
                  onOpenDialog={() => showExport('MP4', null)}
                  alphaPreview={alphaPreview}
                  onToggleAlphaPreview={() => setAlphaPreview((v) => !v)}
                />
              )}
              {renderToolGuide(browserTab)}
            </aside>
          ),
        }}
      />
      {popup === 'import' && (
        <ImportDialog
          c={c}
          submit={(url) => ingest([url])}
          pick={pick}
          record={() => modal('record')}
          onSample={() => {
            modal(null)
            video.current?.pause()
            void m.loadSample(Boolean(activeTool?.sampleWithCaptions)).then(() => {
              toast('Loaded sample project (Lunar Orbit.mp4).')
            })
          }}
        />
      )}
      {popup === 'export' && (
        <ExportDialog
          c={c}
          initial={format}
          initialPreset={exportPreset}
          submit={(s) => {
            setExportPreset(null)
            modal(null)
            tool('Exports')
            void m.output(s)
          }}
        />
      )}
      {popup === 'record' && <Record c={c} importFile={(f) => ingest([f])} />}
      {popup === 'help' && <Help close={() => modal(null)} />}
      {popup === 'settings' && <Settings c={c} />}
      {popup === 'delete' && (
        <Modal close={() => modal(null)} title="Delete project?">
          <p>
            This removes the local video and all its edits. Exported files are kept. Interrupted exports and
            overlays using this source will lose access to it.
          </p>
          <button
            className="primary wide"
            onClick={() => {
              modal(null)
              void m.erase(eraseId)
            }}
          >
            Delete local project
          </button>
        </Modal>
      )}
      {m.busy && (
        <Modal title={m.busy.status} close={m.cancel}>
          <div className="row">
            <LoaderCircle className="spin" />
            {m.busy.fraction !== undefined && (
              <>
                <progress aria-label={m.busy.status} max="1" value={m.busy.fraction} />
                {Math.round(m.busy.fraction * 100)}%
              </>
            )}
          </div>
          <p>Keep this tab open while processing.</p>
          <button className="secondary wide" onClick={m.cancel}>
            Cancel
          </button>
        </Modal>
      )}
      {drop && (
        <div className="drag">
          <Film />
          Drop video files to import
        </div>
      )}
      {m.saveError && (
        <section className="save-warning" role="alert">
          <strong>{m.saveError}</strong>
          <button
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
            className="secondary"
            onClick={() => {
              if (window.confirm('Discard the unsaved edits in this tab and open the latest saved version?'))
                void m.discardChanges()
            }}
          >
            Reload saved
          </button>
        </section>
      )}
      {message && (
        <div role="status" className="toast">
          {message}
          <Icon label="Dismiss" onClick={() => notify('')}>
            <X />
          </Icon>
        </div>
      )}
    </main>
  )
}
