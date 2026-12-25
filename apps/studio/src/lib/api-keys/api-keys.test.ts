import test from 'node:test'
import assert from 'node:assert/strict'
import { CircuitState } from 'cockatiel'
import {
  STORAGE_KEY,
  apiKeyStore,
  classifyModel,
  fetchPlatformModels,
  formatFriendlyModelLabel,
  mapValidationErrorMessage,
  sanitizeEditForExport,
} from './store'
import {
  AllProvidersFailedError,
  NoApiKeysError,
  ProviderRequestError,
  configurePolicyTimingsForTest,
  executeWithFailover,
  formatConciseError,
  getPlatformCircuitState,
  isFailoverEligible,
  resetAllPlatformBreakers,
  transcribeWithFailover,
} from './router'
import { PLATFORM_META } from './types'
import { evaluateLocalExportRisk, resolveAacLcAudioConfig } from '../../../../../packages/media-core/capabilities'
import type { Asset } from '../../../../../packages/shared/model'

function installMockLocalStorage() {
  const map = new Map<string, string>()
  const storage = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v))
    },
    removeItem: (k: string) => {
      map.delete(k)
    },
    clear: () => map.clear(),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    get length() {
      return map.size
    },
  }
  ;(globalThis as unknown as { localStorage: typeof storage }).localStorage = storage
  return storage
}

const dummyAsset: Asset = {
  id: 'asset-test-1',
  name: 'sample.mp4',
  bytes: 1024,
  info: {
    duration: 12,
    width: 1920,
    height: 1080,
    audio: true,
    fps: 30,
    codec: 'AVC',
    thumbs: [],
    peaks: [],
    focus: [],
  },
}

test('classifyModel filters capabilities accurately, hides raw model IDs, and excludes deprecated OpenAI whisper-1', () => {
  assert.deepEqual(classifyModel('groq', 'whisper-large-v3-turbo'), {
    id: 'whisper-large-v3-turbo',
    label: 'Groq Whisper Turbo (Fast)',
    capability: 'captions',
  })
  assert.equal(classifyModel('groq', 'llama-guard-3-8b'), null)
  assert.deepEqual(classifyModel('groq', 'llama-3.3-70b-versatile'), {
    id: 'llama-3.3-70b-versatile',
    label: 'Llama 3.3 70B',
    capability: 'text',
  })
  assert.deepEqual(classifyModel('gemini', 'models/gemini-2.5-flash'), {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    capability: 'both',
  })
  assert.equal(classifyModel('openai', 'text-embedding-3-small'), null)
  assert.equal(classifyModel('openai', 'whisper-1'), null)
  assert.equal(classifyModel('openai', 'gpt-4o-mini-transcribe'), null)
  assert.deepEqual(classifyModel('openai', 'gpt-4o-transcribe'), {
    id: 'gpt-4o-transcribe',
    label: 'OpenAI Transcribe (4o)',
    capability: 'captions',
  })
  assert.equal(PLATFORM_META.openai.defaultCaptionModel, 'gpt-4o-transcribe')
  assert.equal(PLATFORM_META.openai.defaultTextModel, 'gpt-4.1-mini')
  assert.equal(formatFriendlyModelLabel('local', 'Xenova/whisper-tiny'), 'On-Device Fast (Private, Free)')
})

test('plain-English validation errors map 401/403, 429, 402/quota, and TypeError/CORS cleanly', () => {
  assert.equal(mapValidationErrorMessage(null, 401), 'Invalid key')
  assert.equal(mapValidationErrorMessage(null, 403), 'Invalid key')
  assert.equal(mapValidationErrorMessage(null, 429), 'Rate limit reached')
  assert.equal(mapValidationErrorMessage(null, 402), 'Quota exceeded')
  assert.equal(mapValidationErrorMessage(null, 429, '{"error":{"code":"insufficient_quota"}}'), 'Quota exceeded')
  assert.equal(mapValidationErrorMessage(new TypeError('Failed to fetch')), 'Network/CORS blocked')
})

test('error classifier trips on 401/402/403/429/5xx/TypeError/timeout and ignores AbortError and 400', () => {
  for (const status of [401, 402, 403, 429, 500, 502, 503, 504]) {
    assert.equal(isFailoverEligible(new ProviderRequestError(`HTTP ${status}`, status)), true)
  }
  assert.equal(isFailoverEligible(new TypeError('Failed to fetch')), true)
  assert.equal(isFailoverEligible(new Error('Request timed out')), true)

  assert.equal(isFailoverEligible(new ProviderRequestError('Invalid payload 400', 400)), false)
  assert.equal(isFailoverEligible(new DOMException('User cancelled', 'AbortError')), false)

  assert.equal(formatConciseError('HTTP 429', 429), 'Rate limit reached')
  assert.equal(formatConciseError('HTTP 401', 401), 'Invalid key')
  assert.equal(formatConciseError('HTTP 503', 503), '503 unavailable')
  assert.equal(formatConciseError(new TypeError('Failed to fetch')), 'Network/CORS blocked')
})

test('fetchPlatformModels calls native Gemini REST v1beta/models and sends OpenRouter Referer + X-Title headers', async () => {
  const origFetch = globalThis.fetch
  const calls: { url: string; headers: Record<string, string> }[] = []

  try {
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, headers: (init?.headers as Record<string, string>) ?? {} })
      if (url.includes('generativelanguage.googleapis.com')) {
        return new Response(
          JSON.stringify({
            models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }],
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ data: [{ id: 'openai/gpt-4.1-mini' }] }), { status: 200 })
    }) as typeof fetch

    const geminiModels = await fetchPlatformModels('gemini', 'AIza_test_key')
    assert.equal(geminiModels[0]?.id, 'gemini-2.5-flash')
    assert.ok(calls[0].url.startsWith('https://generativelanguage.googleapis.com/v1beta/models?key='))
    assert.ok(!calls[0].url.includes('/v1beta/openai'))

    const orModels = await fetchPlatformModels('openrouter', 'sk-or-test')
    assert.equal(orModels[0]?.id, 'openai/gpt-4.1-mini')
    assert.equal(calls[1].headers['X-Title'], 'Qlipix')
    assert.ok(calls[1].headers['HTTP-Referer'])
  } finally {
    globalThis.fetch = origFetch
  }
})

test('store toggles BYOK, saves under qlipix.byok.v1, handles 401, and clearAllKeys resets completely', async () => {
  const storage = installMockLocalStorage()
  const origFetch = globalThis.fetch
  apiKeyStore.clearAllKeys()
  resetAllPlatformBreakers()

  try {
    assert.equal(apiKeyStore.getSnapshot().byokEnabled, false)
    assert.deepEqual(apiKeyStore.getCandidatePlatforms('captions'), [])

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input)
      if (url.includes('api.groq.com')) {
        return new Response(
          JSON.stringify({
            data: [{ id: 'whisper-large-v3-turbo' }, { id: 'llama-3.3-70b-versatile' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 401 })
      }
      return new Response('{}', { status: 404 })
    }) as typeof fetch

    const groqRes = await apiKeyStore.saveKey('groq', 'gsk_test_valid_123')
    assert.equal(groqRes.ok, true)
    assert.equal(apiKeyStore.getSnapshot().byokEnabled, true)
    assert.equal(apiKeyStore.getSnapshot().records.groq.status, 'active')
    assert.equal(apiKeyStore.getSnapshot().records.groq.selectedCaptionModel, 'whisper-large-v3-turbo')

    const persistedRaw = storage.getItem(STORAGE_KEY)
    assert.ok(persistedRaw)
    assert.equal(JSON.parse(persistedRaw).records.groq.key, 'gsk_test_valid_123')
    assert.equal(JSON.parse(persistedRaw).byokEnabled, true)

    // Disabling BYOK master toggle hides candidates without deleting stored keys
    apiKeyStore.setByokEnabled(false)
    assert.deepEqual(apiKeyStore.getCandidatePlatforms('captions'), [])
    apiKeyStore.setByokEnabled(true)
    assert.deepEqual(apiKeyStore.getCandidatePlatforms('captions'), ['groq'])

    const geminiRes = await apiKeyStore.saveKey('gemini', 'AIza_bad_key')
    assert.equal(geminiRes.ok, false)
    assert.equal(geminiRes.error, 'Invalid key')
    assert.equal(apiKeyStore.getSnapshot().records.gemini.status, 'error')

    // One-click Clear all keys removes storage key and resets everything
    apiKeyStore.clearAllKeys()
    assert.equal(storage.getItem(STORAGE_KEY), null)
    assert.equal(apiKeyStore.getSnapshot().byokEnabled, false)
    assert.equal(apiKeyStore.getSnapshot().records.groq.key, '')
    assert.equal(apiKeyStore.getSnapshot().records.gemini.key, '')
  } finally {
    globalThis.fetch = origFetch
    apiKeyStore.clearAllKeys()
  }
})

test('cockatiel fails over from Groq 429 to Gemini, opens circuit, and resets on key replacement', async () => {
  installMockLocalStorage()
  apiKeyStore.clearAllKeys()
  resetAllPlatformBreakers()
  configurePolicyTimingsForTest({ halfOpenAfterMs: 60_000 })

  const origFetch = globalThis.fetch
  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          data: [{ id: 'whisper-large-v3-turbo' }],
          models: [{ name: 'models/gemini-2.5-flash' }],
        }),
        { status: 200 },
      )) as typeof fetch

    await apiKeyStore.saveKey('groq', 'gsk_first_key')
    await apiKeyStore.saveKey('gemini', 'AIza_second_key')
    apiKeyStore.setActivePlatform('captions', 'groq')

    let groqCalls = 0
    let geminiCalls = 0

    const first = await executeWithFailover<string>({
      capability: 'captions',
      candidates: ['groq', 'gemini'],
      run: async (platform) => {
        if (platform === 'groq') {
          groqCalls++
          throw new ProviderRequestError('Rate limit exceeded (429)', 429)
        }
        geminiCalls++
        return 'gemini-captions-ok'
      },
    })

    assert.equal(first.result, 'gemini-captions-ok')
    assert.equal(first.platform, 'gemini')
    assert.equal(groqCalls, 1)
    assert.equal(geminiCalls, 1)
    assert.ok(first.failover)
    assert.equal(first.failover.message, 'Groq failed (Rate limit reached). Switched automatically to Gemini.')
    assert.equal(getPlatformCircuitState('groq'), CircuitState.Open)

    // Second call skips open Groq breaker immediately
    const second = await executeWithFailover<string>({
      capability: 'captions',
      candidates: ['groq', 'gemini'],
      run: async (platform) => {
        if (platform === 'groq') {
          groqCalls++
          return 'should-not-run'
        }
        geminiCalls++
        return 'gemini-fast-skip'
      },
    })

    assert.equal(second.result, 'gemini-fast-skip')
    assert.equal(groqCalls, 1)
    assert.equal(geminiCalls, 2)

    // Updating Groq key resets circuit breaker immediately
    await apiKeyStore.saveKey('groq', 'gsk_fresh_replacement_key')
    assert.equal(getPlatformCircuitState('groq'), CircuitState.Closed)
  } finally {
    globalThis.fetch = origFetch
    apiKeyStore.clearAllKeys()
    resetAllPlatformBreakers()
    configurePolicyTimingsForTest()
  }
})

test('transcribeWithFailover runs On-Device when BYOK is off and auto-falls back to On-Device when all BYOK providers fail with 429/5xx', async () => {
  installMockLocalStorage()
  apiKeyStore.clearAllKeys()
  resetAllPlatformBreakers()

  const origFetch = globalThis.fetch
  const ac = new AbortController()
  const noopProgress = () => {}

  try {
    // 1. BYOK off -> On-Device directly, zero errors, zero failover notice
    const localDirect = await transcribeWithFailover(
      new Blob([]),
      dummyAsset,
      'auto',
      ac.signal,
      noopProgress,
      {
        runLocalFallback: async () => [{ text: 'Local', start: 0, end: 0.5 }],
      },
    )
    assert.equal(localDirect.platform, 'local')
    assert.equal(localDirect.failover, null)
    assert.equal(localDirect.words[0]?.text, 'Local')

    // 2. BYOK on with Groq + OpenAI both failing -> falls back seamlessly to On-Device with concise toast
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: [{ id: 'whisper-large-v3-turbo' }] }), { status: 200 })) as typeof fetch
    await apiKeyStore.saveKey('groq', 'gsk_limit_hit')
    await apiKeyStore.saveKey('openai', 'sk_down_503')

    const fallbackRes = await transcribeWithFailover(
      new Blob([]),
      dummyAsset,
      'en',
      ac.signal,
      noopProgress,
      {
        runProvider: async (plat) => {
          if (plat === 'groq') throw new ProviderRequestError('HTTP 429', 429)
          throw new ProviderRequestError('HTTP 503', 503)
        },
        runLocalFallback: async () => [{ text: 'Recovered', start: 0, end: 0.6 }],
      },
    )
    assert.equal(fallbackRes.platform, 'local')
    assert.equal(fallbackRes.words[0]?.text, 'Recovered')
    assert.equal(fallbackRes.failover?.localFallback, true)
    assert.equal(
      fallbackRes.failover?.message,
      'Groq failed (Rate limit reached). Switched automatically to On-Device.',
    )
    // Ensure raw keys never appear in failover notice
    assert.ok(!fallbackRes.failover?.message.includes('gsk_limit_hit'))
    assert.ok(!fallbackRes.failover?.message.includes('sk_down_503'))
  } finally {
    globalThis.fetch = origFetch
    apiKeyStore.clearAllKeys()
    resetAllPlatformBreakers()
  }
})

test('HTTP 400 validation error and user AbortError do NOT fail over and do NOT trip circuit breaker', async () => {
  installMockLocalStorage()
  resetAllPlatformBreakers()

  let fallbackCalled = false
  await assert.rejects(
    executeWithFailover<string>({
      capability: 'text',
      candidates: ['groq', 'gemini'],
      run: async (platform) => {
        if (platform === 'groq') {
          throw new ProviderRequestError('HTTP 400 invalid schema', 400)
        }
        fallbackCalled = true
        return 'should-not-run'
      },
    }),
    /400/,
  )
  assert.equal(fallbackCalled, false)
  assert.equal(getPlatformCircuitState('groq'), CircuitState.Closed)

  const ac = new AbortController()
  await assert.rejects(
    executeWithFailover<string>({
      capability: 'text',
      candidates: ['groq', 'gemini'],
      signal: ac.signal,
      run: async (platform) => {
        if (platform === 'groq') {
          ac.abort()
          throw new DOMException('Aborted', 'AbortError')
        }
        fallbackCalled = true
        return 'should-not-run'
      },
    }),
    (err: unknown) => err instanceof DOMException && err.name === 'AbortError',
  )
  assert.equal(fallbackCalled, false)
  assert.equal(getPlatformCircuitState('groq'), CircuitState.Closed)
})

test('all-failed emits concise summary notice and zero keys throws NoApiKeysError', async () => {
  installMockLocalStorage()
  resetAllPlatformBreakers()

  await assert.rejects(
    executeWithFailover<string>({
      capability: 'captions',
      candidates: [],
      run: async () => 'x',
    }),
    (err: unknown) => err instanceof NoApiKeysError,
  )

  let capturedMessage = ''
  await assert.rejects(
    executeWithFailover<string>({
      capability: 'text',
      candidates: ['groq', 'openai'],
      onNotice: (n) => {
        capturedMessage = n?.message ?? ''
      },
      run: async (platform) => {
        if (platform === 'groq') throw new ProviderRequestError('HTTP 401', 401)
        throw new ProviderRequestError('HTTP 503', 503)
      },
    }),
    (err: unknown) => err instanceof AllProvidersFailedError,
  )

  assert.equal(capturedMessage, 'All providers failed (Groq: Invalid key · OpenAI: 503 unavailable).')
  assert.equal(apiKeyStore.getSnapshot().lastFailover?.kind, 'all-failed')
  resetAllPlatformBreakers()
})

test('sanitizeEditForExport strips any accidental credential fields from project JSON backups', () => {
  const dirty = {
    range: { start: 0, end: 10 },
    apiKey: 'gsk_should_never_export',
    nested: {
      title: 'Safe',
      authorization: 'Bearer sk_secret',
      token: 'tok_123',
      words: [{ text: 'hello', start: 0, end: 1 }],
    },
  }
  const clean = sanitizeEditForExport(dirty)
  const serialized = JSON.stringify(clean)
  assert.ok(!serialized.includes('gsk_should_never_export'))
  assert.ok(!serialized.includes('sk_secret'))
  assert.ok(!serialized.includes('tok_123'))
  assert.equal(clean.nested.title, 'Safe')
  assert.equal(clean.nested.words[0].text, 'hello')
})

test('evaluateLocalExportRisk and resolveAacLcAudioConfig enforce Section 3 export hardening rules', async () => {
  // Desktop 16 GB RAM at 4K 10m -> no warning
  const desktop4k = evaluateLocalExportRisk({
    width: 3840,
    height: 2160,
    durationSec: 600,
    deviceMemoryGb: 16,
    isMobileDevice: false,
  })
  assert.equal(desktop4k.warning, null)

  // Low-RAM (4 GB) at 4K -> non-blocking warning
  const lowRam4k = evaluateLocalExportRisk({
    width: 3840,
    height: 2160,
    durationSec: 90,
    deviceMemoryGb: 4,
    isMobileDevice: false,
  })
  assert.ok(lowRam4k.warning && lowRam4k.warning.includes('above 1080p'))

  // Mobile at 1080p for 6 minutes -> non-blocking warning
  const mobileLong = evaluateLocalExportRisk({
    width: 1920,
    height: 1080,
    durationSec: 360,
    isMobileDevice: true,
  })
  assert.ok(mobileLong.warning && mobileLong.warning.includes('longer than 5 minutes'))

  // Audio-only or stream-copy -> no warning
  const audioOnly = evaluateLocalExportRisk({
    width: 3840,
    height: 2160,
    durationSec: 600,
    isMobileDevice: true,
    isAudioOnly: true,
  })
  assert.equal(audioOnly.warning, null)

  // AAC-LC universal config targets mp4a.40.2 at 48 kHz or 44.1 kHz
  const aac = await resolveAacLcAudioConfig(48000)
  assert.equal(aac.codec, 'aac')
  assert.equal(aac.fullCodecString, 'mp4a.40.2')
  assert.ok(aac.sampleRate === 48000 || aac.sampleRate === 44100)
})
