'use client'
import {
  BrokenCircuitError,
  CircuitState,
  ConsecutiveBreaker,
  TaskCancelledError,
  TimeoutStrategy,
  circuitBreaker,
  handleWhen,
  timeout,
  wrap,
  type CircuitBreakerPolicy,
  type IPolicy,
} from 'cockatiel'
import { task, type Progress } from '../../../../../packages/media-core/client'
import {
  analyze,
  timedWords,
  transcribe,
  type Provider,
} from '../../../../../packages/ai/providers'
import { newEdit, type Asset, type Clip, type Info, type Word } from '../../../../../packages/shared/model'
import { apiKeyStore } from './store'
import { PLATFORM_META, type FailoverNotice, type PlatformId } from './types'

export class NoApiKeysError extends Error {
  constructor(message = 'No BYOK provider configured. Enable BYOK in Settings -> AI & API Keys.') {
    super(message)
    this.name = 'NoApiKeysError'
  }
}

export class AllProvidersFailedError extends Error {
  attempts: { platform: PlatformId; error: string }[]
  constructor(message: string, attempts: { platform: PlatformId; error: string }[]) {
    super(message)
    this.name = 'AllProvidersFailedError'
    this.attempts = attempts
  }
}

export class ProviderRequestError extends Error {
  status?: number
  reason: string
  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ProviderRequestError'
    this.status = status
    this.reason = formatConciseError(message, status)
  }
}

export function extractHttpStatus(err: unknown): number | undefined {
  if (err instanceof ProviderRequestError && typeof err.status === 'number') {
    return err.status
  }
  const msg = err instanceof Error ? err.message : String(err ?? '')
  const match = msg.match(/\b(400|401|402|403|404|429|500|502|503|504)\b/)
  return match ? Number(match[1]) : undefined
}

export function formatConciseError(errOrMsg: unknown, status?: number): string {
  if (errOrMsg instanceof TypeError) return 'Network/CORS blocked'
  const rawMessage = errOrMsg instanceof Error ? errOrMsg.message : String(errOrMsg ?? '')
  const codeMatch = rawMessage.match(/\b(400|401|402|403|404|429|500|502|503|504)\b/)
  const code = status ?? (codeMatch ? Number(codeMatch[1]) : undefined)
  if (code === 401 || code === 403) return 'Invalid key'
  if (code === 402) return 'Quota exceeded'
  if (code === 429) return 'Rate limit reached'
  if (code === 500 || code === 502 || code === 503 || code === 504) return `${code} unavailable`
  if (/circuit is open|broken circuit/i.test(rawMessage)) return 'Temporarily skipped (cooldown)'
  if (/timeout|timed out|failed to fetch|networkerror|cors/i.test(rawMessage)) return 'Network/CORS blocked'
  return rawMessage.length > 60 ? rawMessage.slice(0, 60) : rawMessage
}

export function isFailoverEligible(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return false
  if (err instanceof DOMException && err.name === 'AbortError') return false
  if (err instanceof Error && err.name === 'AbortError') return false
  if (err instanceof BrokenCircuitError) return true
  if (err instanceof TaskCancelledError) return true
  const status = extractHttpStatus(err)
  if (status === 400) return false
  if (status && [401, 402, 403, 429, 500, 502, 503, 504].includes(status)) return true
  if (err instanceof TypeError) return true
  const msg = err instanceof Error ? err.message : String(err ?? '')
  if (/timeout|timed out|failed to fetch|network|cors|rate limit|quota/i.test(msg)) return true
  return true
}

const failoverErrorPolicy = handleWhen((err) => isFailoverEligible(err))

type PolicyTimings = {
  halfOpenAfterMs: number
  textTimeoutMs: number
  captionsTimeoutMs: number
}

const DEFAULT_TIMINGS: PolicyTimings = {
  halfOpenAfterMs: 60_000,
  textTimeoutMs: 25_000,
  captionsTimeoutMs: 60_000,
}

let activeTimings: PolicyTimings = { ...DEFAULT_TIMINGS }

export function configurePolicyTimingsForTest(overrides?: Partial<PolicyTimings>): void {
  activeTimings = overrides ? { ...DEFAULT_TIMINGS, ...overrides } : { ...DEFAULT_TIMINGS }
  policyRegistry.clear()
}

type PlatformPolicyBundle = {
  breaker: CircuitBreakerPolicy
  text: IPolicy
  captions: IPolicy
}

const policyRegistry = new Map<PlatformId, PlatformPolicyBundle>()

function createPlatformPolicyBundle(): PlatformPolicyBundle {
  const breaker = circuitBreaker(failoverErrorPolicy, {
    halfOpenAfter: activeTimings.halfOpenAfterMs,
    breaker: new ConsecutiveBreaker(1),
  })
  return {
    breaker,
    text: wrap(timeout(activeTimings.textTimeoutMs, TimeoutStrategy.Aggressive), breaker),
    captions: wrap(timeout(activeTimings.captionsTimeoutMs, TimeoutStrategy.Aggressive), breaker),
  }
}

function getPlatformPolicyBundle(platform: PlatformId): PlatformPolicyBundle {
  let bundle = policyRegistry.get(platform)
  if (!bundle) {
    bundle = createPlatformPolicyBundle()
    policyRegistry.set(platform, bundle)
  }
  return bundle
}

export function getPlatformCircuitState(platform: PlatformId): CircuitState {
  const bundle = policyRegistry.get(platform)
  return bundle ? bundle.breaker.state : CircuitState.Closed
}

export function resetPlatformBreaker(platform: PlatformId): void {
  policyRegistry.delete(platform)
}

export function resetAllPlatformBreakers(): void {
  policyRegistry.clear()
}

apiKeyStore.onKeyChanged((platform) => {
  resetPlatformBreaker(platform)
})

function toProviderObject(platform: PlatformId, capability: 'captions' | 'text'): Provider {
  const snap = apiKeyStore.getSnapshot()
  const rec = snap.records[platform]
  const meta = PLATFORM_META[platform]
  const providerName =
    platform === 'groq'
      ? 'Groq'
      : platform === 'openai'
        ? 'OpenAI'
        : platform === 'gemini'
          ? 'Gemini'
          : 'OpenRouter'
  const model =
    capability === 'captions'
      ? rec.selectedCaptionModel || meta.defaultCaptionModel
      : rec.selectedTextModel || meta.defaultTextModel

  return {
    name: providerName,
    model,
    endpoint: '',
    key: rec.key.trim(),
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(binary)
}

/**
 * Native Gemini REST audio transcription (browser-direct CORS-safe).
 * Never uses /v1beta/openai.
 */
async function transcribeWithGemini(
  file: Blob,
  asset: Asset,
  apiKey: string,
  model: string,
  language: string,
  signal: AbortSignal,
  progress: Progress,
): Promise<Word[]> {
  const duration = asset.info.duration
  const chunk = 180
  const allWords: Word[] = []

  const totalChunks = Math.max(1, Math.ceil(duration / chunk))
  for (let start = 0; start < duration; start += chunk) {
    const end = Math.min(start + chunk, duration)
    const idx = Math.round(start / chunk)
    const config = { asset, format: 'WAV', edit: { ...newEdit(duration), range: { start, end } } }
    progress('Preparing audio…', idx / totalChunks, { phase: 'prepare', sublabel: 'Gemini · Cloud' })
    const wav = await task<Blob>({ file, op: 'pcm', config }, signal, (status, fraction) =>
      progress(status, fraction, { phase: 'prepare', sublabel: 'Gemini · Cloud' }),
    )
    progress(
      totalChunks > 1 ? `Transcribing part ${idx + 1} of ${totalChunks}…` : 'Transcribing speech…',
      (idx + 0.35) / totalChunks,
      { phase: 'transcribe', sublabel: 'Gemini · Cloud' },
    )

    const base64Audio = await blobToBase64(wav)
    const langHint =
      language && language !== 'auto' ? `Spoken language code: ${language}.` : 'Detect spoken language.'
    const prompt =
      `Transcribe the audio with exact word-level timestamps in seconds relative to audio start (0.0 to ${(end - start).toFixed(2)}). ` +
      `${langHint} Return ONLY a JSON array of objects: [{"word":"...", "start":0.0, "end":0.35}]. No markdown.`

    const cleanModel = (model || 'gemini-2.5-flash').replace(/^models\//, '')
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: 'audio/wav', data: base64Audio } },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0,
          },
        }),
      },
    )

    if (!res.ok) {
      throw new ProviderRequestError(`Gemini returned HTTP ${res.status}`, res.status)
    }

    const payload = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[]
    }
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '[]'
    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
    const parsed = JSON.parse(cleaned) as { word?: string; text?: string; start: number; end: number }[]
    const mapped: Word[] = Array.isArray(parsed)
      ? parsed.map((w) => ({
          text: String(w.word ?? w.text ?? '').trim(),
          start: Number(w.start),
          end: Number(w.end),
        }))
      : []

    for (const w of timedWords(mapped, { start, end }, language)) {
      allWords.push(w)
    }
  }

  progress('Finalizing captions…', 0.9, { phase: 'finalize', sublabel: 'Gemini · Cloud' })
  if (!allWords.length) {
    throw new ProviderRequestError('Gemini returned no timed words')
  }
  return allWords.sort((a, b) => a.start - b.start)
}

export async function executeWithFailover<T>(params: {
  capability: 'captions' | 'text'
  candidates?: PlatformId[]
  signal?: AbortSignal
  run: (platform: PlatformId, signal?: AbortSignal) => Promise<T>
  onNotice?: (notice: FailoverNotice | null) => void
}): Promise<{ result: T; platform: PlatformId; failover: FailoverNotice | null }> {
  const candidates = params.candidates ?? apiKeyStore.getCandidatePlatforms(params.capability)
  if (candidates.length === 0) {
    throw new NoApiKeysError()
  }

  const attempts: { platform: PlatformId; error: string }[] = []

  for (let i = 0; i < candidates.length; i++) {
    const platform = candidates[i]
    const bundle = getPlatformPolicyBundle(platform)
    const policy = params.capability === 'captions' ? bundle.captions : bundle.text
    try {
      const result = await policy.execute(({ signal: policySignal }) => {
        const combined =
          params.signal && policySignal
            ? AbortSignal.any([params.signal, policySignal])
            : params.signal ?? policySignal
        return params.run(platform, combined)
      })

      let failover: FailoverNotice | null = null
      if (attempts.length > 0) {
        const firstFail = attempts[0]
        const fromName = PLATFORM_META[firstFail.platform].shortName
        const toName = PLATFORM_META[platform].shortName
        failover = {
          id: 'fo-' + Date.now(),
          timestamp: Date.now(),
          kind: 'failover',
          capability: params.capability,
          failedPlatform: firstFail.platform,
          failedError: firstFail.error,
          switchedTo: platform,
          attempts,
          message: `${fromName} failed (${firstFail.error}). Switched automatically to ${toName}.`,
        }
        apiKeyStore.setActivePlatform(params.capability, platform)
        apiKeyStore.setFailoverNotice(failover)
        params.onNotice?.(failover)
      }
      return { result, platform, failover }
    } catch (err) {
      if (params.signal?.aborted) {
        throw err instanceof DOMException && err.name === 'AbortError'
          ? err
          : new DOMException('Aborted', 'AbortError')
      }
      if (!isFailoverEligible(err, params.signal)) {
        throw err
      }
      const status = extractHttpStatus(err)
      const concise =
        err instanceof BrokenCircuitError
          ? 'Temporarily skipped (cooldown)'
          : err instanceof ProviderRequestError
            ? err.reason
            : formatConciseError(err, status)
      attempts.push({ platform, error: concise })
      if (!(err instanceof BrokenCircuitError)) {
        apiKeyStore.markPlatformError(platform, concise)
      }
    }
  }

  const summary = attempts
    .map((a) => `${PLATFORM_META[a.platform].shortName}: ${a.error}`)
    .join(' · ')
  const allFailedNotice: FailoverNotice = {
    id: 'fo-err-' + Date.now(),
    timestamp: Date.now(),
    kind: 'all-failed',
    capability: params.capability,
    attempts,
    message: `All providers failed (${summary}).`,
  }
  apiKeyStore.setFailoverNotice(allFailedNotice)
  params.onNotice?.(allFailedNotice)
  throw new AllProvidersFailedError(allFailedNotice.message, attempts)
}

export type TranscriptionRunResult = {
  words: Word[]
  platform: PlatformId | 'local'
  failover: FailoverNotice | null
}

export async function transcribeWithFailover(
  file: Blob,
  asset: Asset,
  language: string,
  signal: AbortSignal,
  progress: Progress,
  options?: {
    localModel?: string
    runLocalFallback?: (signal: AbortSignal) => Promise<Word[]>
    runProvider?: (platform: PlatformId, signal?: AbortSignal) => Promise<Word[]>
  },
): Promise<TranscriptionRunResult> {
  const runLocal = async (): Promise<Word[]> => {
    if (options?.runLocalFallback) {
      return options.runLocalFallback(signal)
    }
    const localProvider: Provider = {
      name: 'Local Whisper',
      model: options?.localModel || 'Xenova/whisper-tiny',
      endpoint: '',
      key: '',
    }
    return transcribe(file, asset, localProvider, language, signal, progress)
  }

  const candidates = apiKeyStore.getCandidatePlatforms('captions')
  if (candidates.length === 0) {
    const words = await runLocal()
    return { words, platform: 'local', failover: null }
  }

  try {
    const { result, platform, failover } = await executeWithFailover<Word[]>({
      capability: 'captions',
      candidates,
      signal,
      run: async (plat, combinedSignal) => {
        if (options?.runProvider) {
          return options.runProvider(plat, combinedSignal)
        }
        const activeSig = combinedSignal ?? signal
        const prov = toProviderObject(plat, 'captions')
        if (plat === 'gemini') {
          return transcribeWithGemini(file, asset, prov.key, prov.model, language, activeSig, progress)
        }
        return transcribe(file, asset, prov, language, activeSig, progress)
      },
    })
    return { words: result, platform, failover }
  } catch (err) {
    if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err
    }
    progress('Setting up on-device engine…', 0, { phase: 'setup', sublabel: 'On-device · Private' })
    const words = await runLocal()
    const firstAttempt = err instanceof AllProvidersFailedError ? err.attempts[0] : undefined
    const msg = firstAttempt
      ? `${PLATFORM_META[firstAttempt.platform].shortName} failed (${firstAttempt.error}). Switched automatically to On-Device.`
      : 'BYOK provider unavailable. Switched automatically to On-Device.'
    const notice: FailoverNotice = {
      id: 'fo-local-' + Date.now(),
      timestamp: Date.now(),
      kind: 'failover',
      capability: 'captions',
      failedPlatform: firstAttempt?.platform,
      failedError: firstAttempt?.error,
      switchedTo: 'local',
      localFallback: true,
      attempts: err instanceof AllProvidersFailedError ? err.attempts : undefined,
      message: msg,
    }
    apiKeyStore.setFailoverNotice(notice)
    return { words, platform: 'local', failover: notice }
  }
}

export async function analyzeHighlightsWithFailover(
  words: Word[],
  goal: string,
  count: number,
  length: number,
  signal: AbortSignal,
  info: Info | undefined,
  progress: Progress,
): Promise<{ clips: Clip[]; platform: PlatformId; failover: FailoverNotice | null }> {
  const { result, platform, failover } = await executeWithFailover<Clip[]>({
    capability: 'text',
    signal,
    run: async (plat, combinedSignal) => {
      const prov = toProviderObject(plat, 'text')
      return analyze(
        words,
        prov,
        goal,
        count,
        length,
        combinedSignal ?? signal,
        plat === 'gemini' ? info : undefined,
        progress,
      )
    },
  })
  return { clips: result, platform, failover }
}

export function getActiveProviderForText(): Provider | null {
  const candidates = apiKeyStore.getCandidatePlatforms('text')
  if (candidates.length === 0) return null
  return toProviderObject(candidates[0], 'text')
}

export function getActiveKeyForPlatform(platform: PlatformId): string {
  return apiKeyStore.getSnapshot().records[platform]?.key.trim() ?? ''
}
