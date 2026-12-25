'use client'
import { useState } from 'react'
import {
  FilmScript,
  Key,
  Lightning,
  Play,
  Plus,
  Sparkle,
  Translate,
  WarningCircle,
} from '@phosphor-icons/react'
import {
  BUILTIN_WORKFLOWS,
  assembleScriptStoryboard,
  parseLocalDirectorPrompt,
  translateWordsByok,
  type ScriptScene,
} from '../../../packages/ai/director'
import {
  loadPaidKeys,
  runPaidByokJob,
  savePaidKeys,
  type PaidGenerativeKeys,
  type PaidJobRequest,
  type PaidProviderId,
} from '../../../packages/ai/paidAdapter'
import { languages, makeProvider, reasoning, type Provider } from '../../../packages/ai/providers'
import { GROQ_ORPHEUS_VOICES, generateGroqOrpheusTts } from '../../../packages/media-core/audioTools'
import { Highlights } from './Captions'
import type { Work } from './useMedia'
import { Select, type Controls } from './common'

type DirectorTab = 'prompt' | 'workflows' | 'script' | 'translate' | 'paid'

function readReasoningProvider(): Provider {
  try {
    const raw = localStorage.getItem('flash-clip-ai-settings')
    if (raw) {
      const parsed = JSON.parse(raw) as { reasoning?: Provider }
      if (parsed.reasoning?.name) return parsed.reasoning
    }
  } catch {
    /* ignore */
  }
  return makeProvider('Groq', reasoning)
}

function readGroqKey(): string {
  try {
    const raw = localStorage.getItem('flash-clip-ai-settings')
    if (raw) {
      const parsed = JSON.parse(raw) as { speech?: Provider; reasoning?: Provider }
      if (parsed.speech?.name === 'Groq' && parsed.speech.key) return parsed.speech.key
      if (parsed.reasoning?.name === 'Groq' && parsed.reasoning.key) return parsed.reasoning.key
    }
  } catch {
    /* ignore */
  }
  return ''
}

export function DirectorPanel({
  c,
  file,
  work,
  onDone,
  onRunCommand,
}: {
  c: Controls
  file: () => Promise<Blob>
  work: Work
  onDone: () => void
  onRunCommand: (raw: string) => void
}) {
  const { e, set, toast, asset, tool } = c
  const [tab, setTab] = useState<DirectorTab>('prompt')
  const [prompt, setPrompt] = useState('')
  const [customWorkflows, setCustomWorkflows] = useState<{ id: string; name: string; patch: Partial<typeof e> }[]>(() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('qlipix-custom-workflows') : null
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  })

  // Script-to-video state
  const [scriptInput, setScriptInput] = useState('')
  const [scenes, setScenes] = useState<ScriptScene[]>([])

  // Translator & Dubbing state
  const [targetLang, setTargetLang] = useState('es')
  const [dubVoice, setDubVoice] = useState<string>(GROQ_ORPHEUS_VOICES[0])
  const [dubAudioUrl, setDubAudioUrl] = useState('')

  // Optional Paid-BYOK state
  const [paidKeys, setPaidKeys] = useState<PaidGenerativeKeys>(() => loadPaidKeys())
  const [paidProvider, setPaidProvider] = useState<PaidProviderId>('fal')
  const [paidKind, setPaidKind] = useState<PaidJobRequest['kind']>('text-to-video')
  const [paidPrompt, setPaidPrompt] = useState('')
  const [paidResult, setPaidResult] = useState<{ message: string; outputUrl?: string; requestId?: string } | null>(null)

  const executePrompt = () => {
    const raw = prompt.trim()
    if (!raw) return
    const res = parseLocalDirectorPrompt(raw, e, asset.info.duration)
    if (res) {
      set(res.patch)
      toast(`${res.summary} (Ctrl+Z to undo)`)
      setPrompt('')
    } else {
      onRunCommand(raw)
      setPrompt('')
    }
  }

  const saveCurrentAsWorkflow = () => {
    const name = `Workflow ${customWorkflows.length + 1}`
    const next = [
      ...customWorkflows,
      {
        id: 'cwf-' + Math.random().toString(36).slice(2, 6),
        name,
        patch: {
          frame: e.frame,
          colorGrade: e.colorGrade,
          visuals: e.visuals,
          audioFx: e.audioFx,
          captions: e.captions,
        },
      },
    ]
    setCustomWorkflows(next)
    try {
      localStorage.setItem('qlipix-custom-workflows', JSON.stringify(next))
    } catch {
      /* ignore */
    }
    toast(`Saved ${name}`)
  }

  const runScriptAssembly = () => {
    void work('Assembling script storyboard', async (signal) => {
      const provider = readReasoningProvider()
      const res = await assembleScriptStoryboard(scriptInput, asset.info.duration, provider, signal)
      setScenes(res.scenes)
      let cursor = 0
      const sceneClips = res.scenes.map((sc) => {
        const start = Number(cursor.toFixed(2))
        const end = Number(Math.min(asset.info.duration, cursor + sc.durationSec).toFixed(2))
        cursor = end
        return {
          id: 'sc-' + sc.index + '-' + Math.random().toString(36).slice(2, 5),
          name: `Scene ${sc.index}`,
          start,
          end: Math.max(start + 0.5, end),
          reason: sc.brollQuery,
        }
      })
      set({ words: res.words, captions: true, clips: sceneClips })
      toast(`Assembled ${res.scenes.length} scenes + timed captions`)
    })
  }

  const runTranslateAndDub = () => {
    void work('Translating captions & dubbing', async (signal) => {
      const provider = readReasoningProvider()
      const res = await translateWordsByok(e.words, targetLang, provider, signal)
      set({ words: res.words, language: targetLang, captions: true })
      const groqKey = readGroqKey()
      if (groqKey) {
        try {
          const blob = await generateGroqOrpheusTts(res.fullText, dubVoice, groqKey, signal)
          if (dubAudioUrl) URL.revokeObjectURL(dubAudioUrl)
          setDubAudioUrl(URL.createObjectURL(blob))
          toast(`Translated captions + generated ${languages[targetLang] || targetLang} dub`)
          return
        } catch {
          /* translated captions still succeeded */
        }
      }
      toast(`Translated captions to ${languages[targetLang] || targetLang} (add Groq key for Orpheus audio dub)`)
    })
  }

  const updatePaidKey = (k: keyof PaidGenerativeKeys, val: string) => {
    const next = { ...paidKeys, [k]: val }
    setPaidKeys(next)
    savePaidKeys(next)
  }

  const submitPaidJob = () => {
    void work('Running Paid-BYOK generator', async (signal) => {
      const res = await runPaidByokJob(
        { kind: paidKind, provider: paidProvider, prompt: paidPrompt },
        paidKeys,
        signal,
      )
      setPaidResult({ message: res.message, outputUrl: res.outputUrl, requestId: res.requestId })
      toast(res.message)
    })
  }

  return (
    <>
      <div className="panel-head">
        <h2>AI Director</h2>
        <button type="button" className="mini" onClick={() => c.modal('settings')}>
          <Key size={13} weight="regular" />
          BYOK
        </button>
      </div>

      <div className="ed-subtabs" role="tablist" aria-label="AI Director tools">
        {(
          [
            ['prompt', 'Prompt'],
            ['workflows', 'Flows'],
            ['script', 'Script'],
            ['translate', 'Dub'],
            ['paid', 'Paid'],
          ] as [DirectorTab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={'ed-subtab' + (tab === id ? ' on' : '')}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'prompt' && (
        <>
          <section className="panel-section">
            <span className="section-title">Edit-by-Prompt (Free Local + BYOK)</span>
            <textarea
              rows={2}
              placeholder="e.g. Make it 9:16, warm 35mm film look, captions behind subject, -14 LUFS..."
              value={prompt}
              onChange={(ev) => setPrompt(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' && !ev.shiftKey) {
                  ev.preventDefault()
                  executePrompt()
                }
              }}
            />
            <button type="button" className="wide primary" onClick={executePrompt}>
              <Lightning size={14} weight="duotone" />
              Apply Edit (Ctrl+Z Undo)
            </button>
            <div className="ed-chip-row">
              {[
                '9:16 warm 35mm film',
                'Captions behind subject',
                'Hero slowmo + whip transition',
                'Podcast cleanup -16 LUFS',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="mini"
                  onClick={() => {
                    const res = parseLocalDirectorPrompt(sample, e, asset.info.duration)
                    if (res) {
                      set(res.patch)
                      toast(res.summary)
                    }
                  }}
                >
                  {sample}
                </button>
              ))}
            </div>
          </section>

          <Highlights c={c} file={file} work={work} onDone={onDone} />
        </>
      )}

      {tab === 'workflows' && (
        <section className="panel-section">
          <div className="row">
            <span className="section-title">1-Click Creator Workflows</span>
            <button type="button" className="mini" onClick={saveCurrentAsWorkflow}>
              <Plus size={12} weight="regular" />
              Save
            </button>
          </div>
          <div className="saved-list">
            {BUILTIN_WORKFLOWS.map((wf) => (
              <button
                key={wf.id}
                type="button"
                className="media-item"
                onClick={() => {
                  set(wf.apply(e, asset.info.duration))
                  toast(`Applied ${wf.name} (Ctrl+Z to undo)`)
                }}
              >
                <div className="media-item-copy">
                  <strong>{wf.name}</strong>
                  <small>{wf.description}</small>
                </div>
                <Play size={13} weight="fill" />
              </button>
            ))}
            {customWorkflows.map((cw) => (
              <button
                key={cw.id}
                type="button"
                className="media-item"
                onClick={() => {
                  set(cw.patch)
                  toast(`Applied ${cw.name}`)
                }}
              >
                <div className="media-item-copy">
                  <strong>{cw.name}</strong>
                  <small>Saved custom recipe</small>
                </div>
                <Play size={13} weight="fill" />
              </button>
            ))}
          </div>
        </section>
      )}

      {tab === 'script' && (
        <section className="panel-section">
          <div className="row">
            <span className="section-title">Script-to-Video Assembly</span>
            <FilmScript size={14} weight="regular" />
          </div>
          <textarea
            rows={4}
            placeholder="Paste a script or enter a topic (e.g. '3 editing habits that double short-form retention')..."
            value={scriptInput}
            onChange={(ev) => setScriptInput(ev.target.value)}
          />
          <button type="button" className="wide primary" onClick={runScriptAssembly}>
            <Sparkle size={14} weight="duotone" />
            Assemble Scenes &amp; Captions
          </button>
          {scenes.length > 0 && (
            <div className="saved-list">
              {scenes.map((sc) => (
                <div key={sc.index} className="ed-mini-card">
                  <div className="row">
                    <strong>Scene {sc.index}</strong>
                    <small>{sc.durationSec}s</small>
                  </div>
                  <p className="ed-note">{sc.narration}</p>
                  <small style={{ color: 'var(--ed-ink-muted)' }}>CC0 B-roll cue: {sc.brollQuery}</small>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'translate' && (
        <section className="panel-section">
          <div className="row">
            <span className="section-title">AI Translator &amp; Audio Dub</span>
            <Translate size={14} weight="regular" />
          </div>
          <p className="ed-note">
            Translates captions via Free BYOK (Gemini / Groq / OpenRouter) and creates time-matched audio dubbing via
            Groq Orpheus. Pixel lip-sync is omitted.
          </p>
          <div>
            <label>Target Language</label>
            <Select
              label="Target language"
              value={targetLang}
              options={Object.fromEntries(Object.entries(languages).filter(([k]) => k !== 'auto'))}
              change={setTargetLang}
            />
          </div>
          <div>
            <label>Dubbing Voice (Groq Orpheus)</label>
            <Select label="Dub voice" value={dubVoice} options={GROQ_ORPHEUS_VOICES} change={setDubVoice} />
          </div>
          <button type="button" className="wide primary" onClick={runTranslateAndDub}>
            <Translate size={14} weight="regular" />
            Translate &amp; Dub ({e.words.length} words)
          </button>
          {dubAudioUrl && <audio controls src={dubAudioUrl} style={{ width: '100%', height: 32 }} />}
        </section>
      )}

      {tab === 'paid' && (
        <section className="panel-section">
          <div className="row">
            <span className="section-title">Optional Paid-BYOK Adapter</span>
            <WarningCircle size={14} weight="regular" />
          </div>
          <p className="ed-note">
            Isolated from the free tier. Supply your own Fal.ai, Replicate, Paid Gemini, or HeyGen key for paid
            generative models. For free stickers, use the 60 bundled MIT SVGs.
          </p>
          <button type="button" className="wide secondary" onClick={() => tool('Visuals')}>
            Open 60 Free MIT SVG Stickers
          </button>

          <div>
            <label>Generative Task</label>
            <Select
              label="Paid generative task"
              value={paidKind}
              options={{
                'text-to-video': 'Text-to-Video',
                'image-to-video': 'Image-to-Video',
                'ai-avatar': 'AI Avatars',
                'ai-sticker': 'AI Stickers & Image Gen',
              }}
              change={(v) => setPaidKind(v as PaidJobRequest['kind'])}
            />
          </div>
          <div>
            <label>Paid Provider</label>
            <Select
              label="Paid provider"
              value={paidProvider}
              options={{
                fal: 'Fal.ai',
                replicate: 'Replicate',
                'paid-gemini': 'Paid Gemini (Veo / Imagen)',
                heygen: 'HeyGen (Avatars)',
              }}
              change={(v) => setPaidProvider(v as PaidProviderId)}
            />
          </div>
          <div>
            <label>
              {paidProvider === 'fal'
                ? 'Fal.ai Key'
                : paidProvider === 'replicate'
                  ? 'Replicate Token'
                  : paidProvider === 'heygen'
                    ? 'HeyGen Key'
                    : 'Paid Gemini Key'}
            </label>
            <input
              type="password"
              placeholder="Paste paid BYOK key (stored locally)"
              value={
                paidProvider === 'fal'
                  ? paidKeys.fal
                  : paidProvider === 'replicate'
                    ? paidKeys.replicate
                    : paidProvider === 'heygen'
                      ? paidKeys.heygen
                      : paidKeys.paidGemini
              }
              onChange={(ev) =>
                updatePaidKey(
                  paidProvider === 'paid-gemini' ? 'paidGemini' : paidProvider,
                  ev.target.value,
                )
              }
            />
          </div>
          <textarea
            rows={2}
            placeholder="Describe video, avatar script, or sticker..."
            value={paidPrompt}
            onChange={(ev) => setPaidPrompt(ev.target.value)}
          />
          <button type="button" className="wide primary" onClick={submitPaidJob}>
            Run Paid-BYOK Job
          </button>
          {paidResult && (
            <div className="ed-mini-card">
              <strong>{paidResult.message}</strong>
              {paidResult.requestId && <small>Job ID: {paidResult.requestId}</small>}
              {paidResult.outputUrl && (
                <a href={paidResult.outputUrl} target="_blank" rel="noreferrer" className="mini on">
                  Open Output
                </a>
              )}
            </div>
          )}
        </section>
      )}
    </>
  )
}
