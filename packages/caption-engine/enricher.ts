import type { Range, Word } from '../shared/model'

export type VisualTier = 1 | 2 | 3
export type WordWeightTier = VisualTier

export type RawWordInput =
  | { word: string; start: number; end: number; behindSubject?: boolean }
  | { text: string; start: number; end: number; behindSubject?: boolean }
export type RawTimestampWord = RawWordInput

export type EnrichedWord = {
  index: number
  word: string
  text: string
  cleanText: string
  start: number
  end: number
  duration: number
  tier: VisualTier
  scale: number
  scaleMultiplier: number
  opacity: number
  weight: number
  fontWeight: number
  useContrastFont: boolean
  useAccentColor: boolean
  isVocalStretch: boolean
  behindSubject: boolean
  isStopWord: boolean
  precedesPause: boolean
  phraseIndex: number
  positionInPhrase: number
}

export type EnrichedPhrase = {
  index: number
  start: number
  end: number
  firstWordIndex: number
  lastWordIndex: number
  words: EnrichedWord[]
  heroWordIndices: number[]
  hasVocalStretch: boolean
}

export type EnrichedTranscript = {
  words: EnrichedWord[]
  phrases: EnrichedPhrase[]
  medianWordDuration: number
}

export type EnrichOptions = {
  /** Maximum words per semantic beat (clamped to 2..5, default 5) */
  maxWordsPerPhrase?: number
  /** Optional clip range to also split cleanly at trim boundaries */
  range?: Range
}

/** Tier 1 connector / stop words scaled to 0.58x, 0.78 opacity, weight 500 */
export const STOP_WORDS: ReadonlySet<string> = new Set([
  'a',
  'an',
  'the',
  'is',
  'to',
  'in',
  'of',
  'and',
  'for',
  'with',
])

/** Connectors that must never be orphaned at the trailing end of a line */
export const ORPHAN_GUARD_WORDS: ReadonlySet<string> = new Set([
  ...STOP_WORDS,
  'at',
  'by',
  'on',
  'or',
  'as',
  'from',
  'into',
  'onto',
  'that',
  'this',
  'your',
  'my',
  'our',
  'their',
])

const PAUSE_SPLIT_SEC = 0.24
const HERO_PAUSE_SEC = 0.3
const VOCAL_STRETCH_ABS_SEC = 0.52
const VOCAL_STRETCH_MEDIAN_MULT = 1.8

const STRONG_PUNCT_RE = /[.!?؟۔。।][”’"')\]]*$/u
const SOFT_PUNCT_RE = /[,;:—–][”’"')\]]*$/u

function rawTextOf(input: RawWordInput): string {
  return 'word' in input ? input.word : input.text
}

function stripEdgePunctuation(token: string): string {
  return token.replace(/^[^\p{L}\p{N}$%]+|[^\p{L}\p{N}$%]+$/gu, '')
}

function isAllCapsEmphasis(token: string): boolean {
  const letters = token.replace(/[^A-Za-z]/g, '')
  return letters.length >= 2 && letters === letters.toUpperCase() && /[A-Z]/.test(letters)
}

function computeMedian(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/**
 * Pure deterministic preprocessor (`enrichTranscript`) — zero extra LLM calls.
 * Groups word timestamps into natural 2–5 word beats split on pauses (>0.24s) or punctuation
 * with anti-orphan preposition guards, and computes Visual Weight Tiers (1, 2, 3) + vocal stretch tags.
 */
export function enrichTranscript(
  rawWords: readonly RawWordInput[],
  options: EnrichOptions = {},
): EnrichedTranscript {
  if (!rawWords.length) {
    return { words: [], phrases: [], medianWordDuration: 0 }
  }

  const maxLen = Math.max(2, Math.min(5, Math.round(options.maxWordsPerPhrase ?? 5)))
  const rangeStart = options.range?.start

  const normalized = rawWords.map((w, index) => {
    const text = rawTextOf(w).trim()
    const start = Number.isFinite(w.start) ? w.start : 0
    const end = Number.isFinite(w.end) && w.end >= start ? w.end : start + 0.05
    return {
      index,
      text,
      start,
      end,
      duration: Math.max(0.001, end - start),
      behindSubject: Boolean(w.behindSubject),
    }
  })

  const medianWordDuration = computeMedian(normalized.map((w) => w.duration))

  // Step 1: Semantic Phrase Chunker (2–5 word beats, pause > 0.24s, punctuation, anti-orphan guard)
  const phraseBuckets: number[][] = []
  let current: number[] = []

  for (let i = 0; i < normalized.length; i++) {
    const curr = normalized[i]
    if (!current.length) {
      current.push(i)
      continue
    }

    const prev = normalized[i - 1]
    const gap = curr.start - prev.end
    const prevClean = stripEdgePunctuation(prev.text).toLowerCase()
    const hardPause = gap > PAUSE_SPLIT_SEC
    const strongPunct = STRONG_PUNCT_RE.test(prev.text)
    const softPunct = SOFT_PUNCT_RE.test(prev.text) && current.length >= 2
    const crossedRangeStart =
      typeof rangeStart === 'number' && prev.end <= rangeStart && curr.end > rangeStart
    const reachedMax = current.length >= maxLen

    // Look ahead: avoid leaving an orphan preposition at the end of a phrase
    const atSoftLimit =
      current.length >= Math.min(maxLen - 1, 4) &&
      !ORPHAN_GUARD_WORDS.has(prevClean) &&
      i + 1 < normalized.length &&
      normalized[i + 1].start - curr.end <= PAUSE_SPLIT_SEC &&
      ORPHAN_GUARD_WORDS.has(stripEdgePunctuation(curr.text).toLowerCase())

    const shouldSplit =
      hardPause || strongPunct || softPunct || crossedRangeStart || reachedMax || atSoftLimit

    if (shouldSplit) {
      // Anti-orphan guard: if splitting by length (not a hard pause or terminal punctuation)
      // and the last word in `current` is an orphan preposition/connector, move it to the next phrase
      if (
        !hardPause &&
        !strongPunct &&
        !crossedRangeStart &&
        current.length >= 3 &&
        ORPHAN_GUARD_WORDS.has(prevClean)
      ) {
        const orphanIdx = current.pop()!
        phraseBuckets.push(current)
        current = [orphanIdx, i]
      } else {
        phraseBuckets.push(current)
        current = [i]
      }
    } else {
      current.push(i)
    }
  }

  if (current.length) {
    phraseBuckets.push(current)
  }

  // Pass 2: Repair any remaining orphan preposition or 1-word trailing splinter across adjacent tight phrases
  for (let b = 0; b < phraseBuckets.length - 1; b++) {
    const bucket = phraseBuckets[b]
    const nextBucket = phraseBuckets[b + 1]
    if (!bucket.length || !nextBucket.length) continue

    const lastIdx = bucket[bucket.length - 1]
    const nextFirstIdx = nextBucket[0]
    const lastWord = normalized[lastIdx]
    const nextFirstWord = normalized[nextFirstIdx]
    const gap = nextFirstWord.start - lastWord.end
    const lastClean = stripEdgePunctuation(lastWord.text).toLowerCase()
    const hasStrongBreak = gap > PAUSE_SPLIT_SEC || STRONG_PUNCT_RE.test(lastWord.text)

    // Never leave an orphan preposition at end of a tight phrase
    if (!hasStrongBreak && ORPHAN_GUARD_WORDS.has(lastClean)) {
      if (bucket.length >= 3 && nextBucket.length < maxLen) {
        nextBucket.unshift(bucket.pop()!)
      } else if (bucket.length < maxLen && nextBucket.length >= 2) {
        bucket.push(nextBucket.shift()!)
      }
    }

    // Rebalance 1-word trailing splinter when tight and allowed by maxLen
    if (!hasStrongBreak && nextBucket.length === 1 && bucket.length >= 4) {
      nextBucket.unshift(bucket.pop()!)
    }
  }

  // Filter out any emptied buckets
  const finalBuckets = phraseBuckets.filter((b) => b.length > 0)

  // Step 2: Visual Weight Tiering (tier: 1 | 2 | 3) & Vocal Stretch Tagging
  const enrichedWords: EnrichedWord[] = new Array(normalized.length)
  const phrases: EnrichedPhrase[] = []

  for (let pIdx = 0; pIdx < finalBuckets.length; pIdx++) {
    const indices = finalBuckets[pIdx]
    const phraseWords: EnrichedWord[] = []
    const heroWordIndices: number[] = []
    let hasVocalStretch = false

    for (let pos = 0; pos < indices.length; pos++) {
      const idx = indices[pos]
      const w = normalized[idx]
      const next = normalized[idx + 1]
      const gapAfter = next ? next.start - w.end : 0
      const clean = stripEdgePunctuation(w.text)
      const lower = clean.toLowerCase()

      const isStopWord = STOP_WORDS.has(lower)
      const precedesPause = Boolean(next && gapAfter > HERO_PAUSE_SEC)
      const isVocalStretch =
        w.duration >= VOCAL_STRETCH_ABS_SEC ||
        (medianWordDuration > 0 && w.duration >= medianWordDuration * VOCAL_STRETCH_MEDIAN_MULT)
      const hasNumericOrCurrency = /[0-9$%]/.test(w.text)
      const isLongWord = clean.length >= 7
      const allCaps = isAllCapsEmphasis(w.text)

      const isHeroTrigger =
        isLongWord || hasNumericOrCurrency || allCaps || precedesPause || isVocalStretch

      let tier: VisualTier
      if (isHeroTrigger && (!isStopWord || allCaps || isVocalStretch)) {
        tier = 3
      } else if (isStopWord) {
        tier = 1
      } else {
        tier = 2
      }

      const scaleMultiplier =
        tier === 1 ? 0.58 : tier === 3 ? (isVocalStretch ? 1.28 : 1.2) : 1.0
      const opacity = tier === 1 ? 0.78 : 1.0
      const fontWeight = tier === 1 ? 500 : tier === 3 ? 800 : 750

      const ew: EnrichedWord = {
        index: idx,
        word: w.text,
        text: w.text,
        cleanText: lower,
        start: w.start,
        end: w.end,
        duration: w.duration,
        tier,
        scale: scaleMultiplier,
        scaleMultiplier,
        opacity,
        weight: fontWeight,
        fontWeight,
        useContrastFont: tier === 3,
        useAccentColor: tier === 3,
        isVocalStretch,
        behindSubject: w.behindSubject,
        isStopWord,
        precedesPause,
        phraseIndex: pIdx,
        positionInPhrase: pos,
      }

      enrichedWords[idx] = ew
      phraseWords.push(ew)
      if (tier === 3) heroWordIndices.push(pos)
      if (isVocalStretch) hasVocalStretch = true
    }

    phrases.push({
      index: pIdx,
      start: phraseWords[0].start,
      end: phraseWords[phraseWords.length - 1].end,
      firstWordIndex: indices[0],
      lastWordIndex: indices[indices.length - 1],
      words: phraseWords,
      heroWordIndices,
      hasVocalStretch,
    })
  }

  return { words: enrichedWords, phrases, medianWordDuration }
}

// WeakMap cache so repeated 60fps playback & export calls on immutable Word[] are O(1)
const enrichCache = new WeakMap<
  readonly Word[],
  { key: string; result: EnrichedTranscript }
>()

export function getCachedEnrichedTranscript(
  words: readonly Word[],
  maxWordsPerPhrase = 5,
  range?: Range,
): EnrichedTranscript {
  const key = `${maxWordsPerPhrase}:${range?.start ?? -1}:${range?.end ?? -1}`
  const hit = enrichCache.get(words)
  if (hit && hit.key === key) return hit.result
  const result = enrichTranscript(words, { maxWordsPerPhrase, range })
  enrichCache.set(words, { key, result })
  return result
}
