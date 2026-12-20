'use client'
import { useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Columns2,
  FileUp,
  Film,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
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
  defaultOpen = false,
  splitCompare = false,
  onToggleSplitCompare,
}: {
  c: Controls
  defaultOpen?: boolean
  splitCompare?: boolean
  onToggleSplitCompare?: (next?: boolean) => void
}) {
  const { e, set, toast } = c
  const [open, setOpen] = useState(defaultOpen || isColorGradeActive(e.colorGrade))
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
      toast('Choose an Adobe IRIDAS .cube 3D LUT file.')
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
      toast(`Loaded ${parsed.size}x${parsed.size}x${parsed.size} 3D LUT: ${parsed.title}`)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not parse .cube LUT file.')
    }
  }

  const activeLabel = grade.customLutName
    ? grade.customLutName.replace(/\.cube$/i, '')
    : COLOR_PRESETS.find((p) => p.id === grade.preset)?.name ?? 'Off'

  return (
    <section className="pause-cuts color-studio" aria-label="Analog Film Halation and 3D LUT Studio">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Film />
        <span>Color &amp; 3D LUT Studio</span>
        {active && <span className="speed-badge">{activeLabel}</span>}
        {open ? <ChevronUp /> : <ChevronDown />}
      </button>

      {open && (
        <div className="color-studio-body">
          <div className="row color-studio-top">
            <div className="row color-studio-toggle-group">
              <span className="audio-pro-label">
                <Sparkles />
                Grade
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={grade.enabled}
                aria-label="Enable film color grading"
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
            <div className="row color-studio-top-btns">
              {onToggleSplitCompare && (
                <button
                  type="button"
                  className={'mini compare-btn' + (splitCompare ? ' on' : '')}
                  aria-pressed={splitCompare}
                  title="Split-screen Before / After comparison wipe"
                  onClick={() => {
                    if (!grade.enabled) set({ colorGrade: createColorPreset('kodak-500t') })
                    onToggleSplitCompare(!splitCompare)
                  }}
                >
                  <Columns2 />
                  Wipe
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
                  <RotateCcw />
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="color-presets-grid" role="group" aria-label="Cinema 3D LUT presets">
            {COLOR_PRESETS.map((p) => {
              const selected = !grade.customLutId && grade.preset === p.id && (p.id === 'none' ? !grade.enabled : grade.enabled)
              return (
                <button
                  key={p.id}
                  type="button"
                  className={'color-preset-btn' + (selected ? ' on' : '')}
                  aria-pressed={selected}
                  onClick={() => pickPreset(p.id)}
                >
                  <strong>{p.name}</strong>
                  <small>{p.tag}</small>
                </button>
              )
            })}
          </div>

          <div className="lut-upload-box">
            <div className="row">
              <span className="lut-upload-title">
                {grade.customLutName
                  ? `${grade.customLutName}${lutMeta ? ` · ${lutMeta.size}³` : ''}`
                  : 'Custom 3D LUT (.cube)'}
              </span>
              {grade.customLutId && (
                <Icon
                  label="Remove custom .cube LUT"
                  onClick={() => {
                    setLutMeta(null)
                    updateGrade({ customLutId: undefined, customLutName: undefined })
                  }}
                >
                  <X />
                </Icon>
              )}
            </div>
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
              <FileUp />
              {grade.customLutName ? 'Replace .cube LUT' : 'Load .cube 3D LUT'}
            </button>
          </div>

          <div className="color-sliders-group">
            <span className="color-group-heading">3D LUT &amp; Film Optics</span>
            <div className="row">
              <span>LUT strength</span>
              <Slider
                label="3D LUT strength"
                min={0}
                max={1}
                step={0.01}
                value={grade.lutIntensity}
                change={(lutIntensity) => updateGrade({ enabled: true, lutIntensity })}
              />
              <output>{Math.round(grade.lutIntensity * 100)}%</output>
            </div>
            <div className="row">
              <span>Halation</span>
              <Slider
                label="Analog film halation intensity"
                min={0}
                max={1}
                step={0.01}
                value={grade.halation}
                change={(halation) => updateGrade({ enabled: true, halation })}
              />
              <output>{Math.round(grade.halation * 100)}%</output>
            </div>
            <div className="row">
              <span>Bloom</span>
              <Slider
                label="Highlight bloom intensity"
                min={0}
                max={1}
                step={0.01}
                value={grade.bloom}
                change={(bloom) => updateGrade({ enabled: true, bloom })}
              />
              <output>{Math.round(grade.bloom * 100)}%</output>
            </div>
            <div className="row">
              <span>35mm grain</span>
              <Slider
                label="35mm film grain"
                min={0}
                max={1}
                step={0.01}
                value={grade.grain}
                change={(grain) => updateGrade({ enabled: true, grain })}
              />
              <output>{Math.round(grade.grain * 100)}%</output>
            </div>
            <div className="row">
              <span>Vignette</span>
              <Slider
                label="Optical lens vignette"
                min={0}
                max={1}
                step={0.01}
                value={grade.vignette}
                change={(vignette) => updateGrade({ enabled: true, vignette })}
              />
              <output>{Math.round(grade.vignette * 100)}%</output>
            </div>
          </div>

          <div className="color-sliders-group">
            <span className="color-group-heading">Primary Grading</span>
            <div className="row">
              <span>Exposure</span>
              <Slider
                label="Exposure EV"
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
            <div className="row">
              <span>Contrast</span>
              <Slider
                label="Filmic contrast"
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
            <div className="row">
              <span>Temp</span>
              <Slider
                label="Color temperature"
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
            <div className="row">
              <span>Saturation</span>
              <Slider
                label="Color saturation"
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
          </div>

          <p className="color-studio-hint">
            Hardware WebGL2 TEXTURE_3D trilinear grading and 3-pass separable halation/bloom render identically
            in live preview and 4K exports.
          </p>
        </div>
      )}
    </section>
  )
}
