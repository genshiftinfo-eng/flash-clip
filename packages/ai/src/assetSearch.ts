import sfxManifest from '../../assets/manifests/sfx.json' with { type: 'json' }
import lutsManifest from '../../assets/manifests/luts.json' with { type: 'json' }
import shadersManifest from '../../assets/manifests/shaders.json' with { type: 'json' }
import motionManifest from '../../assets/manifests/motion-templates.json' with { type: 'json' }
import stickersManifest from '../../assets/manifests/stickers.json' with { type: 'json' }
import captionsManifest from '../../assets/manifests/captions.json' with { type: 'json' }
import fontsManifest from '../../assets/manifests/fonts.json' with { type: 'json' }

export type AssetKind =
  | 'sfx'
  | 'lut'
  | 'transition'
  | 'filter'
  | 'motion'
  | 'sticker'
  | 'caption'
  | 'font'

export type AssetSearchHit = {
  id: string
  name: string
  kind: AssetKind
  category: string
  source: string
  license: string
  path?: string
  score: number
  meta?: Record<string, unknown>
}

type IndexedAsset = {
  id: string
  idLower: string
  name: string
  nameLower: string
  kind: AssetKind
  category: string
  source: string
  license: string
  path?: string
  tokens: string[]
  haystack: string
  meta?: Record<string, unknown>
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

function buildIndex(): IndexedAsset[] {
  const list: IndexedAsset[] = []

  for (const item of sfxManifest.items) {
    const raw = [item.id, item.name, item.pack, item.category, ...(item.tags ?? []), 'sfx', 'sound'].join(' ')
    list.push({
      id: item.id,
      idLower: item.id.toLowerCase(),
      name: item.name,
      nameLower: item.name.toLowerCase(),
      kind: 'sfx',
      category: item.category,
      source: item.pack,
      license: item.license,
      path: item.path,
      tokens: tokenize(raw),
      haystack: raw.toLowerCase(),
      meta: {
        durationSec: item.durationSec,
        syncMs: item.syncMs,
        syncFrame: item.syncFrame,
        under_voiceover_db: item.under_voiceover_db,
      },
    })
  }

  for (const item of lutsManifest.items) {
    const raw = [item.id, item.name, item.category, item.source, ...(item.tags ?? []), 'lut', 'color', 'grade'].join(' ')
    list.push({
      id: item.id,
      idLower: item.id.toLowerCase(),
      name: item.name,
      nameLower: item.name.toLowerCase(),
      kind: 'lut',
      category: item.category,
      source: item.source,
      license: item.license,
      path: item.path,
      tokens: tokenize(raw),
      haystack: raw.toLowerCase(),
      meta: {
        size: item.size,
        thumbPath: item.thumbPath,
        ...('attribution' in item && item.attribution ? { attribution: item.attribution } : {}),
      },
    })
  }

  for (const item of shadersManifest.items) {
    const kind: AssetKind = item.kind === 'transition' ? 'transition' : 'filter'
    const raw = [item.id, item.name, item.category, item.source, kind, 'shader'].join(' ')
    list.push({
      id: item.id,
      idLower: item.id.toLowerCase(),
      name: item.name,
      nameLower: item.name.toLowerCase(),
      kind,
      category: item.category,
      source: item.source,
      license: item.license,
      path: item.shaderModule,
      tokens: tokenize(raw),
      haystack: raw.toLowerCase(),
    })
  }

  for (const item of motionManifest.items) {
    const raw = [item.id, item.name, item.category, item.source, 'motion', 'template', 'graphic'].join(' ')
    list.push({
      id: item.id,
      idLower: item.id.toLowerCase(),
      name: item.name,
      nameLower: item.name.toLowerCase(),
      kind: 'motion',
      category: item.category,
      source: item.source,
      license: item.license,
      path: item.thumbPath,
      tokens: tokenize(raw),
      haystack: raw.toLowerCase(),
      meta: { params: item.params },
    })
  }

  for (const item of stickersManifest.items) {
    const raw = [item.id, item.name, item.category, item.pack, item.format, 'sticker', 'icon'].join(' ')
    list.push({
      id: item.id,
      idLower: item.id.toLowerCase(),
      name: item.name,
      nameLower: item.name.toLowerCase(),
      kind: 'sticker',
      category: item.category,
      source: item.pack,
      license: item.license,
      path: 'path' in item ? item.path : undefined,
      tokens: tokenize(raw),
      haystack: raw.toLowerCase(),
      meta: { format: item.format },
    })
  }

  for (const item of captionsManifest.items) {
    const raw = [item.id, item.name, item.source, item.fontFamily, 'caption', 'subtitle'].join(' ')
    list.push({
      id: item.id,
      idLower: item.id.toLowerCase(),
      name: item.name,
      nameLower: item.name.toLowerCase(),
      kind: 'caption',
      category: 'Caption',
      source: item.source,
      license: item.license,
      tokens: tokenize(raw),
      haystack: raw.toLowerCase(),
      meta: { fontFamily: item.fontFamily },
    })
  }

  for (const item of fontsManifest.items) {
    const raw = [item.id, item.family, 'font', 'typography'].join(' ')
    list.push({
      id: item.id,
      idLower: item.id.toLowerCase(),
      name: item.family,
      nameLower: item.family.toLowerCase(),
      kind: 'font',
      category: 'Font',
      source: 'google-fonts-ofl',
      license: item.license,
      path: item.path,
      tokens: tokenize(raw),
      haystack: raw.toLowerCase(),
      meta: { weights: item.weights, bundledLocally: item.bundledLocally },
    })
  }

  return list
}

const INDEX: readonly IndexedAsset[] = buildIndex()

export const ASSET_CATALOG_COUNTS = {
  sfx: sfxManifest.totalCount,
  luts: lutsManifest.totalCount,
  shaders: shadersManifest.totalCount,
  motionTemplates: motionManifest.totalCount,
  stickers: stickersManifest.totalCount,
  captions: captionsManifest.totalCount,
  fonts: fontsManifest.totalCount,
  total: INDEX.length,
} as const

/**
 * Local < 5ms fuzzy asset search across all Qlipix JSON manifests.
 * Allows AI Director to resolve exact asset IDs without sending large catalogs to an LLM.
 */
export function searchAssets(
  query: string,
  opts: { kinds?: readonly AssetKind[]; limit?: number } = {},
): AssetSearchHit[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const queryTokens = tokenize(q)
  if (!queryTokens.length) return []

  const kindFilter = opts.kinds?.length ? new Set(opts.kinds) : null
  const limit = opts.limit ?? 8
  const scored: AssetSearchHit[] = []

  for (let i = 0; i < INDEX.length; i++) {
    const item = INDEX[i]
    if (kindFilter && !kindFilter.has(item.kind)) continue

    let score = 0
    if (item.idLower === q || item.nameLower === q) {
      score += 120
    } else if (item.idLower.includes(q)) {
      score += 80
    } else if (item.nameLower.includes(q)) {
      score += 65
    }

    let matchedTokens = 0
    for (let t = 0; t < queryTokens.length; t++) {
      const qt = queryTokens[t]
      if (item.idLower === qt) {
        score += 36
        matchedTokens++
      } else if (item.tokens.includes(qt)) {
        score += 22
        matchedTokens++
      } else if (item.haystack.includes(qt)) {
        score += 10
        matchedTokens++
      }
    }

    if (matchedTokens === 0) continue
    if (matchedTokens === queryTokens.length) score += 28

    scored.push({
      id: item.id,
      name: item.name,
      kind: item.kind,
      category: item.category,
      source: item.source,
      license: item.license,
      ...(item.path ? { path: item.path } : {}),
      score,
      ...(item.meta ? { meta: item.meta } : {}),
    })
  }

  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  return scored.slice(0, limit)
}

export function findBestAsset(query: string, kinds?: readonly AssetKind[]): AssetSearchHit | null {
  const hits = searchAssets(query, { kinds, limit: 1 })
  return hits.length > 0 && hits[0].score >= 22 ? hits[0] : null
}
