'use client'
import { useEffect } from 'react'
import { ArrowUpRight, BookOpen, Check, ChevronDown, Grid2x2, Play, X } from 'lucide-react'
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
    const origin = window.location.origin
    const title = tool ? tool.title : SITE_DEFAULT_TITLE
    const description = tool ? tool.description : SITE_DEFAULT_DESCRIPTION
    const canonical = tool ? `${origin}/tools/${tool.slug}` : `${origin}/`

    document.title = title
    const raf = requestAnimationFrame(() => {
      document.title = title
    })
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

    let script = document.head.querySelector('script[data-flash-seo="true"]') as HTMLScriptElement | null
    if (!script) {
      script = document.createElement('script')
      script.type = 'application/ld+json'
      script.dataset.flashSeo = 'true'
      document.head.appendChild(script)
    }

    const schema = tool
      ? buildToolJsonLd(tool, origin)
      : {
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: SITE_NAME,
          url: canonical,
          applicationCategory: 'MultimediaApplication',
          operatingSystem: 'Web Browser',
          description,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        }

    script.textContent = JSON.stringify(schema)
    return () => cancelAnimationFrame(raf)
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
    <section className="tool-context" aria-label={tool.name}>
      <div className="row">
        <span className="tool-context-kicker">{tool.tier}</span>
        <div className="spacer" />
        <button type="button" className="mini" onClick={onOpenGuide}>
          <BookOpen />
          Guide
        </button>
        <a className="mini button-link" href="/tools">
          <Grid2x2 />
          All tools
        </a>
        <Icon label="Dismiss tool banner" onClick={onDismiss}>
          <X />
        </Icon>
      </div>
      <strong>{tool.shortName}</strong>
      <p>{tool.dropzonePrompt}</p>
      <div className="tool-context-actions">
        <button type="button" className="secondary" onClick={onPick}>
          Import video
        </button>
        <button type="button" className="primary" onClick={onSample}>
          <Play fill="currentColor" />
          Try sample clip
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
    <section className="seo-drawer" aria-label="Tool guide and documentation">
      <button
        type="button"
        className="seo-drawer-toggle row"
        aria-expanded={open}
        aria-controls="tool-guide-content"
        onClick={onToggle}
      >
        <BookOpen />
        <span>About &amp; Guide · {tool.shortName}</span>
        <ChevronDown className={open ? 'rotated' : ''} />
      </button>
      <div id="tool-guide-content" className={'seo-drawer-body' + (open ? ' open' : '')} hidden={!open}>
        <p className="seo-lead">{tool.description}</p>
        <h4>How it works</h4>
        <ol className="seo-steps">
          {tool.howToSteps.map((step) => (
            <li key={step.name}>
              <strong>{step.name}</strong>
              <span>{step.text}</span>
            </li>
          ))}
        </ol>
        <h4>Key capabilities</h4>
        <ul className="seo-benefits">
          {tool.benefits.map((benefit) => (
            <li key={benefit}>
              <Check />
              <span>{benefit}</span>
            </li>
          ))}
        </ul>
        <h4>FAQ</h4>
        <div className="seo-faqs">
          {tool.faqs.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
        <h4>Related tools</h4>
        <div className="seo-related">
          {related.map((rel) => (
            <a
              key={rel.slug}
              href={`/tools/${rel.slug}`}
              onClick={(ev) => {
                ev.preventDefault()
                onNavigateTool(rel.slug)
              }}
            >
              <span>{rel.shortName}</span>
              <ArrowUpRight />
            </a>
          ))}
          <a href="/tools">
            <span>Browse all tools</span>
            <ArrowUpRight />
          </a>
        </div>
      </div>
    </section>
  )
}
