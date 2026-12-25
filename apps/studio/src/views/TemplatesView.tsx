'use client'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { BookmarkSimple, MagnifyingGlass } from '@phosphor-icons/react'
import { presets } from '../../../../packages/caption-engine'
import { SiteFooter, SiteHeader } from '../components/SiteChrome'
import { TemplateTile } from '../components/TemplateTile'
import { setPendingIntent } from '../lib/pendingMedia'
import { navigateWithTransition } from '../lib/motion/viewTransition'

const FAVORITES_KEY = 'flash-favorite-styles'

type FilterId = 'All' | 'Signature' | 'Kinetic' | 'Minimal' | 'Social' | 'Favorites'

const FILTERS: FilterId[] = ['All', 'Signature', 'Kinetic', 'Minimal', 'Social', 'Favorites']

function loadFavorites(): number[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) {
      return parsed.filter((id) => Number.isInteger(id) && Boolean(presets[id]))
    }
  } catch {
    /* ignore restricted storage */
  }
  return []
}

function matchesCategory(id: number, filter: FilterId, favorites: number[]) {
  const preset = presets[id]
  if (!preset) return false
  if (filter === 'All') return true
  if (filter === 'Signature') return id >= 60
  if (filter === 'Kinetic') return preset.anim === 1 || preset.anim === 2
  if (filter === 'Minimal') return preset.anim === 0
  if (filter === 'Social') return preset.anim === 3 || preset.anim === 4
  if (filter === 'Favorites') return favorites.includes(id)
  return true
}

export function TemplatesView() {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FilterId>('All')
  const [favorites, setFavorites] = useState<number[]>([])

  useEffect(() => {
    setFavorites(loadFavorites())
  }, [])

  function toggleFavorite(id: number) {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const filteredIds = useMemo(() => {
    const q = query.trim().toLowerCase()
    return presets
      .map((_, index) => index)
      .filter((id) => {
        if (!matchesCategory(id, filter, favorites)) return false
        if (!q) return true
        const p = presets[id]
        return (
          p.name.toLowerCase().includes(q) ||
          p.font.toLowerCase().includes(q)
        )
      })
  }, [query, filter, favorites])

  return (
    <div className="ql-page-shell">
      <div className="ql-wave-top">
        <SiteHeader />

        <div className="ql-container">
          <header className="ql-subpage-head">
            <h1>Caption templates</h1>
            <p>All {presets.length} live-rendered styles. Pick one to open directly in Qlipix.</p>
          </header>
        </div>
      </div>

      <main className="ql-container">
        <div className="ql-toolbar-row">
          <label className="ql-search-box">
            <MagnifyingGlass size={16} weight="regular" />
            <input
              type="search"
              placeholder="Search styles"
              aria-label="Search styles"
              value={query}
              onChange={(ev) => setQuery(ev.target.value)}
            />
          </label>

          <div className="ql-filter-row" role="tablist" aria-label="Style categories">
            {FILTERS.map((item) => {
              const active = filter === item
              return (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`ql-filter-btn${active ? ' is-active' : ''}`}
                  onClick={() => setFilter(item)}
                >
                  {item === 'Favorites' && (
                    <BookmarkSimple size={14} weight={active ? 'fill' : 'bold'} />
                  )}
                  <span>{item}</span>
                </button>
              )
            })}
          </div>
        </div>

        {filteredIds.length === 0 ? (
          <div className="ql-empty-state">
            <p>
              {filter === 'Favorites'
                ? 'No favorite templates yet. Save any style to pin it here.'
                : 'No templates match that search.'}
            </p>
            <button
              type="button"
              className="ql-pill-ghost"
              onClick={() => {
                setQuery('')
                setFilter('All')
              }}
            >
              Show all {presets.length}
            </button>
          </div>
        ) : (
          <div className="ql-template-grid">
            {filteredIds.map((id) => (
              <TemplateTile
                key={id}
                id={id}
                favorite={favorites.includes(id)}
                onToggleFavorite={toggleFavorite}
                onClick={() => {
                  setPendingIntent({ kind: 'template', styleId: id })
                  navigateWithTransition(router, `/editor?template=${id}`)
                }}
              />
            ))}
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  )
}
