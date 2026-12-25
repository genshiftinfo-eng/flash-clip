'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowRight,
  FolderOpen,
  PlayCircle,
  Record,
  Scissors,
} from '@phosphor-icons/react'
import { presets } from '../../../packages/caption-engine'
import { Reveal, SiteFooter, SiteHeader } from './components/SiteChrome'
import { TemplateTile } from './components/TemplateTile'
import { FeaturesShowcase } from './components/FeaturesShowcase'
import { FluidHeroSurface } from './components/FluidHeroSurface'
import { HeroLinkInput } from './components/HeroLinkInput'
import { setPendingIntent } from './lib/pendingMedia'
import { navigateWithTransition, spawnButtonRipple } from './lib/motion/viewTransition'

const FEATURED_TEMPLATES = [
  { id: 60, name: 'Spotlight' },
  { id: 61, name: 'After hours' },
  { id: 64, name: 'Cutout' },
  { id: 62, name: 'Match point' },
  { id: 66, name: 'Off script' },
] as const

const WAVE_BARS = [
  24, 38, 62, 48, 86, 70, 34, 58, 92, 66, 42, 76, 52, 88, 64, 30, 56, 82, 46, 72, 90, 54, 36, 68,
]

export function MarketingHome() {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const heroWaveRef = useRef<HTMLDivElement>(null)
  const dragDepthRef = useRef(0)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '').toLowerCase()
    if (hash === 'editor' || hash === 'captions') {
      router.replace(hash === 'editor' ? '/editor' : `/editor?panel=${hash}`)
    }
  }, [router])

  const openFiles = useCallback(
    (files: File[]) => {
      if (!files.length) return
      setPendingIntent({ kind: 'files', files })
      navigateWithTransition(router, '/editor')
    },
    [router],
  )

  const browseFiles = useCallback(() => {
    fileRef.current?.click()
  }, [])

  return (
    <div
      className="ql-page-shell"
      onDragEnter={(ev) => {
        if (!ev.dataTransfer?.types?.includes('Files')) return
        ev.preventDefault()
        dragDepthRef.current++
        setDragging(true)
      }}
      onDragOver={(ev) => {
        if (!ev.dataTransfer?.types?.includes('Files')) return
        ev.preventDefault()
        if (!dragging) setDragging(true)
      }}
      onDragLeave={(ev) => {
        if (!ev.dataTransfer?.types?.includes('Files')) return
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
        if (dragDepthRef.current === 0 || !ev.relatedTarget) {
          dragDepthRef.current = 0
          setDragging(false)
        }
      }}
      onDrop={(ev) => {
        ev.preventDefault()
        dragDepthRef.current = 0
        setDragging(false)
        const files = [...ev.dataTransfer.files]
        if (files.length) openFiles(files)
      }}
    >
      <input
        ref={fileRef}
        type="file"
        accept="video/*,audio/*,.mp4,.mov,.mkv,.webm,.m4a,.mp3,.wav"
        multiple
        hidden
        onChange={(ev) => {
          const files = [...(ev.target.files ?? [])]
          ev.target.value = ''
          if (files.length) openFiles(files)
        }}
      />

      <div ref={heroWaveRef} className="ql-wave-top ql-wave-interactive">
        <FluidHeroSurface containerRef={heroWaveRef} />

        <div className="ql-wave-foreground">
          <SiteHeader choreo />

          <main className="ql-container">
            <section className="ql-hero">
              <p className="ql-hero-kicker ql-choreo-tagline">
                100% local — your video never leaves your device.
              </p>
              <h1 className="ql-choreo-heading">Start a new clip</h1>

              <div className="ql-choreo-input">
                <HeroLinkInput
                  externalDragActive={dragging}
                  onOpenFiles={openFiles}
                  onBrowseFiles={browseFiles}
                />
              </div>

              <div className="ql-quick-actions ql-choreo-actions">
                <button
                  type="button"
                  className="ql-quick-btn"
                  onClick={browseFiles}
                >
                  <FolderOpen size={15} weight="bold" />
                  <span>Upload file</span>
                </button>
                <span className="ql-quick-sep" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  className="ql-quick-btn"
                  onClick={() => {
                    setPendingIntent({ kind: 'action', action: 'record' })
                    navigateWithTransition(router, '/editor?action=record')
                  }}
                >
                  <Record size={15} weight="bold" />
                  <span>Record screen</span>
                </button>
                <span className="ql-quick-sep" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  className="ql-quick-btn"
                  onClick={() => {
                    setPendingIntent({ kind: 'project', projectId: 'sample' })
                    navigateWithTransition(router, '/editor?project=sample')
                  }}
                >
                  <PlayCircle size={15} weight="bold" />
                  <span>Try sample</span>
                </button>
              </div>
            </section>

            <section
              className="ql-templates-band ql-choreo-templates"
              aria-labelledby="templates-heading"
            >
              <div className="ql-section-head">
                <h2 id="templates-heading">Caption templates</h2>
                <Link href="/templates" className="ql-all-link">
                  <span>All {presets.length}</span>
                  <ArrowRight size={14} weight="regular" />
                </Link>
              </div>

              <div className="ql-template-strip">
                {FEATURED_TEMPLATES.map((tpl) => (
                  <TemplateTile
                    key={tpl.id}
                    id={tpl.id}
                    name={tpl.name}
                    onClick={() => {
                      setPendingIntent({ kind: 'template', styleId: tpl.id })
                      navigateWithTransition(router, `/editor?template=${tpl.id}`)
                    }}
                  />
                ))}
              </div>
            </section>
          </main>
        </div>
      </div>

      <div className="ql-container">
        <Reveal>
          <FeaturesShowcase />
        </Reveal>

        <div className="ql-showcase">
          <Reveal>
            <section className="ql-beat" aria-labelledby="beat-ai">
              <div className="ql-beat-copy">
                <h2 id="beat-ai">Cut silence, keep flow.</h2>
                <p>
                  Trim pauses automatically, reframe to 9:16, and sync frame-accurate captions locally.
                </p>
              </div>

              <div className="ql-beat-visual" aria-hidden="true">
                <div className="ql-mock-bar">
                  <Scissors size={16} weight="bold" />
                  <span>Auto silence cut · 9:16 subject lock · Spotlight captions</span>
                </div>

                <div className="ql-mock-chips">
                  <span className="ql-mock-chip">4 pauses removed</span>
                  <span className="ql-mock-chip">9:16 subject lock</span>
                  <span className="ql-mock-chip">42 words synced</span>
                </div>

                <div className="ql-mock-timeline">
                  <div className="ql-mock-track">
                    <span className="ql-mock-clip" style={{ width: '34%' }}>
                      00:00.0 Opening hook
                    </span>
                    <span className="ql-mock-clip" style={{ width: '28%' }}>
                      00:11.4 Orbit pass
                    </span>
                    <span className="ql-mock-clip is-muted" style={{ width: '34%' }}>
                      00:20.2 Closing frame
                    </span>
                    <span className="ql-mock-playhead" />
                  </div>
                  <div className="ql-mock-track">
                    <span className="ql-mock-clip is-caption" style={{ width: '24%' }}>
                      Chase the light
                    </span>
                    <span className="ql-mock-clip is-caption" style={{ width: '30%' }}>
                      across the ridge
                    </span>
                    <span className="ql-mock-clip is-caption" style={{ width: '26%' }}>
                      at 60 frames
                    </span>
                  </div>
                </div>
              </div>
            </section>
          </Reveal>

          <Reveal>
            <section className="ql-beat is-reverse" aria-labelledby="beat-tweak">
              <div className="ql-beat-copy">
                <h2 id="beat-tweak">Built for quick tweaks.</h2>
                <p>
                  Split on the beat, ramp speed with motion blur, clean noisy audio, and grade with
                  LUTs.
                </p>
              </div>

              <div className="ql-beat-visual" aria-hidden="true">
                <div className="ql-mock-sliders">
                  <div className="ql-mock-slider-row">
                    <span>Speed ramp</span>
                    <div className="ql-mock-track-bar">
                      <div className="ql-mock-track-fill" style={{ width: '68%' }} />
                    </div>
                    <span className="tabular">2.4x</span>
                  </div>
                  <div className="ql-mock-slider-row">
                    <span>3D LUT mix</span>
                    <div className="ql-mock-track-bar">
                      <div className="ql-mock-track-fill" style={{ width: '78%' }} />
                    </div>
                    <span className="tabular">78%</span>
                  </div>
                  <div className="ql-mock-slider-row">
                    <span>Loudness</span>
                    <div className="ql-mock-track-bar">
                      <div className="ql-mock-track-fill" style={{ width: '62%' }} />
                    </div>
                    <span className="tabular">-14</span>
                  </div>
                </div>

                <div className="ql-mock-wave">
                  {WAVE_BARS.map((h, i) => (
                    <span key={i} style={{ height: `${h}%` }} />
                  ))}
                </div>
              </div>
            </section>
          </Reveal>

          <Reveal>
            <section className="ql-beat" aria-labelledby="beat-local">
              <div className="ql-beat-copy">
                <h2 id="beat-local">Runs on your machine.</h2>
                <p>
                  Zero uploads. Zero watermarks. Export 4K 60fps MP4 or transparent WebM Alpha
                  locally.
                </p>
              </div>

              <div className="ql-beat-specs">
                <div className="ql-spec-cell">
                  <span className="ql-spec-val">0s upload</span>
                  <span className="ql-spec-label">Edits stay on device</span>
                </div>
                <div className="ql-spec-cell">
                  <span className="ql-spec-val">4K 60fps</span>
                  <span className="ql-spec-label">Hardware WebCodecs</span>
                </div>
                <div className="ql-spec-cell">
                  <span className="ql-spec-val">-14 LUFS</span>
                  <span className="ql-spec-label">Broadcast loudness</span>
                </div>
                <div className="ql-spec-cell">
                  <span className="ql-spec-val">BYOK Free</span>
                  <span className="ql-spec-label">Direct provider keys</span>
                </div>
              </div>
            </section>
          </Reveal>

          <Reveal>
            <section className="ql-compare-section" aria-labelledby="compare-heading">
              <h2 id="compare-heading">Local speed, zero cloud tax.</h2>
              <div className="ql-table-wrap">
                <table className="ql-compare-table">
                  <thead>
                    <tr>
                      <th>Feature</th>
                      <th>Qlipix</th>
                      <th>Cloud Editors</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Upload wait</td>
                      <td>0s (Instant)</td>
                      <td>Minutes per GB</td>
                    </tr>
                    <tr>
                      <td>Watermarks</td>
                      <td>Never</td>
                      <td>Paid tier only</td>
                    </tr>
                    <tr>
                      <td>4K 60fps export</td>
                      <td>Free</td>
                      <td>$20+/mo</td>
                    </tr>
                    <tr>
                      <td>AI access</td>
                      <td>Free BYOK or $9/mo Pro</td>
                      <td>Locked credits</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </Reveal>
        </div>
      </div>

      <div className="ql-closing-wave">
        <Reveal>
          <section className="ql-closing-cta" aria-labelledby="closing-heading">
            <h2 id="closing-heading">Start cutting.</h2>
            <Link
              href="/editor"
              className="ql-pill-cta lg"
              onPointerDown={(ev) => spawnButtonRipple(ev.currentTarget, ev.clientX, ev.clientY)}
              onClick={(ev) => {
                if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return
                ev.preventDefault()
                navigateWithTransition(router, '/editor')
              }}
            >
              Open Editor
            </Link>
          </section>
        </Reveal>
        <SiteFooter />
      </div>
    </div>
  )
}
