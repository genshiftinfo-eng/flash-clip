'use client'
import { useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  CaretDown,
  ClosedCaptioning,
  Lightning,
  Microphone,
  Scissors,
  SlidersHorizontal,
  Stack,
  TerminalWindow,
  Waveform,
} from '@phosphor-icons/react'

type PillarId = 'director' | 'timeline' | 'visuals' | 'color' | 'captions' | 'audio'

interface CapabilityItem {
  title: string
  cue: string
}

interface PillarDef {
  id: PillarId
  tabLabel: string
  title: string
  icon: typeof Lightning
  items: CapabilityItem[]
  fullSpecs: string[]
}

const PILLARS: readonly PillarDef[] = [
  {
    id: 'director',
    tabLabel: 'AI Director',
    title: 'Direct edits in plain language',
    icon: Lightning,
    items: [
      { title: 'Edit by Prompt', cue: '1-step Ctrl+Z undo' },
      { title: 'Viral Clip Finder', cue: 'Long-to-short highlights' },
      { title: 'Script-to-Video', cue: 'Rough cut assembly' },
      { title: 'AI Dubbing & Translation', cue: 'Synced voice tracks' },
      { title: 'Free BYOK', cue: 'Groq, Gemini, OpenRouter' },
      { title: '1-Click Workflows', cue: 'Reusable prompt chains' },
    ],
    fullSpecs: [
      'Natural-language Edit-by-Prompt',
      'Script-to-Video Assembly',
      'Long-to-Short Viral Clips & Auto Highlights',
      'AI Video Translator & Audio Dubbing',
      'Saved Prompt Workflows',
      'Free BYOK (Groq, Gemini, OpenRouter) + Paid Slot',
    ],
  },
  {
    id: 'timeline',
    tabLabel: 'Timeline',
    title: 'Precision multi-track editing',
    icon: Scissors,
    items: [
      { title: 'Multi-Track V/A', cue: 'Up to V16 & A16' },
      { title: 'Auto Scene Split', cue: 'Instant cut detection' },
      { title: 'Speed Ramps & Motion Blur', cue: 'Bezier curves, 0.1x to 8x' },
      { title: 'Keyframe Graphs', cue: 'Smooth easing handles' },
      { title: 'Auto Reframe 9:16', cue: 'Subject tracking lock' },
      { title: 'Compound Clips & Layers', cue: 'Grouped adjustment tracks' },
      { title: 'Freeze, Reverse, Crop & Rotate', cue: 'Frame-accurate tools' },
    ],
    fullSpecs: [
      'Multi-Track Timeline (V1–V16 / A1–A16)',
      'Trim, Split, Merge & Auto Scene-Cut',
      'Keyframe Animation & Bezier Graphs',
      'Speed Ramping Curves & Optical Motion Blur',
      'Auto Reframe (9:16, 1:1, 4:5) with Tracking',
      'Compound Clips, Freeze, Reverse & Crop',
    ],
  },
  {
    id: 'visuals',
    tabLabel: 'Visuals',
    title: 'Compositing without round-trips',
    icon: Stack,
    items: [
      { title: 'AI Background Cutout', cue: 'Captions behind subject' },
      { title: 'Chroma Key', cue: 'Green screen + spill clean' },
      { title: 'Shape & Text Masks', cue: 'Bezier & keyframe mattes' },
      { title: 'Motion Tracking', cue: 'Auto-pinned callouts' },
      { title: '40 Transitions & 17 Blends', cue: 'Beat-synced timing' },
      { title: 'Stabilize & Deflicker', cue: 'Clean handheld footage' },
      { title: 'Animated SVGs & Overlays', cue: 'Crisp vector motion' },
    ],
    fullSpecs: [
      'AI Background Removal & Custom Cutout',
      'Chroma Key with Spill Suppression',
      'Shape, Bezier, Text & Keyframe Masks',
      'Track Mattes & Planar Motion Tracking',
      '40 Transitions & 17 Blend Modes',
      'Stabilization, Deflicker & Animated SVGs',
    ],
  },
  {
    id: 'color',
    tabLabel: 'Color',
    title: 'GPU color grading & film looks',
    icon: SlidersHorizontal,
    items: [
      { title: 'Color Wheels & Curves', cue: 'Lift, Gamma, Gain, RGB' },
      { title: '8-Band HSL Sliders', cue: 'Selective hue & luminance' },
      { title: '.cube LUTs & 24 Looks', cue: 'WebGL2 3D interpolation' },
      { title: '41 Filters & Halation', cue: 'Analog film bloom' },
      { title: 'Live Video Scopes', cue: 'Waveform, Parade, Vector' },
      { title: 'Prompt-to-Grade', cue: 'Writes editable sliders' },
    ],
    fullSpecs: [
      'Exposure, Contrast, Saturation, Temp & Tint',
      '8-Band HSL & Lift / Gamma / Gain Wheels',
      'RGB & Luma Curves',
      '.cube 3D LUT Import + 24 Looks + 41 Filters',
      'Live Waveform, Parade, Vectorscope & Histogram',
      'Natural-Language Prompt-to-Grade Shaders',
    ],
  },
  {
    id: 'captions',
    tabLabel: 'Captions',
    title: 'Word-accurate kinetic typography',
    icon: ClosedCaptioning,
    items: [
      { title: 'Word-Level Auto Captions', cue: 'Whisper & Groq sync' },
      { title: '72+ Kinetic Styles', cue: 'Frame-locked canvas' },
      { title: 'Text-Based Editing', cue: 'Delete words to cut' },
      { title: 'Filler & Retake Cut', cue: '1-click dead air purge' },
      { title: 'Text Bubbles & Glow', cue: 'Pills, strokes, shadows' },
      { title: 'SRT & VTT Sync', cue: 'Instant import & export' },
    ],
    fullSpecs: [
      'Word-Level Auto Captions & Lyrics',
      '72+ Kinetic Animated Templates & Custom Fonts',
      'Text-Based Video Editing (Delete Text to Cut)',
      'Automatic Filler Word & Bad-Take Removal',
      'Text Effects, Glow, Pills & Speech Bubbles',
      'SRT & VTT Subtitle Import / Export',
    ],
  },
  {
    id: 'audio',
    tabLabel: 'Audio & Export',
    title: 'Broadcast audio & local 4K render',
    icon: Waveform,
    items: [
      { title: 'Live Voiceover & Screen Record', cue: 'Mic, webcam, or tab' },
      { title: 'Real-Time Noise Cancel', cue: '1-click clean voice' },
      { title: '-14 LUFS Normalization', cue: 'Broadcast loudness target' },
      { title: 'Auto Beat Sync & Ducking', cue: 'BPM snap & sidechain' },
      { title: 'AI Voices & Voice FX', cue: 'TTS & vocal isolation' },
      { title: 'Royalty-Free Music & SFX', cue: 'Built-in soundbeds' },
      { title: '4K 60fps & Alpha Export', cue: 'Local WebCodecs render' },
    ],
    fullSpecs: [
      'Live Voiceover, Screen & Webcam Capture',
      'Real-Time Noise Cancellation & Vocal Isolation',
      'Loudness Normalization (-14 / -16 / -23 LUFS)',
      'Auto Beat Detection & Sidechain Ducking',
      'AI Voiceover (TTS), Voice FX & Music Library',
      '4K 60fps MP4 & Transparent WebM Alpha Export',
    ],
  },
] as const

const SCOPE_BARS = [32, 48, 66, 74, 58, 84, 90, 68, 52, 78, 86, 60, 44, 72, 64, 40]
const AUDIO_WAVE = [22, 42, 76, 54, 92, 68, 34, 60, 84, 48, 72, 96, 62, 40, 78, 52, 66, 30]

function PillarPreview({ id }: { id: PillarId }) {
  if (id === 'director') {
    return (
      <div className="ql-pillar-preview-inner">
        <div className="ql-prev-bar">
          <TerminalWindow size={15} weight="duotone" color="#F1F4F6" />
          <span>Cut dead air, reframe 9:16, apply warm 35mm grade</span>
          <span className="ql-mock-kbd">⌘K</span>
        </div>
        <div className="ql-prev-tags">
          <span>6 pauses trimmed</span>
          <span>9:16 subject lock</span>
          <span>35mm LUT · 74%</span>
        </div>
        <div className="ql-prev-tracks">
          <div className="ql-prev-track">
            <span className="ql-prev-seg is-blue" style={{ width: '36%' }}>
              V1 · Hook
            </span>
            <span className="ql-prev-seg is-blue" style={{ width: '28%' }}>
              V1 · Orbit
            </span>
            <span className="ql-prev-seg" style={{ width: '30%' }}>
              V1 · Outro
            </span>
          </div>
          <div className="ql-prev-track">
            <span className="ql-prev-seg is-green" style={{ width: '48%' }}>
              CC · Spotlight captions
            </span>
            <span className="ql-prev-seg is-green" style={{ width: '44%' }}>
              CC · Auto synced
            </span>
          </div>
        </div>
      </div>
    )
  }

  if (id === 'timeline') {
    return (
      <div className="ql-pillar-preview-inner">
        <div className="ql-prev-head">
          <span>Speed Ramp · Bezier Velocity</span>
          <span className="tabular">2.4x · 180° blur</span>
        </div>
        <svg viewBox="0 0 320 96" className="ql-prev-curve" aria-hidden="true">
          <line x1="0" y1="74" x2="320" y2="74" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
          <line x1="0" y1="44" x2="320" y2="44" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
          <path
            d="M 8 74 C 68 74, 90 16, 158 16 C 218 16, 236 68, 312 68"
            fill="none"
            stroke="#8DB5FD"
            strokeWidth="2.5"
          />
          <circle cx="158" cy="16" r="4.5" fill="#F1F4F6" />
          <circle cx="88" cy="46" r="3.5" fill="#8DB5FD" />
          <circle cx="228" cy="42" r="3.5" fill="#8DB5FD" />
        </svg>
        <div className="ql-prev-tracks">
          <div className="ql-prev-track">
            <span className="ql-prev-seg is-blue" style={{ width: '28%' }}>
              V2 · Adjustment
            </span>
            <span className="ql-prev-seg" style={{ width: '68%' }}>
              V1 · Compound Clip 01
            </span>
          </div>
          <div className="ql-prev-track">
            <span className="ql-prev-seg is-green" style={{ width: '94%' }}>
              A1 · 124 BPM beat-snapped
            </span>
          </div>
        </div>
      </div>
    )
  }

  if (id === 'visuals') {
    return (
      <div className="ql-pillar-preview-inner">
        <div className="ql-prev-head">
          <span>Subject Cutout &amp; Masks</span>
          <span className="tabular">Matte · Feather 4px</span>
        </div>
        <div className="ql-prev-stage">
          <img src="/lunar.jpg" alt="" />
          <span className="ql-prev-behind-text">ORBIT</span>
          <span className="ql-prev-pin">Tracked · 99.4%</span>
        </div>
        <div className="ql-prev-tags">
          <span>Captions Behind Subject</span>
          <span>Screen Blend</span>
          <span>Deflicker On</span>
        </div>
      </div>
    )
  }

  if (id === 'color') {
    return (
      <div className="ql-pillar-preview-inner">
        <div className="ql-prev-head">
          <span>Color Studio · Kodak 2383 .cube</span>
          <span className="tabular">WebGL2 33³</span>
        </div>
        <div className="ql-prev-wheels">
          <div className="ql-prev-wheel">
            <span className="ql-wheel-dot" style={{ left: '56%', top: '44%' }} />
            <small>Lift</small>
          </div>
          <div className="ql-prev-wheel">
            <span className="ql-wheel-dot" style={{ left: '46%', top: '48%' }} />
            <small>Gamma</small>
          </div>
          <div className="ql-prev-wheel">
            <span className="ql-wheel-dot" style={{ left: '58%', top: '38%' }} />
            <small>Gain</small>
          </div>
        </div>
        <div className="ql-prev-scope">
          {SCOPE_BARS.map((h, i) => (
            <span key={i} style={{ height: `${h}%` }} />
          ))}
        </div>
      </div>
    )
  }

  if (id === 'captions') {
    return (
      <div className="ql-pillar-preview-inner">
        <div className="ql-prev-head">
          <span>Text-Based Edit · Spotlight</span>
          <span className="tabular">42 words synced</span>
        </div>
        <div className="ql-prev-words">
          <span>Above</span>
          <span>the</span>
          <span className="is-hot">horizon</span>
          <span className="is-cut">um</span>
          <span>chase</span>
          <span>the</span>
          <span className="is-hot">light</span>
          <span>across</span>
          <span>the</span>
          <span>ridge</span>
        </div>
        <div className="ql-prev-tags">
          <span>1 filler removed</span>
          <span>Word-level sync</span>
          <span>SRT / VTT</span>
        </div>
      </div>
    )
  }

  return (
    <div className="ql-pillar-preview-inner">
      <div className="ql-prev-head">
        <span>Audio &amp; 4K WebCodecs Export</span>
        <span className="tabular">-14 LUFS · 60fps</span>
      </div>
      <div className="ql-prev-bar">
        <Microphone size={15} weight="duotone" color="#7BD4A8" />
        <span>Clean Voice · Noise Cancel + Auto Ducking (-12 dB)</span>
      </div>
      <div className="ql-prev-wave">
        {AUDIO_WAVE.map((h, i) => (
          <span key={i} style={{ height: `${h}%` }} />
        ))}
      </div>
      <div className="ql-prev-tags">
        <span>4K 60fps MP4</span>
        <span>VP9 Alpha WebM</span>
        <span>0s upload</span>
      </div>
    </div>
  )
}

export function FeaturesShowcase() {
  const [activeId, setActiveId] = useState<PillarId>('director')
  const [expanded, setExpanded] = useState(false)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  const activeIndex = PILLARS.findIndex((p) => p.id === activeId)
  const activePillar = PILLARS[activeIndex] ?? PILLARS[0]

  function handleTabKeyDown(ev: React.KeyboardEvent, idx: number) {
    if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft' && ev.key !== 'Home' && ev.key !== 'End') {
      return
    }
    ev.preventDefault()
    let nextIdx = idx
    if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % PILLARS.length
    if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + PILLARS.length) % PILLARS.length
    if (ev.key === 'Home') nextIdx = 0
    if (ev.key === 'End') nextIdx = PILLARS.length - 1
    setActiveId(PILLARS[nextIdx].id)
    tabRefs.current[nextIdx]?.focus()
  }

  return (
    <section id="features" className="ql-features-section" aria-labelledby="features-heading">
      <div className="ql-features-head">
        <p className="ql-features-eyebrow">Everything a modern studio needs.</p>
        <h2 id="features-heading">AI does the heavy lift. You keep full control.</h2>
      </div>

      <div className="ql-pillar-tabs" role="tablist" aria-label="Qlipix studio pillars">
        {PILLARS.map((pillar, idx) => {
          const isSelected = pillar.id === activeId
          const Glyph = pillar.icon
          return (
            <button
              key={pillar.id}
              ref={(el) => {
                tabRefs.current[idx] = el
              }}
              type="button"
              role="tab"
              id={`tab-${pillar.id}`}
              aria-selected={isSelected}
              aria-controls={`panel-${pillar.id}`}
              tabIndex={isSelected ? 0 : -1}
              className={`ql-pillar-tab${isSelected ? ' is-active' : ''}`}
              onClick={() => setActiveId(pillar.id)}
              onKeyDown={(ev) => handleTabKeyDown(ev, idx)}
            >
              <Glyph size={17} weight={isSelected ? 'duotone' : 'regular'} />
              <span>{pillar.tabLabel}</span>
            </button>
          )
        })}
      </div>

      <div
        id={`panel-${activePillar.id}`}
        role="tabpanel"
        aria-labelledby={`tab-${activePillar.id}`}
        className="ql-pillar-stage"
      >
        <div key={activePillar.id} className="ql-pillar-copy ql-pillar-fade">
          <h3>{activePillar.title}</h3>
          <ul className="ql-cap-grid">
            {activePillar.items.map((item) => (
              <li key={item.title} className="ql-cap-item">
                <span className="ql-cap-title">{item.title}</span>
                <span className="ql-cap-cue">{item.cue}</span>
              </li>
            ))}
          </ul>
          <Link href={`/editor?tool=${activePillar.id}`} className="ql-try-link">
            <span>Try in Editor</span>
            <ArrowRight size={15} weight="regular" />
          </Link>
        </div>

        <div key={`preview-${activePillar.id}`} className="ql-pillar-preview ql-pillar-fade" aria-hidden="true">
          <PillarPreview id={activePillar.id} />
        </div>
      </div>

      <div className="ql-index-strip">
        <button
          type="button"
          className="ql-index-toggle"
          aria-expanded={expanded}
          aria-controls="ql-full-spec-index"
          onClick={() => setExpanded((v) => !v)}
        >
          <span>{expanded ? 'Hide full capability list' : 'View full capability list'}</span>
          <CaretDown
            size={14}
            weight="regular"
            style={{
              transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 160ms var(--ease-apple)',
            }}
          />
        </button>

        {expanded && (
          <div id="ql-full-spec-index" className="ql-full-spec-grid">
            {PILLARS.map((pillar) => (
              <div key={pillar.id} className="ql-full-spec-col">
                <h4>{pillar.tabLabel}</h4>
                <ul>
                  {pillar.fullSpecs.map((spec) => (
                    <li key={spec}>{spec}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
