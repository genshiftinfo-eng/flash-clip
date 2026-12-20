import { useState } from 'react'
import { AudioLines, ChevronDown } from 'lucide-react'
import { audibleRanges } from '../../../packages/ai/local'
import { time } from '../../../packages/shared/model'
import { Slider, type Controls } from './common'

export function PauseCuts({ c, defaultOpen = false }: { c: Controls; defaultOpen?: boolean }) {
  const {
    asset: { info },
    e: { range, clips },
  } = c
  const [open, toggle] = useState(defaultOpen),
    [threshold, level] = useState(8),
    [pause, gap] = useState(0.6)
  if (!info.audio || !info.peaks.length) return null
  const ranges = open ? audibleRanges(info, range, threshold / 100, pause) : []
  const removed = range.end - range.start - ranges.reduce((sum, r) => sum + r.end - r.start, 0)
  return (
    <div className="pause-cuts">
      <button className="row" aria-expanded={open} onClick={() => toggle(!open)}>
        <AudioLines />
        Cut quiet pauses
        <ChevronDown />
      </button>
      {open && (
        <>
          <div className="row">
            Threshold <Slider label="Silence threshold" min={1} max={60} value={threshold} change={level} />
            <output>{threshold}%</output>
          </div>
          <div className="row">
            Pause{' '}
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
          {ranges.length && removed > 0.01 ? (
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
              <p>
                Removes {time(removed)} below the selected peak level. Review the new clips before joining.
              </p>
              <button
                className="secondary wide"
                onClick={() => {
                  const added = ranges.map((r, i) => ({
                    ...r,
                    id: crypto.randomUUID(),
                    name: 'Cut ' + String(clips.length + i + 1).padStart(2, '0'),
                  }))
                  c.set({ clips: [...clips, ...added], range: ranges[0] })
                  c.seek(ranges[0].start)
                  toggle(false)
                }}
              >
                Add {ranges.length} trimmed {ranges.length === 1 ? 'clip' : 'clips'}
              </button>
            </>
          ) : (
            <p>
              {info.duration / info.peaks.length > pause
                ? 'Choose a longer pause for this recording.'
                : 'No cuts at these levels. Adjust the threshold or the selection.'}
            </p>
          )}
        </>
      )}
    </div>
  )
}
