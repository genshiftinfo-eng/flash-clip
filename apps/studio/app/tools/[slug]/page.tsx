import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SiteFooter, SiteHeader } from '../../../src/components/SiteChrome'
import {
  SITE_DEFAULT_DESCRIPTION,
  SITE_DEFAULT_TITLE,
  SITE_NAME,
  TOOLS_REGISTRY,
  getToolBySlug,
  type ToolEntry,
} from '../../../src/seo/toolsRegistry'

export function generateStaticParams() {
  return TOOLS_REGISTRY.map((tool) => ({ slug: tool.slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const tool = getToolBySlug(slug)
  const title = tool ? `${tool.shortName} · ${SITE_NAME}` : SITE_DEFAULT_TITLE
  const description = tool ? tool.description : SITE_DEFAULT_DESCRIPTION
  return {
    title,
    description,
    keywords: tool?.keywords,
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      title,
      description,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  }
}

export default async function ToolRoutePage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const tool = getToolBySlug(slug)
  if (!tool) notFound()

  const related = tool.relatedSlugs
    .map((s) => getToolBySlug(s))
    .filter((entry): entry is ToolEntry => Boolean(entry))

  return (
    <div className="ql-page-shell">
      <div className="ql-wave-top">
        <SiteHeader />

        <div className="ql-container">
          <header className="ql-subpage-head">
            <Link href="/tools" className="ql-tool-crumb">
              ← All tools
            </Link>
            <h1>{tool.name}</h1>
            <p>{tool.tagline}</p>
            <div style={{ marginTop: 24, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link href={`/editor?tool=${tool.slug}`} className="ql-pill-cta lg">
                Open in Qlipix Editor
              </Link>
              <Link href={`/editor?tool=${tool.slug}&project=sample`} className="ql-pill-ghost" style={{ height: 44, padding: '0 20px' }}>
                Try sample clip
              </Link>
            </div>
          </header>
        </div>
      </div>

      <main className="ql-container">
        <article className="ql-tool-article">
          <section className="ql-tool-steps" aria-label="How it works">
            {tool.howToSteps.map((step) => (
              <div className="ql-tool-step" key={step.name}>
                <h3>{step.name}</h3>
                <p>{step.text}</p>
              </div>
            ))}
          </section>

          <section className="ql-tool-faq" aria-label="Frequently asked questions">
            <h2>Questions</h2>
            {tool.faqs.map((faq) => (
              <div className="ql-tool-faq-item" key={faq.q}>
                <h3>{faq.q}</h3>
                <p>{faq.a}</p>
              </div>
            ))}
          </section>

          {related.length > 0 && (
            <div className="ql-tool-related" aria-label="Related tools">
              {related.map((rel) => (
                <Link key={rel.slug} href={`/tools/${rel.slug}`} className="ql-pill-ghost">
                  {rel.shortName}
                </Link>
              ))}
            </div>
          )}
        </article>
      </main>

      <SiteFooter />
    </div>
  )
}
