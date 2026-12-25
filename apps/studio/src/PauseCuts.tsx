import { useState } from 'react'
import { audibleRanges } from '../../../packages/ai/local'
import { time } from '../../../packages/shared/model'
import { Slider, type Controls } from './common'

export function PauseCuts({ c }: { c: Controls }) {
  const {
    asset: { info },
    e: { range, clips },
  } = c
  const [threshold, level] = useState(8),
    [pause, gap] = useState(0.6)
  if (!info.audio || !info.peaks.length) return null
  const ranges = audibleRanges(info, range, threshold / 100, pause)
  const removed = range.end - range.start - ranges.reduce((sum, r) => sum + r.end - r.start, 0)

  return (
    <div className="panel-section">
      <div className="row">
        <span className="section-title">Silence cuts</span>
        {removed > 0.01 && <span className="duration">-{time(removed, false)}</span>}
      </div>
      <div className="setting">
        <span>Threshold</span>
        <Slider label="Silence threshold" min={1} max={60} value={threshold} change={level} />
        <output>{threshold}%</output>
      </div>
      <div className="setting">
        <span>Pause</span>
        <Slider
          label="Minimum pause"
          min={0.3}
          max={Math.max(3, Math.ceil((info.duration / info.peaks.length) * 2))}
          step={0.1}
          value={pause}
          change={gap}
        />
        <output>{pause}s</output>
      </div>
      {ranges.length > 0 && removed > 0.01 && (
        <>
          <div className="cut-plan">
            {ranges.map((r) => (
              <i
                key={r.start}
                style={{
                  left: ((r.start - range.start) / (range.end - range.start)) * 100 + '%',
                  width: ((r.end - r.start) / (range.end - range.start)) * 100 + '%',
                }}
              />
            ))}
          </div>
          <button
            type="button"
            className="secondary wide"
            onClick={() => {
              const added = ranges.map((r, i) => ({
                ...r,
                id: crypto.randomUUID(),
                name: 'Cut ' + String(clips.length + i + 1).padStart(2, '0'),
              }))
              c.set({ clips: [...clips, ...added], range: ranges[0] })
              c.seek(ranges[0].start)
            }}
          >
            Add {ranges.length} {ranges.length === 1 ? 'cut' : 'cuts'}
          </button>
        </>
      )}
    </div>
  )
}
