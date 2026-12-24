'use client'
import { useRef, useState } from 'react'
import { ArrowCounterClockwise, Columns, UploadSimple, X } from '@phosphor-icons/react'
import {
  COLOR_PRESETS,
  DEFAULT_COLOR_GRADE,
  cacheStoredCubeLut,
  createColorPreset,
  isColorGradeActive,
  parseCubeLut,
} from '../../../packages/media-core/colorStudio'
import { store } from '../../../packages/storage'
import type { ColorGrade, ColorPresetId } from '../../../packages/shared/model'
import { Icon, Slider, type Controls } from './common'

export function ColorStudioPanel({
  c,
  splitCompare = false,
  onToggleSplitCompare,
}: {
  c: Controls
  splitCompare?: boolean
  onToggleSplitCompare?: (next?: boolean) => void
}) {
  const { e, set, toast } = c
  const [lutMeta, setLutMeta] = useState<{ size: number; title: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const grade: ColorGrade = e.colorGrade ?? DEFAULT_COLOR_GRADE
  const active = isColorGradeActive(grade)

  const updateGrade = (patch: Partial<ColorGrade>) => {
    set({
      colorGrade: {
        ...grade,
        ...patch,
      },
    })
  }

  const pickPreset = (presetId: ColorPresetId) => {
    const next = createColorPreset(presetId)
    set({ colorGrade: next })
    setLutMeta(null)
    if (presetId === 'none' && splitCompare && onToggleSplitCompare) {
      onToggleSplitCompare(false)
    }
  }

  const handleCubeUpload = async (file: File) => {
    if (!/\.cube$/i.test(file.name)) {
      toast('Choose a .cube LUT file.')
      return
    }
    try {
      const text = await file.text()
      const parsed = parseCubeLut(text, file.name.replace(/\.cube$/i, ''))
      const id = 'lut-' + crypto.randomUUID()
      await store(id, file)
      cacheStoredCubeLut(id, parsed)
      setLutMeta({ size: parsed.size, title: parsed.title })
      set({
        colorGrade: {
          ...grade,
          enabled: true,
          preset: 'none',
          lutIntensity: grade.lutIntensity > 0.05 ? grade.lutIntensity : 0.9,
          customLutId: id,
          customLutName: file.name,
        },
      })
      toast(`Loaded ${parsed.title}`)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Invalid .cube file.')
    }
  }

  return (
    <section className="panel-section" aria-label="Color">
      <div className="row">
        <span className="section-title">Color &amp; LUT</span>
        <div className="row">
          {onToggleSplitCompare && active && (
            <button
              type="button"
              className={'mini' + (splitCompare ? ' on' : '')}
              aria-pressed={splitCompare}
              onClick={() => onToggleSplitCompare(!splitCompare)}
            >
              <Columns size={15} weight="regular" />
              Compare
            </button>
          )}
          {active && (
            <button
              type="button"
              className="mini"
              onClick={() => {
                set({ colorGrade: DEFAULT_COLOR_GRADE })
                setLutMeta(null)
                onToggleSplitCompare?.(false)
              }}
            >
              <ArrowCounterClockwise size={15} weight="regular" />
              Reset
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={grade.enabled}
            aria-label="Enable color grade"
            className={'switch ' + (grade.enabled ? 'enabled' : '')}
            onClick={() => {
              if (!grade.enabled && !active) {
                set({ colorGrade: createColorPreset('kodak-500t') })
              } else {
                updateGrade({ enabled: !grade.enabled })
              }
            }}
          >
            <i />
          </button>
        </div>
      </div>

      <div className="preset-grid-2" role="group" aria-label="Color presets">
        {COLOR_PRESETS.map((p) => {
          const selected =
            !grade.customLutId && grade.preset === p.id && (p.id === 'none' ? !grade.enabled : grade.enabled)
          return (
            <button
              key={p.id}
              type="button"
              className={'preset-btn' + (selected ? ' on' : '')}
              aria-pressed={selected}
              onClick={() => pickPreset(p.id)}
            >
              <strong>{p.name}</strong>
            </button>
          )
        })}
      </div>

      <div className="row">
        <input
          ref={fileRef}
          type="file"
          hidden
          accept=".cube"
          onChange={(ev) => {
            const f = ev.target.files?.[0]
            ev.target.value = ''
            if (f) void handleCubeUpload(f)
          }}
        />
        <button type="button" className="secondary wide" onClick={() => fileRef.current?.click()}>
          <UploadSimple size={15} weight="regular" />
          {grade.customLutName
            ? `${grade.customLutName}${lutMeta ? ` · ${lutMeta.size}³` : ''}`
            : 'Load .cube LUT'}
        </button>
        {grade.customLutId && (
          <Icon
            label="Remove LUT"
            onClick={() => {
              setLutMeta(null)
              updateGrade({ customLutId: undefined, customLutName: undefined })
            }}
          >
            <X size={15} weight="regular" />
          </Icon>
        )}
      </div>

      {grade.enabled && (
        <>
          <div className="setting">
            <span>LUT</span>
            <Slider
              label="LUT strength"
              min={0}
              max={1}
              step={0.01}
              value={grade.lutIntensity}
              change={(lutIntensity) => updateGrade({ enabled: true, lutIntensity })}
            />
            <output>{Math.round(grade.lutIntensity * 100)}%</output>
          </div>
          <div className="setting">
            <span>Halation</span>
            <Slider
              label="Halation"
              min={0}
              max={1}
              step={0.01}
              value={grade.halation}
              change={(halation) => updateGrade({ enabled: true, halation })}
            />
            <output>{Math.round(grade.halation * 100)}%</output>
          </div>
          <div className="setting">
            <span>Bloom</span>
            <Slider
              label="Bloom"
              min={0}
              max={1}
              step={0.01}
              value={grade.bloom}
              change={(bloom) => updateGrade({ enabled: true, bloom })}
            />
            <output>{Math.round(grade.bloom * 100)}%</output>
          </div>
          <div className="setting">
            <span>Grain</span>
            <Slider
              label="Grain"
              min={0}
              max={1}
              step={0.01}
              value={grade.grain}
              change={(grain) => updateGrade({ enabled: true, grain })}
            />
            <output>{Math.round(grade.grain * 100)}%</output>
          </div>
          <div className="setting">
            <span>Vignette</span>
            <Slider
              label="Vignette"
              min={0}
              max={1}
              step={0.01}
              value={grade.vignette}
              change={(vignette) => updateGrade({ enabled: true, vignette })}
            />
            <output>{Math.round(grade.vignette * 100)}%</output>
          </div>
          <div className="setting">
            <span>Exposure</span>
            <Slider
              label="Exposure"
              min={-1.5}
              max={1.5}
              step={0.05}
              value={grade.exposure}
              change={(exposure) => updateGrade({ enabled: true, exposure })}
            />
            <output>
              {grade.exposure > 0 ? '+' : ''}
              {grade.exposure.toFixed(2)}
            </output>
          </div>
          <div className="setting">
            <span>Contrast</span>
            <Slider
              label="Contrast"
              min={-0.4}
              max={0.45}
              step={0.01}
              value={grade.contrast}
              change={(contrast) => updateGrade({ enabled: true, contrast })}
            />
            <output>
              {grade.contrast > 0 ? '+' : ''}
              {Math.round(grade.contrast * 100)}
            </output>
          </div>
          <div className="setting">
            <span>Temp</span>
            <Slider
              label="Temperature"
              min={-0.8}
              max={0.8}
              step={0.02}
              value={grade.temperature}
              change={(temperature) => updateGrade({ enabled: true, temperature })}
            />
            <output>
              {grade.temperature > 0 ? '+' : ''}
              {Math.round(grade.temperature * 100)}
            </output>
          </div>
          <div className="setting">
            <span>Saturation</span>
            <Slider
              label="Saturation"
              min={-1}
              max={0.8}
              step={0.02}
              value={grade.saturation}
              change={(saturation) => updateGrade({ enabled: true, saturation })}
            />
            <output>
              {grade.saturation > 0 ? '+' : ''}
              {Math.round(grade.saturation * 100)}
            </output>
          </div>
        </>
      )}
    </section>
  )
}
