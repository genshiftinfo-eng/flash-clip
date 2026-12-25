import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CaretDown, Check, X } from '@phosphor-icons/react'
import {
  time,
  parse,
  type Asset,
  type ColorGrade,
  type Edit,
  type MotionPresetOverrides,
  type Range,
  type VisualEffects,
} from '../../../packages/shared/model'
import { QlipixLogo } from './components/QlipixLogo'

export type StagePreviewOverride = {
  label?: string
  colorGrade?: ColorGrade
  visuals?: Partial<VisualEffects>
  transitionPreviewId?: string
  motionPresetId?: string
  motionPresetOverrides?: MotionPresetOverrides
} | null

export type Tool =
  | 'Downloads'
  | 'Media'
  | 'Trim'
  | 'Captions'
  | 'Social'
  | 'AI Clips'
  | 'Clips'
  | 'Frame'
  | 'Visuals'
  | 'Color'
  | 'Audio'
  | 'Director'
  | 'ApiKeys'
  | 'Exports'

export type RailTool =
  | 'Media'
  | 'Trim'
  | 'Captions'
  | 'Social'
  | 'Clips'
  | 'Frame'
  | 'Visuals'
  | 'Color'
  | 'Audio'
  | 'Director'
  | 'ApiKeys'

export type Popup =
  | 'import'
  | 'export'
  | 'command'
  | 'help'
  | 'about'
  | 'record'
  | 'delete'
  | 'rename'
  | 'settings'
  | null

export type Controls = {
  asset: Asset
  e: Edit
  t: number
  set: (patch: Partial<Edit>, transient?: boolean) => void
  seek: (t: number) => void
  select: (range: Range) => void
  tool: (tool: Tool) => void
  toast: (message: string) => void
  modal: (popup: Popup) => void
}

export function Brand() {
  return <QlipixLogo size={20} />
}

export function Icon({
  label,
  onClick,
  children,
  disabled = false,
  on = false,
  className = '',
}: {
  label: string
  onClick: () => void
  children: ReactNode
  disabled?: boolean
  on?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`ed-icon-btn ${className}${on ? ' is-active' : ''}`.trim()}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  )
}

export function Listbox({
  label,
  value,
  options,
  change,
  disabled = false,
}: {
  label: string
  value: string | number
  options: Record<string, string> | readonly string[]
  change: (value: string) => void
  disabled?: boolean
}) {
  const entries: [string, string][] = Array.isArray(options)
    ? options.map((v) => [String(v), String(v)])
    : Object.entries(options)

  const currentVal = String(value)
  const selectedIndex = Math.max(
    0,
    entries.findIndex(([k]) => k === currentVal),
  )
  const selectedLabel = entries[selectedIndex]?.[1] ?? currentVal

  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(selectedIndex)
  const [coords, setCoords] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(
    null,
  )

  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()

  useEffect(() => {
    setActiveIndex(selectedIndex)
  }, [selectedIndex, open])

  const updateCoords = () => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const estHeight = Math.min(260, entries.length * 36 + 10)
    const openUp = spaceBelow < Math.min(180, estHeight) && spaceAbove > spaceBelow
    const maxHeight = Math.max(120, Math.min(260, openUp ? spaceAbove : spaceBelow))
    const top = openUp ? Math.max(8, rect.top - Math.min(estHeight, maxHeight) - 4) : rect.bottom + 4
    setCoords({
      top,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
      width: rect.width,
      maxHeight,
    })
  }

  useLayoutEffect(() => {
    if (!open) return
    updateCoords()
  }, [open, entries.length])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    const onReposition = () => updateCoords()
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onReposition)
    window.addEventListener('scroll', onReposition, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onReposition)
      window.removeEventListener('scroll', onReposition, true)
    }
  }, [open, entries.length])

  useEffect(() => {
    if (!open || !menuRef.current) return
    const activeEl = menuRef.current.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`)
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex])

  const commit = (idx: number) => {
    const entry = entries[idx]
    if (entry) {
      change(entry[0])
    }
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleKeyDown = (ev: React.KeyboardEvent) => {
    if (disabled) return
    if (!open) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault()
        setOpen(true)
      }
      return
    }
    if (ev.key === 'ArrowDown') {
      ev.preventDefault()
      setActiveIndex((prev) => (prev + 1) % Math.max(1, entries.length))
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault()
      setActiveIndex((prev) => (prev - 1 + entries.length) % Math.max(1, entries.length))
    } else if (ev.key === 'Home') {
      ev.preventDefault()
      setActiveIndex(0)
    } else if (ev.key === 'End') {
      ev.preventDefault()
      setActiveIndex(Math.max(0, entries.length - 1))
    } else if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault()
      commit(activeIndex)
    } else if (ev.key === 'Tab') {
      setOpen(false)
    }
  }

  const popup =
    open && coords && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={label}
            className="ql-listbox-menu"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight,
              zIndex: 9999,
            }}
          >
            {entries.map(([k, v], idx) => {
              const isSelected = k === currentVal
              const isFocused = idx === activeIndex
              return (
                <button
                  key={k}
                  type="button"
                  role="option"
                  data-idx={idx}
                  aria-selected={isSelected}
                  className={
                    'ql-listbox-option' +
                    (isSelected ? ' is-selected' : '') +
                    (isFocused ? ' is-focused' : '')
                  }
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => commit(idx)}
                >
                  <span className="ql-listbox-option-label">{v}</span>
                  {isSelected && <Check size={14} weight="bold" className="ql-listbox-check" />}
                </button>
              )
            })}
          </div>,
          document.body,
        )
      : null

  return (
    <div className="ql-listbox-wrap">
      <button
        ref={triggerRef}
        type="button"
        className={'ql-listbox-trigger' + (open ? ' is-open' : '')}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={() => !disabled && setOpen((o) => !o)}
        onKeyDown={handleKeyDown}
      >
        <span className="ql-listbox-value">{selectedLabel}</span>
        <CaretDown size={14} weight="bold" className="ql-listbox-caret" />
      </button>
      {popup}
    </div>
  )
}

export const Select = Listbox

export function Clock({
  label,
  value,
  min,
  max,
  onChange,
  shortcutTag,
  onShortcutClick,
  shortcutTitle,
}: {
  label: string
  value: number
  min?: number
  max?: number
  onChange: (n: number) => void
  shortcutTag?: string
  onShortcutClick?: () => void
  shortcutTitle?: string
}) {
  const [s, ss] = useState(time(value))
  useEffect(() => ss(time(value)), [value])

  const inputEl = (
    <input
      type="text"
      aria-label={label}
      spellCheck={false}
      className={'ed-input timecode' + (shortcutTag ? ' has-inline-tag' : '')}
      value={s}
      onFocus={(ev) => ev.target.select()}
      onChange={(ev) => ss(ev.target.value)}
      onBlur={() => {
        const parsed = parse(s)
        ss(time(value))
        if (Number.isFinite(parsed)) {
          let next = parsed
          if (typeof min === 'number') next = Math.max(min, next)
          if (typeof max === 'number') next = Math.min(max, next)
          if (Math.abs(next - value) > 0.0005) onChange(next)
        }
      }}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter') ev.currentTarget.blur()
        if (ev.key === 'Escape') ss(time(value))
      }}
    />
  )

  if (!shortcutTag) return inputEl

  return (
    <div className="clock-inline-wrap">
      {inputEl}
      <button
        type="button"
        className="clock-inline-tag"
        title={shortcutTitle}
        onClick={onShortcutClick}
      >
        {shortcutTag}
      </button>
    </div>
  )
}

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (!d.open) d.showModal()
    return () => {
      if (d.open) d.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      style={{
        background: 'transparent',
        border: 0,
        padding: 0,
        maxWidth: '100vw',
        maxHeight: '100dvh',
        color: 'var(--text-primary)',
      }}
      onCancel={(ev) => {
        ev.preventDefault()
        close()
      }}
      onClick={(ev) => {
        if (ev.target === ref.current) close()
      }}
      aria-label={title}
    >
      <div className="sheet-panel">
        <div className="sheet-head">
          <h2>{title}</h2>
          <Icon onClick={close} label="Close">
            <X size={16} weight="bold" />
          </Icon>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  change,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  change: (n: number) => void
}) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0
  return (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{
        background: `linear-gradient(to right, var(--accent-solid) ${pct}%, var(--border-subtle) 0)`,
      }}
      onChange={(ev) => change(+ev.target.value)}
    />
  )
}
