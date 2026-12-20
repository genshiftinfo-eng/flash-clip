'use client'
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import {
  createDockview,
  FloatingGroupModule,
  registerModules,
  type DockviewApi,
  type DockviewGroupPanel,
  type DockviewTheme,
  type IContentRenderer,
  type IHeaderActionsRenderer,
  type IDockviewPanel,
} from 'dockview'
import {
  applyWorkspacePreset,
  clearPersistedDockLayout,
  DOCK_PANEL_IDS,
  PANEL_SPECS,
  readPersistedDockLayout,
  writePersistedDockLayout,
  type ApplyPresetOptions,
  type DockPanelId,
  type WorkspacePresetId,
} from './dockLayout'

let modulesRegistered = false
function ensureDockviewModules() {
  if (modulesRegistered) return
  try {
    registerModules([FloatingGroupModule])
  } catch {
    /* Already registered. */
  }
  modulesRegistered = true
}

const FLASH_CLIP_THEME: DockviewTheme = {
  name: 'flashclip',
  className: 'dockview-theme-flashclip',
  colorScheme: 'dark',
  gap: 0,
  dndOverlayMounting: 'relative',
  dndPanelOverlay: 'content',
  dndTabIndicator: 'line',
}

export type DockWorkspaceHandle = {
  openOrFocusPanel: (id: DockPanelId, title?: string) => void
  closePanel: (id: DockPanelId) => void
  togglePanel: (id: DockPanelId, title?: string) => void
  updatePanelTitle: (id: DockPanelId, title: string) => void
  applyPreset: (preset: WorkspacePresetId, opts?: ApplyPresetOptions) => void
  resetLayout: (opts?: ApplyPresetOptions) => void
  isPanelOpen: (id: DockPanelId) => boolean
  toggleMaximizeActive: () => void
}

type Props = {
  videoRef: RefObject<HTMLVideoElement | null>
  initialInspectorTitle: string
  initialToolBrowserTitle: string
  initialOpenToolBrowser: boolean
  panels: Record<DockPanelId, ReactNode>
  onPresetChange?: (preset: WorkspacePresetId) => void
  onOpenPanelsChange?: (ids: DockPanelId[]) => void
  onPanelClosed?: (id: DockPanelId) => void
  onActivePanelChange?: (id: DockPanelId | null) => void
  onHostsReady?: () => void
}

function makeActionButton(title: string, svgPath: string, className: string): HTMLButtonElement {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'fc-dv-action ' + className
  btn.title = title
  btn.setAttribute('aria-label', title)
  btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svgPath}</svg>`
  return btn
}

const SVG_FLOAT =
  '<rect x="3" y="4" width="18" height="14" rx="2"/><rect x="11" y="10" width="8" height="6" rx="1" fill="currentColor" fill-opacity="0.2"/>'
const SVG_DOCK =
  '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>'
const SVG_MAXIMIZE =
  '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>'
const SVG_RESTORE =
  '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>'
const SVG_CLOSE = '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'

export const DockWorkspace = forwardRef<DockWorkspaceHandle, Props>(function DockWorkspace(
  {
    videoRef,
    initialInspectorTitle,
    initialToolBrowserTitle,
    initialOpenToolBrowser,
    panels,
    onPresetChange,
    onOpenPanelsChange,
    onPanelClosed,
    onActivePanelChange,
    onHostsReady,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const parkingRef = useRef<HTMLDivElement>(null)
  const apiRef = useRef<DockviewApi | null>(null)
  const presetRef = useRef<WorkspacePresetId>('default')
  const hoveredGroupIdRef = useRef<string | null>(null)
  const isRebuildingRef = useRef(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const callbacksRef = useRef({
    onPresetChange,
    onOpenPanelsChange,
    onPanelClosed,
    onActivePanelChange,
    onHostsReady,
  })
  callbacksRef.current = {
    onPresetChange,
    onOpenPanelsChange,
    onPanelClosed,
    onActivePanelChange,
    onHostsReady,
  }

  // Persistent DOM host elements for every panel so React portals NEVER unmount <video> / WebGL2
  const [hostMap, setHostMap] = useState<Record<DockPanelId, HTMLDivElement> | null>(null)
  const hostMapRef = useRef<Record<DockPanelId, HTMLDivElement> | null>(null)

  const preserveVideoAcrossDomMove = (fn: () => void) => {
    const v = videoRef.current
    const wasPlaying = Boolean(v && !v.paused && !v.ended)
    const savedTime = v ? v.currentTime : 0
    fn()
    if (v) {
      requestAnimationFrame(() => {
        if (Math.abs(v.currentTime - savedTime) > 0.08 && Number.isFinite(savedTime)) {
          try {
            v.currentTime = savedTime
          } catch {
            /* Ignore if media not yet seekable. */
          }
        }
        if (wasPlaying && v.paused) {
          void v.play().catch(() => {})
        }
        window.dispatchEvent(new Event('flash-clip-panel-moved'))
      })
    }
  }

  const syncOpenPanels = (api: DockviewApi) => {
    const openIds = api.panels
      .map((p) => p.id as DockPanelId)
      .filter((id) => (DOCK_PANEL_IDS as readonly string[]).includes(id))
    callbacksRef.current.onOpenPanelsChange?.(openIds)
  }

  const scheduleSave = (api: DockviewApi) => {
    if (isRebuildingRef.current) return
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      try {
        if (api.panels.length > 0) {
          writePersistedDockLayout(api.toJSON(), presetRef.current)
        }
      } catch {
        /* Serialization may fail transiently during unmount. */
      }
    }, 220)
  }

  const parkHost = (id: DockPanelId) => {
    const host = hostMapRef.current?.[id]
    const parking = parkingRef.current
    if (host && parking && host.parentElement !== parking) {
      parking.appendChild(host)
    }
  }

  const openPanelInHomePosition = (api: DockviewApi, id: DockPanelId, title?: string) => {
    const existing = api.getPanel(id)
    if (existing) {
      if (title) existing.api.setTitle(title)
      existing.api.setActive()
      return existing
    }
    const spec = PANEL_SPECS[id]
    const panelTitle = title || spec.title
    const w = Math.max(800, api.width || containerRef.current?.clientWidth || 1320)
    const h = Math.max(520, api.height || containerRef.current?.clientHeight || 800)

    const preview = api.getPanel('preview')
    const timeline = api.getPanel('timeline')
    const inspector = api.getPanel('inspector')
    const savedClips = api.getPanel('saved-clips')

    const base = {
      id,
      component: id,
      title: panelTitle,
      minimumWidth: spec.minimumWidth,
      minimumHeight: spec.minimumHeight,
    }

    let created: IDockviewPanel
    if (id === 'tool-browser') {
      if (preview) {
        created = api.addPanel({
          ...base,
          initialWidth: Math.round(Math.min(350, Math.max(300, w * 0.25))),
          position: { referencePanel: preview, direction: 'left' },
        })
      } else {
        created = api.addPanel({ ...base, initialWidth: 320, position: { direction: 'left' } })
      }
    } else if (id === 'inspector') {
      if (savedClips) {
        created = api.addPanel({
          ...base,
          position: { referencePanel: savedClips, direction: 'above' },
        })
      } else if (preview) {
        created = api.addPanel({
          ...base,
          initialWidth: Math.round(Math.min(372, Math.max(320, w * 0.26))),
          position: { referencePanel: preview, direction: 'right' },
        })
      } else {
        created = api.addPanel({ ...base, initialWidth: 344, position: { direction: 'right' } })
      }
    } else if (id === 'saved-clips') {
      if (inspector) {
        created = api.addPanel({
          ...base,
          initialHeight: Math.round(Math.min(280, Math.max(200, h * 0.32))),
          position: { referencePanel: inspector, direction: 'below' },
        })
      } else if (timeline) {
        created = api.addPanel({
          ...base,
          initialWidth: 320,
          position: { referencePanel: timeline, direction: 'right' },
        })
      } else {
        created = api.addPanel({ ...base, initialWidth: 320, position: { direction: 'right' } })
      }
    } else if (id === 'timeline') {
      if (preview) {
        created = api.addPanel({
          ...base,
          initialHeight: Math.round(Math.min(286, Math.max(220, h * 0.31))),
          position: { referencePanel: preview, direction: 'below' },
        })
      } else {
        created = api.addPanel({ ...base, initialHeight: 250, position: { direction: 'below' } })
      }
    } else {
      // preview
      if (timeline) {
        created = api.addPanel({
          ...base,
          position: { referencePanel: timeline, direction: 'above' },
        })
      } else if (inspector) {
        created = api.addPanel({
          ...base,
          position: { referencePanel: inspector, direction: 'left' },
        })
      } else {
        created = api.addPanel(base)
      }
    }

    created.api.setActive()
    return created
  }

  useEffect(() => {
    const container = containerRef.current
    const parking = parkingRef.current
    if (!container || !parking) return

    ensureDockviewModules()

    // Create persistent portal hosts once for the lifecycle of DockWorkspace
    const hosts = {} as Record<DockPanelId, HTMLDivElement>
    for (const id of DOCK_PANEL_IDS) {
      const div = document.createElement('div')
      div.className = 'fc-dock-host fc-dock-host-' + id
      div.dataset.panelId = id
      parking.appendChild(div)
      hosts[id] = div
    }
    hostMapRef.current = hosts
    setHostMap(hosts)
    callbacksRef.current.onHostsReady?.()

    const api = createDockview(container, {
      theme: FLASH_CLIP_THEME,
      singleTabMode: 'fullwidth',
      floatingGroupBounds: 'boundedWithinViewport',
      createComponent(options): IContentRenderer {
        const panelId = options.id as DockPanelId
        const slot = document.createElement('div')
        slot.className = 'fc-dock-panel-slot'
        slot.dataset.panelSlot = panelId
        return {
          element: slot,
          init() {
            const host = hostMapRef.current?.[panelId]
            if (host) {
              slot.appendChild(host)
            }
          },
          dispose() {
            const host = hostMapRef.current?.[panelId]
            if (host && slot.contains(host)) {
              parkHost(panelId)
            }
          },
        }
      },
      createRightHeaderActionComponent(group: DockviewGroupPanel): IHeaderActionsRenderer {
        const el = document.createElement('div')
        el.className = 'fc-dv-header-actions'

        const floatBtn = makeActionButton('Float panel', SVG_FLOAT, 'fc-dv-float')
        const maxBtn = makeActionButton('Maximize panel (`)', SVG_MAXIMIZE, 'fc-dv-max')
        const closeBtn = makeActionButton('Close panel', SVG_CLOSE, 'fc-dv-close')

        el.append(floatBtn, maxBtn, closeBtn)

        let disposables: { dispose(): void }[] = []

        return {
          element: el,
          init(params) {
            const syncButtons = () => {
              const isMax = params.api.isMaximized()
              maxBtn.classList.toggle('active', isMax)
              maxBtn.title = isMax ? 'Restore panel (`)' : 'Maximize panel (`)'
              maxBtn.setAttribute('aria-label', maxBtn.title)
              maxBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${isMax ? SVG_RESTORE : SVG_MAXIMIZE}</svg>`

              const isFloating = params.api.location.type === 'floating'
              floatBtn.classList.toggle('active', isFloating)
              floatBtn.title = isFloating ? 'Dock panel back to workspace' : 'Pop out as floating window'
              floatBtn.setAttribute('aria-label', floatBtn.title)
              floatBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${isFloating ? SVG_DOCK : SVG_FLOAT}</svg>`
              maxBtn.style.display = isFloating ? 'none' : ''
            }

            floatBtn.onclick = (ev) => {
              ev.stopPropagation()
              const active = group.activePanel
              if (!active) return
              preserveVideoAcrossDomMove(() => {
                if (params.api.location.type === 'floating') {
                  const panelId = active.id as DockPanelId
                  const title = active.title
                  active.api.close()
                  openPanelInHomePosition(params.containerApi, panelId, title)
                } else {
                  const box = container.getBoundingClientRect()
                  const fw = Math.min(Math.max(420, Math.round(box.width * 0.48)), Math.max(420, box.width - 48))
                  const fh = Math.min(Math.max(300, Math.round(box.height * 0.54)), Math.max(300, box.height - 48))
                  params.containerApi.addFloatingGroup(active, {
                    width: fw,
                    height: fh,
                    x: Math.max(24, Math.round((box.width - fw) / 2)),
                    y: Math.max(24, Math.round((box.height - fh) / 2)),
                  })
                }
              })
              syncButtons()
            }

            maxBtn.onclick = (ev) => {
              ev.stopPropagation()
              if (params.api.isMaximized()) {
                params.api.exitMaximized()
              } else {
                params.api.maximize()
              }
              syncButtons()
            }

            closeBtn.onclick = (ev) => {
              ev.stopPropagation()
              const active = group.activePanel
              if (active) active.api.close()
            }

            syncButtons()
            disposables = [
              params.containerApi.onDidMaximizedGroupChange(() => syncButtons()),
              params.api.onDidLocationChange(() => syncButtons()),
              params.api.onDidActivePanelChange(() => syncButtons()),
            ]
          },
          dispose() {
            for (const d of disposables) d.dispose()
            disposables = []
          },
        }
      },
    })

    apiRef.current = api

    // Measure initial container dimensions cleanly before adding panels
    const rect = container.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      api.layout(rect.width, rect.height, true)
    }

    // Load persisted layout or build Default Workspace
    isRebuildingRef.current = true
    try {
      const saved = readPersistedDockLayout()
      let restored = false
      if (saved) {
        try {
          api.fromJSON(saved.layout)
          if (api.panels.length > 0) {
            presetRef.current = saved.preset
            restored = true
          }
        } catch {
          clearPersistedDockLayout()
        }
      }
      if (!restored) {
        presetRef.current = 'default'
        applyWorkspacePreset(api, 'default', {
          inspectorTitle: initialInspectorTitle,
          toolBrowserTitle: initialToolBrowserTitle,
          openToolBrowser: initialOpenToolBrowser,
          containerWidth: rect.width,
          containerHeight: rect.height,
        })
      } else {
        // Ensure dynamic titles & SEO route auto-opened tool browser are respected
        const insp = api.getPanel('inspector')
        if (insp) insp.api.setTitle(initialInspectorTitle)
        if (initialOpenToolBrowser) {
          openPanelInHomePosition(api, 'tool-browser', initialToolBrowserTitle)
        }
      }
    } finally {
      isRebuildingRef.current = false
    }

    callbacksRef.current.onPresetChange?.(presetRef.current)
    syncOpenPanels(api)

    // Keep Dockview synced at 60fps when outer shell resizes
    const ro = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect
      if (box && box.width > 0 && box.height > 0) {
        api.layout(box.width, box.height)
      }
    })
    ro.observe(container)

    const subLayout = api.onDidLayoutChange(() => {
      syncOpenPanels(api)
      scheduleSave(api)
    })

    const subMove = api.onDidMovePanel(() => {
      preserveVideoAcrossDomMove(() => {})
    })

    const subRemove = api.onDidRemovePanel((panel) => {
      if (!isRebuildingRef.current) {
        const id = panel.id as DockPanelId
        parkHost(id)
        callbacksRef.current.onPanelClosed?.(id)
        syncOpenPanels(api)
      }
    })

    const subActive = api.onDidActivePanelChange((ev) => {
      const id = (ev.panel?.id as DockPanelId | undefined) ?? null
      callbacksRef.current.onActivePanelChange?.(id)
    })

    // Track hovered group for Premiere/AE-style single-key (`) maximize
    const handlePointerMove = (ev: PointerEvent) => {
      const target = ev.target as Node | null
      if (!target) return
      const group = api.groups.find((g) => g.element.contains(target))
      if (group) hoveredGroupIdRef.current = group.id
    }
    container.addEventListener('pointermove', handlePointerMove, { passive: true })

    // Backtick (`) maximizes or restores the hovered / active panel group
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey) return
      if (ev.key !== '`' && ev.code !== 'Backquote') return
      const target = ev.target as HTMLElement | null
      if (target && target.matches('input,textarea,select,[contenteditable]')) return
      const currentMax = api.groups.find((g) => g.api.isMaximized())
      if (currentMax) {
        ev.preventDefault()
        currentMax.api.exitMaximized()
        return
      }
      const hovered = hoveredGroupIdRef.current ? api.getGroup(hoveredGroupIdRef.current) : undefined
      const candidate =
        (hovered && hovered.api.location.type === 'grid' ? hovered : undefined) ||
        (api.activeGroup && api.activeGroup.api.location.type === 'grid' ? api.activeGroup : undefined) ||
        api.groups.find((g) => g.api.location.type === 'grid')
      if (candidate) {
        ev.preventDefault()
        candidate.api.maximize()
      }
    }
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      container.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('keydown', handleKeyDown)
      ro.disconnect()
      subLayout.dispose()
      subMove.dispose()
      subRemove.dispose()
      subActive.dispose()
      for (const id of DOCK_PANEL_IDS) {
        parkHost(id)
        hosts[id].remove()
      }
      api.dispose()
      apiRef.current = null
      hostMapRef.current = null
    }
    // Intentionally mounted once for the studio session so video/WebGL2 DOM stays rock-solid
  }, [])

  useImperativeHandle(
    ref,
    () => ({
      openOrFocusPanel(id, title) {
        const api = apiRef.current
        if (!api) return
        // If another group is maximized, restore it so the requested panel is visible
        const maxed = api.groups.find((g) => g.api.isMaximized())
        if (maxed && !maxed.panels.some((p) => p.id === id)) {
          maxed.api.exitMaximized()
        }
        preserveVideoAcrossDomMove(() => {
          openPanelInHomePosition(api, id, title)
        })
        syncOpenPanels(api)
      },
      closePanel(id) {
        const api = apiRef.current
        if (!api) return
        const panel = api.getPanel(id)
        if (panel) {
          preserveVideoAcrossDomMove(() => {
            panel.api.close()
          })
          syncOpenPanels(api)
        }
      },
      togglePanel(id, title) {
        const api = apiRef.current
        if (!api) return
        const panel = api.getPanel(id)
        if (panel) {
          preserveVideoAcrossDomMove(() => {
            panel.api.close()
          })
        } else {
          preserveVideoAcrossDomMove(() => {
            openPanelInHomePosition(api, id, title)
          })
        }
        syncOpenPanels(api)
      },
      updatePanelTitle(id, title) {
        const panel = apiRef.current?.getPanel(id)
        if (panel && panel.title !== title) {
          panel.api.setTitle(title)
        }
      },
      applyPreset(preset, opts) {
        const api = apiRef.current
        const container = containerRef.current
        if (!api || !container) return
        preserveVideoAcrossDomMove(() => {
          isRebuildingRef.current = true
          try {
            for (const id of DOCK_PANEL_IDS) parkHost(id)
            presetRef.current = preset
            const rect = container.getBoundingClientRect()
            applyWorkspacePreset(api, preset, {
              ...opts,
              containerWidth: rect.width,
              containerHeight: rect.height,
            })
            writePersistedDockLayout(api.toJSON(), preset)
          } finally {
            isRebuildingRef.current = false
          }
        })
        callbacksRef.current.onPresetChange?.(preset)
        syncOpenPanels(api)
      },
      resetLayout(opts) {
        const api = apiRef.current
        const container = containerRef.current
        if (!api || !container) return
        clearPersistedDockLayout()
        preserveVideoAcrossDomMove(() => {
          isRebuildingRef.current = true
          try {
            for (const id of DOCK_PANEL_IDS) parkHost(id)
            presetRef.current = 'default'
            const rect = container.getBoundingClientRect()
            applyWorkspacePreset(api, 'default', {
              ...opts,
              containerWidth: rect.width,
              containerHeight: rect.height,
            })
          } finally {
            isRebuildingRef.current = false
          }
        })
        callbacksRef.current.onPresetChange?.('default')
        syncOpenPanels(api)
      },
      isPanelOpen(id) {
        return Boolean(apiRef.current?.getPanel(id))
      },
      toggleMaximizeActive() {
        const api = apiRef.current
        if (!api) return
        const maxed = api.groups.find((g) => g.api.isMaximized())
        if (maxed) {
          maxed.api.exitMaximized()
          return
        }
        const target =
          (api.activeGroup && api.activeGroup.api.location.type === 'grid' ? api.activeGroup : undefined) ||
          api.groups.find((g) => g.api.location.type === 'grid')
        target?.api.maximize()
      },
    }),
    [],
  )

  return (
    <div className="dock-workspace-shell">
      <div ref={containerRef} className="dock-workspace-root" />
      <div ref={parkingRef} className="fc-dock-parking" aria-hidden="true" />
      {hostMap &&
        DOCK_PANEL_IDS.map((id) => createPortal(panels[id], hostMap[id], 'fc-portal-' + id))}
    </div>
  )
})
