import type { Metadata, Viewport } from 'next'
import './motion.css'
import './studio.css'
import { SITE_DEFAULT_DESCRIPTION, SITE_DEFAULT_TITLE, SITE_NAME } from '../src/seo/toolsRegistry'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export const metadata: Metadata = {
  title: SITE_DEFAULT_TITLE,
  description: SITE_DEFAULT_DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    title: SITE_DEFAULT_TITLE,
    description: SITE_DEFAULT_DESCRIPTION,
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_DEFAULT_TITLE,
    description: SITE_DEFAULT_DESCRIPTION,
  },
}

const LIGHT_THEME_INIT = `(function(){try{localStorage.removeItem('qlipix.theme');}catch(e){}document.documentElement.dataset.theme='light';document.documentElement.style.colorScheme='light';})();`

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LIGHT_THEME_INIT }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
