import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X, ChevronDown } from 'lucide-react'
import { time, parse, type Asset, type Edit, type Range } from '../../../packages/shared/model'
export type Tool = 'Downloads' | 'Media' | 'Trim' | 'Captions' | 'AI Clips' | 'Frame' | 'Audio' | 'Exports'
export type Popup =
  'import' | 'export' | 'help' | 'about' | 'record' | 'delete' | 'rename' | 'settings' | null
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
  return (
    <div className="brand">
      <svg width="30" height="31" viewBox="0 0 34 34" aria-hidden="true">
        <path fill="currentColor" stroke="none" d="M12 1H33L22 12H11L8 16H24L5 34L10 21H0L12 1Z" />
      </svg>
      <b>Flash Clip</b>
    </div>
  )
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
      className={'icon ' + className + (on ? ' on' : '')}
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
    <div className="select">
      <select aria-label={label} value={value} onChange={(ev) => change(ev.target.value)}>
        {(Array.isArray(options) ? options.map((v) => [v, v]) : Object.entries(options)).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      <ChevronDown size={14} />
    </div>
  )
}
export function Clock({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (n: number) => void
}) {
  const [s, ss] = useState(time(value))
  useEffect(() => ss(time(value)), [value])
  return (
    <input
      type="text"
      aria-label={label}
      spellCheck={false}
      className="clock"
      value={s}
      onFocus={(ev) => ev.target.select()}
      onChange={(ev) => ss(ev.target.value)}
      onBlur={() => {
        const n = parse(s)
        ss(time(value))
        if (Number.isFinite(n) && Math.abs(n - value) > 0.0005) onChange(n)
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
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(ev) => {
        ev.preventDefault()
        close()
      }}
      onClick={(ev) => {
        if (ev.target === ref.current) close()
      }}
      aria-label={title}
    >
      <div className="dialog-content">
        <div className="row">
          <h2>{title}</h2>
          <Icon onClick={close} label="Close">
            <X />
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
  return (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{
        background: 'linear-gradient(to right,#ddd ' + ((value - min) / (max - min)) * 100 + '%, #434343 0)',
      }}
      onChange={(ev) => change(+ev.target.value)}
    />
  )
}
