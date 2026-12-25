'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { List, X } from '@phosphor-icons/react'
import { QlipixLogo } from './QlipixLogo'
import { prefersReducedMotion } from '../lib/motion/tokens'
import { navigateWithTransition, spawnButtonRipple } from '../lib/motion/viewTransition'

const NAV_LINKS = [
  { href: '/#features', label: 'Features' },
  { href: '/templates', label: 'Templates' },
  { href: '/projects', label: 'Projects' },
  { href: '/tools', label: 'Tools' },
  { href: '/pricing', label: 'Pricing' },
] as const

export function SiteHeader({ choreo = false }: { choreo?: boolean } = {}) {
  const pathname = usePathname() || '/'
  const router = useRouter()
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [mobileOpen])

  const isActive = (href: string) =>
    href.startsWith('/#')
      ? false
      : pathname === href || pathname === `${href}/` || pathname.startsWith(`${href}/`)

  const handleOpenEditor = (ev: React.MouseEvent<HTMLAnchorElement>) => {
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return
    ev.preventDefault()
    setMobileOpen(false)
    navigateWithTransition(router, '/editor')
  }

  return (
    <>
      <header className={`site-header${scrolled ? ' is-scrolled' : ''}${choreo ? ' ql-choreo-nav' : ''}`}>
        <div className="site-header-inner">
          <Link href="/" className="site-header-brand" aria-label="Qlipix home">
            <QlipixLogo size={22} />
          </Link>

          <nav className="site-header-nav" aria-label="Primary">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`site-header-link${isActive(item.href) ? ' is-active' : ''}`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="site-header-right">
            <Link
              href="/editor"
              className="ql-pill-cta"
              onPointerDown={(ev) => spawnButtonRipple(ev.currentTarget, ev.clientX, ev.clientY)}
              onClick={handleOpenEditor}
            >
              Open Editor
            </Link>
            <button
              type="button"
              className="site-mobile-toggle"
              aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
            >
              {mobileOpen ? <X size={20} weight="regular" /> : <List size={20} weight="regular" />}
            </button>
          </div>
        </div>
      </header>

      {mobileOpen && (
        <div className="site-mobile-sheet" role="dialog" aria-modal="true" aria-label="Navigation">
          <div>
            <div className="site-mobile-sheet-top">
              <Link href="/" className="site-header-brand" onClick={() => setMobileOpen(false)}>
                <QlipixLogo size={22} />
              </Link>
              <button
                type="button"
                className="site-mobile-toggle"
                style={{ display: 'inline-flex' }}
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
              >
                <X size={22} weight="regular" />
              </button>
            </div>

            <nav className="site-mobile-sheet-links" aria-label="Mobile">
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={isActive(item.href) ? '' : 'is-muted'}
                  onClick={() => setMobileOpen(false)}
                >
                  {item.label}
                </Link>
              ))}
              <Link href="/privacy" className="is-muted" onClick={() => setMobileOpen(false)}>
                Privacy
              </Link>
            </nav>
          </div>

          <Link
            href="/editor"
            className="ql-pill-cta lg"
            onPointerDown={(ev) => spawnButtonRipple(ev.currentTarget, ev.clientX, ev.clientY)}
            onClick={handleOpenEditor}
          >
            Open Editor
          </Link>
        </div>
      )}
    </>
  )
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-brand">
          <Link href="/" aria-label="Qlipix home">
            <QlipixLogo size={20} />
          </Link>
          <p className="site-footer-note">Local-first AI video studio.</p>
        </div>

        <nav className="site-footer-links" aria-label="Footer">
          <Link href="/templates">Templates</Link>
          <Link href="/tools">Tools</Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/projects">Projects</Link>
          <Link href="/privacy">Privacy</Link>
          <a href="https://github.com/zainaxes/flash-clip" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  )
}

export function Reveal({
  children,
  className = '',
  delayMs = 0,
}: {
  children: React.ReactNode
  className?: string
  delayMs?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: '0px 0px -48px 0px', threshold: 0.06 },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`ql-reveal${visible ? ' is-visible' : ''}${className ? ` ${className}` : ''}`}
    >
      {children}
    </div>
  )
}
