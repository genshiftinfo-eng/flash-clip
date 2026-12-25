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

export const STORAGE_KEY = 'qlipix.byok.v1'

interface PersistedPayload {
  version: 1
  byokEnabled: boolean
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

const DEPRECATED_OPENAI_STT = new Set(['whisper-1', 'gpt-4o-mini-transcribe'])

export function formatFriendlyModelLabel(platform: PlatformId | 'local', modelId: string): string {
  const id = modelId.trim()
  const lower = id.toLowerCase()
  if (platform === 'local') {
    if (lower.includes('tiny')) return 'On-Device Fast (Private, Free)'
    if (lower.includes('base')) return 'On-Device Balanced (Private, Free)'
    if (lower.includes('small')) return 'On-Device Accurate (Private, Free)'
    return 'On-Device (Private, Free)'
  }
  if (platform === 'groq') {
    if (lower === 'whisper-large-v3-turbo') return 'Groq Whisper Turbo (Fast)'
    if (lower === 'whisper-large-v3') return 'Groq Whisper Large (Accurate)'
    if (lower.includes('llama-3.3-70b')) return 'Llama 3.3 70B'
    if (lower.includes('llama-3.1-8b')) return 'Llama 3.1 8B (Fast)'
  }
  if (platform === 'openai') {
    if (lower === 'gpt-4o-transcribe') return 'OpenAI Transcribe (4o)'
    if (lower === 'gpt-4.1-mini') return 'GPT-4.1 Mini (Fast)'
    if (lower === 'gpt-4.1') return 'GPT-4.1 (Accurate)'
    if (lower === 'gpt-4o-mini') return 'GPT-4o Mini'
    if (lower === 'gpt-4o') return 'GPT-4o'
  }
  if (platform === 'gemini') {
    if (lower === 'gemini-2.5-flash') return 'Gemini 2.5 Flash'
    if (lower === 'gemini-2.5-pro') return 'Gemini 2.5 Pro'
    if (lower === 'gemini-2.0-flash') return 'Gemini 2.0 Flash'
  }
  if (platform === 'openrouter') {
    const tail = id.includes('/') ? id.slice(id.indexOf('/') + 1) : id
    return tail
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
  }
  return id
    .replace(/^models\//, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function mapValidationErrorMessage(
  err: unknown,
  status?: number,
  bodyText = '',
): string {
  const errMsg = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  const combined = `${errMsg} ${bodyText}`.toLowerCase()
  if (status === 401 || status === 403 || combined.includes('invalid') || combined.includes('unauth')) {
    return 'Invalid key'
  }
  if (
    status === 402 ||
    combined.includes('insufficient_quota') ||
    combined.includes('quota') ||
    combined.includes('billing')
  ) {
    return 'Quota exceeded'
  }
  if (status === 429 || combined.includes('rate limit') || combined.includes('too many requests')) {
    return 'Rate limit reached'
  }
  if (
    err instanceof TypeError ||
    combined.includes('failed to fetch') ||
    combined.includes('networkerror') ||
    combined.includes('cors') ||
    combined.includes('timeout') ||
    combined.includes('timed out')
  ) {
    return 'Network/CORS blocked'
  }
  if (status && status >= 500) {
    return `${status} unavailable`
  }
  return 'Validation failed'
}

export function sanitizeEditForExport<T>(payload: T): T {
  const secretKeyPattern = /(api[_-]?key|secret|token|authorization|byok|providerKey)/i
  const secretValuePattern =
    /\b(gsk_[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{8,}|sk-or-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{10,})\b/

  const walk = (value: unknown): unknown => {
    if (typeof value === 'string') {
      return secretValuePattern.test(value) ? '' : value
    }
    if (Array.isArray(value)) {
      return value.map(walk)
    }
    if (value && typeof value === 'object') {
      const out: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (secretKeyPattern.test(k)) continue
        out[k] = walk(v)
      }
      return out
    }
    return value
  }
  return walk(payload) as T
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
    openai: emptyRecord('openai'),
    gemini: emptyRecord('gemini'),
    openrouter: emptyRecord('openrouter'),
  }
}

export function classifyModel(platform: PlatformId, rawId: string): DiscoveredModel | null {
  const id = rawId.trim()
  if (!id) return null
  const lower = id.toLowerCase()

  if (platform === 'groq') {
    if (lower.includes('whisper')) {
      return { id, label: formatFriendlyModelLabel('groq', id), capability: 'captions' }
    }
    if (lower.includes('tts') || lower.includes('guard') || lower.includes('safeguard')) {
      return null
    }
    return { id, label: formatFriendlyModelLabel('groq', id), capability: 'text' }
  }

  if (platform === 'openai') {
    if (DEPRECATED_OPENAI_STT.has(lower)) return null
    if (lower.includes('transcribe')) {
      return { id, label: formatFriendlyModelLabel('openai', id), capability: 'captions' }
    }
    if (
      lower.includes('whisper') ||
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
      return { id, label: formatFriendlyModelLabel('openai', id), capability: 'text' }
    }
    return null
  }

  if (platform === 'gemini') {
    const clean = id.replace(/^models\//, '')
    const cLower = clean.toLowerCase()
    if (!cLower.startsWith('gemini')) return null
    if (cLower.includes('embedding') || cLower.includes('aqa') || cLower.includes('imagen')) return null
    return { id: clean, label: formatFriendlyModelLabel('gemini', clean), capability: 'both' }
  }

  if (lower.includes('embed') || lower.includes('moderation')) return null
  return { id, label: formatFriendlyModelLabel('openrouter', id), capability: 'text' }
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
    .slice(0, 60)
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

  const headers: Record<string, string> = {}
  if (platform !== 'gemini') {
    headers.Authorization = `Bearer ${trimmed}`
  }
  if (platform === 'openrouter') {
    headers['HTTP-Referer'] =
      typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://qlipix.com'
    headers['X-Title'] = 'Qlipix'
  }

  let res: Response
  try {
    res = await fetch(url, {
      method: 'GET',
      headers,
      signal: signal ?? AbortSignal.timeout(15000),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
  } catch (err) {
    throw new Error(mapValidationErrorMessage(err), { cause: err })
  }

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '')
    throw new Error(mapValidationErrorMessage(null, res.status, bodyText))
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
    const fallback: DiscoveredModel[] = []
    if (meta.defaultCaptionModel) {
      fallback.push({
        id: meta.defaultCaptionModel,
        label: formatFriendlyModelLabel(platform, meta.defaultCaptionModel),
        capability: platform === 'gemini' ? 'both' : 'captions',
      })
    }
    if (meta.defaultTextModel && meta.defaultTextModel !== meta.defaultCaptionModel) {
      fallback.push({
        id: meta.defaultTextModel,
        label: formatFriendlyModelLabel(platform, meta.defaultTextModel),
        capability: 'text',
      })
    }
    return fallback
  }
  return sorted
}

type Listener = () => void
type KeyResetListener = (platform: PlatformId) => void

class ApiKeyStore {
  private byokEnabled = false
  private records: Record<PlatformId, PlatformKeyRecord> = createInitialRecords()
  private activeTextPlatform: PlatformId | null = null
  private activeCaptionPlatform: PlatformId | null = null
  private hydrated = false
  private lastFailover: FailoverNotice | null = null
  private listeners = new Set<Listener>()
  private keyResetListeners = new Set<KeyResetListener>()
  private snapshot: ApiKeysSnapshot

  constructor() {
    this.snapshot = this.buildSnapshot()
    this.readLocalSync()
  }

  private buildSnapshot(): ApiKeysSnapshot {
    return {
      byokEnabled: this.byokEnabled,
      records: {
        groq: { ...this.records.groq },
        openai: { ...this.records.openai },
        gemini: { ...this.records.gemini },
        openrouter: { ...this.records.openrouter },
      },
      activeTextPlatform: this.activeTextPlatform,
      activeCaptionPlatform: this.activeCaptionPlatform,
      hydrated: this.hydrated,
      lastFailover: this.lastFailover,
    }
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot()
    for (const l of this.listeners) l()
  }

  private notifyKeyChanged(platform: PlatformId): void {
    for (const l of this.keyResetListeners) l(platform)
  }

  onKeyChanged(listener: KeyResetListener): () => void {
    this.keyResetListeners.add(listener)
    return () => {
      this.keyResetListeners.delete(listener)
    }
  }

  private readLocalSync(): void {
    if (typeof localStorage === 'undefined') return
    try {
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
    let anySavedKey = false
    for (const id of PLATFORM_ORDER) {
      const saved = payload.records[id]
      if (!saved || typeof saved.key !== 'string') continue
      const meta = PLATFORM_META[id]
      if (saved.key.trim()) anySavedKey = true
      let selectedCaptionModel = saved.selectedCaptionModel || meta.defaultCaptionModel
      if (id === 'openai' && DEPRECATED_OPENAI_STT.has(selectedCaptionModel.toLowerCase())) {
        selectedCaptionModel = meta.defaultCaptionModel
      }
      this.records[id] = {
        key: saved.key,
        models: Array.isArray(saved.models) ? saved.models : [],
        selectedCaptionModel,
        selectedTextModel: saved.selectedTextModel || meta.defaultTextModel,
        status: saved.key.trim() ? (saved.status === 'error' ? 'error' : 'active') : 'idle',
        error: saved.error,
        updatedAt: saved.updatedAt || Date.now(),
      }
    }
    this.byokEnabled =
      typeof payload.byokEnabled === 'boolean' ? payload.byokEnabled : anySavedKey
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
      byokEnabled: this.byokEnabled,
      records: {
        groq: { ...this.records.groq },
        openai: { ...this.records.openai },
        gemini: { ...this.records.gemini },
        openrouter: { ...this.records.openrouter },
      },
      activeTextPlatform: this.activeTextPlatform,
      activeCaptionPlatform: this.activeCaptionPlatform,
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
      }
    } catch {
      /* ignore quota */
    }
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
    this.hydrated = true
    this.syncActiveDefaults()
    this.emit()
  }

  setByokEnabled(enabled: boolean): void {
    this.byokEnabled = enabled
    this.persist()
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

  isByokActiveFor(capability: 'captions' | 'text'): boolean {
    if (!this.byokEnabled) return false
    return this.getCandidatePlatforms(capability).length > 0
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
    this.notifyKeyChanged(platform)
    this.syncActiveDefaults()
    this.persist()
    this.emit()

    const res = await this.discoverModels(platform)
    if (res.ok && !this.byokEnabled) {
      this.byokEnabled = true
      this.persist()
      this.emit()
    }
    return res
  }

  async discoverModels(platform: PlatformId): Promise<{ ok: boolean; error?: string }> {
    const rec = this.records[platform]
    if (!rec.key.trim()) {
      this.records[platform] = emptyRecord(platform)
      this.syncActiveDefaults()
      this.persist()
      this.emit()
      return { ok: false, error: 'Enter an API key first' }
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
    this.notifyKeyChanged(platform)
    this.syncActiveDefaults()
    this.persist()
    this.emit()
  }

  clearAllKeys(): void {
    this.records = createInitialRecords()
    this.activeCaptionPlatform = null
    this.activeTextPlatform = null
    this.byokEnabled = false
    this.lastFailover = null
    for (const id of PLATFORM_ORDER) this.notifyKeyChanged(id)
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(STORAGE_KEY)
      }
    } catch {
      /* ignore */
    }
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
    if (!this.byokEnabled) return []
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
    return fallbackId
      ? [{ id: fallbackId, label: formatFriendlyModelLabel(platform, fallbackId), capability }]
      : []
  }

  markPlatformError(platform: PlatformId, error: string): void {
    const rec = this.records[platform]
    if (!rec || !rec.key.trim()) return
    this.records[platform] = {
      ...rec,
      status:
        error.includes('401') ||
        error.includes('403') ||
        error.toLowerCase().includes('invalid')
          ? 'error'
          : rec.status,
      error,
    }
    this.persist()
    this.emit()
  }
}

export const apiKeyStore = new ApiKeyStore()
