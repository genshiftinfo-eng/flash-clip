'use client'
import {
  CAPTION_PRIORITY,
  PLATFORM_META,
  PLATFORM_ORDER,
  type ApiKeysSnapshot,
  type DiscoveredModel,
  type FailoverNotice,
  type PlatformId,
  type PlatformKeyRecord,
} from './types'

const STORAGE_KEY = 'qlipix.byok.v1'
const ONBOARDING_KEY = 'qlipix.onboarding.dismissed'
const IDB_NAME = 'qlipix-byok-db'
const IDB_STORE = 'kv'

interface PersistedPayload {
  version: 1
  records: Record<
    PlatformId,
    {
      key: string
      models: DiscoveredModel[]
      selectedCaptionModel: string
      selectedTextModel: string
      status: PlatformKeyRecord['status']
      error?: string
      updatedAt: number
    }
  >
  activeTextPlatform: PlatformId | null
  activeCaptionPlatform: PlatformId | null
}

function emptyRecord(id: PlatformId): PlatformKeyRecord {
  const meta = PLATFORM_META[id]
  return {
    key: '',
    models: [],
    selectedCaptionModel: meta.defaultCaptionModel,
    selectedTextModel: meta.defaultTextModel,
    status: 'idle',
    updatedAt: 0,
  }
}

function createInitialRecords(): Record<PlatformId, PlatformKeyRecord> {
  return {
    groq: emptyRecord('groq'),
    gemini: emptyRecord('gemini'),
    openrouter: emptyRecord('openrouter'),
    openai: emptyRecord('openai'),
  }
}

function openKeyDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openKeyDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const req = tx.objectStore(IDB_STORE).get(key)
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function idbSet(key: string, value: unknown): Promise<void> {
  const db = await openKeyDb()
  if (!db) return
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put(value, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

export function classifyModel(platform: PlatformId, rawId: string): DiscoveredModel | null {
  const id = rawId.trim()
  if (!id) return null
  const lower = id.toLowerCase()

  if (platform === 'groq') {
    if (lower.includes('whisper')) {
      return { id, label: id, capability: 'captions' }
    }
    if (lower.includes('tts') || lower.includes('guard') || lower.includes('safeguard')) {
      return null
    }
    return { id, label: id, capability: 'text' }
  }

  if (platform === 'openai') {
    if (lower.includes('whisper') || lower.includes('transcribe')) {
      return { id, label: id, capability: 'captions' }
    }
    if (
      lower.includes('embed') ||
      lower.includes('moderation') ||
      lower.includes('dall-e') ||
      lower.includes('tts') ||
      lower.includes('realtime') ||
      lower.includes('babbage') ||
      lower.includes('davinci')
    ) {
      return null
    }
    if (lower.startsWith('gpt-') || lower.startsWith('o1') || lower.startsWith('o3') || lower.startsWith('o4')) {
      return { id, label: id, capability: 'text' }
    }
    return null
  }

  if (platform === 'gemini') {
    const clean = id.replace(/^models\//, '')
    const cLower = clean.toLowerCase()
    if (!cLower.startsWith('gemini')) return null
    if (cLower.includes('embedding') || cLower.includes('aqa') || cLower.includes('imagen')) return null
    return { id: clean, label: clean, capability: 'both' }
  }

  // OpenRouter
  if (lower.includes('embed') || lower.includes('moderation')) return null
  return { id, label: id, capability: 'text' }
}

function dedupeAndSortModels(models: DiscoveredModel[], platform: PlatformId): DiscoveredModel[] {
  const seen = new Map<string, DiscoveredModel>()
  for (const m of models) {
    if (!seen.has(m.id)) seen.set(m.id, m)
  }
  const meta = PLATFORM_META[platform]
  return Array.from(seen.values())
    .sort((a, b) => {
      const aDef = a.id === meta.defaultCaptionModel || a.id === meta.defaultTextModel ? 0 : 1
      const bDef = b.id === meta.defaultCaptionModel || b.id === meta.defaultTextModel ? 0 : 1
      if (aDef !== bDef) return aDef - bDef
      return a.id.localeCompare(b.id)
    })
    .slice(0, 80)
}

export async function fetchPlatformModels(
  platform: PlatformId,
  apiKey: string,
  signal?: AbortSignal,
): Promise<DiscoveredModel[]> {
  const trimmed = apiKey.trim()
  if (!trimmed) throw new Error('Enter an API key first')

  const meta = PLATFORM_META[platform]
  const url =
    platform === 'gemini'
      ? `${meta.modelsUrl}?key=${encodeURIComponent(trimmed)}`
      : meta.modelsUrl

  const headers: Record<string, string> =
    platform === 'gemini'
      ? {}
      : {
          Authorization: `Bearer ${trimmed}`,
        }

  const res = await fetch(url, {
    method: 'GET',
    headers,
    signal: signal ?? AbortSignal.timeout(15000),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })

  if (res.status === 401 || res.status === 403) {
    throw new Error('Invalid key')
  }
  if (res.status === 429) {
    throw new Error('Rate limited (429)')
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`)
  }

  const json = (await res.json()) as {
    data?: { id?: string }[]
    models?: { name?: string; supportedGenerationMethods?: string[] }[]
  }

  const discovered: DiscoveredModel[] = []
  if (platform === 'gemini' && Array.isArray(json.models)) {
    for (const item of json.models) {
      if (!item.name) continue
      if (
        Array.isArray(item.supportedGenerationMethods) &&
        !item.supportedGenerationMethods.includes('generateContent')
      ) {
        continue
      }
      const m = classifyModel('gemini', item.name)
      if (m) discovered.push(m)
    }
  } else if (Array.isArray(json.data)) {
    for (const item of json.data) {
      if (!item.id) continue
      const m = classifyModel(platform, item.id)
      if (m) discovered.push(m)
    }
  }

  const sorted = dedupeAndSortModels(discovered, platform)
  if (sorted.length === 0) {
    // Fallback defaults if endpoint succeeded but returned an unexpected filter shape
    const fallback: DiscoveredModel[] = []
    if (meta.defaultCaptionModel) {
      fallback.push({
        id: meta.defaultCaptionModel,
        label: meta.defaultCaptionModel,
        capability: platform === 'gemini' ? 'both' : 'captions',
      })
    }
    if (meta.defaultTextModel && meta.defaultTextModel !== meta.defaultCaptionModel) {
      fallback.push({
        id: meta.defaultTextModel,
        label: meta.defaultTextModel,
        capability: 'text',
      })
    }
    return fallback
  }
  return sorted
}

type Listener = () => void

class ApiKeyStore {
  private records: Record<PlatformId, PlatformKeyRecord> = createInitialRecords()
  private activeTextPlatform: PlatformId | null = null
  private activeCaptionPlatform: PlatformId | null = null
  private onboardingDismissed = false
  private hydrated = false
  private lastFailover: FailoverNotice | null = null
  private listeners = new Set<Listener>()
  private snapshot: ApiKeysSnapshot

  constructor() {
    this.snapshot = this.buildSnapshot()
    this.readLocalSync()
  }

  private buildSnapshot(): ApiKeysSnapshot {
    return {
      records: {
        groq: { ...this.records.groq },
        gemini: { ...this.records.gemini },
        openrouter: { ...this.records.openrouter },
        openai: { ...this.records.openai },
      },
      activeTextPlatform: this.activeTextPlatform,
      activeCaptionPlatform: this.activeCaptionPlatform,
      onboardingDismissed: this.onboardingDismissed,
      hydrated: this.hydrated,
      lastFailover: this.lastFailover,
    }
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot()
    for (const l of this.listeners) l()
  }

  private readLocalSync(): void {
    if (typeof window === 'undefined') return
    try {
      const dismissed = localStorage.getItem(ONBOARDING_KEY) === 'true'
      this.onboardingDismissed = dismissed
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) {
        this.applyPersisted(JSON.parse(raw) as PersistedPayload)
      }
      this.syncActiveDefaults()
      this.snapshot = this.buildSnapshot()
    } catch {
      /* restricted storage */
    }
  }

  private applyPersisted(payload: PersistedPayload | null): void {
    if (!payload || payload.version !== 1 || !payload.records) return
    for (const id of PLATFORM_ORDER) {
      const saved = payload.records[id]
      if (!saved || typeof saved.key !== 'string') continue
      const meta = PLATFORM_META[id]
      this.records[id] = {
        key: saved.key,
        models: Array.isArray(saved.models) ? saved.models : [],
        selectedCaptionModel: saved.selectedCaptionModel || meta.defaultCaptionModel,
        selectedTextModel: saved.selectedTextModel || meta.defaultTextModel,
        status: saved.key.trim()
          ? saved.status === 'error'
            ? 'error'
            : 'active'
          : 'idle',
        error: saved.error,
        updatedAt: saved.updatedAt || Date.now(),
      }
    }
    this.activeTextPlatform = payload.activeTextPlatform ?? null
    this.activeCaptionPlatform = payload.activeCaptionPlatform ?? null
    this.syncActiveDefaults()
  }

  private syncActiveDefaults(): void {
    const hasKey = (id: PlatformId | null): id is PlatformId =>
      Boolean(id && this.records[id]?.key.trim() && this.records[id].status !== 'error')

    if (!hasKey(this.activeCaptionPlatform) || !PLATFORM_META[this.activeCaptionPlatform].supportsCaptions) {
      this.activeCaptionPlatform =
        CAPTION_PRIORITY.find((id) => hasKey(id)) ??
        CAPTION_PRIORITY.find((id) => Boolean(this.records[id].key.trim())) ??
        null
    }

    if (!hasKey(this.activeTextPlatform)) {
      this.activeTextPlatform =
        PLATFORM_ORDER.find((id) => hasKey(id)) ??
        PLATFORM_ORDER.find((id) => Boolean(this.records[id].key.trim())) ??
        null
    }
  }

  private persist(): void {
    const payload: PersistedPayload = {
      version: 1,
      records: {
        groq: { ...this.records.groq },
        gemini: { ...this.records.gemini },
        openrouter: { ...this.records.openrouter },
        openai: { ...this.records.openai },
      },
      activeTextPlatform: this.activeTextPlatform,
      activeCaptionPlatform: this.activeCaptionPlatform,
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
        localStorage.setItem(ONBOARDING_KEY, this.onboardingDismissed ? 'true' : 'false')
      }
    } catch {
      /* ignore quota */
    }
    void idbSet(STORAGE_KEY, payload)
    void idbSet(ONBOARDING_KEY, this.onboardingDismissed)
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = (): ApiKeysSnapshot => this.snapshot

  async hydrate(): Promise<void> {
    if (this.hydrated) return
    this.readLocalSync()
    const hasLocalKeys = PLATFORM_ORDER.some((id) => Boolean(this.records[id].key.trim()))
    if (!hasLocalKeys) {
      const mirrored = await idbGet<PersistedPayload>(STORAGE_KEY)
      if (mirrored) {
        this.applyPersisted(mirrored)
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(mirrored))
          }
        } catch {
          /* ignore */
        }
      }
    }
    if (!this.onboardingDismissed) {
      const mirroredDismissed = await idbGet<boolean>(ONBOARDING_KEY)
      if (mirroredDismissed === true) {
        this.onboardingDismissed = true
      }
    }
    this.hydrated = true
    this.syncActiveDefaults()
    this.emit()
  }

  hasAnyConfiguredKey(): boolean {
    return PLATFORM_ORDER.some((id) => Boolean(this.records[id].key.trim()))
  }

  hasAnyValidKey(): boolean {
    return PLATFORM_ORDER.some(
      (id) => Boolean(this.records[id].key.trim()) && this.records[id].status !== 'error',
    )
  }

  shouldShowOnboarding(): boolean {
    return this.hydrated && !this.onboardingDismissed && !this.hasAnyConfiguredKey()
  }

  dismissOnboarding(): void {
    this.onboardingDismissed = true
    this.persist()
    this.emit()
  }

  async saveKey(platform: PlatformId, rawKey: string): Promise<{ ok: boolean; error?: string }> {
    const trimmed = rawKey.trim()
    if (!trimmed) {
      this.removeKey(platform)
      return { ok: true }
    }

    const prev = this.records[platform]
    this.records[platform] = {
      ...prev,
      key: trimmed,
      status: 'validating',
      error: undefined,
      updatedAt: Date.now(),
    }
    this.onboardingDismissed = true
    this.syncActiveDefaults()
    this.persist()
    this.emit()

    return this.discoverModels(platform)
  }

  async saveKeysBatch(
    entries: Partial<Record<PlatformId, string>>,
  ): Promise<Record<PlatformId, { ok: boolean; error?: string }>> {
    const toValidate: PlatformId[] = []
    for (const id of PLATFORM_ORDER) {
      if (!(id in entries)) continue
      const trimmed = (entries[id] ?? '').trim()
      if (!trimmed) continue
      this.records[id] = {
        ...this.records[id],
        key: trimmed,
        status: 'validating',
        error: undefined,
        updatedAt: Date.now(),
      }
      toValidate.push(id)
    }

    if (toValidate.length > 0) {
      this.onboardingDismissed = true
      this.syncActiveDefaults()
      this.persist()
      this.emit()
    }

    const results = {} as Record<PlatformId, { ok: boolean; error?: string }>
    await Promise.all(
      toValidate.map(async (id) => {
        results[id] = await this.discoverModels(id)
      }),
    )
    return results
  }

  async discoverModels(platform: PlatformId): Promise<{ ok: boolean; error?: string }> {
    const rec = this.records[platform]
    if (!rec.key.trim()) {
      this.records[platform] = emptyRecord(platform)
      this.syncActiveDefaults()
      this.persist()
      this.emit()
      return { ok: false, error: 'Not set' }
    }

    this.records[platform] = { ...rec, status: 'validating', error: undefined }
    this.emit()

    try {
      const models = await fetchPlatformModels(platform, rec.key)
      const capModels = models.filter((m) => m.capability === 'captions' || m.capability === 'both')
      const txtModels = models.filter((m) => m.capability === 'text' || m.capability === 'both')

      const nextCaptionModel =
        capModels.find((m) => m.id === rec.selectedCaptionModel)?.id ??
        capModels.find((m) => m.id === PLATFORM_META[platform].defaultCaptionModel)?.id ??
        capModels[0]?.id ??
        PLATFORM_META[platform].defaultCaptionModel

      const nextTextModel =
        txtModels.find((m) => m.id === rec.selectedTextModel)?.id ??
        txtModels.find((m) => m.id === PLATFORM_META[platform].defaultTextModel)?.id ??
        txtModels[0]?.id ??
        PLATFORM_META[platform].defaultTextModel

      this.records[platform] = {
        ...this.records[platform],
        models,
        selectedCaptionModel: nextCaptionModel,
        selectedTextModel: nextTextModel,
        status: 'active',
        error: undefined,
        updatedAt: Date.now(),
      }
      this.syncActiveDefaults()
      this.persist()
      this.emit()
      return { ok: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Validation failed'
      this.records[platform] = {
        ...this.records[platform],
        status: 'error',
        error: msg,
        updatedAt: Date.now(),
      }
      this.syncActiveDefaults()
      this.persist()
      this.emit()
      return { ok: false, error: msg }
    }
  }

  removeKey(platform: PlatformId): void {
    this.records[platform] = emptyRecord(platform)
    this.syncActiveDefaults()
    this.persist()
    this.emit()
  }

  setSelectedModel(platform: PlatformId, capability: 'captions' | 'text', modelId: string): void {
    const rec = this.records[platform]
    if (!rec) return
    this.records[platform] = {
      ...rec,
      selectedCaptionModel: capability === 'captions' ? modelId : rec.selectedCaptionModel,
      selectedTextModel: capability === 'text' ? modelId : rec.selectedTextModel,
    }
    this.persist()
    this.emit()
  }

  setActivePlatform(capability: 'captions' | 'text', platform: PlatformId): void {
    if (capability === 'captions') {
      this.activeCaptionPlatform = platform
    } else {
      this.activeTextPlatform = platform
    }
    this.persist()
    this.emit()
  }

  setFailoverNotice(notice: FailoverNotice | null): void {
    this.lastFailover = notice
    this.emit()
  }

  getCandidatePlatforms(capability: 'captions' | 'text'): PlatformId[] {
    const order = capability === 'captions' ? CAPTION_PRIORITY : PLATFORM_ORDER
    const preferred =
      capability === 'captions' ? this.activeCaptionPlatform : this.activeTextPlatform
    const configured = order.filter((id) => Boolean(this.records[id].key.trim()))
    if (!preferred || !configured.includes(preferred)) {
      return configured
    }
    return [preferred, ...configured.filter((id) => id !== preferred)]
  }

  getModelsForCapability(platform: PlatformId, capability: 'captions' | 'text'): DiscoveredModel[] {
    const rec = this.records[platform]
    const meta = PLATFORM_META[platform]
    const filtered = rec.models.filter((m) =>
      capability === 'captions'
        ? m.capability === 'captions' || m.capability === 'both'
        : m.capability === 'text' || m.capability === 'both',
    )
    if (filtered.length > 0) return filtered
    const fallbackId = capability === 'captions' ? meta.defaultCaptionModel : meta.defaultTextModel
    return fallbackId ? [{ id: fallbackId, label: fallbackId, capability }] : []
  }

  markPlatformError(platform: PlatformId, error: string): void {
    const rec = this.records[platform]
    if (!rec || !rec.key.trim()) return
    this.records[platform] = {
      ...rec,
      status: error.includes('401') || error.includes('403') || error.toLowerCase().includes('invalid')
        ? 'error'
        : rec.status,
      error,
    }
    this.persist()
    this.emit()
  }
}

export const apiKeyStore = new ApiKeyStore()
