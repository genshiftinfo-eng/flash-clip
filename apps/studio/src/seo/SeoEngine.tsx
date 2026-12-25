'use client'
import { useEffect } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  CaretDown,
  Check,
  Play,
  SquaresFour,
  X,
} from '@phosphor-icons/react'
import {
  SITE_DEFAULT_DESCRIPTION,
  SITE_DEFAULT_TITLE,
  SITE_NAME,
  buildToolJsonLd,
  getToolBySlug,
  type ToolEntry,
} from './toolsRegistry'
import { Icon } from '../common'

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

function setCanonical(href: string) {
  let el = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', 'canonical')
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
}

export function useSeoHead(tool: ToolEntry | undefined) {
  useEffect(() => {
    if (!tool) return
    const origin = window.location.origin
    const title = tool.title || SITE_DEFAULT_TITLE
    const description = tool.description || SITE_DEFAULT_DESCRIPTION
    const canonical = `${origin}/tools/${tool.slug}`

    document.title = title
    setMeta('name', 'description', description)
    setCanonical(canonical)
    setMeta('property', 'og:type', 'website')
    setMeta('property', 'og:site_name', SITE_NAME)
    setMeta('property', 'og:title', title)
    setMeta('property', 'og:description', description)
    setMeta('property', 'og:url', canonical)
    setMeta('name', 'twitter:card', 'summary_large_image')
    setMeta('name', 'twitter:title', title)
    setMeta('name', 'twitter:description', description)

    let script = document.head.querySelector('script[data-qlipix-seo="true"]') as HTMLScriptElement | null
    if (!script) {
      script = document.createElement('script')
      script.type = 'application/ld+json'
      script.dataset.qlipixSeo = 'true'
      document.head.appendChild(script)
    }
    script.textContent = JSON.stringify(buildToolJsonLd(tool, origin))
  }, [tool])
}

export function ToolContextBanner({
  tool,
  onPick,
  onSample,
  onOpenGuide,
  onDismiss,
}: {
  tool: ToolEntry
  onPick: () => void
  onSample: () => void
  onOpenGuide: () => void
  onDismiss: () => void
}) {
  return (
    <section className="ed-card" aria-label={tool.name}>
      <div className="row-between">
        <span className="section-label">{tool.shortName}</span>
        <div className="row">
          <button type="button" className="ed-btn sm" onClick={onOpenGuide}>
            <BookOpen size={14} weight="regular" />
            Guide
          </button>
          <a className="ed-btn sm" href="/tools">
            <SquaresFour size={14} weight="regular" />
            Tools
          </a>
          <Icon label="Dismiss tool banner" onClick={onDismiss}>
            <X size={15} weight="regular" />
          </Icon>
        </div>
      </div>
      <div className="row">
        <button type="button" className="ed-btn sm" onClick={onPick}>
          Import video
        </button>
        <button type="button" className="ed-btn sm primary" onClick={onSample}>
          <Play size={14} weight="fill" />
          Try sample
        </button>
      </div>
    </section>
  )
}

export function ToolGuideDrawer({
  tool,
  open,
  onToggle,
  onNavigateTool,
}: {
  tool: ToolEntry
  open: boolean
  onToggle: () => void
  onNavigateTool: (slug: string) => void
}) {
  const related = tool.relatedSlugs
    .map((slug) => getToolBySlug(slug))
    .filter((entry): entry is ToolEntry => Boolean(entry))

  return (
    <section className="ed-card" aria-label="Tool guide and documentation">
      <button
        type="button"
        className="row-between"
        aria-expanded={open}
        aria-controls="tool-guide-content"
        onClick={onToggle}
      >
        <span className="row">
          <BookOpen size={15} weight="regular" />
          <span>{tool.shortName}</span>
        </span>
        <CaretDown size={14} weight="regular" />
      </button>
      {open && (
        <div id="tool-guide-content" className="stack">
          <p className="muted">{tool.description}</p>
          {tool.benefits.map((benefit) => (
            <div className="row" key={benefit}>
              <Check size={14} weight="regular" />
              <span style={{ fontSize: 12.5 }}>{benefit}</span>
            </div>
          ))}
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {related.map((rel) => (
              <a
                key={rel.slug}
                href={`/tools/${rel.slug}`}
                className="ed-btn sm"
                onClick={(ev) => {
                  ev.preventDefault()
                  onNavigateTool(rel.slug)
                }}
              >
                <span>{rel.shortName}</span>
                <ArrowUpRight size={13} weight="regular" />
              </a>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
