import type { Metadata } from 'next'
import Studio from '../../../src/Studio'
import {
  SITE_DEFAULT_DESCRIPTION,
  SITE_DEFAULT_TITLE,
  SITE_NAME,
  TOOLS_REGISTRY,
  getToolBySlug,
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
  const title = tool ? tool.title : SITE_DEFAULT_TITLE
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
  return <Studio initialToolSlug={slug} />
}
