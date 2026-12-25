'use client'
import { ArrowCounterClockwise } from '@phosphor-icons/react'
import {
  DEFAULT_CAPTION_BG,
  type CaptionBackground,
  type CaptionBgMode,
  type CaptionBgStyle,
  type Edit,
} from '../../../../packages/shared/model'
import { resolveCaptionBg } from '../../../../packages/caption-engine'
import { Select, Slider } from '../common'

const BG_COLOR_SWATCHES = [
  { label: 'Obsidian', value: '#09090B' },
  { label: 'Charcoal', value: '#1C1C22' },
  { label: 'White', value: '#FFFFFF' },
  { label: 'Paper', value: '#F5F2EB' },
  { label: 'Yellow', value: '#FACC15' },
  { label: 'Red', value: '#FF3B1D' },
  { label: 'Cobalt', value: '#2563EB' },
  { label: 'Emerald', value: '#10B981' },
] as const

const BG_STYLE_OPTIONS: Record<CaptionBgStyle, string> = {
  solid: 'Solid',
  glass: 'Frosted glass',
  outline: 'Outline box',
  brutalist: 'Hard offset',
}

const BG_MODE_ITEMS: readonly { id: CaptionBgMode; label: string }[] = [
  { id: 'phrase', label: 'Phrase' },
  { id: 'line', label: 'Line' },
  { id: 'word', label: 'Word' },
]

type Props = {
  value: CaptionBackground | undefined
  onChange: (patch: Partial<Edit>) => void
}

export function CaptionBgControls({ value, onChange }: Props) {
  const bg = resolveCaptionBg(value)

  const update = (patch: Partial<CaptionBackground>) => {
    onChange({
      captionBg: {
        ...bg,
        ...patch,
      },
    })
  }

  const showBorderColor =
    bg.borderWidth > 0 || bg.style === 'outline' || bg.style === 'brutalist'

  return (
    <div className="panel-section caption-bg-section">
      <div className="caption-bg-header">
        <div className="caption-bg-title-wrap">
          <span className="section-title">Caption background</span>
          <span className="caption-bg-state">{bg.enabled ? 'On' : 'None'}</span>
        </div>
        <button
          type="button"
          className={'switch ' + (bg.enabled ? 'enabled' : '')}
          role="switch"
          aria-checked={bg.enabled}
          aria-label="Enable caption background"
          onClick={() => update({ enabled: !bg.enabled })}
        >
          <i />
        </button>
      </div>

      {bg.enabled && (
        <div className="caption-bg-controls">
          <div>
            <label>Apply to</label>
            <div className="tabs caption-bg-mode-tabs" role="radiogroup" aria-label="Background scope">
              {BG_MODE_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={bg.mode === item.id}
                  className={bg.mode === item.id ? 'on' : ''}
                  onClick={() => update({ mode: item.id })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="setting-select">
            <span>Style</span>
            <Select
              label="Caption background style"
              value={bg.style}
              options={BG_STYLE_OPTIONS}
              change={(next) => update({ style: next as CaptionBgStyle })}
            />
          </div>

          <div>
            <div className="caption-bg-color-head">
              <label>Fill color</label>
              <span className="caption-bg-hex">{bg.color.toUpperCase()}</span>
            </div>
            <div className="caption-bg-swatches">
              {BG_COLOR_SWATCHES.map((sw) => {
                const active = bg.color.toLowerCase() === sw.value.toLowerCase()
                return (
                  <button
                    key={sw.value}
                    type="button"
                    className={'caption-bg-swatch' + (active ? ' is-active' : '')}
                    style={{ backgroundColor: sw.value }}
                    title={sw.label}
                    aria-label={`Background color ${sw.label}`}
                    aria-pressed={active}
                    onClick={() => update({ color: sw.value })}
                  />
                )
              })}
              <label className="caption-bg-picker" title="Custom background color">
                <input
                  type="color"
                  aria-label="Custom caption background color"
                  value={/^#[0-9a-f]{6}$/i.test(bg.color) ? bg.color : '#09090B'}
                  onChange={(ev) => update({ color: ev.target.value })}
                />
                <span>Custom</span>
              </label>
            </div>
          </div>

          <div className="setting">
            <span>Opacity</span>
            <Slider
              label="Background opacity"
              value={Math.round(bg.opacity * 100)}
              min={0}
              max={100}
              step={1}
              change={(n) => update({ opacity: n / 100 })}
            />
            <output>{Math.round(bg.opacity * 100)}%</output>
          </div>

          <div className="setting">
            <span>Width</span>
            <Slider
              label="Background horizontal padding"
              value={Math.round(bg.paddingX * 100)}
              min={0}
              max={140}
              step={2}
              change={(n) => update({ paddingX: n / 100 })}
            />
            <output>{Math.round(bg.paddingX * 100)}%</output>
          </div>

          <div className="setting">
            <span>Height</span>
            <Slider
              label="Background vertical padding"
              value={Math.round(bg.paddingY * 100)}
              min={0}
              max={100}
              step={2}
              change={(n) => update({ paddingY: n / 100 })}
            />
            <output>{Math.round(bg.paddingY * 100)}%</output>
          </div>

          <div className="setting">
            <span>Radius</span>
            <Slider
              label="Background corner radius"
              value={Math.round(bg.radius * 100)}
              min={0}
              max={100}
              step={2}
              change={(n) => update({ radius: n / 100 })}
            />
            <output>{Math.round(bg.radius * 100)}%</output>
          </div>

          <div className="setting">
            <span>Border</span>
            <Slider
              label="Background border width"
              value={Number(bg.borderWidth.toFixed(1))}
              min={0}
              max={6}
              step={0.5}
              change={(n) => update({ borderWidth: n })}
            />
            <output>{bg.borderWidth.toFixed(1)}px</output>
          </div>

          {showBorderColor && (
            <div>
              <div className="caption-bg-color-head">
                <label>Border color</label>
                <span className="caption-bg-hex">{bg.borderColor.toUpperCase()}</span>
              </div>
              <div className="caption-bg-swatches">
                {BG_COLOR_SWATCHES.map((sw) => {
                  const active = bg.borderColor.toLowerCase() === sw.value.toLowerCase()
                  return (
                    <button
                      key={sw.value}
                      type="button"
                      className={'caption-bg-swatch' + (active ? ' is-active' : '')}
                      style={{ backgroundColor: sw.value }}
                      title={sw.label}
                      aria-label={`Border color ${sw.label}`}
                      aria-pressed={active}
                      onClick={() => update({ borderColor: sw.value })}
                    />
                  )
                })}
                <label className="caption-bg-picker" title="Custom border color">
                  <input
                    type="color"
                    aria-label="Custom caption border color"
                    value={/^#[0-9a-f]{6}$/i.test(bg.borderColor) ? bg.borderColor : '#FFFFFF'}
                    onChange={(ev) => update({ borderColor: ev.target.value })}
                  />
                  <span>Custom</span>
                </label>
              </div>
            </div>
          )}

          <button
            type="button"
            className="secondary wide caption-bg-reset"
            onClick={() => onChange({ captionBg: { ...DEFAULT_CAPTION_BG } })}
          >
            <ArrowCounterClockwise size={13} weight="bold" />
            Remove background
          </button>
        </div>
      )}
    </div>
  )
}
