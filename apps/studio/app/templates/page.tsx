import type { Metadata } from 'next'
import { TemplatesView } from '../../src/views/TemplatesView'

export const metadata: Metadata = {
  title: 'Templates · Qlipix',
  description:
    'Browse all 72 animated caption templates for Qlipix. Search by style, favorite presets, and launch directly in the browser editor.',
}

export default function TemplatesPage() {
  return <TemplatesView />
}
