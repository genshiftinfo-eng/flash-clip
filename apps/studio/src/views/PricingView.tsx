'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Check } from '@phosphor-icons/react'
import { SiteFooter, SiteHeader } from '../components/SiteChrome'

const FREE_ITEMS = [
  'Unlimited 4K 60fps MP4 & WebM Alpha export',
  'Zero watermarks, zero upload queues',
  'All 72 live caption templates & custom fonts',
  'Local Whisper transcription & 3D LUT grading',
  'Bring your own OpenAI, Gemini, or Groq key',
]

const PRO_ITEMS = [
  'Everything in Free (Local + BYOK)',
  'Hosted fast transcription & highlight credits (optional)',
  'Encrypted cross-device project sync',
  'Team caption brand kits & custom LUT libraries',
  'Priority feature releases & broadcast templates',
]

export function PricingView() {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'error' | 'joined'>('idle')

  function handleWaitlist(ev: React.FormEvent) {
    ev.preventDefault()
    const clean = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setStatus('error')
      return
    }
    try {
      localStorage.setItem('qlipix-pro-waitlist', clean)
    } catch {
      /* ignore */
    }
    setStatus('joined')
    setEmail('')
  }

  return (
    <div className="ql-page-shell">
      <div className="ql-wave-top">
        <SiteHeader />

        <div className="ql-container">
          <header className="ql-subpage-head">
            <h1>Simple pricing.</h1>
            <p>Full 4K studio free on your machine. Upgrade only when you want hosted AI credits.</p>
          </header>
        </div>
      </div>

      <main className="ql-container">
        <div className="ql-pricing-grid">
          <section className="ql-pricing-col" aria-labelledby="tier-free">
            <div>
              <div id="tier-free" className="ql-pricing-tier">
                Free (BYOK)
              </div>
              <div className="ql-pricing-price">
                $0 <span>/ forever</span>
              </div>
              <p className="ql-pricing-sub">Runs locally in your browser. No account required.</p>
            </div>

            <ul className="ql-pricing-list">
              {FREE_ITEMS.map((item) => (
                <li key={item}>
                  <Check size={16} weight="regular" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div style={{ marginTop: 'auto' }}>
              <Link href="/editor" className="ql-pill-cta lg">
                Open Editor
              </Link>
            </div>
          </section>

          <section className="ql-pricing-col is-pro" aria-labelledby="tier-pro">
            <div>
              <div id="tier-pro" className="ql-pricing-tier">
                Qlipix Pro
              </div>
              <div className="ql-pricing-price">
                $9 <span>/ mo</span>
              </div>
              <p className="ql-pricing-sub">Billed yearly. Optional cloud sync and brand kits.</p>
            </div>

            <ul className="ql-pricing-list">
              {PRO_ITEMS.map((item) => (
                <li key={item}>
                  <Check size={16} weight="duotone" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            {status === 'joined' ? (
              <p className="ql-waitlist-msg" role="status" style={{ marginTop: 'auto' }}>
                You&apos;re on the Qlipix Pro waitlist. We&apos;ll email you when early access opens.
              </p>
            ) : (
              <div style={{ marginTop: 'auto' }}>
                <form className="ql-waitlist-form" onSubmit={handleWaitlist} noValidate>
                  <input
                    type="email"
                    placeholder="you@studio.com"
                    aria-label="Email address for Qlipix Pro waitlist"
                    value={email}
                    onChange={(ev) => {
                      setEmail(ev.target.value)
                      if (status === 'error') setStatus('idle')
                    }}
                  />
                  <button type="submit" className="ql-pill-cta">
                    Join Waitlist
                  </button>
                </form>
                {status === 'error' && (
                  <p className="ql-entry-error" role="alert">
                    Enter a valid email address.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  )
}
