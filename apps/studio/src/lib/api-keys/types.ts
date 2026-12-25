export type PlatformId = 'groq' | 'openai' | 'gemini' | 'openrouter'

export type ModelCapability = 'captions' | 'text' | 'both'

export interface DiscoveredModel {
  id: string
  label: string
  capability: ModelCapability
}

export interface PlatformMeta {
  id: PlatformId
  name: string
  shortName: string
  keyUrl: string
  modelsUrl: string
  placeholder: string
  recommendedForCaptions?: boolean
  rateLimitNote?: string
  supportsCaptions: boolean
  defaultCaptionModel: string
  defaultTextModel: string
}

export interface PlatformKeyRecord {
  key: string
  models: DiscoveredModel[]
  selectedCaptionModel: string
  selectedTextModel: string
  status: 'idle' | 'validating' | 'active' | 'error'
  error?: string
  updatedAt: number
}

export interface ApiKeysSnapshot {
  byokEnabled: boolean
  records: Record<PlatformId, PlatformKeyRecord>
  activeTextPlatform: PlatformId | null
  activeCaptionPlatform: PlatformId | null
  hydrated: boolean
  lastFailover: FailoverNotice | null
}

export interface FailoverNotice {
  id: string
  timestamp: number
  kind: 'failover' | 'all-failed'
  capability: 'captions' | 'text'
  message: string
  failedPlatform?: PlatformId
  failedError?: string
  switchedTo?: PlatformId | 'local'
  localFallback?: boolean
  attempts?: { platform: PlatformId; error: string }[]
}

export const PLATFORM_ORDER: readonly PlatformId[] = ['groq', 'openai', 'gemini', 'openrouter']

export const CAPTION_PRIORITY: readonly PlatformId[] = ['groq', 'openai', 'gemini']

export const PLATFORM_META: Record<PlatformId, PlatformMeta> = {
  groq: {
    id: 'groq',
    name: 'Groq',
    shortName: 'Groq',
    keyUrl: 'https://console.groq.com/keys',
    modelsUrl: 'https://api.groq.com/openai/v1/models',
    placeholder: 'gsk_...',
    recommendedForCaptions: true,
    rateLimitNote: 'Free tier offers fast Whisper captions, subject to per-minute and daily audio limits.',
    supportsCaptions: true,
    defaultCaptionModel: 'whisper-large-v3-turbo',
    defaultTextModel: 'llama-3.3-70b-versatile',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    shortName: 'OpenAI',
    keyUrl: 'https://platform.openai.com/api-keys',
    modelsUrl: 'https://api.openai.com/v1/models',
    placeholder: 'sk-...',
    supportsCaptions: true,
    defaultCaptionModel: 'gpt-4o-transcribe',
    defaultTextModel: 'gpt-4.1-mini',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    shortName: 'Gemini',
    keyUrl: 'https://aistudio.google.com/apikey',
    modelsUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
    placeholder: 'AIza...',
    supportsCaptions: true,
    defaultCaptionModel: 'gemini-2.5-flash',
    defaultTextModel: 'gemini-2.5-flash',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    shortName: 'OpenRouter',
    keyUrl: 'https://openrouter.ai/keys',
    modelsUrl: 'https://openrouter.ai/api/v1/models',
    placeholder: 'sk-or-...',
    supportsCaptions: false,
    defaultCaptionModel: '',
    defaultTextModel: 'openai/gpt-4.1-mini',
  },
}
