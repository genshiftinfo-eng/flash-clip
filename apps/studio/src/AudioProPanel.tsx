'use client'
import { useMemo } from 'react'
import { Activity, AudioWaveform, Magnet, RotateCcw, SkipForward, Sliders } from 'lucide-react'
import {
  DEFAULT_AUDIO_PRO,
  DEFAULT_DUCKING,
  computeDuckingEnvelope,
  gainAtTime,
  linearToDb,
  nextBeatAfter,
  type BeatDetectionResult,
} from '../../../packages/media-core/audioPro'
import { task } from '../../../packages/media-core/client'
import { clamp, type AudioPro, type BeatDensity, type DuckingConfig } from '../../../packages/shared/model'
import type { Work } from './useMedia'
import { Slider, type Controls } from './common'

const GRAPH_W = 248
const GRAPH_H = 68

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
  const audioPro: AudioPro = e.audioPro ?? DEFAULT_AUDIO_PRO
  const ducking: DuckingConfig = audioPro.ducking ?? DEFAULT_DUCKING
  const hasBeats = audioPro.beats.length > 0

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

  const runBeatDetection = () => {
    if (!info.audio) {
      toast('This clip has no audio track to analyze.')
      return
    }
    void work('Analyzing beats & tempo', async (signal, progress) => {
      const blob = await file()
      const res = await task<BeatDetectionResult>({ op: 'beats', file: blob }, signal, progress)
      if (!res.beats.length) {
        toast('No clear rhythmic beats found in this audio track.')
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
      toast(`Detected ${Math.round(res.bpm)} BPM · ${res.beats.length} beats & ${res.bars.length} bars.`)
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
    toast('Trim selection aligned to beat grid.')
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
      const y = 8 + (1 - envelope[i]) * (GRAPH_H - 18)
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    }
    return pts.join(' ')
  }, [envelope])

  const areaPath = `${curvePath} L${GRAPH_W},8 L0,8 Z`
  const playheadX = info.duration > 0 ? clamp((t / info.duration) * GRAPH_W, 0, GRAPH_W) : 0
  const hasTranscript = e.words.length > 0

  return (
    <div className="audio-pro-stack">
      <section className="audio-pro-card" aria-label="Auto Beat-Snap Detection">
        <div className="row audio-pro-head">
          <strong>
            <Activity />
            Auto Beat-Snap
          </strong>
          {hasBeats ? (
            <span className="audio-pro-badge">{Math.round(audioPro.bpm)} BPM</span>
          ) : (
            <span className="audio-pro-badge muted">Off-thread</span>
          )}
        </div>

        <button type="button" className="wide primary" onClick={runBeatDetection}>
          <AudioWaveform />
          {hasBeats ? 'Re-detect beats & tempo' : 'Auto-detect beats'}
        </button>

        {hasBeats && (
          <>
            <div className="audio-pro-metrics">
              <span>
                Tempo <b>{audioPro.bpm.toFixed(1)}</b>
              </span>
              <span>
                Bars <b>{audioPro.bars.length}</b>
              </span>
              <span>
                Beats <b>{audioPro.beats.length}</b>
              </span>
            </div>

            <div className="row">
              <span className="audio-pro-label">
                <Magnet />
                Magnetic snap
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={audioPro.snapToBeats}
                aria-label="Magnetic timeline beat snap"
                className={'switch ' + (audioPro.snapToBeats ? 'enabled' : '')}
                onClick={() => updateAudioPro({ snapToBeats: !audioPro.snapToBeats })}
              >
                <i />
              </button>
            </div>

            <div className="beat-density-row" role="group" aria-label="Beat snap grid density">
              {(
                [
                  ['bars', 'Bars'],
                  ['beats', 'Beats'],
                  ['all', 'All hits'],
                ] as [BeatDensity, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={'beat-density-btn' + (audioPro.beatDensity === id ? ' on' : '')}
                  aria-pressed={audioPro.beatDensity === id}
                  onClick={() => updateAudioPro({ beatDensity: id })}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="audio-pro-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  const next = nextBeatAfter(t, audioPro)
                  if (next !== null) seek(next)
                }}
              >
                <SkipForward />
                Next beat
              </button>
              <button type="button" className="secondary" onClick={snapSelectionToBars}>
                <Magnet />
                Snap trim
              </button>
            </div>
          </>
        )}

        <p className="audio-pro-hint">
          Spectral-flux beat tracking runs inside the local Worker and paints magnetic markers onto the
          timeline ruler.
        </p>
      </section>

      <section className="audio-pro-card" aria-label="Sidechain Audio Ducking">
        <div className="row audio-pro-head">
          <strong>
            <Sliders />
            Sidechain Ducking
          </strong>
          <div className="row audio-duck-head-right">
            {ducking.enabled && (
              <span className="audio-pro-badge">
                {liveGainDb <= -0.3 ? `${liveGainDb.toFixed(1)} dB` : '0.0 dB'}
              </span>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={ducking.enabled}
              aria-label="Enable sidechain audio ducking"
              className={'switch ' + (ducking.enabled ? 'enabled' : '')}
              onClick={() => updateDucking({ enabled: !ducking.enabled })}
            >
              <i />
            </button>
          </div>
        </div>

        <div className="duck-meter-wrap">
          <svg
            className="duck-graph"
            viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`}
            preserveAspectRatio="none"
            role="img"
            aria-label="Sidechain ducking gain reduction curve"
          >
            <line x1={0} y1={8} x2={GRAPH_W} y2={8} stroke="#2a2a2a" strokeDasharray="3 3" strokeWidth={1} />
            <line
              x1={0}
              y1={GRAPH_H - 10}
              x2={GRAPH_W}
              y2={GRAPH_H - 10}
              stroke="#242424"
              strokeWidth={1}
            />
            {ducking.enabled && <path d={areaPath} fill="rgba(255,255,255,0.12)" />}
            <path
              d={curvePath}
              fill="none"
              stroke={ducking.enabled ? '#ffffff' : '#52525b'}
              strokeWidth={1.75}
            />
            <line x1={playheadX} y1={0} x2={playheadX} y2={GRAPH_H} stroke="#ffffff" strokeOpacity={0.5} strokeWidth={1} />
          </svg>
          <div className="audio-pro-metrics">
            <span>
              Trigger <b>{ducking.useTranscript && hasTranscript ? 'Voice captions' : 'Audio peaks'}</b>
            </span>
            <span>
              Depth <b>{ducking.reductionDb} dB</b>
            </span>
          </div>
        </div>

        <div className="audio-pro-sliders">
          <div className="row">
            <span>Duck depth</span>
            <Slider
              label="Ducking reduction dB"
              min={-24}
              max={-3}
              step={1}
              value={ducking.reductionDb}
              change={(reductionDb) => updateDucking({ enabled: true, reductionDb })}
            />
            <output>{ducking.reductionDb} dB</output>
          </div>
          <div className="row">
            <span>Threshold</span>
            <Slider
              label="Sidechain threshold dB"
              min={-36}
              max={-6}
              step={1}
              value={ducking.thresholdDb}
              change={(thresholdDb) => updateDucking({ enabled: true, thresholdDb })}
            />
            <output>{ducking.thresholdDb} dB</output>
          </div>
          <div className="row">
            <span>Attack</span>
            <Slider
              label="Ducking attack milliseconds"
              min={10}
              max={200}
              step={5}
              value={ducking.attackMs}
              change={(attackMs) => updateDucking({ enabled: true, attackMs })}
            />
            <output>{ducking.attackMs} ms</output>
          </div>
          <div className="row">
            <span>Release</span>
            <Slider
              label="Ducking release milliseconds"
              min={80}
              max={1000}
              step={20}
              value={ducking.releaseMs}
              change={(releaseMs) => updateDucking({ enabled: true, releaseMs })}
            />
            <output>{ducking.releaseMs} ms</output>
          </div>
        </div>

        <div className="row">
          <span className="audio-pro-label">Duck under captions</span>
          <button
            type="button"
            role="switch"
            aria-checked={ducking.useTranscript}
            aria-label="Use caption speech intervals for sidechain ducking"
            className={'switch ' + (ducking.useTranscript ? 'enabled' : '')}
            onClick={() => updateDucking({ useTranscript: !ducking.useTranscript })}
          >
            <i />
          </button>
        </div>

        {ducking.enabled && (
          <button
            type="button"
            className="mini audio-pro-reset"
            onClick={() => updateDucking(DEFAULT_DUCKING)}
          >
            <RotateCcw />
            Reset ducking
          </button>
        )}

        <p className="audio-pro-hint">
          Smoothly attenuates audio gain during speech or loud peaks in both live preview and final exports.
        </p>
      </section>
    </div>
  )
}
