import type { Metadata } from 'next'
import Studio from '../../src/Studio'

export const metadata: Metadata = {
  title: 'Editor · Qlipix',
  description: 'Qlipix local-first 4K video studio editor.',
}

export default function EditorPage() {
  return <Studio />
}
