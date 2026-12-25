'use client'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  CheckCircle,
  CircleNotch,
  FilmStrip,
  FolderOpen,
  LinkSimple,
  UploadSimple,
  WarningCircle,
} from '@phosphor-icons/react'
import { fluidBus } from '../lib/motion/fluidBus'
import {
  formatByteSize,
  isSupportedMediaFile,
  validateVideoUrl,
  type UrlValidationResult,
} from '../lib/motion/urlValidation'
import { spawnButtonRipple } from '../lib/motion/viewTransition'

export interface HeroLinkInputProps {
  externalDragActive: boolean
  onOpenFiles: (files: File[]) => void
  onBrowseFiles: () => void
}

type SubmitPhase =
  | { kind: 'idle' }
  | { kind: 'loading'; label: string }
  | { kind: 'file-ready'; name: string; size: string }
  | { kind: 'error'; message: string }
  | { kind: 'info'; message: string }

export function HeroLinkInput({
  externalDragActive,
  onOpenFiles,
  onBrowseFiles,
}: HeroLinkInputProps) {
  const shellRef = useRef<HTMLFormElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const sweepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const [value, setValue] = useState('')
  const [focused, setFocused] = useState(false)
  const [sweeping, setSweeping] = useState(false)
  const [typingPulse, setTypingPulse] = useState(false)
  const [localDrag, setLocalDrag] = useState(false)
  const [validation, setValidation] = useState<UrlValidationResult>({ status: 'empty' })
  const [phase, setPhase] = useState<SubmitPhase>({ kind: 'idle' })

  const isDragOver = externalDragActive || localDrag
  const isBusy = phase.kind === 'loading'

  const triggerSweep = useCallback((durationMs = 540, originClientX?: number, originClientY?: number) => {
    const el = shellRef.current
    if (el && typeof originClientX === 'number' && typeof originClientY === 'number') {
      const rect = el.getBoundingClientRect()
      const cx = rect.left + rect.width * 0.5
      const cy = rect.top + rect.height * 0.5
      const deg = (Math.atan2(originClientY - cy, originClientX - cx) * 180) / Math.PI + 90
      el.style.setProperty('--ql-origin-angle', `${deg.toFixed(1)}deg`)
    }
    setSweeping(false)
    if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current)
    requestAnimationFrame(() => {
      setSweeping(true)
      sweepTimerRef.current = setTimeout(() => {
        setSweeping(false)
      }, durationMs)
    })
  }, [])

  useEffect(() => {
    fluidBus.setDragActive(isDragOver)
    return () => {
      fluidBus.setDragActive(false)
    }
  }, [isDragOver])

  useEffect(() => {
    return () => {
      if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current)
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
      abortRef.current?.abort()
      fluidBus.setFocusState({ active: false })
    }
  }, [])

  const handleContainerPointerDown = (ev: ReactPointerEvent<HTMLFormElement>) => {
    const target = ev.target as HTMLElement
    if (target.closest('button')) return
    triggerSweep(540, ev.clientX, ev.clientY)
    fluidBus.setFocusState({ active: true, clientX: ev.clientX, clientY: ev.clientY })
    if (document.activeElement !== inputRef.current) {
      inputRef.current?.focus()
    }
  }

  const handleFocus = () => {
    setFocused(true)
    const rect = shellRef.current?.getBoundingClientRect()
    if (rect) {
      fluidBus.setFocusState({
        active: true,
        clientX: rect.left + rect.width * 0.5,
        clientY: rect.top + rect.height * 0.5,
      })
    } else {
      fluidBus.setFocusState({ active: true })
    }
    if (!sweeping) {
      triggerSweep(520)
    }
  }

  const handleBlur = (ev: React.FocusEvent<HTMLFormElement>) => {
    const next = ev.relatedTarget as Node | null
    if (next && shellRef.current?.contains(next)) return
    setFocused(false)
    fluidBus.setFocusState({ active: false })
  }

  const handleChange = (nextVal: string) => {
    setValue(nextVal)
    if (phase.kind === 'error' || phase.kind === 'info') {
      setPhase({ kind: 'idle' })
    }
    const trimmed = nextVal.trim()
    if (!trimmed) {
      setValidation({ status: 'empty' })
    } else {
      setValidation(validateVideoUrl(nextVal))
    }
    setTypingPulse(true)
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current)
    typingTimerRef.current = setTimeout(() => setTypingPulse(false), 220)
  }

  const handlePaste = (ev: ClipboardEvent<HTMLInputElement>) => {
    const pastedFiles = Array.from(ev.clipboardData?.files ?? [])
    if (pastedFiles.length > 0) {
      ev.preventDefault()
      handleDroppedFiles(pastedFiles)
      return
    }
    const text = ev.clipboardData?.getData('text') ?? ''
    if (!text.trim()) return
    const rect = shellRef.current?.getBoundingClientRect()
    if (rect) {
      triggerSweep(440, rect.left + rect.width * 0.35, rect.top + rect.height * 0.5)
      fluidBus.emitImpulse({
        clientX: rect.left + rect.width * 0.5,
        clientY: rect.top + rect.height * 0.5,
        strength: 0.56,
      })
    } else {
      triggerSweep(440)
    }
    const res = validateVideoUrl(text)
    setValidation(res)
    if (res.status === 'invalid' && res.message) {
      setPhase({ kind: 'error', message: res.message })
    } else if (res.status === 'valid-platform' && res.message) {
      setPhase({ kind: 'info', message: res.message })
    } else {
      setPhase({ kind: 'idle' })
    }
  }

  const handleDroppedFiles = useCallback(
    (incoming: File[], clientX?: number, clientY?: number) => {
      const supported = incoming.filter(isSupportedMediaFile)
      const rect = shellRef.current?.getBoundingClientRect()
      const cx = clientX ?? (rect ? rect.left + rect.width * 0.5 : window.innerWidth * 0.5)
      const cy = clientY ?? (rect ? rect.top + rect.height * 0.5 : 260)

      fluidBus.emitImpulse({ clientX: cx, clientY: cy, strength: 0.92 })

      if (supported.length === 0) {
        setPhase({
          kind: 'error',
          message: 'Unsupported file format. Drop an MP4, MOV, MKV, WebM, MP3, WAV, or M4A file.',
        })
        return
      }

      const first = supported[0]
      setPhase({
        kind: 'file-ready',
        name: supported.length > 1 ? `${first.name} +${supported.length - 1}` : first.name,
        size: formatByteSize(first.size),
      })
      onOpenFiles(supported)
    },
    [onOpenFiles],
  )

  const handleDragOver = (ev: DragEvent<HTMLFormElement>) => {
    ev.preventDefault()
    ev.stopPropagation()
    setLocalDrag(true)
  }

  const handleDragLeave = (ev: DragEvent<HTMLFormElement>) => {
    const next = ev.relatedTarget as Node | null
    if (next && shellRef.current?.contains(next)) return
    setLocalDrag(false)
  }

  const handleDrop = (ev: DragEvent<HTMLFormElement>) => {
    ev.preventDefault()
    ev.stopPropagation()
    setLocalDrag(false)
    const dropped = Array.from(ev.dataTransfer?.files ?? [])
    if (dropped.length > 0) {
      handleDroppedFiles(dropped, ev.clientX, ev.clientY)
    }
  }

  const handleSubmit = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault()
    if (isBusy) return

    const trimmed = value.trim()
    if (!trimmed) {
      onBrowseFiles()
      return
    }

    const check = validateVideoUrl(trimmed)
    setValidation(check)

    if (check.status === 'invalid') {
      setPhase({
        kind: 'error',
        message: check.message || 'Enter a valid video URL or drop a local file.',
      })
      inputRef.current?.focus()
      return
    }

    if (check.status === 'valid-platform') {
      setPhase({
        kind: 'info',
        message:
          check.message ||
          'Browsers restrict direct cross-origin video downloads from this platform. Drop a local file or paste a direct .mp4 / .webm link.',
      })
      return
    }

    if (!check.normalizedUrl) return

    // Perform real local browser fetch of direct media URL with streaming progress
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setPhase({ kind: 'loading', label: 'Loading…' })

    const rect = shellRef.current?.getBoundingClientRect()
    if (rect) {
      fluidBus.emitImpulse({
        clientX: rect.left + rect.width * 0.5,
        clientY: rect.top + rect.height * 0.5,
        strength: 0.64,
      })
    }

    try {
      const response = await fetch(check.normalizedUrl, {
        signal: controller.signal,
        mode: 'cors',
      })
      if (!response.ok) {
        throw new Error(`Remote server returned HTTP ${response.status}.`)
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase()
      if (contentType.includes('text/html')) {
        throw new Error(
          'This URL points to a webpage rather than a direct media file. Paste a direct .mp4 / .webm link or drop a local video.',
        )
      }

      const totalBytes = Number(response.headers.get('content-length') || 0)
      const chunks: BlobPart[] = []
      let loadedBytes = 0

      if (response.body) {
        const reader = response.body.getReader()
        while (true) {
          const { done, value: chunk } = await reader.read()
          if (done) break
          if (chunk) {
            chunks.push(chunk)
            loadedBytes += chunk.byteLength
            if (totalBytes > 0) {
              const pct = Math.min(99, Math.round((loadedBytes / totalBytes) * 100))
              setPhase({ kind: 'loading', label: `${pct}%` })
            } else {
              setPhase({ kind: 'loading', label: formatByteSize(loadedBytes) })
            }
          }
        }
      } else {
        const buf = await response.arrayBuffer()
        chunks.push(buf)
        loadedBytes = buf.byteLength
      }

      const parsedUrl = new URL(check.normalizedUrl)
      const rawName = decodeURIComponent(parsedUrl.pathname.split('/').pop() || 'remote-clip.mp4')
      const safeName = /\.[a-z0-9]{2,5}$/i.test(rawName) ? rawName : `${rawName}.mp4`
      const mime = contentType.startsWith('video/') || contentType.startsWith('audio/')
        ? contentType.split(';')[0]
        : 'video/mp4'
      const file = new File(chunks, safeName, { type: mime })

      setPhase({
        kind: 'file-ready',
        name: file.name,
        size: formatByteSize(file.size || loadedBytes),
      })
      onOpenFiles([file])
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return
      const msg =
        err instanceof TypeError
          ? 'This host blocks browser cross-origin access (CORS). Download the file and drop it here to edit locally.'
          : err instanceof Error
            ? err.message
            : 'Could not load that link. Drop a local video file instead.'
      setPhase({ kind: 'error', message: msg })
    }
  }

  const showPlatformTag =
    !isDragOver &&
    value.trim().length > 0 &&
    (validation.status === 'valid-direct' || validation.status === 'valid-platform') &&
    validation.platformLabel

  const statusTone =
    phase.kind === 'error' || validation.status === 'invalid'
      ? 'is-invalid'
      : phase.kind === 'file-ready' || validation.status === 'valid-direct'
        ? 'is-valid'
        : ''

  return (
    <div className="ql-entry-shell">
      <form
        ref={shellRef}
        className={[
          'ql-entry-bar',
          focused ? 'is-focused' : '',
          sweeping ? 'is-sweeping' : '',
          typingPulse ? 'is-typing' : '',
          isDragOver ? 'is-drag' : '',
          statusTone,
        ]
          .filter(Boolean)
          .join(' ')}
        onPointerDown={handleContainerPointerDown}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onSubmit={handleSubmit}
        noValidate
      >
        <span className="ql-entry-perimeter" aria-hidden="true" />
        <span className="ql-entry-glow" aria-hidden="true" />

        <div className="ql-entry-inner">
          {isDragOver ? (
            <div className="ql-entry-drop-state" role="status" aria-live="polite">
              <UploadSimple size={18} weight="bold" className="ql-entry-drop-icon" />
              <span className="ql-entry-drop-copy">
                <strong>Drop video to open locally</strong>
                <span className="ql-entry-drop-sub">MP4, MOV, MKV, WebM</span>
              </span>
            </div>
          ) : phase.kind === 'file-ready' ? (
            <div className="ql-entry-file-state" role="status" aria-live="polite">
              <FilmStrip size={17} weight="bold" />
              <span className="ql-entry-file-name">{phase.name}</span>
              <span className="ql-entry-file-size tabular">{phase.size}</span>
            </div>
          ) : (
            <>
              <span className="ql-entry-leading-icon" aria-hidden="true">
                <LinkSimple size={17} weight="regular" />
              </span>
              <input
                ref={inputRef}
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={value}
                onChange={(ev) => handleChange(ev.target.value)}
                onPaste={handlePaste}
                placeholder="Paste link or drop video"
                aria-label="Paste video link or drop a video file"
                aria-invalid={phase.kind === 'error' || validation.status === 'invalid'}
                aria-describedby="ql-entry-feedback"
              />
              {showPlatformTag && (
                <span
                  className={`ql-entry-platform${validation.status === 'valid-direct' ? ' is-direct' : ''}`}
                >
                  {validation.status === 'valid-direct' && (
                    <CheckCircle size={13} weight="fill" aria-hidden="true" />
                  )}
                  <span>{validation.platformLabel}</span>
                </span>
              )}
            </>
          )}

          <button
            type="submit"
            className={`ql-entry-open${isBusy ? ' is-busy' : ''}`}
            disabled={isBusy}
            aria-busy={isBusy}
            onPointerDown={(ev) => {
              spawnButtonRipple(ev.currentTarget, ev.clientX, ev.clientY)
            }}
          >
            {isBusy ? (
              <>
                <CircleNotch size={15} weight="bold" className="ql-spin" aria-hidden="true" />
                <span className="tabular">{phase.label}</span>
              </>
            ) : (
              <span>Open</span>
            )}
          </button>
        </div>
      </form>

      <div id="ql-entry-feedback" className="ql-entry-feedback" role="status" aria-live="polite">
        {phase.kind === 'error' && (
          <p className="ql-entry-msg is-error">
            <WarningCircle size={15} weight="fill" aria-hidden="true" />
            <span>{phase.message}</span>
            <button type="button" className="ql-entry-msg-action" onClick={onBrowseFiles}>
              <FolderOpen size={13} weight="bold" aria-hidden="true" />
              <span>Upload file</span>
            </button>
          </p>
        )}
        {phase.kind === 'info' && (
          <p className="ql-entry-msg is-info">
            <WarningCircle size={15} weight="regular" aria-hidden="true" />
            <span>{phase.message}</span>
            <button type="button" className="ql-entry-msg-action" onClick={onBrowseFiles}>
              <FolderOpen size={13} weight="bold" aria-hidden="true" />
              <span>Upload file</span>
            </button>
          </p>
        )}
        {phase.kind === 'idle' && validation.status === 'valid-direct' && validation.message && (
          <p className="ql-entry-msg is-valid">
            <CheckCircle size={15} weight="fill" aria-hidden="true" />
            <span>{validation.message}</span>
          </p>
        )}
      </div>
    </div>
  )
}
