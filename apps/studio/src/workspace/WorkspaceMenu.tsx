'use client'
import { useEffect, useRef } from 'react'
import {
  ArrowCounterClockwise,
  ArrowUpRight,
  Check,
  Columns,
  DeviceMobile,
  Layout,
  Rows,
  SquaresFour,
} from '@phosphor-icons/react'
import {
  DOCK_PANEL_IDS,
  PANEL_SPECS,
  WORKSPACE_PRESETS,
  type DockPanelId,
  type WorkspacePresetId,
} from './dockLayout'

type Props = {
  open: boolean
  activePreset: WorkspacePresetId
  openPanels: DockPanelId[]
  anchorRect?: { left: number; bottom: number } | null
  showToolsLink?: boolean
  onSelectPreset: (preset: WorkspacePresetId) => void
  onTogglePanel: (id: DockPanelId) => void
  onResetLayout: () => void
  onClose: () => void
}

const PRESET_ICONS: Record<WorkspacePresetId, typeof SquaresFour> = {
  default: Columns,
  'timeline-focus': Rows,
  'vertical-shorts': DeviceMobile,
}

export function WorkspaceMenu({
  open,
  activePreset,
  openPanels,
  showToolsLink = true,
  onSelectPreset,
  onTogglePanel,
  onResetLayout,
  onClose,
}: Props) {
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handlePointer = (ev: PointerEvent) => {
      const target = ev.target as Node | null
      if (!menuRef.current || !target) return
      if (menuRef.current.contains(target)) return
      const el = target instanceof Element ? target : target.parentElement
      if (el?.closest('[data-workspace-trigger="true"]')) return
      onClose()
    }
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        onClose()
      }
    }
    window.addEventListener('pointerdown', handlePointer)
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('pointerdown', handlePointer)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      ref={menuRef}
      className="workspace-popover"
      role="menu"
      aria-label="Workspace layouts and panels"
    >
      <div className="workspace-popover-head">
        <span className="workspace-popover-eyebrow">
          <Layout size={14} weight="regular" />
          Workspace Presets
        </span>
        <kbd title="Press backtick to maximize or restore the hovered panel">`</kbd>
      </div>

      <div className="workspace-popover-section">
        {WORKSPACE_PRESETS.map((preset) => {
          const Glyph = PRESET_ICONS[preset.id]
          const active = activePreset === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              role="menuitemradio"
              aria-checked={active}
              className={'workspace-preset-item' + (active ? ' active' : '')}
              onClick={() => {
                onSelectPreset(preset.id)
                onClose()
              }}
            >
              <Glyph size={16} weight={active ? 'duotone' : 'regular'} />
              <span className="workspace-preset-copy">
                <strong>{preset.name}</strong>
                <small>{preset.description}</small>
              </span>
              {active && <Check size={14} weight="bold" className="workspace-check" />}
            </button>
          )
        })}
      </div>

      <div className="workspace-popover-divider" />

      <div className="workspace-popover-section">
        <span className="workspace-popover-label">Panels</span>
        <div className="workspace-panel-grid">
          {DOCK_PANEL_IDS.map((id) => {
            const visible = openPanels.includes(id)
            return (
              <button
                key={id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={visible}
                className={'workspace-panel-chip' + (visible ? ' on' : '')}
                onClick={() => onTogglePanel(id)}
              >
                <span className="workspace-chip-dot" aria-hidden="true" />
                {PANEL_SPECS[id].title}
              </button>
            )
          })}
        </div>
      </div>

      <div className="workspace-popover-divider" />

      <div className="workspace-popover-footer">
        <button
          type="button"
          role="menuitem"
          className="workspace-action-btn"
          onClick={() => {
            onResetLayout()
            onClose()
          }}
        >
          <ArrowCounterClockwise size={14} weight="regular" />
          Reset Layout
        </button>
        {showToolsLink && (
          <a href="/tools" className="workspace-action-btn" role="menuitem">
            <ArrowUpRight size={14} weight="regular" />
            All Tools Directory
          </a>
        )}
      </div>
    </div>
  )
}
