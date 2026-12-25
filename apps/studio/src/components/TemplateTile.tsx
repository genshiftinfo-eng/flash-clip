'use client'
import { memo, useEffect, useRef, useState } from 'react'
import { BookmarkSimple } from '@phosphor-icons/react'
import { overlay, presets, splitWords } from '../../../../packages/caption-engine'
import { newEdit } from '../../../../packages/shared/model'
import { prefersReducedMotion } from '../lib/motion/tokens'

const PREVIEW_DURATION = 1.8
const STATIC_PREVIEW_TIME = 1.36

export const TemplateTile = memo(function TemplateTile({
  id,
  name,
  onClick,
  favorite,
  onToggleFavorite,
}: {
  id: number
  name?: string
  onClick: () => void
  favorite?: boolean
  onToggleFavorite?: (id: number) => void
}) {
  const tileRef = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hover, setHover] = useState(false)
  const [inView, setInView] = useState(false)
  const [selected, setSelected] = useState(false)

  // Lazy viewport detection so 72+ templates never paint or animate offscreen
  useEffect(() => {
    const host = tileRef.current
    if (!host) return
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting)
        if (visible) {
          setInView(true)
        } else {
          setHover(false)
        }
      },
      { rootMargin: '120px 0px 120px 0px', threshold: 0.01 },
    )
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!inView) return
    const el = canvas.current
    if (!el) return
    const ctx = el.getContext('2d')
    if (!ctx) return

    const sample = {
      ...newEdit(PREVIEW_DURATION),
      style: id,
      position: 52,
      size: 2.2,
    }
    sample.words = splitWords('Chase the light', sample.range)

    let stopped = false
    let rafId = 0

    const paint = (t: number) => {
      ctx.clearRect(0, 0, 480, 300)
      overlay(ctx, sample, t)
    }

    paint(STATIC_PREVIEW_TIME)

    const shouldPlay = hover && !prefersReducedMotion() && !document.hidden
    if (shouldPlay) {
      const startAt = performance.now()
      const tick = (now: number) => {
        if (stopped || document.hidden) return
        const elapsed = ((now - startAt) * 0.001) % PREVIEW_DURATION
        paint(elapsed)
        rafId = requestAnimationFrame(tick)
      }
      rafId = requestAnimationFrame(tick)
    }

    const onVisibility = () => {
      if (document.hidden && rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    document.fonts.ready.then(() => {
      if (!stopped && !shouldPlay) paint(STATIC_PREVIEW_TIME)
    })

    return () => {
      stopped = true
      if (rafId) cancelAnimationFrame(rafId)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [id, hover, inView])

  return (
    <div
      ref={tileRef}
      className={`ql-template-tile${hover ? ' is-previewing' : ''}${selected ? ' is-selected' : ''}`}
    >
      {onToggleFavorite && (
        <button
          type="button"
          className={`ql-template-fav${favorite ? ' is-fav' : ''}`}
          aria-label={favorite ? 'Remove from favorites' : 'Save to favorites'}
          aria-pressed={favorite}
          onClick={(ev) => {
            ev.stopPropagation()
            onToggleFavorite(id)
          }}
        >
          <BookmarkSimple size={14} weight={favorite ? 'fill' : 'bold'} />
        </button>
      )}
      <button
        type="button"
        className="ql-template-tile-btn"
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        onClick={() => {
          setSelected(true)
          onClick()
        }}
      >
        <span className="ql-template-art">
          <img src="/lunar.jpg" alt="" loading="lazy" />
          <canvas width={480} height={300} ref={canvas} aria-hidden="true" />
        </span>
        <span className="ql-template-meta">
          <span className="ql-template-name">{presets[id]?.name ?? name ?? `Style ${id + 1}`}</span>
        </span>
      </button>
    </div>
  )
})
