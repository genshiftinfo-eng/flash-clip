import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CaretDown, X } from '@phosphor-icons/react'
import { time, parse, type Asset, type ColorGrade, type Edit, type MotionPresetOverrides, type Range, type VisualEffects } from '../../../packages/shared/model'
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

export function Select({
  label,
  value,
  options,
  change,
}: {
  label: string
  value: string | number
  options: Record<string, string> | readonly string[]
  change: (value: string) => void
}) {
  return (
    <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', width: '100%' }}>
      <select
        aria-label={label}
        value={value}
        style={{ width: '100%', paddingRight: 28, appearance: 'none' }}
        onChange={(ev) => change(ev.target.value)}
      >
        {(Array.isArray(options) ? options.map((v) => [v, v]) : Object.entries(options)).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      <CaretDown
        size={14}
        weight="regular"
        style={{ position: 'absolute', right: 9, pointerEvents: 'none', color: 'var(--ed-ink-muted)' }}
      />
    </div>
  )
}

export function Clock({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min?: number
  max?: number
  onChange: (n: number) => void
}) {
  const [s, ss] = useState(time(value))
  useEffect(() => ss(time(value)), [value])
  return (
    <input
      type="text"
      aria-label={label}
      spellCheck={false}
      className="ed-input timecode"
      style={{ width: 84, textAlign: 'center' }}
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
        color: 'var(--ed-ink)',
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
            <X size={16} weight="regular" />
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
        background: `linear-gradient(to right, rgba(241,244,246,0.88) ${pct}%, rgba(255,255,255,0.14) 0)`,
      }}
      onChange={(ev) => change(+ev.target.value)}
    />
  )
}
