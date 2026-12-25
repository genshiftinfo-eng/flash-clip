'use client'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { CaretDown } from '@phosphor-icons/react'
import {
  DEFAULT_VISUAL_EFFECTS,
  evaluateTransitionStyle,
} from '../../../../packages/media-core/visualEffects'

export type VisualPreviewCardProps = {
  label: string
  sublabel?: string
  thumbnailUrl: string
  active: boolean
  filterCss?: string
  overlayGradient?: string
  overlayOpacity?: number
  animatedKind?: 'glitch' | 'vhs' | 'retro' | 'light' | 'transition' | 'none'
  transitionId?: string
  onSelect: () => void
  onHoverStart?: () => void
  onHoverEnd?: () => void
  /** Optional lazy baker executed when the card scrolls near the viewport */
  bakeSrc?: () => string | null
  bakeDepsKey?: string
}

export function VisualPreviewCard({
  label,
  sublabel,
  thumbnailUrl,
  active,
  filterCss,
  overlayGradient,
  overlayOpacity = 0.65,
  animatedKind = 'none',
  transitionId,
  onSelect,
  onHoverStart,
  onHoverEnd,
  bakeSrc,
  bakeDepsKey,
}: VisualPreviewCardProps) {
  const cardRef = useRef<HTMLButtonElement>(null)
  const [visible, setVisible] = useState(false)
  const [bakedUrl, setBakedUrl] = useState<string | null>(null)
  const [hovered, setHovered] = useState(false)
  const [transStyle, setTransStyle] = useState<CSSProperties | undefined>(undefined)

  useEffect(() => {
    const el = cardRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true)
          io.disconnect()
        }
      },
      { rootMargin: '120px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible || !bakeSrc) {
      setBakedUrl(null)
      return
    }
    let canceled = false
    const id = requestAnimationFrame(() => {
      if (canceled) return
      const res = bakeSrc()
      if (!canceled) setBakedUrl(res)
    })
    return () => {
      canceled = true
      cancelAnimationFrame(id)
    }
  }, [visible, bakeDepsKey])

  // Hover-only rAF transition loop so transition cards animate smoothly when hovered
  useEffect(() => {
    if (!hovered || animatedKind !== 'transition' || !transitionId || transitionId === 'none') {
      setTransStyle(undefined)
      return
    }
    let raf = 0
    const startAt = performance.now()
    const loop = (now: number) => {
      const cycle = ((now - startAt) % 1300) / 1300
      // Smoothly ramp 0 -> 1 over first 75% of cycle, hold final frame briefly
      const progress = Math.min(1, cycle / 0.78)
      const evalStyle = evaluateTransitionStyle(
        {
          ...DEFAULT_VISUAL_EFFECTS,
          transitionIn: transitionId,
          transitionDuration: 1,
        },
        progress,
        0,
        5,
      )
      setTransStyle({
        opacity: evalStyle.opacity,
        transform: evalStyle.transform || undefined,
        filter: evalStyle.filter || undefined,
        clipPath: evalStyle.clipPath,
      })
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [hovered, animatedKind, transitionId])

  // Static mid-transition frame preview when not hovered so every transition card is visually distinct
  const staticTransStyle: CSSProperties | undefined =
    !hovered && animatedKind === 'transition' && transitionId && transitionId !== 'none'
      ? (() => {
          const s = evaluateTransitionStyle(
            {
              ...DEFAULT_VISUAL_EFFECTS,
              transitionIn: transitionId,
              transitionDuration: 1,
            },
            0.52,
            0,
            5,
          )
          return {
            opacity: Math.max(0.38, s.opacity),
            transform: s.transform || undefined,
            filter: s.filter || undefined,
            clipPath: s.clipPath,
          }
        })()
      : undefined

  const resolvedImgSrc = bakedUrl || thumbnailUrl
  const applyCssFilter = !bakedUrl && filterCss ? filterCss : undefined
  const motionClass =
    hovered && (animatedKind === 'glitch' || animatedKind === 'vhs' || animatedKind === 'retro')
      ? ` is-anim-${animatedKind}`
      : ''

  return (
    <button
      ref={cardRef}
      type="button"
      className={'vfx-card' + (active ? ' on' : '') + motionClass}
      aria-pressed={active}
      onClick={onSelect}
      onPointerEnter={() => {
        setHovered(true)
        onHoverStart?.()
      }}
      onPointerLeave={() => {
        setHovered(false)
        onHoverEnd?.()
      }}
      onFocus={() => {
        setHovered(true)
        onHoverStart?.()
      }}
      onBlur={() => {
        setHovered(false)
        onHoverEnd?.()
      }}
    >
      <span className="vfx-thumb">
        <img
          src={resolvedImgSrc}
          alt=""
          loading="lazy"
          draggable={false}
          referrerPolicy="no-referrer"
          style={{
            ...(transStyle || staticTransStyle),
            ...(applyCssFilter ? { filter: applyCssFilter } : {}),
          }}
        />
        {overlayGradient && overlayGradient !== 'none' && (
          <span
            className="vfx-thumb-overlay"
            style={{ backgroundImage: overlayGradient, opacity: overlayOpacity }}
            aria-hidden="true"
          />
        )}
        {hovered && animatedKind === 'vhs' && <span className="vfx-vhs-scan" aria-hidden="true" />}
        {hovered && animatedKind === 'glitch' && <span className="vfx-glitch-bar" aria-hidden="true" />}
      </span>
      <span className="vfx-meta">
        <strong className="vfx-label">{label}</strong>
        {sublabel && <small className="vfx-sublabel">{sublabel}</small>}
      </span>
    </button>
  )
}

export function InspectorAccordion({
  title,
  badge,
  defaultOpen = true,
  children,
}: {
  title: string
  badge?: string
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className={'ed-accordion' + (open ? ' is-open' : '')}>
      <button
        type="button"
        className="ed-accordion-head"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="ed-accordion-title">{title}</span>
        <span className="ed-accordion-right">
          {badge && <span className="ed-accordion-meta">{badge}</span>}
          <CaretDown size={13} weight="regular" className="ed-accordion-caret" />
        </span>
      </button>
      {open && <div className="ed-accordion-body">{children}</div>}
    </section>
  )
}
