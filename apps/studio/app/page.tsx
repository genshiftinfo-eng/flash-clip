import type { Metadata } from 'next'
import { MarketingHome } from '../src/MarketingHome'

export const metadata: Metadata = {
  title: 'Qlipix — AI-First Video Studio in Your Browser',
  description:
    'AI-first 4K video studio in your browser. Cut silences, animate captions, grade with 3D LUTs, and export locally with zero uploads or watermarks.',
}

export default function HomePage() {
  return <MarketingHome />
}
