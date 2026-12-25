'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle, FileVideo, UploadSimple, WarningCircle } from '@phosphor-icons/react'
import { fluidBus } from '../lib/motion/fluidBus'
import { spawnButtonRipple } from '../lib/motion/viewTransition'
import { formatByteSize, isSupportedMediaFile } from '../lib/motion/mediaFiles'

export interface HeroLocalDropzoneProps {
  externalDragActive: boolean
  onOpenFiles: (files: File[]) => void
  onBrowseFiles: () => void
}

function pointerAngleDeg(rect: DOMRect, clientX: number, clientY: number): number {
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const rad = Math.atan2(clientY - cy, clientX - cx)
  return Math.round(((rad * 180) / Math.PI + 90 + 360) % 360)
}

export function HeroLocalDropzone({
  externalDragActive,
  onOpenFiles,
  onBrowseFiles,
}: HeroLocalDropzoneProps) {
  const barRef = useRef<HTMLDivElement>(null)
  const sweepTimerRef = useRef<number>(0)

  const [focused, setFocused] = useState(false)
  const [sweeping, setSweeping] = useState(false)
  const [localDrag, setLocalDrag] = useState(false)
  const [selectedFile, setSelectedFile] = useState<{ name: string; size: string } | null>(null)
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'valid'; text: string } | null>(null)

  const isDrag = externalDragActive || localDrag

  useEffect(() => {
    fluidBus.setDragActive(isDrag)
    return () => {
      fluidBus.setDragActive(false)
    }
  }, [isDrag])

  useEffect(() => {
    return () => {
      if (sweepTimerRef.current) window.clearTimeout(sweepTimerRef.current)
    }
  }, [])

  const triggerPerimeterSweep = useCallback((clientX?: number, clientY?: number) => {
    const bar = barRef.current
    if (!bar) return
    const rect = bar.getBoundingClientRect()
    const angle =
      typeof clientX === 'number' && typeof clientY === 'number'
        ? pointerAngleDeg(rect, clientX, clientY)
        : 0
    bar.style.setProperty('--ql-origin-angle', `${angle}deg`)

    setSweeping(false)
    if (sweepTimerRef.current) window.clearTimeout(sweepTimerRef.current)
    requestAnimationFrame(() => {
      setSweeping(true)
      sweepTimerRef.current = window.setTimeout(() => {
        setSweeping(false)
      }, 640)
    })

    const ix = typeof clientX === 'number' ? clientX : rect.left + rect.width / 2
    const iy = typeof clientY === 'number' ? clientY : rect.top + rect.height / 2
    fluidBus.emitImpulse({ clientX: ix, clientY: iy, strength: 0.72 })
  }, [])

  const handleBarPointerEnter = (ev: React.PointerEvent<HTMLDivElement>) => {
    const bar = barRef.current
    if (!bar) return
    const rect = bar.getBoundingClientRect()
    bar.style.setProperty('--ql-origin-angle', `${pointerAngleDeg(rect, ev.clientX, ev.clientY)}deg`)
  }

  const handleBarPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    triggerPerimeterSweep(ev.clientX, ev.clientY)
  }

  const handleOpenPicker = (ev: React.MouseEvent<HTMLButtonElement>) => {
    ev.stopPropagation()
    const rect = ev.currentTarget.getBoundingClientRect()
    fluidBus.emitImpulse({
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      strength: 0.9,
    })
    onBrowseFiles()
  }

  const handleDropFiles = (ev: React.DragEvent<HTMLDivElement>) => {
    ev.preventDefault()
    ev.stopPropagation()
    setLocalDrag(false)
    const files = [...ev.dataTransfer.files]
    if (!files.length) return

    const validFiles = files.filter((f) => isSupportedMediaFile(f))
    if (!validFiles.length) {
      setFeedback({
        kind: 'error',
        text: 'Unsupported file format. Drop an MP4, MOV, WebM, MKV, MP3, or WAV file.',
      })
      return
    }

    const primary = validFiles[0]
    setSelectedFile({ name: primary.name, size: formatByteSize(primary.size) })
    setFeedback({
      kind: 'valid',
      text: `Opening ${primary.name} locally…`,
    })
    triggerPerimeterSweep(ev.clientX, ev.clientY)
    onOpenFiles(validFiles)
  }

  const barClasses = [
    'ql-entry-bar',
    'ql-entry-local',
    focused ? 'is-focused' : '',
    sweeping ? 'is-sweeping' : '',
    isDrag ? 'is-drag' : '',
    feedback?.kind === 'error' ? 'is-invalid' : '',
    feedback?.kind === 'valid' ? 'is-valid' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="ql-entry-shell">
      <div
        ref={barRef}
        className={barClasses}
        role="button"
        tabIndex={0}
        aria-label="Drop a local video or audio file, or choose a file from your device"
        onPointerEnter={handleBarPointerEnter}
        onPointerDown={handleBarPointerDown}
        onFocus={() => {
          setFocused(true)
          const rect = barRef.current?.getBoundingClientRect()
          fluidBus.setFocusState({
            active: true,
            clientX: rect ? rect.left + rect.width / 2 : undefined,
            clientY: rect ? rect.top + rect.height / 2 : undefined,
          })
        }}
        onBlur={() => {
          setFocused(false)
          fluidBus.setFocusState({ active: false })
        }}
        onClick={() => onBrowseFiles()}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault()
            onBrowseFiles()
          }
        }}
        onDragEnter={(ev) => {
          if (!ev.dataTransfer?.types?.includes('Files')) return
          ev.preventDefault()
          setLocalDrag(true)
          triggerPerimeterSweep(ev.clientX, ev.clientY)
        }}
        onDragOver={(ev) => {
          if (!ev.dataTransfer?.types?.includes('Files')) return
          ev.preventDefault()
          if (!localDrag) setLocalDrag(true)
        }}
        onDragLeave={(ev) => {
          if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) {
            setLocalDrag(false)
          }
        }}
        onDrop={handleDropFiles}
      >
        <span className="ql-entry-perimeter" aria-hidden="true" />
        <span className="ql-entry-glow" aria-hidden="true" />

        <div className="ql-entry-inner">
          {isDrag ? (
            <div className="ql-entry-drop-state">
              <UploadSimple size={18} weight="bold" className="ql-entry-drop-icon" />
              <div className="ql-entry-drop-copy">
                <strong>Drop to open locally</strong>
                <span className="ql-entry-drop-sub">MP4 · MOV · WebM · MKV · MP3 · WAV</span>
              </div>
            </div>
          ) : selectedFile ? (
            <div className="ql-entry-file-state">
              <FileVideo size={18} weight="bold" className="ql-entry-drop-icon" />
              <span className="ql-entry-file-name">{selectedFile.name}</span>
              <span className="ql-entry-file-size tabular">{selectedFile.size}</span>
            </div>
          ) : (
            <div className="ql-entry-drop-state">
              <UploadSimple size={18} weight="bold" className="ql-entry-leading-icon" />
              <div className="ql-entry-drop-copy">
                <strong>Drop a video or audio file</strong>
                <span className="ql-entry-drop-sub">MP4 · MOV · WebM · MP3 · WAV</span>
              </div>
            </div>
          )}

          <button
            type="button"
            className="ql-entry-open"
            onPointerDown={(ev) => {
              ev.stopPropagation()
              spawnButtonRipple(ev.currentTarget, ev.clientX, ev.clientY)
            }}
            onClick={handleOpenPicker}
          >
            Choose file
          </button>
        </div>
      </div>

      <div className="ql-entry-feedback" aria-live="polite" aria-atomic="true">
        {feedback && (
          <p className={`ql-entry-msg is-${feedback.kind}`}>
            {feedback.kind === 'error' && <WarningCircle size={14} weight="bold" />}
            {feedback.kind === 'valid' && <CheckCircle size={14} weight="bold" />}
            <span>{feedback.text}</span>
          </p>
        )}
      </div>
    </div>
  )
}
