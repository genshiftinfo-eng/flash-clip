import { StyleGallery } from './StyleGallery'
import { KineticPanel } from './KineticPanel'
import { localHighlights } from '../../../packages/ai/local'
import { useMemo, useState, useRef, useSyncExternalStore, type RefObject } from 'react'
import {
  CaretRight,
  Check,
  GearSix,
  Lightning,
  Plus,
  Trash,
  UploadSimple,
  Waveform,
} from '@phosphor-icons/react'
import {
  active,
  asSubtitle,
  exportSubtitlesUniversal,
  getCachedEnrichedTranscript,
  parseSubtitlesUniversal,
  phrase,
  subtitles,
  splitWords,
  type SubtitleExportFormat,
} from '../../../packages/caption-engine'
import {
  languages,
  romanize,
} from '../../../packages/ai/providers'
import { basename, clamp, time, type Word } from '../../../packages/shared/model'
import { download } from '../../../packages/storage'
import { Clock, Icon, Select, type Controls, type StagePreviewOverride } from './common'
import type { Work } from './useMedia'
import { apiKeyStore, formatFriendlyModelLabel } from './lib/api-keys/store'
import { analyzeHighlightsWithFailover, transcribeWithFailover } from './lib/api-keys/router'
import { PLATFORM_META } from './lib/api-keys/types'
import { transcriptionProgressStore } from './lib/transcriptionProgress'
import type { ProgressDetail } from '../../../packages/media-core/client'

const LOCAL_WHISPER_MODELS: Record<string, string> = {
  'Xenova/whisper-tiny': 'On-Device Fast (Private, Free)',
  'Xenova/whisper-base': 'On-Device Balanced (Private, Free)',
  'Xenova/whisper-small': 'On-Device Accurate (Private, Free)',
}

type Props = {
  c: Controls
  work: Work
  file: () => Promise<Blob>
  initialTab?: string
  onDone?: () => void
  videoRef?: RefObject<HTMLVideoElement | null>
  onPreview?: (preview: StagePreviewOverride) => void
}

export function Captions({ c, file, initialTab, videoRef, onPreview }: Props) {
  const { e, set, t, asset, seek } = c
  const [tab, choose] = useState(
      initialTab ||
        (e.motionPresetId
          ? 'Style'
          : e.kinetic && e.kinetic.preset !== 'none'
            ? 'Kinetic'
            : e.words.length
              ? 'Words'
              : 'Create'),
    ),
    [text, write] = useState(''),
    [index, edit] = useState(-1)
  const [localModel, setLocalModel] = useState('Xenova/whisper-tiny')
  const apiSnap = useSyncExternalStore(
    apiKeyStore.subscribe,
    apiKeyStore.getSnapshot,
    apiKeyStore.getSnapshot,
  )
  const transcriptionState = useSyncExternalStore(
    transcriptionProgressStore.subscribe,
    transcriptionProgressStore.getSnapshot,
    transcriptionProgressStore.getSnapshot,
  )
  const captionCandidates = apiKeyStore.getCandidatePlatforms('captions')
  const activeCaptionPlatform = apiSnap.byokEnabled ? (captionCandidates[0] ?? null) : null
  const input = useRef<HTMLInputElement>(null)
  const words = e.words

  const enriched = useMemo(
    () => getCachedEnrichedTranscript(words, clamp(e.phraseLength ?? 4, 2, 5), e.range),
    [words, e.phraseLength, e.range],
  )
  const heroWordCount = useMemo(
    () => enriched.words.filter((w) => w.tier === 3).length,
    [enriched.words],
  )
  const stretchWordCount = useMemo(
    () => enriched.words.filter((w) => w.isVocalStretch).length,
    [enriched.words],
  )

  const useWords = (nextWords: Word[]) => {
    if (!nextWords.length) return
    edit(-1)
    from(null)
    set({ words: nextWords, captions: true })
    choose('Words')
    seek(nextWords[0].start)
  }

  const seedSampleTranscript = () => {
    const start = e.range.start
    const span = Math.max(2.6, Math.min(6.4, e.range.end - start))
    const scale = span / 4.2
    const raw: [string, number, number][] = [
      ['Build', 0.0, 0.36],
      ['the', 0.36, 0.52],
      ['FUTURE', 0.52, 1.24],
      ['for', 1.24, 1.4],
      ['$10M.', 1.4, 1.98],
      ['Every', 2.34, 2.72],
      ['single', 2.72, 3.06],
      ['FRAME', 3.06, 3.68],
      ['hits', 3.68, 3.94],
      ['hard.', 3.94, 4.2],
    ]
    const seeded = raw
      .map(([wText, s, en]) => ({
        text: wText,
        start: start + s * scale,
        end: Math.min(e.range.end, start + en * scale),
      }))
      .filter((w) => w.end > w.start + 0.04)
    useWords(seeded)
  }

  const replace = (word: Partial<Word>) => {
    const nw = { ...words[index], ...word }
    nw.start = clamp(
      nw.start,
      words[index - 1]?.start ?? 0,
      Math.min(nw.end - 0.001, words[index + 1]?.start ?? Infinity),
    )
    nw.end = clamp(nw.end, nw.start + 0.001, asset.info.duration)
    set({ words: words.map((w, i) => (i === index ? nw : w)) })
  }

  const [grouped, group] = useState('Words')
  const [offset, shift] = useState('0')
  const activeIndex = active(words, t)
  const [start, from] = useState<number | null>(null)

  const runNonBlockingTranscribe = async () => {
    if (transcriptionState.active) return
    const jobId = 'tx-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7)
    const controller = new AbortController()
    const defaultSublabel = activeCaptionPlatform
      ? `${PLATFORM_META[activeCaptionPlatform].shortName} · Cloud`
      : 'On-device · Private'

    transcriptionProgressStore.start(
      jobId,
      () => {
        controller.abort()
      },
      defaultSublabel,
    )

    try {
      const blob = await file()
      const res = await transcribeWithFailover(
        blob,
        asset,
        e.language,
        controller.signal,
        (status: string, fraction?: number, detail?: ProgressDetail) => {
          const inferredPhase =
            detail?.phase ??
            (/final/i.test(status)
              ? 'finalize'
              : /transcrib/i.test(status)
                ? 'transcribe'
                : /load|setup|engine|model/i.test(status)
                  ? 'setup'
                  : 'prepare')
          transcriptionProgressStore.update({
            jobId,
            phase: inferredPhase,
            progress: fraction,
            fileKey: detail?.fileKey,
            loadedBytes: detail?.loadedBytes,
            totalBytes: detail?.totalBytes,
            label: status,
            sublabel: detail?.sublabel,
          })
        },
        { localModel },
      )
      useWords(res.words)
      transcriptionProgressStore.complete(jobId)
      if (res.failover) {
        c.toast(res.failover.message)
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        transcriptionProgressStore.dismiss()
        return
      }
      const msg = err instanceof Error ? err.message : 'Transcription failed. Please try again.'
      transcriptionProgressStore.fail(jobId, msg)
      c.toast(msg)
    }
  }

  return (
    <>
      <div className="panel-subbar">
        <span className="panel-subbar-label">Show captions</span>
        <button
          type="button"
          className={'switch ' + (e.captions ? 'enabled' : '')}
          role="switch"
          aria-checked={e.captions}
          aria-label="Show captions"
          onClick={() => set({ captions: !e.captions })}
        >
          <i />
        </button>
      </div>

      <div className="ed-subtabs" role="tablist" aria-label="Caption tools">
        {['Create', 'Words', 'Style', 'Kinetic'].map((x) => (
          <button
            type="button"
            role="tab"
            aria-selected={x === tab}
            className={'ed-subtab' + (x === tab ? ' on' : '')}
            key={x}
            onClick={() => choose(x)}
          >
            {x}
          </button>
        ))}
      </div>

      {tab === 'Create' && (
        <>
          <div className="panel-section">
            <div>
              <label>Language</label>
              <Select
                label="Spoken language"
                value={e.language}
                options={languages}
                change={(language) => set({ language, ...(language === 'ur' ? { style: 55 } : {}) })}
              />
            </div>

            {!activeCaptionPlatform && (
              <div>
                <label>Quality</label>
                <Select
                  label="On-device transcription quality"
                  value={localModel}
                  options={LOCAL_WHISPER_MODELS}
                  change={setLocalModel}
                />
              </div>
            )}

            <button
              type="button"
              className="primary wide"
              disabled={!asset.info.audio || transcriptionState.active}
              onClick={() => {
                void runNonBlockingTranscribe()
              }}
            >
              <Waveform size={16} weight="bold" />
              {transcriptionState.active ? 'Transcribing…' : 'Transcribe'}
            </button>

            <div className="captions-engine-footnote">
              <span className="captions-engine-status">
                {activeCaptionPlatform
                  ? `Using BYOK (${PLATFORM_META[activeCaptionPlatform].shortName} · ${formatFriendlyModelLabel(
                      activeCaptionPlatform,
                      apiSnap.records[activeCaptionPlatform].selectedCaptionModel ||
                        PLATFORM_META[activeCaptionPlatform].defaultCaptionModel,
                    )})`
                  : 'Using On-Device (Private, Free)'}
              </span>
              <button
                type="button"
                className="captions-byok-link"
                onClick={() => c.modal('settings')}
              >
                <GearSix size={13} weight="bold" />
                Configure BYOK in Settings
              </button>
            </div>
          </div>

          <div className="panel-section">
            <span className="section-title">Manual</span>
            <input
              type="file"
              hidden
              ref={input}
              accept=".vtt,.srt,.ass,.ssa,.sbv,.lrc"
              onChange={async (ev) => {
                const f = ev.target.files?.[0]
                ev.target.value = ''
                if (f)
                  try {
                    const parsed = parseSubtitlesUniversal(await f.text(), asset.info.duration, subtitles)
                    useWords(parsed.words)
                    c.toast(`Imported ${parsed.words.length} words.`)
                  } catch {
                    c.toast('Unsupported subtitle file.')
                  }
              }}
            />
            <button type="button" className="wide secondary" onClick={() => input.current?.click()}>
              <UploadSimple size={15} weight="regular" />
              Import subtitles
            </button>
            <textarea
              placeholder="Add caption text"
              dir="auto"
              aria-label="Manual captions"
              value={text}
              onChange={(ev) => write(ev.target.value)}
            />
            <button
              type="button"
              className="wide secondary"
              disabled={!text.trim()}
              onClick={() => {
                const r = e.range,
                  tokens = splitWords(text, r)
                useWords(
                  [...words.filter((w) => w.start >= r.end || w.end <= r.start), ...tokens].sort(
                    (a, b) => a.start - b.start,
                  ),
                )
                seek(r.start)
                write('')
              }}
            >
              <Plus size={15} weight="bold" />
              Apply to selection
            </button>
          </div>
        </>
      )}

      {tab === 'Words' &&
        (!words.length ? (
          <div className="panel-section">
            <div className="empty-state">No timed words yet</div>
            <button type="button" className="secondary wide" onClick={seedSampleTranscript}>
              <Plus size={14} weight="regular" />
              Load sample transcript
            </button>
          </div>
        ) : (
          <>
            <div className="panel-section">
              <div className="enrich-summary-line">
                <span>
                  {enriched.phrases.length} beats · {heroWordCount} hero · {stretchWordCount} stretched
                </span>
                <span>{words.length} words</span>
              </div>
              <div className="enrich-phrase-list" dir="auto" lang={e.language === 'ur' ? 'ur' : undefined}>
                {enriched.phrases.map((beat) => (
                  <div className="enrich-phrase-beat" key={beat.index}>
                    <div className="enrich-beat-head">
                      <span>Beat {beat.index + 1}</span>
                      <span>{time(beat.start)}</span>
                    </div>
                    <div className="enrich-beat-words">
                      {beat.words.map((ew) => {
                        const i = ew.index
                        const cls = [
                          `tier-${ew.tier}`,
                          ew.isVocalStretch ? 'is-stretch' : '',
                          ew.behindSubject ? 'is-behind' : '',
                          activeIndex === i ? 'active' : '',
                          index === i || start === i ? 'marked' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')
                        return (
                          <button
                            type="button"
                            key={i}
                            className={cls}
                            title={`Tier ${ew.tier} · ${ew.scale}x${ew.isVocalStretch ? ' · Vocal stretch' : ''}${ew.behindSubject ? ' · Behind subject' : ''}`}
                            onClick={() => {
                              if (start !== null) {
                                c.select({
                                  start: words[Math.min(start, i)].start,
                                  end: words[Math.max(start, i)].end,
                                })
                                from(null)
                              } else seek(ew.start)
                              edit(i)
                            }}
                          >
                            {ew.text}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
              {words[index] && (
                <>
                  <div className="row">
                    <input
                      dir="auto"
                      aria-label="Word"
                      value={words[index].text}
                      onChange={(ev) => replace({ text: ev.target.value })}
                    />
                    <Icon
                      label="Delete word"
                      onClick={() => {
                        set({ words: words.filter((_, i) => i !== index) })
                        edit(-1)
                        from(null)
                      }}
                    >
                      <Trash size={15} weight="regular" />
                    </Icon>
                  </div>
                  <div className="scrub-time-row">
                    <span className="scrub-time-label">In</span>
                    <div className="scrub-time-right">
                      <Clock label="Word in" value={words[index].start} onChange={(n) => replace({ start: n })} />
                    </div>
                  </div>
                  <div className="scrub-time-row">
                    <span className="scrub-time-label">Out</span>
                    <div className="scrub-time-right">
                      <Clock label="Word out" value={words[index].end} onChange={(n) => replace({ end: n })} />
                    </div>
                  </div>
                  <div className="trim-fields">
                    <button
                      type="button"
                      className="wide secondary"
                      onClick={() => from(start === null ? index : null)}
                    >
                      {start === null ? 'Trim from word' : 'Cancel range'}
                    </button>
                    <button
                      type="button"
                      className="wide secondary"
                      onClick={() => {
                        const w = words[index]
                        const before = w.start > e.range.start + 0.15 ? [{ id: 'cut-a-' + Date.now(), name: 'Before cut', start: e.range.start, end: w.start }] : []
                        const after = w.end < e.range.end - 0.15 ? [{ id: 'cut-b-' + Date.now(), name: 'After cut', start: w.end, end: e.range.end }] : []
                        set({
                          words: words.filter((_, i) => i !== index),
                          clips: [...e.clips, ...before, ...after],
                        })
                        edit(-1)
                        c.toast(`Cut "${w.text}" from video timeline`)
                      }}
                    >
                      Cut from video
                    </button>
                  </div>
                  <button
                    type="button"
                    className={'wide secondary behind-toggle-btn' + (words[index].behindSubject ? ' on' : '')}
                    aria-pressed={Boolean(words[index].behindSubject)}
                    onClick={() => replace({ behindSubject: !words[index].behindSubject })}
                  >
                    {words[index].behindSubject ? 'Behind Subject · On (110ms Echo)' : 'Place Behind Subject'}
                  </button>
                </>
              )}
            </div>

            <div className="panel-section">
              <span className="section-title">Lyrics &amp; Text Effects</span>
              <div className="ed-chip-row">
                <button
                  type="button"
                  className={'mini' + (e.captionExtras?.lyricsMode ? ' on' : '')}
                  onClick={() =>
                    set({
                      captionExtras: {
                        lyricsMode: !e.captionExtras?.lyricsMode,
                        glow: e.captionExtras?.glow ?? 0,
                        pillBg: e.captionExtras?.pillBg ?? false,
                        speechBubble: e.captionExtras?.speechBubble ?? false,
                        deletedWordIndices: e.captionExtras?.deletedWordIndices ?? [],
                      },
                      phraseLength: !e.captionExtras?.lyricsMode ? 6 : 4,
                    })
                  }
                >
                  Lyrics Mode
                </button>
                <button
                  type="button"
                  className={'mini' + (e.captionExtras?.pillBg ? ' on' : '')}
                  onClick={() =>
                    set({
                      captionExtras: {
                        lyricsMode: e.captionExtras?.lyricsMode ?? false,
                        glow: e.captionExtras?.glow ?? 0,
                        pillBg: !e.captionExtras?.pillBg,
                        speechBubble: false,
                        deletedWordIndices: e.captionExtras?.deletedWordIndices ?? [],
                      },
                    })
                  }
                >
                  Pill Box
                </button>
                <button
                  type="button"
                  className={'mini' + (e.captionExtras?.speechBubble ? ' on' : '')}
                  onClick={() =>
                    set({
                      captionExtras: {
                        lyricsMode: e.captionExtras?.lyricsMode ?? false,
                        glow: e.captionExtras?.glow ?? 0,
                        pillBg: false,
                        speechBubble: !e.captionExtras?.speechBubble,
                        deletedWordIndices: e.captionExtras?.deletedWordIndices ?? [],
                      },
                    })
                  }
                >
                  Speech Bubble
                </button>
                <button
                  type="button"
                  className={'mini' + ((e.captionExtras?.glow ?? 0) > 0 ? ' on' : '')}
                  onClick={() =>
                    set({
                      captionExtras: {
                        lyricsMode: e.captionExtras?.lyricsMode ?? false,
                        glow: (e.captionExtras?.glow ?? 0) > 0 ? 0 : 0.75,
                        pillBg: e.captionExtras?.pillBg ?? false,
                        speechBubble: e.captionExtras?.speechBubble ?? false,
                        deletedWordIndices: e.captionExtras?.deletedWordIndices ?? [],
                      },
                    })
                  }
                >
                  Text Glow
                </button>
              </div>
            </div>

            <div className="panel-section">
              <span className="section-title">Sync offset (ms)</span>
              <div className="row">
                <input
                  type="number"
                  step="50"
                  aria-label="Shift milliseconds"
                  value={offset}
                  onChange={(ev) => shift(ev.target.value)}
                />
                <button
                  type="button"
                  className="secondary"
                  disabled={!Number(offset)}
                  onClick={() => {
                    const delta = Number(offset) / 1000
                    if (
                      !Number.isFinite(delta) ||
                      words[0].start + delta < 0 ||
                      words.some((w) => w.end + delta > asset.info.duration)
                    )
                      return c.toast('Offset outside range.')
                    set({ words: words.map((w) => ({ ...w, start: w.start + delta, end: w.end + delta })) })
                    seek(clamp(t + delta, 0, asset.info.duration))
                    shift('0')
                  }}
                >
                  Shift
                </button>
              </div>
            </div>

            <div className="panel-section">
              <div className="row">
                <span className="section-title">Export</span>
                <Select
                  label="Subtitle grouping"
                  options={['Words', 'Phrases']}
                  value={grouped}
                  change={group}
                />
              </div>
              <div className="preset-grid-4">
                {(['SRT', 'VTT', 'ASS', 'LRC'] as const).map((x) => (
                  <button
                    type="button"
                    key={x}
                    className="secondary"
                    disabled={!words.some((w) => w.start < e.range.end && w.end > e.range.start)}
                    onClick={() => {
                      const len = grouped === 'Words' ? 1 : (e.phraseLength ?? 4)
                      const content =
                        x === 'SRT' || x === 'VTT'
                          ? asSubtitle(words, e.range, x === 'VTT', len)
                          : exportSubtitlesUniversal(
                              words,
                              e.range,
                              x.toLowerCase() as SubtitleExportFormat,
                              phrase,
                              len,
                            )
                      download(new Blob([content]), basename(asset.name) + '.' + x.toLowerCase())
                    }}
                  >
                    {x}
                  </button>
                ))}
              </div>
              {e.language === 'ur' && (
                <button
                  type="button"
                  className="wide secondary"
                  onClick={() =>
                    set({
                      words: words.map((w) => ({ ...w, text: romanize(w.text) })),
                      language: 'roman',
                      style: 0,
                    })
                  }
                >
                  Romanize Urdu
                </button>
              )}
            </div>
          </>
        ))}

      {tab === 'Kinetic' && <KineticPanel c={c} />}
      {tab === 'Style' && <StyleGallery c={c} videoRef={videoRef} onPreview={onPreview} />}
    </>
  )
}

export function Highlights({ c, work, onDone }: Props) {
  const [useLocal, local] = useState(true),
    [visuals, include] = useState(false),
    [goal, change] = useState(''),
    [count, amount] = useState(3),
    [length, seconds] = useState(Math.max(1, Math.min(30, Math.floor(c.asset.info.duration / 4))))

  useSyncExternalStore(
    apiKeyStore.subscribe,
    apiKeyStore.getSnapshot,
    apiKeyStore.getSnapshot,
  )
  const textCandidates = apiKeyStore.getCandidatePlatforms('text')
  const activeTextPlatform = textCandidates[0] ?? null

  return (
    <div className="panel-section">
      <div className="tabs">
        <button
          type="button"
          aria-pressed={useLocal}
          className={useLocal ? 'on' : ''}
          onClick={() => local(true)}
        >
          On device
        </button>
        <button
          type="button"
          aria-pressed={!useLocal}
          className={!useLocal ? 'on' : ''}
          onClick={() => local(false)}
        >
          API Keys
        </button>
      </div>

      <button type="button" className="secondary wide" onClick={() => c.tool('Captions')}>
        {c.e.words.length ? (
          <>
            <Check size={16} weight="bold" />
            {c.e.words.length} words
          </>
        ) : (
          <>
            Transcript
            <CaretRight size={14} weight="bold" />
          </>
        )}
      </button>

      {!useLocal && (
        <div>
          <label>Prompt</label>
          <textarea
            aria-label="Clip prompt"
            value={goal}
            placeholder="Hooks, highlights…"
            onChange={(ev) => change(ev.target.value)}
          />
        </div>
      )}

      <div className="trim-io-grid">
        <div className="trim-io-field">
          <label>Count</label>
          <input
            type="number"
            min="1"
            aria-label="Clips"
            value={count}
            onChange={(ev) => amount(Math.max(1, Math.floor(+ev.target.value)))}
          />
        </div>
        <div className="trim-io-field">
          <label>Seconds</label>
          <input
            type="number"
            min="1"
            aria-label="Target seconds"
            value={length}
            onChange={(ev) => seconds(Math.max(1, +ev.target.value))}
          />
        </div>
      </div>

      {!useLocal &&
        (activeTextPlatform ? (
          <>
            <div className="trim-duration-row">
              <span className="trim-duration-label">Provider</span>
              <span className="trim-duration-value">
                {PLATFORM_META[activeTextPlatform].shortName}
              </span>
            </div>
            {activeTextPlatform === 'gemini' && (
              <button
                type="button"
                className="secondary wide"
                aria-pressed={visuals}
                onClick={() => include(!visuals)}
              >
                {visuals && <Check size={14} weight="bold" />}
                Include frames
              </button>
            )}
          </>
        ) : (
          <div className="captions-engine-footnote">
            <span className="captions-engine-status">Optional BYOK required for cloud highlight ranking.</span>
            <button
              type="button"
              className="captions-byok-link"
              onClick={() => c.modal('settings')}
            >
              <GearSix size={13} weight="bold" />
              Configure BYOK in Settings
            </button>
          </div>
        ))}

      <button
        type="button"
        disabled={!useLocal && !c.e.words.length}
        className="wide primary"
        onClick={() => {
          if (!useLocal && !activeTextPlatform) {
            c.modal('settings')
            return
          }
          void work('Finding highlights', async (signal, progress) => {
            const clips = useLocal
              ? localHighlights(c.asset.info, c.e.words, count, length)
              : (
                  await analyzeHighlightsWithFailover(
                    c.e.words,
                    goal,
                    count,
                    length,
                    signal,
                    visuals ? c.asset.info : undefined,
                    progress,
                  )
                ).clips
            c.set({
              clips: [...c.e.clips, ...clips],
              range: { start: clips[0].start, end: clips[0].end },
              frame: { ...c.e.frame, ratio: '9:16', mode: 'Auto' },
            })
            c.seek(clips[0].start)
            onDone?.()
          })
        }}
      >
        <Lightning size={16} weight="bold" />
        Find clips
      </button>
    </div>
  )
}
