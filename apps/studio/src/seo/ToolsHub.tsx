'use client'
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  AudioLines,
  Captions,
  Download,
  Film,
  Gauge,
  Palette,
  Play,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Brand } from '../common'
import {
  SITE_DEFAULT_DESCRIPTION,
  SITE_NAME,
  TOOLS_REGISTRY,
  buildHubJsonLd,
  type ToolCategory,
  type ToolEntry,
} from './toolsRegistry'

const CATEGORIES: readonly ('All' | ToolCategory)[] = ['All', 'Export', 'Captions', 'Timing', 'Audio', 'Color', 'Trim']

function toolIcon(tool: ToolEntry) {
  switch (tool.slug) {
    case 'free-4k-60fps-video-exporter-no-watermark':
      return Download
    case 'kinetic-animated-captions-maker':
      return Captions
    case 'curve-speed-ramp-motion-blur-editor':
      return Gauge
    case 'auto-beat-sync-audio-ducking-editor':
      return AudioLines
    case 'analog-film-halation-3d-lut-color-grading':
      return Palette
    case 'ai-clips':
      return Sparkles
    case 'cut-quiet-pauses':
      return AudioLines
    default:
      return Scissors
  }
}

export default function ToolsHub() {
  const [category, setCategory] = useState<'All' | ToolCategory>('All')
  const [query, setQuery] = useState('')

  useEffect(() => {
    const origin = window.location.origin
    document.title = `Video Editing Tools Directory | ${SITE_NAME}`
    let script = document.head.querySelector('script[data-flash-seo="true"]') as HTMLScriptElement | null
    if (!script) {
      script = document.createElement('script')
      script.type = 'application/ld+json'
      script.dataset.flashSeo = 'true'
      document.head.appendChild(script)
    }
    script.textContent = JSON.stringify(buildHubJsonLd(origin))
  }, [])

  const q = query.trim().toLowerCase()
  const filtered = TOOLS_REGISTRY.filter((tool) => {
    const matchesCat = category === 'All' || tool.category === category
    const matchesQuery =
      !q ||
      tool.name.toLowerCase().includes(q) ||
      tool.tagline.toLowerCase().includes(q) ||
      tool.keywords.some((k) => k.toLowerCase().includes(q))
    return matchesCat && matchesQuery
  })

  return (
    <div className="tools-hub">
      <header className="tools-hub-header">
        <a href="/" className="tools-brand-link" aria-label="Return to Flash Clip Studio">
          <Brand />
        </a>
        <div className="spacer" />
        <span className="gpu-pill" aria-label="Local processing status">
          <span className="gpu-dot" aria-hidden="true" />
          Local GPU · 0 MB Uploaded · Free 4K
        </span>
        <a href="/" className="secondary button">
          <ArrowLeft />
          Open Studio
        </a>
        <a href="/tools/free-4k-60fps-video-exporter-no-watermark" className="primary button">
          <Play fill="currentColor" />
          Load sample project
        </a>
      </header>

      <div className="tools-hub-inner">
        <section className="tools-hero">
          <div className="tools-hero-meta">
            <ShieldCheck />
            <span>100% Local WebCodecs + WebGL2 · Zero Watermarks · Zero Uploads</span>
          </div>
          <h1>Flash Clip Studio Tools</h1>
          <p>{SITE_DEFAULT_DESCRIPTION}</p>

          <div className="tools-controls">
            <div className="tools-search">
              <Search />
              <input
                type="search"
                aria-label="Search tools"
                placeholder="Search 4K export, captions, speed ramp, beat sync, 3D LUT..."
                value={query}
                onChange={(ev) => setQuery(ev.target.value)}
              />
            </div>
            <div className="tools-filter-row" role="tablist" aria-label="Filter tools by category">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={category === cat}
                  className={category === cat ? 'on' : ''}
                  onClick={() => setCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="tools-grid" aria-label="Available tools">
          {filtered.map((tool) => {
            const Glyph = toolIcon(tool)
            return (
              <article className="tool-card" key={tool.slug}>
                <div className="row tool-card-top">
                  <span className="tool-card-icon">
                    <Glyph />
                  </span>
                  <span className="tool-card-cat">{tool.category}</span>
                  <div className="spacer" />
                  <span className="tool-card-tier">{tool.tier}</span>
                </div>
                <h2>{tool.name}</h2>
                <p>{tool.tagline}</p>
                <div className="tool-card-footer row">
                  <span className="tool-card-tab">
                    <Film />
                    {tool.railTab}
                  </span>
                  <a href={`/tools/${tool.slug}`} className="tool-open-link">
                    Launch tool
                    <ArrowUpRight />
                  </a>
                </div>
              </article>
            )
          })}
          {!filtered.length && (
            <div className="tools-empty">
              <p>No tools match your search. Clear filters to view all {TOOLS_REGISTRY.length} studio modules.</p>
            </div>
          )}
        </section>

        <footer className="tools-hub-footer">
          <span>{SITE_NAME} · Local Browser Media Architecture</span>
          <div className="tools-footer-links">
            <a href="/">Studio</a>
            <a href="/sitemap.xml">Sitemap</a>
            <a href="/llms.txt">llms.txt</a>
            <a href="/robots.txt">robots.txt</a>
          </div>
        </footer>
      </div>
    </div>
  )
}
