'use client'
import { memo, useEffect, useRef, useState } from 'react'
import { BookmarkSimple } from '@phosphor-icons/react'
import { overlay, presets, splitWords } from '../../../../packages/caption-engine'
import { newEdit } from '../../../../packages/shared/model'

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
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hover, setHover] = useState(false)

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const ctx = el.getContext('2d')
    if (!ctx) return
    const sample = {
      ...newEdit(1.8),
      style: id,
      position: 52,
      size: 2.2,
    }
    sample.words = splitWords('Chase the light', sample.range)
    let stopped = false
    let tick = 0
    const paint = (t: number) => {
      ctx.clearRect(0, 0, 480, 300)
      overlay(ctx, sample, t)
    }
    paint(1.36)
    const shouldPlay = hover && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    if (shouldPlay) {
      tick = window.setInterval(() => paint(((performance.now() - start) / 1000) % 1.8), 40)
    }
    document.fonts.ready.then(() => {
      if (!stopped && !shouldPlay) paint(1.36)
    })
    return () => {
      stopped = true
      clearInterval(tick)
    }
  }, [id, hover])

  return (
    <div className="ql-template-tile">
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
        className="ql-template-tile"
        style={{ width: '100%' }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        onClick={onClick}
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
