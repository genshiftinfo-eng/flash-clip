import type { Metadata } from 'next'
import ToolsHub from '../../src/seo/ToolsHub'
import { SITE_DEFAULT_DESCRIPTION, SITE_NAME } from '../../src/seo/toolsRegistry'

export const metadata: Metadata = {
  title: `Video Editing Tools Directory | ${SITE_NAME}`,
  description: SITE_DEFAULT_DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    title: `Video Editing Tools Directory | ${SITE_NAME}`,
    description: SITE_DEFAULT_DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: `Video Editing Tools Directory | ${SITE_NAME}`,
    description: SITE_DEFAULT_DESCRIPTION,
  },
}

export default function ToolsPage() {
  return <ToolsHub />
}
