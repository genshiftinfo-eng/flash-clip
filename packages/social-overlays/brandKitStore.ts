import { read, store } from '../storage'
import type { SocialBrandKit } from './types'

const BRAND_KIT_STORAGE_KEY = 'qlipix-social-brand-kit-v1'

interface StoredBrandKit {
  avatarStorageId: string | null
  displayName: string
  handle: string
  followersCount: string
  postsCount: string
  followingCount: string
  verified: boolean
  accentColor: string
  fontFamily: string
}

const DEFAULT_STORED: StoredBrandKit = {
  avatarStorageId: null,
  displayName: '',
  handle: '',
  followersCount: '',
  postsCount: '',
  followingCount: '',
  verified: false,
  accentColor: '#111113',
  fontFamily: 'Plus Jakarta Sans',
}

const bitmapCache = new Map<string, ImageBitmap>()
const blobUrlCache = new Map<string, string>()

export async function decodeBlobToBitmap(blob: Blob): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== 'function') return null
  try {
    return await createImageBitmap(blob)
  } catch {
    return null
  }
}

/**
 * Saves an uploaded local File/Blob into IndexedDB/OPFS storage and returns
 * a zero-CORS local Blob URL + pre-decoded ImageBitmap for 60fps Canvas & WebCodecs export.
 */
export async function saveLocalSocialImage(file: Blob): Promise<{
  storageId: string
  blobUrl: string | null
  bitmap: ImageBitmap | null
}> {
  const storageId = 'social-img-' + crypto.randomUUID()
  await store(storageId, file)
  const bitmap = await decodeBlobToBitmap(file)
  if (bitmap) bitmapCache.set(storageId, bitmap)
  let blobUrl: string | null = null
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    blobUrl = URL.createObjectURL(file)
    blobUrlCache.set(storageId, blobUrl)
  }
  return { storageId, blobUrl, bitmap }
}

/**
 * Loads a locally persisted image asset by storageId into an ImageBitmap (safe in both browser & Web Workers).
 */
export async function loadLocalSocialImage(storageId: string | null | undefined): Promise<{
  blobUrl: string | null
  bitmap: ImageBitmap | null
}> {
  if (!storageId) return { blobUrl: null, bitmap: null }
  const cachedBmp = bitmapCache.get(storageId) ?? null
  const cachedUrl = blobUrlCache.get(storageId) ?? null
  if (cachedBmp) {
    return { blobUrl: cachedUrl, bitmap: cachedBmp }
  }
  const blob = await read(storageId)
  if (!blob) return { blobUrl: null, bitmap: null }
  const bitmap = await decodeBlobToBitmap(blob)
  if (bitmap) bitmapCache.set(storageId, bitmap)
  let blobUrl = cachedUrl
  if (!blobUrl && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    blobUrl = URL.createObjectURL(blob)
    blobUrlCache.set(storageId, blobUrl)
  }
  return { blobUrl, bitmap }
}

function readStoredBrandKit(): StoredBrandKit {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_STORED }
    const raw = localStorage.getItem(BRAND_KIT_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_STORED }
    const parsed = JSON.parse(raw) as Partial<StoredBrandKit>
    const isLegacyPlaceholder =
      parsed.displayName === 'Alex Rivera' &&
      parsed.handle === '@alexrivera' &&
      !parsed.avatarStorageId
    if (isLegacyPlaceholder) {
      return { ...DEFAULT_STORED }
    }
    return {
      avatarStorageId: typeof parsed.avatarStorageId === 'string' ? parsed.avatarStorageId : null,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : DEFAULT_STORED.displayName,
      handle: typeof parsed.handle === 'string' ? parsed.handle : DEFAULT_STORED.handle,
      followersCount: typeof parsed.followersCount === 'string' ? parsed.followersCount : DEFAULT_STORED.followersCount,
      postsCount: typeof parsed.postsCount === 'string' ? parsed.postsCount : DEFAULT_STORED.postsCount,
      followingCount: typeof parsed.followingCount === 'string' ? parsed.followingCount : DEFAULT_STORED.followingCount,
      verified: typeof parsed.verified === 'boolean' ? parsed.verified : DEFAULT_STORED.verified,
      accentColor: typeof parsed.accentColor === 'string' ? parsed.accentColor : DEFAULT_STORED.accentColor,
      fontFamily: typeof parsed.fontFamily === 'string' ? parsed.fontFamily : DEFAULT_STORED.fontFamily,
    }
  } catch {
    return { ...DEFAULT_STORED }
  }
}

function persistBrandKit(kit: SocialBrandKit) {
  try {
    if (typeof localStorage === 'undefined') return
    const payload: StoredBrandKit = {
      avatarStorageId: kit.avatarStorageId,
      displayName: kit.displayName,
      handle: kit.handle,
      followersCount: kit.followersCount,
      postsCount: kit.postsCount,
      followingCount: kit.followingCount,
      verified: kit.verified,
      accentColor: kit.accentColor,
      fontFamily: kit.fontFamily,
    }
    localStorage.setItem(BRAND_KIT_STORAGE_KEY, JSON.stringify(payload))
  } catch {
    /* ignore restricted storage */
  }
}

type Listener = () => void

class BrandKitStore {
  private kit: SocialBrandKit
  private listeners = new Set<Listener>()
  private hydrated = false

  constructor() {
    const stored = readStoredBrandKit()
    this.kit = {
      ...stored,
      avatarBlobUrl: null,
      avatarBitmap: null,
    }
  }

  getSnapshot(): SocialBrandKit {
    return this.kit
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit() {
    for (const l of this.listeners) l()
  }

  async hydrate(): Promise<SocialBrandKit> {
    if (this.hydrated) return this.kit
    this.hydrated = true
    if (this.kit.avatarStorageId) {
      const loaded = await loadLocalSocialImage(this.kit.avatarStorageId)
      if (loaded.bitmap || loaded.blobUrl) {
        this.kit = {
          ...this.kit,
          avatarBlobUrl: loaded.blobUrl,
          avatarBitmap: loaded.bitmap,
        }
        this.emit()
      }
    }
    return this.kit
  }

  update(patch: Partial<SocialBrandKit>) {
    this.kit = { ...this.kit, ...patch }
    persistBrandKit(this.kit)
    this.emit()
  }

  async setAvatarFile(file: File): Promise<SocialBrandKit> {
    const saved = await saveLocalSocialImage(file)
    this.update({
      avatarStorageId: saved.storageId,
      avatarBlobUrl: saved.blobUrl,
      avatarBitmap: saved.bitmap,
    })
    return this.kit
  }

  clearAvatar() {
    this.update({
      avatarStorageId: null,
      avatarBlobUrl: null,
      avatarBitmap: null,
    })
  }
}

export const socialBrandKitStore = new BrandKitStore()

/**
 * Brand Kit <-> Captions Bridge:
 * Exposes creator displayName & @handle terms so BYOK Whisper / speech-to-text prompts
 * spell the creator's brand name and handle accurately.
 */
export function getBrandKitCaptionHints(): { terms: string[]; prompt: string } {
  const kit = socialBrandKitStore.getSnapshot()
  const rawHandle = kit.handle.replace(/^@/, '').trim()
  const terms = [kit.displayName.trim(), kit.handle.trim(), rawHandle].filter(
    (v, i, arr) => v.length >= 2 && arr.indexOf(v) === i,
  )
  return {
    terms,
    prompt: terms.length ? `Creator brand terms: ${terms.join(', ')}.` : '',
  }
}
