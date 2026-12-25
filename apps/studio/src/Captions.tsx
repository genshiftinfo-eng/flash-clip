import { StyleGallery } from './StyleGallery'
import { KineticPanel } from './KineticPanel'
import { localHighlights } from '../../../packages/ai/local'
import { useMemo, useState, useRef, type RefObject } from 'react'
import { CaretRight, Check, Lightning, Plus, Trash, UploadSimple, Waveform } from '@phosphor-icons/react'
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
  analyze,
  align,
  languages,
  makeProvider,
  reasoning,
  romanize,
  speech,
  transcribe,
  type Provider,
} from '../../../packages/ai/providers'
import { basename, clamp, time, type Word } from '../../../packages/shared/model'
import { download } from '../../../packages/storage'
import { Clock, Icon, Select, type Controls, type StagePreviewOverride } from './common'
import type { Work } from './useMedia'

function ProviderFields({
  p,
  list,
  update,
}: {
  p: Provider
  list: Record<string, string>
  update: (v: Provider) => void
}) {
  const local = p.name === 'Local Whisper',
    groq = p.name === 'Groq',
    azure = p.name === 'Azure Speech'
  const localModels: Record<string, string> = {
    'Xenova/whisper-tiny': 'Fast (On-device)',
    'Xenova/whisper-base': 'Balanced (On-device)',
    'Xenova/whisper-small': 'Accurate (On-device)',
  }
  const groqModels: Record<string, string> = {
    'whisper-large-v3-turbo': 'Groq Whisper (Instant)',
    'whisper-large-v3': 'Groq Whisper Large',
  }
  return (
    <div className="panel-section">
      <div>
        <label>Provider</label>
        <Select
          label="Provider"
          value={p.name}
          options={Object.keys(list)}
          change={(name) => update(makeProvider(name, list))}
        />
      </div>
      {!azure && (
        <div>
          <label>Model</label>
          {local ? (
            <Select
              label="Whisper model"
              value={p.model}
              options={localModels}
              change={(model) => update({ ...p, model })}
            />
          ) : groq && p.model in groqModels ? (
            <Select
              label="Whisper model"
              value={p.model}
              options={groqModels}
              change={(model) => update({ ...p, model })}
            />
          ) : (
            <input
              aria-label="Model"
              value={p.model}
              onChange={(ev) => update({ ...p, model: ev.target.value })}
            />
          )}
        </div>
      )}
      {(azure || p.name.startsWith('Custom') || p.name === 'Ollama') && (
        <div>
          <label>{azure ? 'Region' : 'Endpoint'}</label>
          <input
            aria-label="Endpoint"
            placeholder={azure ? 'eastus' : 'https://example.com/v1'}
            value={p.endpoint}
            onChange={(ev) => update({ ...p, endpoint: ev.target.value, key: '' })}
          />
        </div>
      )}
      {!local && (
        <div>
          <label>API key</label>
          <input
            aria-label="API key"
            type="password"
            autoComplete="off"
            placeholder="Key"
            value={p.key}
            onChange={(ev) => update({ ...p, key: ev.target.value })}
          />
        </div>
      )}
    </div>
  )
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

export function Captions({ c, work, file, initialTab, videoRef, onPreview }: Props) {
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
  const [p, update] = useState(makeProvider('Local Whisper', speech))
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

  return (
    <>
      <div className="panel-head">
        <h2>Captions</h2>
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
            <ProviderFields p={p} list={speech} update={update} />
            <button
              type="button"
              className="primary wide"
              disabled={!asset.info.audio}
              onClick={() =>
                work('Transcribing', async (signal, progress) => {
                  useWords(await transcribe(await file(), asset, p, e.language, signal, progress))
                })
              }
            >
              <Waveform size={15} weight="regular" />
              Transcribe
            </button>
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
              <Plus size={15} weight="regular" />
              Apply to selection
            </button>
            {p.name === 'ElevenLabs' && (
              <button
                type="button"
                className="wide secondary"
                disabled={!text.trim() || !asset.info.audio}
                onClick={() =>
                  work('Aligning', async (signal, progress) => {
                    const r = e.range
                    const timed = await align(await file(), asset, p, text, r, signal, progress)
                    useWords(
                      [...words.filter((w) => w.start >= r.end || w.end <= r.start), ...timed].sort(
                        (a, b) => a.start - b.start,
                      ),
                    )
                    write('')
                  })
                }
              >
                Align selection
              </button>
            )}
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
    [visuals, include] = useState(false)
  const [p, update] = useState(makeProvider('OpenAI', reasoning)),
    [goal, change] = useState(''),
    [count, amount] = useState(3),
    [length, seconds] = useState(Math.max(1, Math.min(30, Math.floor(c.asset.info.duration / 4))))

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
          Provider
        </button>
      </div>

      <button type="button" className="secondary wide" onClick={() => c.tool('Captions')}>
        {c.e.words.length ? (
          <>
            <Check size={15} weight="regular" />
            {c.e.words.length} words
          </>
        ) : (
          <>
            Transcript
            <CaretRight size={14} weight="regular" />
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

      <div className="trim-fields">
        <div>
          <label>Count</label>
          <input
            type="number"
            min="1"
            aria-label="Clips"
            value={count}
            onChange={(ev) => amount(Math.max(1, Math.floor(+ev.target.value)))}
          />
        </div>
        <div>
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

      {!useLocal && (
        <>
          <ProviderFields p={p} list={reasoning} update={update} />
          {p.name === 'Gemini' && (
            <button
              type="button"
              className="secondary wide"
              aria-pressed={visuals}
              onClick={() => include(!visuals)}
            >
              {visuals && <Check size={14} weight="regular" />}
              Include frames
            </button>
          )}
        </>
      )}

      <button
        type="button"
        disabled={!useLocal && !c.e.words.length}
        className="wide primary"
        onClick={() =>
          work('Finding highlights', async (signal, progress) => {
            const clips = useLocal
              ? localHighlights(c.asset.info, c.e.words, count, length)
              : await analyze(
                  c.e.words,
                  p,
                  goal,
                  count,
                  length,
                  signal,
                  visuals && p.name === 'Gemini' ? c.asset.info : undefined,
                  progress,
                )
            c.set({
              clips: [...c.e.clips, ...clips],
              range: { start: clips[0].start, end: clips[0].end },
              frame: { ...c.e.frame, ratio: '9:16', mode: 'Auto' },
            })
            c.seek(clips[0].start)
            onDone?.()
          })
        }
      >
        <Lightning size={15} weight="regular" />
        Find clips
      </button>
    </div>
  )
}
