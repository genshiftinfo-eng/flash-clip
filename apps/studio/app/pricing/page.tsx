import type { Metadata } from 'next'
import { PricingView } from '../../src/views/PricingView'

export const metadata: Metadata = {
  title: 'Pricing · Qlipix',
  description:
    'Qlipix is free forever with local 4K 60fps export and BYOK AI. Join the Qlipix Pro waitlist for managed AI credits and cloud sync.',
}

export default function PricingPage() {
  return <PricingView />
}
