'use client'
import { useEffect } from 'react'
import Link from 'next/link'
import { buildHubJsonLd } from './toolsRegistry'
import { SiteFooter, SiteHeader } from '../components/SiteChrome'

const TOOL_COLUMNS = [
  {
    heading: 'Downloaders',
    items: [
      { title: '4K 60fps & Alpha Export', href: '/tools/free-4k-60fps-video-exporter-no-watermark' },
      { title: 'Video Trimmer & Splitter', href: '/tools/video-trimmer' },
      { title: 'Clip from Media Link', href: '/editor?panel=downloads' },
    ],
  },
  {
    heading: 'Audio & Export',
    items: [
      { title: 'Beat Sync & Audio Ducking', href: '/tools/auto-beat-sync-audio-ducking-editor' },
      { title: 'Cut Quiet Pauses', href: '/tools/cut-quiet-pauses' },
      { title: '3D LUT & Film Halation', href: '/tools/analog-film-halation-3d-lut-color-grading' },
    ],
  },
  {
    heading: 'AI & Editing',
    items: [
      { title: 'Kinetic Animated Captions', href: '/tools/kinetic-animated-captions-maker' },
      { title: 'AI Clip Finder & 9:16 Reframe', href: '/tools/ai-clips' },
      { title: 'Curve Speed Ramp & Blur', href: '/tools/curve-speed-ramp-motion-blur-editor' },
      { title: 'All 72 Caption Templates', href: '/templates' },
    ],
  },
] as const

export default function ToolsHub() {
  useEffect(() => {
    const origin = window.location.origin
    let script = document.head.querySelector('script[data-qlipix-seo="true"]') as HTMLScriptElement | null
    if (!script) {
      script = document.createElement('script')
      script.type = 'application/ld+json'
      script.dataset.qlipixSeo = 'true'
      document.head.appendChild(script)
    }
    script.textContent = JSON.stringify(buildHubJsonLd(origin))
  }, [])

  return (
    <div className="ql-page-shell">
      <div className="ql-wave-top">
        <SiteHeader />

        <div className="ql-container">
          <header className="ql-subpage-head">
            <h1>Tools</h1>
            <p>Browser-native video utilities. Everything runs locally on your machine.</p>
          </header>
        </div>
      </div>

      <main className="ql-container">
        <div className="ql-tools-grid">
          {TOOL_COLUMNS.map((column) => (
            <section className="ql-tools-col" key={column.heading}>
              <h2>{column.heading}</h2>
              <ul className="ql-tools-list">
                {column.items.map((item) => (
                  <li key={item.title}>
                    <Link href={item.href}>{item.title}</Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>

      <SiteFooter />
    </div>
  )
}
