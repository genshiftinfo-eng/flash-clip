'use client'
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

export function formatConciseError(rawMessage: string, status?: number): string {
  const codeMatch = rawMessage.match(/\b(401|402|403|404|429|500|502|503|504)\b/)
  const code = status ?? (codeMatch ? Number(codeMatch[1]) : undefined)
  if (code === 401) return '401 invalid key'
  if (code === 402) return '402 billing required'
  if (code === 403) return '403 forbidden'
  if (code === 429) return '429 rate limit'
  if (code === 500 || code === 502 || code === 503 || code === 504) return `${code} server error`
  if (/timeout|timed out|abort/i.test(rawMessage)) return 'network timeout'
  if (/failed to fetch|networkerror/i.test(rawMessage)) return 'network error'
  return rawMessage.length > 60 ? rawMessage.slice(0, 60) : rawMessage
}

export function isFailoverEligible(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return false
  if (err instanceof DOMException && err.name === 'AbortError') return false
  return true
}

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

  for (let start = 0; start < duration; start += chunk) {
    const end = Math.min(start + chunk, duration)
    const config = { asset, format: 'WAV', edit: { ...newEdit(duration), range: { start, end } } }
    const wav = await task<Blob>({ file, op: 'pcm', config }, signal, progress)
    progress(`Transcribing with Gemini (${1 + Math.round(start / chunk)} / ${Math.ceil(duration / chunk)})`)

    const base64Audio = await blobToBase64(wav)
    const langHint = language && language !== 'auto' ? `Spoken language code: ${language}.` : 'Detect spoken language.'
    const prompt =
      `Transcribe the audio with exact word-level timestamps in seconds relative to audio start (0.0 to ${(end - start).toFixed(2)}). ` +
      `${langHint} Return ONLY a JSON array of objects: [{"word":"...", "start":0.0, "end":0.35}]. No markdown.`

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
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

  if (!allWords.length) {
    throw new ProviderRequestError('Gemini returned no timed words')
  }
  return allWords.sort((a, b) => a.start - b.start)
}

/**
 * Generic multi-platform failover runner.
 * Attempts candidates in priority order; on any recoverable failure, retries the next
 * configured platform and emits a minimal FailoverNotice.
 */
export async function executeWithFailover<T>(params: {
  capability: 'captions' | 'text'
  candidates?: PlatformId[]
  signal?: AbortSignal
  run: (platform: PlatformId) => Promise<T>
  onNotice?: (notice: FailoverNotice | null) => void
}): Promise<{ result: T; platform: PlatformId; failover: FailoverNotice | null }> {
  const candidates = params.candidates ?? apiKeyStore.getCandidatePlatforms(params.capability)
  if (candidates.length === 0) {
    throw new Error('No API key configured. Add a key in API Keys.')
  }

  const attempts: { platform: PlatformId; error: string }[] = []

  for (let i = 0; i < candidates.length; i++) {
    const platform = candidates[i]
    try {
      const result = await params.run(platform)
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
      if (!isFailoverEligible(err, params.signal)) {
        throw err
      }
      const raw = err instanceof Error ? err.message : String(err)
      const concise = err instanceof ProviderRequestError ? err.reason : formatConciseError(raw)
      attempts.push({ platform, error: concise })
      apiKeyStore.markPlatformError(platform, concise)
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
  throw new Error(allFailedNotice.message)
}

export async function transcribeWithFailover(
  file: Blob,
  asset: Asset,
  language: string,
  signal: AbortSignal,
  progress: Progress,
): Promise<{ words: Word[]; platform: PlatformId; failover: FailoverNotice | null }> {
  const { result, platform, failover } = await executeWithFailover<Word[]>({
    capability: 'captions',
    signal,
    run: async (plat) => {
      const prov = toProviderObject(plat, 'captions')
      if (plat === 'gemini') {
        return transcribeWithGemini(file, asset, prov.key, prov.model, language, signal, progress)
      }
      return transcribe(file, asset, prov, language, signal, progress)
    },
  })
  return { words: result, platform, failover }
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
    run: async (plat) => {
      const prov = toProviderObject(plat, 'text')
      return analyze(words, prov, goal, count, length, signal, plat === 'gemini' ? info : undefined, progress)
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
