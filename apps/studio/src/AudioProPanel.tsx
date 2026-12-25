'use client'
import { useMemo, useRef, useState } from 'react'
import {
  Magnet,
  Microphone,
  Play,
  Plus,
  SkipForward,
  Sparkle,
  Stop,
  Trash,
  Waveform,
} from '@phosphor-icons/react'
import {
  DEFAULT_AUDIO_PRO,
  DEFAULT_DUCKING,
  computeDuckingEnvelope,
  gainAtTime,
  linearToDb,
  nextBeatAfter,
  type BeatDetectionResult,
} from '../../../packages/media-core/audioPro'
import {
  DEFAULT_AUDIO_FX,
  GROQ_ORPHEUS_VOICES,
  STARTER_SFX_30,
  VOICE_EFFECTS,
  detectFillerAndRetakeIndices,
  estimateLufsFromPeaks,
  generateGroqOrpheusTts,
  lufsGainDb,
  playStarterSfx,
  searchOpenverseAudio,
  type OpenverseAudioHit,
} from '../../../packages/media-core/audioTools'
import { task } from '../../../packages/media-core/client'
import {
  clamp,
  type AudioPro,
  type AudioStudioFx,
  type BeatDensity,
  type DuckingConfig,
} from '../../../packages/shared/model'
import type { Work } from './useMedia'
import { Icon, Select, Slider, type Controls } from './common'

const GRAPH_W = 248
const GRAPH_H = 60

type AudioTab = 'mix' | 'voice' | 'tts' | 'sfx'

export function AudioProPanel({
  c,
  file,
  work,
}: {
  c: Controls
  file: () => Promise<Blob>
  work: Work
}) {
  const { e, t, set, seek, select, toast, asset } = c
  const { info } = asset
  const [tab, setTab] = useState<AudioTab>('mix')
  const [sfxCat, setSfxCat] = useState<string>('Transitions')
  const [musicQuery, setMusicQuery] = useState('')
  const [musicHits, setMusicHits] = useState<OpenverseAudioHit[]>([])
  const [searchingMusic, setSearchingMusic] = useState(false)

  // TTS & Live Voiceover state
  const [ttsText, setTtsText] = useState('')
  const [ttsVoice, setTtsVoice] = useState<string>(GROQ_ORPHEUS_VOICES[0])
  const [ttsAudioUrl, setTtsAudioUrl] = useState('')
  const [recordingVo, setRecordingVo] = useState(false)
  const [voUrl, setVoUrl] = useState('')
  const recorderRef = useRef<MediaRecorder | null>(null)
  const voChunksRef = useRef<Blob[]>([])

  const audioPro: AudioPro = e.audioPro ?? DEFAULT_AUDIO_PRO
  const ducking: DuckingConfig = audioPro.ducking ?? DEFAULT_DUCKING
  const fx: AudioStudioFx = e.audioFx ?? DEFAULT_AUDIO_FX
  const hasBeats = audioPro.beats.length > 0

  const currentLufs = useMemo(() => estimateLufsFromPeaks(info.peaks), [info.peaks])
  const normGain = lufsGainDb(currentLufs, fx.lufsTarget)
  const fillerScan = useMemo(() => detectFillerAndRetakeIndices(e.words), [e.words])

  const updateAudioPro = (patch: Partial<AudioPro>) => {
    set({
      audioPro: {
        ...audioPro,
        ...patch,
        ducking: patch.ducking ? { ...ducking, ...patch.ducking } : ducking,
      },
    })
  }

  const updateDucking = (patch: Partial<DuckingConfig>) => {
    updateAudioPro({ ducking: { ...ducking, ...patch } })
  }

  const updateFx = (patch: Partial<AudioStudioFx>) => {
    set({ audioFx: { ...fx, ...patch } })
  }

  const runBeatDetection = () => {
    if (!info.audio) {
      toast('No audio track.')
      return
    }
    void work('Detecting beats', async (signal, progress) => {
      const blob = await file()
      const res = await task<BeatDetectionResult>({ op: 'beats', file: blob }, signal, progress)
      if (!res.beats.length) {
        toast('No beats detected.')
        return
      }
      set({
        audioPro: {
          ...audioPro,
          bpm: res.bpm,
          confidence: res.confidence,
          beats: res.beats,
          bars: res.bars,
          onsets: res.onsets,
          snapToBeats: true,
        },
      })
      toast(`${Math.round(res.bpm)} BPM`)
    })
  }

  const snapSelectionToBars = () => {
    const grid = audioPro.bars.length >= 2 ? audioPro.bars : audioPro.beats
    if (grid.length < 2) return
    const nearest = (val: number) =>
      grid.reduce((best, b) => (Math.abs(b - val) < Math.abs(best - val) ? b : best), grid[0])
    const snappedStart = nearest(e.range.start)
    let snappedEnd = nearest(e.range.end)
    if (snappedEnd <= snappedStart + 0.1) {
      snappedEnd = grid.find((b) => b > snappedStart + 0.2) ?? info.duration
    }
    select({ start: clamp(snappedStart, 0, info.duration), end: clamp(snappedEnd, 0.1, info.duration) })
  }

  const stripFillersAndRetakes = () => {
    const bad = new Set([...fillerScan.fillers, ...fillerScan.retakes])
    if (!bad.size) {
      toast('No filler words or retakes found in transcript.')
      return
    }
    const kept = e.words.filter((_, i) => !bad.has(i))
    set({ words: kept })
    toast(`Removed ${bad.size} filler/retake words`)
  }

  const runTts = async () => {
    if (!ttsText.trim()) {
      toast('Enter narration text first.')
      return
    }
    let groqKey = ''
    try {
      const raw = localStorage.getItem('flash-clip-ai-settings') || localStorage.getItem('flash-clip-keys')
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, { name?: string; key?: string }>
        if (parsed.speech?.name === 'Groq' && parsed.speech.key) groqKey = parsed.speech.key
        else if (parsed.reasoning?.name === 'Groq' && parsed.reasoning.key) groqKey = parsed.reasoning.key
      }
    } catch {
      /* ignore */
    }

    if (groqKey) {
      void work('Synthesizing Groq Orpheus TTS', async (signal) => {
        const blob = await generateGroqOrpheusTts(ttsText, ttsVoice, groqKey, signal)
        if (ttsAudioUrl) URL.revokeObjectURL(ttsAudioUrl)
        setTtsAudioUrl(URL.createObjectURL(blob))
        toast('Groq Orpheus voiceover ready')
      })
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      const utt = new SpeechSynthesisUtterance(ttsText)
      window.speechSynthesis.speak(utt)
      toast('Previewing with local voice (add free Groq key in BYOK for Orpheus WAV)')
    } else {
      toast('Add a free Groq key in BYOK Settings for Groq Orpheus TTS.')
    }
  }

  const toggleVoiceoverRecord = async () => {
    if (recordingVo && recorderRef.current) {
      recorderRef.current.stop()
      setRecordingVo(false)
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream)
      voChunksRef.current = []
      rec.ondataavailable = (ev) => {
        if (ev.data.size) voChunksRef.current.push(ev.data)
      }
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop())
        const blob = new Blob(voChunksRef.current, { type: rec.mimeType || 'audio/webm' })
        if (voUrl) URL.revokeObjectURL(voUrl)
        setVoUrl(URL.createObjectURL(blob))
        toast('Voiceover recorded')
      }
      rec.start()
      recorderRef.current = rec
      setRecordingVo(true)
      toast('Recording live voiceover...')
    } catch {
      toast('Microphone permission denied or unavailable.')
    }
  }

  const runMusicSearch = async () => {
    if (!musicQuery.trim()) return
    setSearchingMusic(true)
    try {
      const hits = await searchOpenverseAudio(musicQuery)
      setMusicHits(hits)
      if (!hits.length) toast('No CC music found for that query.')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not search Openverse.')
    } finally {
      setSearchingMusic(false)
    }
  }

  const envelope = useMemo(
    () => computeDuckingEnvelope(info.peaks, info.duration, ducking, e.words, 128),
    [info.peaks, info.duration, ducking, e.words],
  )
  const liveGain = gainAtTime(envelope, info.duration, t)
  const liveGainDb = linearToDb(liveGain)
  const curvePath = useMemo(() => {
    const pts: string[] = []
    for (let i = 0; i < envelope.length; i++) {
      const x = (i / (envelope.length - 1)) * GRAPH_W
      const y = 8 + (1 - envelope[i]) * (GRAPH_H - 16)
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    }
    return pts.join(' ')
  }, [envelope])
  const areaPath = `${curvePath} L${GRAPH_W},8 L0,8 Z`
  const playheadX = info.duration > 0 ? clamp((t / info.duration) * GRAPH_W, 0, GRAPH_W) : 0
  const visibleSfx = STARTER_SFX_30.filter((s) => s.category === sfxCat)

  return (
    <>
      <div className="ed-subtabs" role="tablist" aria-label="Audio tools">
        {(
          [
            ['mix', 'Mix'],
            ['voice', 'Voice FX'],
            ['tts', 'TTS & VO'],
            ['sfx', '30 SFX'],
          ] as [AudioTab, string][]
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

      {tab === 'mix' && (
        <>
          <section className="panel-section" aria-label="Loudness and Noise">
            <div className="row">
              <span className="section-title">Loudness Normalization</span>
              <span className="duration">{currentLufs} LUFS</span>
            </div>
            <div className="ed-chip-row">
              {([0, -14, -16, -23] as const).map((target) => (
                <button
                  key={target}
                  type="button"
                  className={'mini' + (fx.lufsTarget === target ? ' on' : '')}
                  onClick={() => {
                    updateFx({ lufsTarget: target })
                    toast(target === 0 ? 'Normalization off' : `Normalized to ${target} LUFS`)
                  }}
                >
                  {target === 0 ? 'Off' : `${target} LUFS`}
                </button>
              ))}
            </div>
            {fx.lufsTarget !== 0 && (
              <div className="row duration">
                <span>Applied Gain</span>
                <b>{normGain > 0 ? `+${normGain}` : normGain} dB</b>
              </div>
            )}

            <div className="setting">
              <span>Noise Reduction (RNNoise)</span>
              <button
                type="button"
                role="switch"
                aria-checked={fx.noiseReduction}
                className={'switch ' + (fx.noiseReduction ? 'enabled' : '')}
                onClick={() => updateFx({ noiseReduction: !fx.noiseReduction })}
              >
                <i />
              </button>
            </div>
            {fx.noiseReduction && (
              <div className="setting">
                <span>Denoise Depth</span>
                <Slider
                  label="Noise reduction strength"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={fx.noiseStrength}
                  change={(noiseStrength) => updateFx({ noiseStrength })}
                />
                <output>{Math.round(fx.noiseStrength * 100)}%</output>
              </div>
            )}

            <div className="setting">
              <span>Vocal Isolation</span>
              <button
                type="button"
                role="switch"
                aria-checked={fx.vocalIsolation}
                className={'switch ' + (fx.vocalIsolation ? 'enabled' : '')}
                onClick={() => updateFx({ vocalIsolation: !fx.vocalIsolation })}
              >
                <i />
              </button>
            </div>
            {fx.vocalIsolation && (
              <div className="setting">
                <span>WebGPU ONNX Opt-in</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={fx.webgpuOnnxOptIn}
                  className={'switch ' + (fx.webgpuOnnxOptIn ? 'enabled' : '')}
                  onClick={() => {
                    updateFx({ webgpuOnnxOptIn: !fx.webgpuOnnxOptIn })
                    toast(!fx.webgpuOnnxOptIn ? 'Opted in to WebGPU ONNX vocal model' : 'Using lightweight DSP isolator')
                  }}
                >
                  <i />
                </button>
              </div>
            )}
          </section>

          <section className="panel-section" aria-label="Beats">
            <div className="row">
              <span className="section-title">Auto Beat Detection</span>
              {hasBeats && <span className="duration">{Math.round(audioPro.bpm)} BPM</span>}
            </div>
            <button type="button" className="wide primary" onClick={runBeatDetection}>
              <Waveform size={15} weight="regular" />
              {hasBeats ? 'Re-detect beats' : 'Detect beats'}
            </button>
            {hasBeats && (
              <>
                <div className="setting">
                  <span>Snap to beats</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={audioPro.snapToBeats}
                    className={'switch ' + (audioPro.snapToBeats ? 'enabled' : '')}
                    onClick={() => updateAudioPro({ snapToBeats: !audioPro.snapToBeats })}
                  >
                    <i />
                  </button>
                </div>
                <div className="beat-density-row" role="group" aria-label="Beat grid">
                  {(
                    [
                      ['bars', 'Bars'],
                      ['beats', 'Beats'],
                      ['all', 'All'],
                    ] as [BeatDensity, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={'beat-density-btn' + (audioPro.beatDensity === id ? ' on' : '')}
                      onClick={() => updateAudioPro({ beatDensity: id })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="trim-fields">
                  <button
                    type="button"
                    className="secondary wide"
                    onClick={() => {
                      const next = nextBeatAfter(t, audioPro)
                      if (next !== null) seek(next)
                    }}
                  >
                    <SkipForward size={14} weight="regular" />
                    Next beat
                  </button>
                  <button type="button" className="secondary wide" onClick={snapSelectionToBars}>
                    <Magnet size={14} weight="regular" />
                    Snap trim
                  </button>
                </div>
              </>
            )}
          </section>

          <section className="panel-section" aria-label="Ducking">
            <div className="row">
              <span className="section-title">Auto-Ducking</span>
              <div className="row">
                {ducking.enabled && (
                  <span className="duration">{liveGainDb <= -0.3 ? `${liveGainDb.toFixed(1)} dB` : '0 dB'}</span>
                )}
                <button
                  type="button"
                  role="switch"
                  aria-checked={ducking.enabled}
                  className={'switch ' + (ducking.enabled ? 'enabled' : '')}
                  onClick={() => updateDucking({ enabled: !ducking.enabled })}
                >
                  <i />
                </button>
              </div>
            </div>
            {ducking.enabled && (
              <>
                <svg className="duck-graph" viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`} preserveAspectRatio="none">
                  <path d={areaPath} fill="rgba(255,255,255,0.1)" />
                  <path d={curvePath} fill="none" stroke="#e8ecee" strokeWidth={1.75} />
                  <line x1={playheadX} y1={0} x2={playheadX} y2={GRAPH_H} stroke="#fff" strokeOpacity={0.5} />
                </svg>
                <div className="setting">
                  <span>Depth</span>
                  <Slider
                    label="Ducking depth"
                    min={-24}
                    max={-3}
                    step={1}
                    value={ducking.reductionDb}
                    change={(reductionDb) => updateDucking({ enabled: true, reductionDb })}
                  />
                  <output>{ducking.reductionDb} dB</output>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {tab === 'voice' && (
        <>
          <section className="panel-section">
            <span className="section-title">Voice Changers &amp; Audio FX</span>
            <div className="preset-grid-2">
              {VOICE_EFFECTS.map((ve) => (
                <button
                  key={ve.id}
                  type="button"
                  className={'preset-btn' + (fx.voiceEffect === ve.id ? ' on' : '')}
                  onClick={() => {
                    updateFx({ voiceEffect: ve.id })
                    toast(`Voice FX: ${ve.name}`)
                  }}
                >
                  <strong>{ve.name}</strong>
                </button>
              ))}
            </div>
            <div className="setting">
              <span>Pitch Shift</span>
              <Slider
                label="Pitch shift"
                min={-12}
                max={12}
                step={1}
                value={fx.pitchSemitones}
                change={(pitchSemitones) => updateFx({ pitchSemitones })}
              />
              <output>{(fx.pitchSemitones > 0 ? '+' : '') + fx.pitchSemitones} st</output>
            </div>
          </section>

          <section className="panel-section">
            <span className="section-title">Filler Word &amp; Retake Removal</span>
            <div className="row duration">
              <span>Detected Fillers</span>
              <b>{fillerScan.fillers.length}</b>
            </div>
            <div className="row duration">
              <span>Detected Retakes</span>
              <b>{fillerScan.retakes.length}</b>
            </div>
            <button type="button" className="wide secondary" onClick={stripFillersAndRetakes}>
              <Sparkle size={14} weight="regular" />
              Strip Fillers &amp; Retakes
            </button>
          </section>
        </>
      )}

      {tab === 'tts' && (
        <>
          <section className="panel-section">
            <span className="section-title">Text-to-Speech (Groq Orpheus)</span>
            <textarea
              rows={3}
              placeholder="Write voiceover script..."
              value={ttsText}
              onChange={(ev) => setTtsText(ev.target.value)}
            />
            <div>
              <label>Orpheus Voice</label>
              <Select
                label="Orpheus voice"
                value={ttsVoice}
                options={GROQ_ORPHEUS_VOICES}
                change={setTtsVoice}
              />
            </div>
            <button type="button" className="wide primary" onClick={() => void runTts()}>
              <Play size={14} weight="fill" />
              Generate Voiceover
            </button>
            {ttsAudioUrl && <audio controls src={ttsAudioUrl} style={{ width: '100%', height: 32 }} />}
          </section>

          <section className="panel-section">
            <span className="section-title">Live Mic Voiceover</span>
            <button
              type="button"
              className={'wide ' + (recordingVo ? 'primary' : 'secondary')}
              onClick={() => void toggleVoiceoverRecord()}
            >
              {recordingVo ? <Stop size={14} weight="fill" /> : <Microphone size={14} weight="regular" />}
              {recordingVo ? 'Stop Recording' : 'Record Voiceover'}
            </button>
            {voUrl && <audio controls src={voUrl} style={{ width: '100%', height: 32 }} />}
          </section>
        </>
      )}

      {tab === 'sfx' && (
        <>
          <section className="panel-section">
            <span className="section-title">Starter SFX</span>
            <div className="ed-chip-row">
              {['Transitions', 'Cinematic', 'UI & Pops', 'Foley', 'Alerts'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={'mini' + (sfxCat === cat ? ' on' : '')}
                  onClick={() => setSfxCat(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="saved-list">
              {visibleSfx.map((s) => (
                <div key={s.id} className="ed-sfx-row">
                  <button
                    type="button"
                    className="mini"
                    aria-label={`Play ${s.name}`}
                    onClick={() => playStarterSfx(s.id)}
                  >
                    <Play size={11} weight="fill" />
                  </button>
                  <div className="media-item-copy">
                    <strong>{s.name}</strong>
                    <small>{s.duration.toFixed(2)}s</small>
                  </div>
                  <Icon
                    label={`Pin ${s.name} at playhead`}
                    onClick={() => {
                      playStarterSfx(s.id, 0.45)
                      updateFx({
                        sfxPins: [
                          ...fx.sfxPins,
                          {
                            id: 'pin-' + Math.random().toString(36).slice(2, 6),
                            sfxId: s.id,
                            name: s.name,
                            t: Number(t.toFixed(2)),
                            volume: 0.85,
                          },
                        ],
                      })
                      toast(`Pinned ${s.name} at ${t.toFixed(1)}s`)
                    }}
                  >
                    <Plus size={14} weight="regular" />
                  </Icon>
                </div>
              ))}
            </div>

            {fx.sfxPins.length > 0 && (
              <>
                <span className="section-title">Pinned on Timeline ({fx.sfxPins.length})</span>
                {fx.sfxPins.map((pin) => (
                  <div key={pin.id} className="ed-sfx-row">
                    <div className="media-item-copy">
                      <strong>{pin.name}</strong>
                      <small>at {pin.t.toFixed(2)}s</small>
                    </div>
                    <Icon
                      label="Remove SFX pin"
                      onClick={() => updateFx({ sfxPins: fx.sfxPins.filter((p) => p.id !== pin.id) })}
                    >
                      <Trash size={14} weight="regular" />
                    </Icon>
                  </div>
                ))}
              </>
            )}
          </section>

          <section className="panel-section">
            <span className="section-title">Royalty-Free Music (Openverse CC)</span>
            <div className="row">
              <input
                placeholder="Search ambient, lo-fi, synth..."
                value={musicQuery}
                onChange={(ev) => setMusicQuery(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') void runMusicSearch()
                }}
              />
              <button type="button" className="mini on" disabled={searchingMusic} onClick={() => void runMusicSearch()}>
                {searchingMusic ? '...' : 'Go'}
              </button>
            </div>
            {musicHits.map((hit) => (
              <div key={hit.id} className="ed-mini-card">
                <div className="media-item-copy">
                  <strong>{hit.title}</strong>
                  <small>
                    {hit.creator} · {hit.license}
                  </small>
                </div>
                <audio controls preload="none" src={hit.url} style={{ width: '100%', height: 28 }} />
              </div>
            ))}
          </section>
        </>
      )}
    </>
  )
}
