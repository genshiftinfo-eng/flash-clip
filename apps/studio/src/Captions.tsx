import { StyleGallery } from './StyleGallery'
import { KineticPanel } from './KineticPanel'
import { localHighlights } from '../../../packages/ai/local'
import { useState, useRef } from 'react'
import { Plus, FileUp, Trash2, AudioLines, Sparkles, Check, ChevronRight } from 'lucide-react'
import {
  active,
  asSubtitle,
  exportSubtitlesUniversal,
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
  transcriptSections,
  type Provider,
} from '../../../packages/ai/providers'
import { basename, clamp, type Word } from '../../../packages/shared/model'
import { download } from '../../../packages/storage'
import { Clock, Icon, Select, type Controls } from './common'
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
    azure = p.name === 'Azure Speech'
  return (
    <>
      <label>Provider</label>
      <Select
        label="Provider"
        value={p.name}
        options={Object.keys(list)}
        change={(name) => update(makeProvider(name, list))}
      />
      {!azure && (
        <>
          <label>Model</label>
          {local ? (
            <Select
              label="Whisper model"
              value={p.model}
              options={['Xenova/whisper-tiny', 'Xenova/whisper-base', 'Xenova/whisper-small']}
              change={(model) => update({ ...p, model })}
            />
          ) : (
            <input
              aria-label="Model"
              value={p.model}
              onChange={(ev) => update({ ...p, model: ev.target.value })}
            />
          )}
        </>
      )}
      {(azure || p.name.startsWith('Custom') || p.name === 'Ollama') && (
        <>
          <label>{azure ? 'Region' : 'API base URL'}</label>
          <input
            aria-label="Endpoint"
            placeholder={azure ? 'eastus' : 'https://example.com/v1'}
            value={p.endpoint}
            onChange={(ev) => update({ ...p, endpoint: ev.target.value, key: '' })}
          />
        </>
      )}
      {!local && (
        <>
          <label>API key · in memory only</label>
          <input
            aria-label="API key"
            type="password"
            autoComplete="off"
            placeholder="Your provider key"
            value={p.key}
            onChange={(ev) => update({ ...p, key: ev.target.value })}
          />
        </>
      )}
    </>
  )
}
type Props = { c: Controls; work: Work; file: () => Promise<Blob>; autoOpenKinetic?: boolean }
export function Captions({ c, work, file, autoOpenKinetic = false }: Props) {
  const { e, set, t, asset, seek } = c
  const [tab, choose] = useState(
      autoOpenKinetic
        ? 'Kinetic'
        : asset.id === 'sample' && e.words.length && location.hash === '#captions'
          ? 'Style'
          : e.kinetic && e.kinetic.preset !== 'none'
            ? 'Kinetic'
            : e.words.length
              ? 'Words'
              : 'Create',
    ),
    [text, write] = useState(''),
    [index, edit] = useState(-1)
  const [p, update] = useState(makeProvider('Local Whisper', speech))
  const input = useRef<HTMLInputElement>(null)
  const local = p.name === 'Local Whisper',
    words = e.words
  const useWords = (words: Word[]) => {
    if (!words.length) return
    edit(-1)
    from(null)
    set({ words, captions: true })
    choose('Words')
    seek(words[0].start)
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
      <div className="row panel-title">
        <h2>Captions</h2>
        <button
          className={'switch ' + (e.captions ? 'enabled' : '')}
          role="switch"
          aria-checked={e.captions}
          aria-label="Show captions"
          onClick={() => set({ captions: !e.captions })}
        >
          <i />
        </button>
      </div>
      <div className="tabs">
        {['Create', 'Words', 'Kinetic', 'Style'].map((x) => (
          <button
            aria-pressed={x === tab}
            className={x === tab ? 'on' : ''}
            key={x}
            onClick={() => choose(x)}
          >
            {x}
          </button>
        ))}
      </div>
      {tab === 'Create' && (
        <>
          <label>Spoken language</label>
          <Select
            label="Spoken language"
            value={e.language}
            options={languages}
            change={(language) => set({ language, ...(language === 'ur' ? { style: 55 } : {}) })}
          />
          {e.language === 'roman' && (
            <p>Uses approximate Urdu transliteration. Review each word for spelling.</p>
          )}
          <ProviderFields p={p} list={speech} update={update} />
          <p>
            {local
              ? 'Downloads model weights on first use. Audio stays on this device.'
              : 'Transcribing sends audio to the selected provider. Its fees and retention policy apply.'}{' '}
            {!!words.length && 'Replaces existing captions.'}
          </p>
          <button
            className="primary wide"
            disabled={!asset.info.audio}
            onClick={() =>
              work('Preparing speech', async (signal, progress) => {
                useWords(await transcribe(await file(), asset, p, e.language, signal, progress))
              })
            }
          >
            <AudioLines />
            {local ? 'Transcribe locally' : 'Send audio & transcribe'}
          </button>
          <hr />
          <h3>Manual captions</h3>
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
                  c.toast(`Imported ${parsed.words.length} timed words (${parsed.detectedFormat.toUpperCase()}).`)
                } catch {
                  c.toast('Choose timed SRT, VTT, ASS, SBV, or LRC subtitles that match the source.')
                }
            }}
          />
          <button className="wide secondary" onClick={() => input.current?.click()}>
            <FileUp />
            Import SRT, VTT, or ASS
          </button>
          <textarea
            placeholder="Type captions for this selection"
            dir="auto"
            aria-label="Manual captions"
            value={text}
            onChange={(ev) => write(ev.target.value)}
          />
          <p>WebVTT time tags are preserved. Untimed words are evenly spaced. Adjust them under Words.</p>
          <button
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
            <Plus />
            Set selection text
          </button>
          {p.name === 'ElevenLabs' && (
            <>
              <p>
                For word-level alignment, send this selection’s audio and its exact text to ElevenLabs.
                Provider fees may apply.
              </p>
              <button
                className="wide secondary"
                disabled={!text.trim() || !asset.info.audio}
                onClick={() =>
                  work('Preparing alignment', async (signal, progress) => {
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
                Send & align selection
              </button>
            </>
          )}
        </>
      )}
      {tab === 'Words' &&
        (!words.length ? (
          <p>Transcribe or add captions in Create to edit the transcript.</p>
        ) : (
          <>
            <p>Click a word to seek or edit it. Select two words to trim by transcript.</p>
            <div className="transcript" dir="auto" lang={e.language === 'ur' ? 'ur' : undefined}>
              {words.map((w, i) => (
                <button
                  key={i}
                  className={
                    (activeIndex === i ? 'active ' : '') + (index === i || start === i ? 'marked' : '')
                  }
                  onClick={() => {
                    if (start !== null) {
                      c.select({ start: words[Math.min(start, i)].start, end: words[Math.max(start, i)].end })
                      from(null)
                    } else seek(w.start)
                    edit(i)
                  }}
                >
                  {w.text}
                </button>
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
                    <Trash2 />
                  </Icon>
                </div>
                <div className="trim-fields">
                  <Clock label="Word in" value={words[index].start} onChange={(n) => replace({ start: n })} />
                  <Clock label="Word out" value={words[index].end} onChange={(n) => replace({ end: n })} />
                </div>
                <button className="wide secondary" onClick={() => from(start === null ? index : null)}>
                  {start === null ? 'Start selection at word' : 'Choose last word or cancel'}
                </button>
              </>
            )}
            <hr />
            <div className="row">
              <h3>Adjust sync</h3>
              <small>All words · ms</small>
            </div>
            <div className="row">
              <input
                type="number"
                step="50"
                aria-label="Shift milliseconds"
                value={offset}
                onChange={(ev) => shift(ev.target.value)}
              />
              <button
                className="secondary"
                disabled={!Number(offset)}
                onClick={() => {
                  const delta = Number(offset) / 1000
                  if (
                    !Number.isFinite(delta) ||
                    words[0].start + delta < 0 ||
                    words.some((w) => w.end + delta > asset.info.duration)
                  )
                    return c.toast('Shift would move words outside the video.')
                  set({ words: words.map((w) => ({ ...w, start: w.start + delta, end: w.end + delta })) })
                  seek(clamp(t + delta, 0, asset.info.duration))
                  shift('0')
                }}
              >
                Shift timing
              </button>
            </div>
            <div className="row">
              <h3>Export selection</h3>
              <Select
                label="Subtitle grouping"
                options={['Words', 'Phrases']}
                value={grouped}
                change={group}
              />
            </div>
            <div className="row subtitle-export-row">
              {(['SRT', 'VTT', 'ASS', 'LRC'] as const).map((x) => (
                <button
                  key={x}
                  className="wide secondary"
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
            <button
              className="wide secondary"
              onClick={() =>
                set({
                  words: words.map((w) => ({ ...w, text: romanize(w.text) })),
                  language: 'roman',
                  style: 0,
                })
              }
            >
              Romanize Urdu · approximate
            </button>
          </>
        ))}
      {tab === 'Kinetic' && <KineticPanel c={c} />}
      {tab === 'Style' && <StyleGallery c={c} />}
    </>
  )
}
export function Highlights({ c, work }: Props) {
  const [useLocal, local] = useState(true),
    [visuals, include] = useState(false)
  const [p, update] = useState(makeProvider('OpenAI', reasoning)),
    [goal, change] = useState(''),
    [count, amount] = useState(3),
    [length, seconds] = useState(Math.max(1, Math.min(30, Math.floor(c.asset.info.duration / 4))))
  return (
    <>
      <h2 className="panel-title">AI Clips</h2>
      <div className="tabs">
        <button aria-pressed={useLocal} className={useLocal ? 'on' : ''} onClick={() => local(true)}>
          On device
        </button>
        <button aria-pressed={!useLocal} className={!useLocal ? 'on' : ''} onClick={() => local(false)}>
          AI provider
        </button>
      </div>
      {useLocal ? (
        <p>
          Find dynamic moments using audio levels and any timed words. This local analysis uses signal
          measurements without a language model.
        </p>
      ) : (
        <p>
          Find standalone highlights in your transcript. Review the model’s suggested cuts and scores before
          exporting.
        </p>
      )}
      <button className="secondary wide" onClick={() => c.tool('Captions')}>
        {c.e.words.length ? (
          <>
            <Check />
            {c.e.words.length} transcript words
          </>
        ) : (
          <>
            Create transcript
            <ChevronRight />
          </>
        )}
      </button>
      {!useLocal && (
        <>
          <label>Look for</label>
          <textarea
            aria-label="Clip prompt"
            value={goal}
            placeholder="Strong hooks, practical advice, surprising moments…"
            onChange={(ev) => change(ev.target.value)}
          />
        </>
      )}
      <div className="trim-fields">
        <div>
          <label>Clips</label>
          <input
            type="number"
            min="1"
            aria-label="Clips"
            value={count}
            onChange={(ev) => amount(Math.max(1, Math.floor(+ev.target.value)))}
          />
        </div>
        <div>
          <label>Target seconds</label>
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
          {c.e.words.length > 0 && (
            <p>Estimated requests for this transcript · {transcriptSections(c.e.words).length}</p>
          )}
          <ProviderFields p={p} list={reasoning} update={update} />
          {p.name === 'Gemini' && (
            <button className="secondary wide" aria-pressed={visuals} onClick={() => include(!visuals)}>
              {visuals && <Check />}Include preview frames
            </button>
          )}
          <p>
            Sends transcript, word timing, your prompt
            {p.name === 'Gemini' && visuals ? ' and up to 12 preview images' : ''} to the selected endpoint.
            Provider fees may apply. Scores are estimates.
          </p>
        </>
      )}
      <button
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
            c.tool('Trim')
          })
        }
      >
        <Sparkles />
        {useLocal ? 'Find highlights' : 'Send transcript & find clips'}
      </button>
    </>
  )
}
