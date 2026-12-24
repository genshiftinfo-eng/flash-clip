'use client'
import { useMemo } from 'react'
import { ArrowCounterClockwise, Magnet, SkipForward, Waveform } from '@phosphor-icons/react'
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
const GRAPH_H = 60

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

  return (
    <>
      <section className="panel-section" aria-label="Beats">
        <div className="row">
          <span className="section-title">Beats</span>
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
                aria-label="Magnetic timeline beat snap"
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
                  aria-pressed={audioPro.beatDensity === id}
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
                <SkipForward />
                Next beat
              </button>
              <button type="button" className="secondary wide" onClick={snapSelectionToBars}>
                <Magnet />
                Snap trim
              </button>
            </div>
          </>
        )}
      </section>

      <section className="panel-section" aria-label="Ducking">
        <div className="row">
          <span className="section-title">Ducking</span>
          <div className="row">
            {ducking.enabled && (
              <span className="duration">
                {liveGainDb <= -0.3 ? `${liveGainDb.toFixed(1)} dB` : '0 dB'}
              </span>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={ducking.enabled}
              aria-label="Enable audio ducking"
              className={'switch ' + (ducking.enabled ? 'enabled' : '')}
              onClick={() => updateDucking({ enabled: !ducking.enabled })}
            >
              <i />
            </button>
          </div>
        </div>

        {ducking.enabled && (
          <>
            <svg
              className="duck-graph"
              viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`}
              preserveAspectRatio="none"
              role="img"
              aria-label="Ducking curve"
            >
              <line
                x1={0}
                y1={8}
                x2={GRAPH_W}
                y2={8}
                stroke="rgba(255,255,255,0.14)"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <path d={areaPath} fill="rgba(255,255,255,0.1)" />
              <path d={curvePath} fill="none" stroke="#e8ecee" strokeWidth={1.75} />
              <line
                x1={playheadX}
                y1={0}
                x2={playheadX}
                y2={GRAPH_H}
                stroke="#ffffff"
                strokeOpacity={0.5}
                strokeWidth={1}
              />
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
            <div className="setting">
              <span>Threshold</span>
              <Slider
                label="Threshold"
                min={-36}
                max={-6}
                step={1}
                value={ducking.thresholdDb}
                change={(thresholdDb) => updateDucking({ enabled: true, thresholdDb })}
              />
              <output>{ducking.thresholdDb} dB</output>
            </div>
            <div className="setting">
              <span>Attack</span>
              <Slider
                label="Attack"
                min={10}
                max={200}
                step={5}
                value={ducking.attackMs}
                change={(attackMs) => updateDucking({ enabled: true, attackMs })}
              />
              <output>{ducking.attackMs} ms</output>
            </div>
            <div className="setting">
              <span>Release</span>
              <Slider
                label="Release"
                min={80}
                max={1000}
                step={20}
                value={ducking.releaseMs}
                change={(releaseMs) => updateDucking({ enabled: true, releaseMs })}
              />
              <output>{ducking.releaseMs} ms</output>
            </div>

            <div className="setting">
              <span>Follow captions</span>
              <button
                type="button"
                role="switch"
                aria-checked={ducking.useTranscript}
                aria-label="Follow caption speech"
                className={'switch ' + (ducking.useTranscript ? 'enabled' : '')}
                onClick={() => updateDucking({ useTranscript: !ducking.useTranscript })}
              >
                <i />
              </button>
            </div>

            <button
              type="button"
              className="mini"
              onClick={() => updateDucking(DEFAULT_DUCKING)}
            >
              <ArrowCounterClockwise size={15} weight="regular" />
              Reset
            </button>
          </>
        )}
      </section>
    </>
  )
}
