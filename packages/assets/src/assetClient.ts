import fontsManifest from '../manifests/fonts.json' with { type: 'json' }

export const DEFAULT_ASSETS_BASE_URL = 'https://assets.qlipix.com/v1'
export const ASSET_CACHE_NAME = 'qlipix-assets-v1'
const OPFS_CACHE_DIR = 'qlipix-assets-v1'

const loadedFontFamilies = new Set<string>(['Inter'])
const blobUrlCache = new Map<string, string>()

export type AssetFetchOptions = {
  baseUrl?: string
  signal?: AbortSignal
  bypassCache?: boolean
  fallbackDevPrefix?: string
}

export function getAssetsBaseUrl(): string {
  const configured =
    typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_QLIPIX_ASSETS_URL
      ? process.env.NEXT_PUBLIC_QLIPIX_ASSETS_URL
      : ''
  const raw = configured.trim() || DEFAULT_ASSETS_BASE_URL
  return raw.replace(/\/+$/, '')
}

export function normalizeAssetPath(relativePath: string): string {
  return relativePath.replace(/^\/+/, '').replace(/^v1\//, '')
}

export function resolveAssetUrl(relativePath: string, baseUrl?: string): string {
  const clean = normalizeAssetPath(relativePath)
  if (/^https?:\/\//i.test(relativePath)) return relativePath
  const base = (baseUrl || getAssetsBaseUrl()).replace(/\/+$/, '')
  return `${base}/${clean}`
}

async function readOpfsCache(cleanPath: string): Promise<ArrayBuffer | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null
    const root = await navigator.storage.getDirectory()
    const dir = await root.getDirectoryHandle(OPFS_CACHE_DIR, { create: false })
    const safeName = cleanPath.replace(/[^a-zA-Z0-9._-]/g, '_')
    const fh = await dir.getFileHandle(safeName, { create: false })
    const file = await fh.getFile()
    return await file.arrayBuffer()
  } catch {
    return null
  }
}

async function writeOpfsCache(cleanPath: string, buffer: ArrayBuffer): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return
    const root = await navigator.storage.getDirectory()
    const dir = await root.getDirectoryHandle(OPFS_CACHE_DIR, { create: true })
    const safeName = cleanPath.replace(/[^a-zA-Z0-9._-]/g, '_')
    const fh = await dir.getFileHandle(safeName, { create: true })
    const writable = await fh.createWritable()
    await writable.write(buffer)
    await writable.close()
  } catch {
    /* OPFS optional in restricted/incognito contexts */
  }
}

async function readCacheStorage(url: string): Promise<Response | null> {
  try {
    if (typeof caches === 'undefined') return null
    const cache = await caches.open(ASSET_CACHE_NAME)
    const hit = await cache.match(url)
    return hit ?? null
  } catch {
    return null
  }
}

async function writeCacheStorage(url: string, response: Response): Promise<void> {
  try {
    if (typeof caches === 'undefined') return
    const cache = await caches.open(ASSET_CACHE_NAME)
    await cache.put(url, response.clone())
  } catch {
    /* CacheStorage optional in opaque/non-secure contexts */
  }
}

function guessMime(cleanPath: string): string {
  if (cleanPath.endsWith('.smcube')) return 'application/octet-stream'
  if (cleanPath.endsWith('.opus')) return 'audio/ogg; codecs=opus'
  if (cleanPath.endsWith('.webp')) return 'image/webp'
  if (cleanPath.endsWith('.svg')) return 'image/svg+xml'
  if (cleanPath.endsWith('.woff2')) return 'font/woff2'
  if (cleanPath.endsWith('.lottie')) return 'application/zip'
  if (cleanPath.endsWith('.json')) return 'application/json'
  return 'application/octet-stream'
}

/**
 * Fetches a Layer-2 binary asset with strict CORS (`mode: 'cors'`),
 * CacheStorage + OPFS offline persistence, and local `/assets-dev/` fallback.
 */
export async function fetchAsset(relativePath: string, options: AssetFetchOptions = {}): Promise<Response> {
  const clean = normalizeAssetPath(relativePath)
  const primaryUrl = resolveAssetUrl(clean, options.baseUrl)

  if (!options.bypassCache) {
    const cached = await readCacheStorage(primaryUrl)
    if (cached && cached.ok) return cached

    const opfsBuf = await readOpfsCache(clean)
    if (opfsBuf && opfsBuf.byteLength > 0) {
      return new Response(opfsBuf, {
        status: 200,
        headers: { 'Content-Type': guessMime(clean) },
      })
    }
  }

  const devPrefix = (options.fallbackDevPrefix ?? '/assets-dev').replace(/\/+$/, '')
  const candidates = [primaryUrl]
  if (typeof window !== 'undefined' && !primaryUrl.startsWith(window.location.origin)) {
    candidates.push(`${devPrefix}/${clean}`)
  }

  let lastError: unknown = null
  for (const url of candidates) {
    try {
      const res = await fetch(url, {
        mode: 'cors',
        credentials: 'omit',
        cache: 'force-cache',
        signal: options.signal,
      })
      if (!res.ok) {
        lastError = new Error(`Asset fetch failed (${res.status}) for ${url}`)
        continue
      }
      if (!options.bypassCache) {
        void writeCacheStorage(primaryUrl, res.clone())
        const buf = await res.clone().arrayBuffer()
        void writeOpfsCache(clean, buf)
      }
      return res
    } catch (err) {
      lastError = err
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`Could not load asset "${clean}"`)
}

export async function fetchAssetArrayBuffer(
  relativePath: string,
  options: AssetFetchOptions = {},
): Promise<ArrayBuffer> {
  const res = await fetchAsset(relativePath, options)
  return await res.arrayBuffer()
}

export async function fetchAssetBlobUrl(
  relativePath: string,
  options: AssetFetchOptions = {},
): Promise<string> {
  const clean = normalizeAssetPath(relativePath)
  const existing = blobUrlCache.get(clean)
  if (existing && !options.bypassCache) return existing
  const res = await fetchAsset(clean, options)
  const blob = await res.blob()
  const typedBlob = blob.type ? blob : new Blob([blob], { type: guessMime(clean) })
  const url = URL.createObjectURL(typedBlob)
  blobUrlCache.set(clean, url)
  return url
}

/**
 * Lazily downloads and registers a Layer-2 OFL-1.1 broadcast variable font via FontFace API.
 * Never loads until the user actually selects a caption preset requiring that font.
 */
export async function loadBroadcastFont(familyOrId: string, options: AssetFetchOptions = {}): Promise<boolean> {
  const needle = familyOrId.trim().toLowerCase()
  const entry = fontsManifest.items.find(
    (f) => f.id.toLowerCase() === needle || f.family.toLowerCase() === needle,
  )
  if (!entry) return false
  if (entry.bundledLocally || loadedFontFamilies.has(entry.family)) return true
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return false

  try {
    const buffer = await fetchAssetArrayBuffer(entry.path, options)
    const face = new FontFace(entry.family, buffer, {
      weight: entry.weights,
      style: 'normal',
      display: 'swap',
    })
    const loaded = await face.load()
    document.fonts.add(loaded)
    loadedFontFamilies.add(entry.family)
    return true
  } catch {
    return false
  }
}

export async function clearAssetCache(): Promise<void> {
  for (const url of blobUrlCache.values()) {
    try {
      URL.revokeObjectURL(url)
    } catch {
      /* ignore */
    }
  }
  blobUrlCache.clear()

  try {
    if (typeof caches !== 'undefined') await caches.delete(ASSET_CACHE_NAME)
  } catch {
    /* ignore */
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.getDirectory) {
      const root = await navigator.storage.getDirectory()
      await root.removeEntry(OPFS_CACHE_DIR, { recursive: true })
    }
  } catch {
    /* ignore */
  }
}
