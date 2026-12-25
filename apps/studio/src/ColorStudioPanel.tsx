'use client'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { ArrowCounterClockwise, Columns, UploadSimple, X } from '@phosphor-icons/react'
import {
  COLOR_PRESETS,
  DEFAULT_COLOR_GRADE,
  HSL_BANDS,
  cacheStoredCubeLut,
  createColorPreset,
  isColorGradeActive,
  parseCubeLut,
} from '../../../packages/media-core/colorStudio'
import {
  DEFAULT_VISUAL_EFFECTS,
  FILTERS_41,
  getFilterCss,
} from '../../../packages/media-core/visualEffects'
import { store } from '../../../packages/storage'
import type { ColorGrade, ColorPresetId, HslBandKey } from '../../../packages/shared/model'
import { Icon, Slider, type Controls, type StagePreviewOverride } from './common'
import { InspectorAccordion, VisualPreviewCard } from './components/VisualPreviewCard'
import {
  bakeColorLookThumbnail,
  bakeFilterThumbnail,
  useVideoFrameSnapshot,
} from './lib/useVideoFrameSnapshot'

type ColorTab = 'looks' | 'filters' | 'hsl' | 'wheels' | 'scopes'
type ScopeMode = 'waveform' | 'parade' | 'vectorscope' | 'histogram'

const FILTER_CATS = ['All', 'Film', 'Light', 'Lens', 'Retro', 'Glitch', 'Stylize'] as const

function LiveVideoScopes({ mode }: { mode: ScopeMode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let raf = 0
    let lastDraw = 0
    const sampleCanvas = document.createElement('canvas')
    sampleCanvas.width = 96
    sampleCanvas.height = 54
    const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true })

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      if (now - lastDraw < 90) return
      lastDraw = now
      const out = canvasRef.current
      if (!out || !sCtx) return
      const ctx = out.getContext('2d')
      if (!ctx) return

      const w = out.width
      const h = out.height
      ctx.fillStyle = '#090b0e'
      ctx.fillRect(0, 0, w, h)

      // Subtle graticule lines
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'
      ctx.lineWidth = 1
      for (let g = 1; g <= 3; g++) {
        const y = Math.round((h * g) / 4) + 0.5
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }

      const sourceEl =
        (document.querySelector('.screen canvas.gl-stage') as HTMLCanvasElement | null) ||
        (document.querySelector('.screen video') as HTMLVideoElement | null)
      if (!sourceEl) return

      try {
        sCtx.drawImage(sourceEl, 0, 0, sampleCanvas.width, sampleCanvas.height)
      } catch {
        return
      }
      const img = sCtx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data
      const sw = sampleCanvas.width
      const sh = sampleCanvas.height

      if (mode === 'histogram') {
        const rBins = new Uint16Array(64)
        const gBins = new Uint16Array(64)
        const bBins = new Uint16Array(64)
        let maxBin = 1
        for (let i = 0; i < img.length; i += 4) {
          const rb = img[i] >> 2
          const gb = img[i + 1] >> 2
          const bb = img[i + 2] >> 2
          rBins[rb]++
          gBins[gb]++
          bBins[bb]++
          maxBin = Math.max(maxBin, rBins[rb], gBins[gb], bBins[bb])
        }
        const plot = (bins: Uint16Array, color: string) => {
          ctx.fillStyle = color
          const bw = w / 64
          for (let i = 0; i < 64; i++) {
            const bh = (bins[i] / maxBin) * (h - 6)
            ctx.fillRect(i * bw, h - bh, bw, bh)
          }
        }
        ctx.globalCompositeOperation = 'lighter'
        plot(rBins, 'rgba(239,68,68,0.55)')
        plot(gBins, 'rgba(34,197,94,0.55)')
        plot(bBins, 'rgba(59,130,246,0.55)')
        ctx.globalCompositeOperation = 'source-over'
      } else if (mode === 'waveform') {
        ctx.fillStyle = 'rgba(141, 181, 253, 0.35)'
        for (let x = 0; x < sw; x++) {
          const ox = (x / sw) * w
          for (let y = 0; y < sh; y += 2) {
            const idx = (y * sw + x) * 4
            const luma = (0.2126 * img[idx] + 0.7152 * img[idx + 1] + 0.0722 * img[idx + 2]) / 255
            ctx.fillRect(ox, (1 - luma) * (h - 4) + 2, 2, 1.5)
          }
        }
      } else if (mode === 'parade') {
        const third = w / 3
        const colors = ['rgba(239,68,68,0.42)', 'rgba(34,197,94,0.42)', 'rgba(59,130,246,0.42)']
        for (let ch = 0; ch < 3; ch++) {
          ctx.fillStyle = colors[ch]
          for (let x = 0; x < sw; x += 2) {
            const ox = ch * third + (x / sw) * third
            for (let y = 0; y < sh; y += 2) {
              const v = img[(y * sw + x) * 4 + ch] / 255
              ctx.fillRect(ox, (1 - v) * (h - 4) + 2, 1.5, 1.5)
            }
          }
        }
      } else {
        // Vectorscope (Cb / Cr chroma wheel)
        const cx = w / 2
        const cy = h / 2
        const rad = Math.min(w, h) * 0.44
        ctx.strokeStyle = 'rgba(255,255,255,0.14)'
        ctx.beginPath()
        ctx.arc(cx, cy, rad, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = 'rgba(110, 231, 183, 0.45)'
        for (let i = 0; i < img.length; i += 8) {
          const r = img[i] / 255
          const g = img[i + 1] / 255
          const b = img[i + 2] / 255
          const cb = -0.1687 * r - 0.3313 * g + 0.5 * b
          const cr = 0.5 * r - 0.4187 * g - 0.0813 * b
          ctx.fillRect(cx + cb * rad * 2.1, cy - cr * rad * 2.1, 1.5, 1.5)
        }
      }
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [mode])

  return <canvas ref={canvasRef} width={240} height={108} className="ed-scope-canvas" />
}

export function ColorStudioPanel({
  c,
  videoRef,
  splitCompare = false,
  onToggleSplitCompare,
  onPreview,
}: {
  c: Controls
  videoRef?: RefObject<HTMLVideoElement | null>
  splitCompare?: boolean
  onToggleSplitCompare?: (next?: boolean) => void
  onPreview?: (preview: StagePreviewOverride) => void
}) {
  const { e, set, toast, asset, t } = c
  const [tab, setTab] = useState<ColorTab>('looks')
  const [filterCat, setFilterCat] = useState<string>('All')
  const [selectedBand, setSelectedBand] = useState<HslBandKey>('red')
  const [scopeMode, setScopeMode] = useState<ScopeMode>('waveform')
  const [lutMeta, setLutMeta] = useState<{ size: number; title: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const grade: ColorGrade = e.colorGrade ?? DEFAULT_COLOR_GRADE
  const visuals = e.visuals ?? DEFAULT_VISUAL_EFFECTS
  const active = isColorGradeActive(grade)

  const snap = useVideoFrameSnapshot(videoRef, asset, t)

  useEffect(() => {
    return () => {
      onPreview?.(null)
    }
  }, [tab, onPreview])

  const updateGrade = (patch: Partial<ColorGrade>) => {
    set({
      colorGrade: {
        ...grade,
        ...patch,
      },
    })
  }

  const pickPreset = (presetId: ColorPresetId) => {
    onPreview?.(null)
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

  const hslBand = grade.hsl?.[selectedBand] ?? { h: 0, s: 0, l: 0 }
  const updateHsl = (patch: Partial<{ h: number; s: number; l: number }>) => {
    updateGrade({
      enabled: true,
      hsl: {
        ...(grade.hsl ?? {}),
        [selectedBand]: { ...hslBand, ...patch },
      },
    })
  }

  const wheels = grade.wheels ?? {
    lift: { r: 0, g: 0, b: 0, luma: 0 },
    gamma: { r: 0, g: 0, b: 0, luma: 0 },
    gain: { r: 0, g: 0, b: 0, luma: 0 },
    offset: { r: 0, g: 0, b: 0, luma: 0 },
  }

  const curves = grade.curves ?? {
    luma: [0, 0.25, 0.5, 0.75, 1],
    r: [0, 0.25, 0.5, 0.75, 1],
    g: [0, 0.25, 0.5, 0.75, 1],
    b: [0, 0.25, 0.5, 0.75, 1],
  }

  const visibleFilters =
    filterCat === 'All'
      ? FILTERS_41
      : FILTERS_41.filter((f) => f.id === 'none' || f.category === filterCat)

  const hasActiveLook = grade.enabled && (grade.preset !== 'none' || Boolean(grade.customLutId))

  return (
    <>
      <div className="panel-subbar">
        <span className="panel-subbar-label">Color Grading</span>
        <div className="row">
          {onToggleSplitCompare && active && (
            <button
              type="button"
              className={'mini' + (splitCompare ? ' on' : '')}
              aria-pressed={splitCompare}
              onClick={() => onToggleSplitCompare(!splitCompare)}
            >
              <Columns size={14} weight="regular" />
              Split
            </button>
          )}
          {(active || visuals.filterId !== 'none') && (
            <Icon
              label="Reset color grade"
              onClick={() => {
                onPreview?.(null)
                set({
                  colorGrade: DEFAULT_COLOR_GRADE,
                  visuals: { ...visuals, filterId: 'none' },
                })
                setLutMeta(null)
                onToggleSplitCompare?.(false)
              }}
            >
              <ArrowCounterClockwise size={15} weight="regular" />
            </Icon>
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

      <div className="ed-subtabs" role="tablist" aria-label="Color workspace">
        {(
          [
            ['looks', 'Looks'],
            ['filters', 'Filters'],
            ['hsl', 'HSL'],
            ['wheels', 'Wheels'],
            ['scopes', 'Scopes'],
          ] as [ColorTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={'ed-subtab' + (tab === id ? ' on' : '')}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'looks' && (
        <section className="panel-section" aria-label="Color">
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
                : 'Import .cube LUT'}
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

          {hasActiveLook && (
            <div className="vfx-intensity-bar">
              <div className="setting">
                <span>Intensity</span>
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
            </div>
          )}

          <span className="section-title">3D LUT Looks</span>
          <div className="vfx-grid-2" role="group" aria-label="Color presets">
            {COLOR_PRESETS.map((p) => {
              const selected =
                !grade.customLutId &&
                grade.preset === p.id &&
                (p.id === 'none' ? !grade.enabled : grade.enabled)
              return (
                <VisualPreviewCard
                  key={p.id}
                  label={p.name}
                  sublabel={p.tag}
                  thumbnailUrl={snap.frameUrl}
                  active={selected}
                  bakeSrc={() => bakeColorLookThumbnail(snap.imageData, p.id, snap.frameKey)}
                  bakeDepsKey={`${snap.frameKey}:${p.id}`}
                  onSelect={() => pickPreset(p.id)}
                  onHoverStart={() =>
                    onPreview?.({
                      label: p.name,
                      colorGrade: createColorPreset(p.id),
                    })
                  }
                  onHoverEnd={() => onPreview?.(null)}
                />
              )
            })}
          </div>

          <InspectorAccordion title="Primary Adjustments" defaultOpen>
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
              <output>{(grade.exposure > 0 ? '+' : '') + grade.exposure.toFixed(2)}</output>
            </div>
            <div className="setting">
              <span>Contrast</span>
              <Slider
                label="Contrast"
                min={-0.5}
                max={0.5}
                step={0.02}
                value={grade.contrast}
                change={(contrast) => updateGrade({ enabled: true, contrast })}
              />
              <output>{Math.round(grade.contrast * 100)}%</output>
            </div>
            <div className="setting">
              <span>Saturation</span>
              <Slider
                label="Saturation"
                min={-1}
                max={1}
                step={0.02}
                value={grade.saturation}
                change={(saturation) => updateGrade({ enabled: true, saturation })}
              />
              <output>{Math.round(grade.saturation * 100)}%</output>
            </div>
            <div className="setting">
              <span>Temp</span>
              <Slider
                label="Temperature"
                min={-1}
                max={1}
                step={0.02}
                value={grade.temperature}
                change={(temperature) => updateGrade({ enabled: true, temperature })}
              />
              <output>{Math.round(grade.temperature * 100)}</output>
            </div>
            <div className="setting">
              <span>Tint</span>
              <Slider
                label="Tint"
                min={-1}
                max={1}
                step={0.02}
                value={grade.tint ?? 0}
                change={(tint) => updateGrade({ enabled: true, tint })}
              />
              <output>{Math.round((grade.tint ?? 0) * 100)}</output>
            </div>
          </InspectorAccordion>

          <InspectorAccordion title="Analog Film & Texture" defaultOpen={false}>
            <div className="setting">
              <span>LUT Strength</span>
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
          </InspectorAccordion>
        </section>
      )}

      {tab === 'filters' && (
        <section className="panel-section" aria-label="Color Filters">
          <div className="ed-chip-row">
            {FILTER_CATS.map((cat) => (
              <button
                key={cat}
                type="button"
                className={'mini' + (filterCat === cat ? ' on' : '')}
                onClick={() => setFilterCat(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          {visuals.filterId !== 'none' && (
            <div className="vfx-intensity-bar">
              <div className="setting">
                <span>Intensity</span>
                <Slider
                  label="Filter strength"
                  min={0}
                  max={1}
                  step={0.02}
                  value={visuals.filterStrength}
                  change={(filterStrength) =>
                    set({ visuals: { ...visuals, filterStrength } })
                  }
                />
                <output>{Math.round(visuals.filterStrength * 100)}%</output>
              </div>
            </div>
          )}

          <div className="vfx-grid-2" role="group" aria-label="Color filters">
            {visibleFilters.map((f) => {
              const animKind =
                f.category === 'Glitch'
                  ? 'glitch'
                  : f.id === 'vhs-94' || f.id === 'crt-phosphor'
                    ? 'vhs'
                    : f.category === 'Retro'
                      ? 'retro'
                      : 'none'
              return (
                <VisualPreviewCard
                  key={f.id}
                  label={f.name}
                  sublabel={f.id === 'none' ? undefined : f.category}
                  thumbnailUrl={snap.frameUrl}
                  active={visuals.filterId === f.id}
                  filterCss={getFilterCss(f.id, 0.88)}
                  animatedKind={animKind}
                  bakeSrc={
                    f.id === 'none'
                      ? undefined
                      : () => bakeFilterThumbnail(snap.imageData, f.id, snap.frameKey)
                  }
                  bakeDepsKey={`${snap.frameKey}:flt:${f.id}`}
                  onSelect={() => {
                    onPreview?.(null)
                    set({ visuals: { ...visuals, filterId: f.id } })
                  }}
                  onHoverStart={() =>
                    onPreview?.({
                      label: f.name,
                      visuals: {
                        filterId: f.id,
                        filterStrength: visuals.filterStrength || 0.75,
                      },
                    })
                  }
                  onHoverEnd={() => onPreview?.(null)}
                />
              )
            })}
          </div>
        </section>
      )}

      {tab === 'hsl' && (
        <section className="panel-section">
          <span className="section-title">8-Band HSL Secondary</span>
          <div className="ed-hsl-dots">
            {HSL_BANDS.map((band) => (
              <button
                key={band.key}
                type="button"
                title={band.label}
                aria-label={band.label}
                className={'ed-hsl-dot' + (selectedBand === band.key ? ' on' : '')}
                style={{ backgroundColor: band.swatch }}
                onClick={() => setSelectedBand(band.key)}
              />
            ))}
          </div>
          <div className="setting">
            <span>Hue ({selectedBand})</span>
            <Slider
              label="HSL Hue"
              min={-1}
              max={1}
              step={0.02}
              value={hslBand.h}
              change={(h) => updateHsl({ h })}
            />
            <output>{Math.round(hslBand.h * 180)}°</output>
          </div>
          <div className="setting">
            <span>Saturation</span>
            <Slider
              label="HSL Saturation"
              min={-1}
              max={1}
              step={0.02}
              value={hslBand.s}
              change={(s) => updateHsl({ s })}
            />
            <output>{Math.round(hslBand.s * 100)}%</output>
          </div>
          <div className="setting">
            <span>Luminance</span>
            <Slider
              label="HSL Luminance"
              min={-1}
              max={1}
              step={0.02}
              value={hslBand.l}
              change={(l) => updateHsl({ l })}
            />
            <output>{Math.round(hslBand.l * 100)}%</output>
          </div>
        </section>
      )}

      {tab === 'wheels' && (
        <section className="panel-section">
          <span className="section-title">Lift / Gamma / Gain / Offset</span>
          {(['lift', 'gamma', 'gain', 'offset'] as const).map((wKey) => {
            const val = wheels[wKey]
            return (
              <div key={wKey} className="ed-mini-card">
                <div className="row">
                  <strong style={{ textTransform: 'capitalize' }}>{wKey}</strong>
                  <output>{(val.luma >= 0 ? '+' : '') + Math.round(val.luma * 100)}</output>
                </div>
                <div className="setting">
                  <span>Luma</span>
                  <Slider
                    label={`${wKey} luma`}
                    min={-0.5}
                    max={0.5}
                    step={0.02}
                    value={val.luma}
                    change={(luma) => {
                      const nextWheels = { ...wheels, [wKey]: { ...val, luma } }
                      const expDelta =
                        (nextWheels.offset.luma + nextWheels.gain.luma * 0.6 + nextWheels.gamma.luma * 0.4) * 0.9
                      const contDelta = (nextWheels.gain.luma - nextWheels.lift.luma) * 0.4
                      updateGrade({
                        enabled: true,
                        wheels: nextWheels,
                        exposure: Math.max(-1.5, Math.min(1.5, Number(expDelta.toFixed(2)))),
                        contrast: Math.max(-0.5, Math.min(0.5, Number(contDelta.toFixed(2)))),
                      })
                    }}
                  />
                </div>
                <div className="setting">
                  <span>Warm / Cool</span>
                  <Slider
                    label={`${wKey} warmth`}
                    min={-0.5}
                    max={0.5}
                    step={0.02}
                    value={val.r}
                    change={(r) => {
                      const nextWheels = { ...wheels, [wKey]: { ...val, r, b: -r } }
                      const tempDelta =
                        (nextWheels.lift.r + nextWheels.gamma.r + nextWheels.gain.r + nextWheels.offset.r) * 0.6
                      updateGrade({
                        enabled: true,
                        wheels: nextWheels,
                        temperature: Math.max(-1, Math.min(1, Number(tempDelta.toFixed(2)))),
                      })
                    }}
                  />
                </div>
              </div>
            )
          })}

          <span className="section-title">RGB &amp; Luma Curve</span>
          <svg viewBox="0 0 220 110" className="ed-curve-svg" aria-label="Luma tone curve">
            <line x1="0" y1="110" x2="220" y2="0" stroke="rgba(255,255,255,0.14)" strokeDasharray="3 3" />
            <polyline
              fill="none"
              stroke="#F1F4F6"
              strokeWidth="2"
              points={curves.luma
                .map((v, i) => `${(i / (curves.luma.length - 1)) * 220},${(1 - v) * 100 + 5}`)
                .join(' ')}
            />
          </svg>
          <div className="setting">
            <span>Midtones</span>
            <Slider
              label="Luma midtone curve"
              min={0.2}
              max={0.8}
              step={0.02}
              value={curves.luma[2]}
              change={(mid) => {
                const nextLuma = [curves.luma[0], Math.max(0.05, mid - 0.25), mid, Math.min(0.95, mid + 0.25), 1]
                updateGrade({
                  enabled: true,
                  curves: { ...curves, luma: nextLuma },
                  exposure: Number(((mid - 0.5) * 1.6).toFixed(2)),
                })
              }}
            />
            <output>{Math.round(curves.luma[2] * 100)}%</output>
          </div>
        </section>
      )}

      {tab === 'scopes' && (
        <section className="panel-section">
          <span className="section-title">Live Video Scopes</span>
          <div className="ed-chip-row">
            {(
              [
                ['waveform', 'Waveform'],
                ['parade', 'RGB Parade'],
                ['vectorscope', 'Vector'],
                ['histogram', 'Histogram'],
              ] as [ScopeMode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                className={'mini' + (scopeMode === m ? ' on' : '')}
                onClick={() => setScopeMode(m)}
              >
                {label}
              </button>
            ))}
          </div>
          <LiveVideoScopes mode={scopeMode} />
        </section>
      )}
    </>
  )
}
