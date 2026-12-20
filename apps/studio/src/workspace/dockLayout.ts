import type { DockviewApi, SerializedDockview } from 'dockview'
import type { Tool } from '../common'

export const DOCK_STORAGE_KEY = 'flash-clip-dock-layout'
export const DOCK_LAYOUT_VERSION = 1

export type DockPanelId = 'preview' | 'timeline' | 'inspector' | 'saved-clips' | 'tool-browser'
export type WorkspacePresetId = 'default' | 'timeline-focus' | 'vertical-shorts'

export const DOCK_PANEL_IDS: readonly DockPanelId[] = [
  'preview',
  'timeline',
  'inspector',
  'saved-clips',
  'tool-browser',
] as const

export const TOOL_BROWSER_TABS: readonly Tool[] = [
  'Media',
  'Downloads',
  'Captions',
  'AI Clips',
  'Audio',
  'Exports',
] as const

export const INSPECTOR_TABS: readonly Tool[] = ['Trim', 'Frame'] as const

export function isToolBrowserTab(tab: Tool): boolean {
  return (TOOL_BROWSER_TABS as readonly string[]).includes(tab)
}

export type DockPanelSpec = {
  id: DockPanelId
  title: string
  minimumWidth: number
  minimumHeight: number
}

export const PANEL_SPECS: Record<DockPanelId, DockPanelSpec> = {
  preview: {
    id: 'preview',
    title: 'Preview Player',
    minimumWidth: 320,
    minimumHeight: 220,
  },
  timeline: {
    id: 'timeline',
    title: 'Timeline',
    minimumWidth: 340,
    minimumHeight: 190,
  },
  inspector: {
    id: 'inspector',
    title: 'Inspector',
    minimumWidth: 270,
    minimumHeight: 200,
  },
  'saved-clips': {
    id: 'saved-clips',
    title: 'Saved Clips',
    minimumWidth: 240,
    minimumHeight: 150,
  },
  'tool-browser': {
    id: 'tool-browser',
    title: 'Tool Browser',
    minimumWidth: 280,
    minimumHeight: 200,
  },
}

export type WorkspacePresetMeta = {
  id: WorkspacePresetId
  name: string
  description: string
}

export const WORKSPACE_PRESETS: readonly WorkspacePresetMeta[] = [
  {
    id: 'default',
    name: 'Default Workspace',
    description: 'Preview & timeline center, inspector & clips right',
  },
  {
    id: 'timeline-focus',
    name: 'Timeline Focus',
    description: 'Full-width bottom timeline with compact top deck',
  },
  {
    id: 'vertical-shorts',
    name: 'Vertical / Shorts Mode',
    description: 'Tall 9:16 portrait preview alongside tools & timeline',
  },
] as const

export type PersistedDockLayout = {
  version: number
  preset: WorkspacePresetId
  layout: SerializedDockview
}

export function isValidPanelId(value: unknown): value is DockPanelId {
  return typeof value === 'string' && (DOCK_PANEL_IDS as readonly string[]).includes(value)
}

export function isValidPresetId(value: unknown): value is WorkspacePresetId {
  return value === 'default' || value === 'timeline-focus' || value === 'vertical-shorts'
}

export function serializeDockPayload(
  layout: SerializedDockview,
  preset: WorkspacePresetId,
): string {
  const payload: PersistedDockLayout = {
    version: DOCK_LAYOUT_VERSION,
    preset,
    layout,
  }
  return JSON.stringify(payload)
}

export function parseSavedDockLayout(raw: string | null | undefined): PersistedDockLayout | null {
  if (!raw || typeof raw !== 'string') return null
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedDockLayout> | null
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.version !== DOCK_LAYOUT_VERSION) return null
    if (!parsed.layout || typeof parsed.layout !== 'object') return null
    const layout = parsed.layout as SerializedDockview
    if (!layout.grid || typeof layout.grid !== 'object') return null
    if (!layout.panels || typeof layout.panels !== 'object') return null
    const panelKeys = Object.keys(layout.panels)
    if (!panelKeys.length) return null
    for (const key of panelKeys) {
      if (!isValidPanelId(key)) return null
    }
    const preset: WorkspacePresetId = isValidPresetId(parsed.preset) ? parsed.preset : 'default'
    return {
      version: DOCK_LAYOUT_VERSION,
      preset,
      layout,
    }
  } catch {
    return null
  }
}

export function readPersistedDockLayout(): PersistedDockLayout | null {
  try {
    if (typeof localStorage === 'undefined') return null
    return parseSavedDockLayout(localStorage.getItem(DOCK_STORAGE_KEY))
  } catch {
    return null
  }
}

export function writePersistedDockLayout(layout: SerializedDockview, preset: WorkspacePresetId): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    localStorage.setItem(DOCK_STORAGE_KEY, serializeDockPayload(layout, preset))
    return true
  } catch {
    return false
  }
}

export function clearPersistedDockLayout(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(DOCK_STORAGE_KEY)
  } catch {
    /* Ignore restricted storage. */
  }
}

export type ApplyPresetOptions = {
  inspectorTitle?: string
  toolBrowserTitle?: string
  openToolBrowser?: boolean
  containerWidth?: number
  containerHeight?: number
}

export function applyWorkspacePreset(
  api: DockviewApi,
  preset: WorkspacePresetId,
  options: ApplyPresetOptions = {},
): void {
  const width = Math.max(800, options.containerWidth || api.width || 1320)
  const height = Math.max(520, options.containerHeight || api.height || 800)
  const inspectorTitle = options.inspectorTitle || PANEL_SPECS.inspector.title
  const toolBrowserTitle = options.toolBrowserTitle || PANEL_SPECS['tool-browser'].title

  api.clear()

  if (preset === 'timeline-focus') {
    const preview = api.addPanel({
      id: 'preview',
      component: 'preview',
      title: PANEL_SPECS.preview.title,
      minimumWidth: PANEL_SPECS.preview.minimumWidth,
      minimumHeight: PANEL_SPECS.preview.minimumHeight,
    })

    const inspectorWidth = Math.round(Math.min(420, Math.max(310, width * 0.3)))
    const inspector = api.addPanel({
      id: 'inspector',
      component: 'inspector',
      title: inspectorTitle,
      minimumWidth: PANEL_SPECS.inspector.minimumWidth,
      minimumHeight: PANEL_SPECS.inspector.minimumHeight,
      initialWidth: inspectorWidth,
      position: { referencePanel: preview, direction: 'right' },
    })

    api.addPanel({
      id: 'saved-clips',
      component: 'saved-clips',
      title: PANEL_SPECS['saved-clips'].title,
      minimumWidth: PANEL_SPECS['saved-clips'].minimumWidth,
      minimumHeight: PANEL_SPECS['saved-clips'].minimumHeight,
      inactive: true,
      position: { referencePanel: inspector, direction: 'within' },
    })

    const timelineHeight = Math.round(Math.min(400, Math.max(260, height * 0.44)))
    api.addPanel({
      id: 'timeline',
      component: 'timeline',
      title: PANEL_SPECS.timeline.title,
      minimumWidth: PANEL_SPECS.timeline.minimumWidth,
      minimumHeight: PANEL_SPECS.timeline.minimumHeight,
      initialHeight: timelineHeight,
      position: { direction: 'below' },
    })

    if (options.openToolBrowser) {
      api.addPanel({
        id: 'tool-browser',
        component: 'tool-browser',
        title: toolBrowserTitle,
        minimumWidth: PANEL_SPECS['tool-browser'].minimumWidth,
        minimumHeight: PANEL_SPECS['tool-browser'].minimumHeight,
        initialWidth: Math.round(Math.min(340, Math.max(290, width * 0.25))),
        position: { referencePanel: preview, direction: 'left' },
      })
    }

    inspector.api.setActive()
    preview.api.setActive()
    return
  }

  if (preset === 'vertical-shorts') {
    const preview = api.addPanel({
      id: 'preview',
      component: 'preview',
      title: PANEL_SPECS.preview.title,
      minimumWidth: PANEL_SPECS.preview.minimumWidth,
      minimumHeight: PANEL_SPECS.preview.minimumHeight,
    })

    const rightColumnWidth = Math.round(Math.max(540, width * 0.66))
    const inspector = api.addPanel({
      id: 'inspector',
      component: 'inspector',
      title: inspectorTitle,
      minimumWidth: PANEL_SPECS.inspector.minimumWidth,
      minimumHeight: PANEL_SPECS.inspector.minimumHeight,
      initialWidth: rightColumnWidth,
      position: { referencePanel: preview, direction: 'right' },
    })

    api.addPanel({
      id: 'timeline',
      component: 'timeline',
      title: PANEL_SPECS.timeline.title,
      minimumWidth: PANEL_SPECS.timeline.minimumWidth,
      minimumHeight: PANEL_SPECS.timeline.minimumHeight,
      initialHeight: Math.round(Math.min(300, Math.max(220, height * 0.34))),
      position: { referencePanel: inspector, direction: 'below' },
    })

    api.addPanel({
      id: 'saved-clips',
      component: 'saved-clips',
      title: PANEL_SPECS['saved-clips'].title,
      minimumWidth: PANEL_SPECS['saved-clips'].minimumWidth,
      minimumHeight: PANEL_SPECS['saved-clips'].minimumHeight,
      initialWidth: Math.round(Math.min(340, Math.max(260, rightColumnWidth * 0.42))),
      position: { referencePanel: inspector, direction: 'right' },
    })

    if (options.openToolBrowser) {
      api.addPanel({
        id: 'tool-browser',
        component: 'tool-browser',
        title: toolBrowserTitle,
        minimumWidth: PANEL_SPECS['tool-browser'].minimumWidth,
        minimumHeight: PANEL_SPECS['tool-browser'].minimumHeight,
        position: { referencePanel: inspector, direction: 'within' },
      })
    }

    preview.api.setActive()
    return
  }

  // Default Workspace: Exact Flash Clip layout
  // Center-Top: Preview Player | Center-Bottom: Timeline | Top-Right: Inspector | Bottom-Right: Saved Clips
  const preview = api.addPanel({
    id: 'preview',
    component: 'preview',
    title: PANEL_SPECS.preview.title,
    minimumWidth: PANEL_SPECS.preview.minimumWidth,
    minimumHeight: PANEL_SPECS.preview.minimumHeight,
  })

  const sideWidth = Math.round(Math.min(372, Math.max(320, width * 0.255)))
  const inspector = api.addPanel({
    id: 'inspector',
    component: 'inspector',
    title: inspectorTitle,
    minimumWidth: PANEL_SPECS.inspector.minimumWidth,
    minimumHeight: PANEL_SPECS.inspector.minimumHeight,
    initialWidth: sideWidth,
    position: { referencePanel: preview, direction: 'right' },
  })

  const timelineHeight = Math.round(Math.min(286, Math.max(224, height * 0.31)))
  api.addPanel({
    id: 'timeline',
    component: 'timeline',
    title: PANEL_SPECS.timeline.title,
    minimumWidth: PANEL_SPECS.timeline.minimumWidth,
    minimumHeight: PANEL_SPECS.timeline.minimumHeight,
    initialHeight: timelineHeight,
    position: { referencePanel: preview, direction: 'below' },
  })

  const savedHeight = Math.round(Math.min(286, Math.max(210, height * 0.31)))
  api.addPanel({
    id: 'saved-clips',
    component: 'saved-clips',
    title: PANEL_SPECS['saved-clips'].title,
    minimumWidth: PANEL_SPECS['saved-clips'].minimumWidth,
    minimumHeight: PANEL_SPECS['saved-clips'].minimumHeight,
    initialHeight: savedHeight,
    position: { referencePanel: inspector, direction: 'below' },
  })

  if (options.openToolBrowser) {
    api.addPanel({
      id: 'tool-browser',
      component: 'tool-browser',
      title: toolBrowserTitle,
      minimumWidth: PANEL_SPECS['tool-browser'].minimumWidth,
      minimumHeight: PANEL_SPECS['tool-browser'].minimumHeight,
      initialWidth: Math.round(Math.min(350, Math.max(300, width * 0.25))),
      position: { referencePanel: preview, direction: 'left' },
    })
  }

  preview.api.setActive()
}
