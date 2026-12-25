export type TranscriptionPhase = 'idle' | 'prepare' | 'setup' | 'transcribe' | 'finalize' | 'done' | 'error'

export interface TranscriptionProgressEvent {
  jobId: string
  phase: Exclude<TranscriptionPhase, 'idle' | 'done' | 'error'>
  progress?: number
  fileKey?: string
  loadedBytes?: number
  totalBytes?: number
  label?: string
  sublabel?: string
}

export interface TranscriptionProgressState {
  jobId: string | null
  active: boolean
  phase: TranscriptionPhase
  percent: number
  label: string
  sublabel: string
  error: string | null
  files: Record<string, { loaded: number; total: number }>
}

const PHASE_RANGES: Record<Exclude<TranscriptionPhase, 'idle' | 'done' | 'error'>, [number, number]> = {
  prepare: [0, 15],
  setup: [15, 40],
  transcribe: [40, 95],
  finalize: [95, 100],
}

const DEFAULT_PHASE_LABELS: Record<Exclude<TranscriptionPhase, 'idle' | 'done' | 'error'>, string> = {
  prepare: 'Preparing audio…',
  setup: 'Setting up on-device engine…',
  transcribe: 'Transcribing speech…',
  finalize: 'Finalizing captions…',
}

const TECHNICAL_TOKEN_RE =
  /\.(onnx|wasm|bin|json|txt|safetensors|model)\b|\b(q8|fp16|int8|quantized|onnx|wasm|xenova|encoder_model|decoder_model)\b|\/+/i

export function sanitizeProgressLabel(
  raw: string | undefined,
  phase: Exclude<TranscriptionPhase, 'idle' | 'done' | 'error'>,
): string {
  const trimmed = (raw ?? '').trim()
  if (!trimmed || TECHNICAL_TOKEN_RE.test(trimmed)) {
    return DEFAULT_PHASE_LABELS[phase]
  }
  return trimmed
}

export function createInitialTranscriptionState(): TranscriptionProgressState {
  return {
    jobId: null,
    active: false,
    phase: 'idle',
    percent: 0,
    label: '',
    sublabel: '',
    error: null,
    files: {},
  }
}

export function startTranscriptionState(
  jobId: string,
  sublabel = 'On-device · Private',
): TranscriptionProgressState {
  return {
    jobId,
    active: true,
    phase: 'prepare',
    percent: 2,
    label: DEFAULT_PHASE_LABELS.prepare,
    sublabel,
    error: null,
    files: {},
  }
}

export function reduceTranscriptionProgress(
  state: TranscriptionProgressState,
  event: TranscriptionProgressEvent,
): TranscriptionProgressState {
  if (!state.active || state.jobId !== event.jobId) {
    return state
  }

  const [rangeStart, rangeEnd] = PHASE_RANGES[event.phase]
  const nextFiles = { ...state.files }
  let phaseFraction =
    typeof event.progress === 'number' && Number.isFinite(event.progress)
      ? Math.max(0, Math.min(1, event.progress))
      : undefined

  if (event.phase === 'setup' && event.fileKey) {
    const prev = nextFiles[event.fileKey] ?? { loaded: 0, total: 100 }
    const total =
      typeof event.totalBytes === 'number' && event.totalBytes > 0 ? event.totalBytes : prev.total
    const loaded =
      typeof event.loadedBytes === 'number' && event.loadedBytes >= 0
        ? Math.min(total, Math.max(prev.loaded, event.loadedBytes))
        : typeof phaseFraction === 'number'
          ? Math.max(prev.loaded, phaseFraction * total)
          : prev.loaded
    nextFiles[event.fileKey] = { loaded, total }

    let sumLoaded = 0
    let sumTotal = 0
    for (const entry of Object.values(nextFiles)) {
      sumLoaded += entry.loaded
      sumTotal += Math.max(1, entry.total)
    }
    phaseFraction = sumTotal > 0 ? Math.max(0, Math.min(1, sumLoaded / sumTotal)) : 0
  }

  const rawPercent =
    phaseFraction !== undefined
      ? rangeStart + (rangeEnd - rangeStart) * phaseFraction
      : Math.max(state.percent, rangeStart)

  const monotonicPercent = Math.min(99, Math.max(state.percent, Math.round(rawPercent)))

  return {
    ...state,
    phase: event.phase,
    percent: monotonicPercent,
    label: sanitizeProgressLabel(event.label, event.phase),
    sublabel: event.sublabel ?? state.sublabel,
    files: nextFiles,
  }
}

type Listener = () => void

class TranscriptionProgressStore {
  private state: TranscriptionProgressState = createInitialTranscriptionState()
  private listeners = new Set<Listener>()
  private cancelFn: (() => void) | null = null
  private hideTimer: ReturnType<typeof setTimeout> | null = null

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = (): TranscriptionProgressState => this.state

  private emit() {
    for (const l of this.listeners) l()
  }

  private clearHideTimer() {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer)
      this.hideTimer = null
    }
  }

  start(jobId: string, onCancel: () => void, sublabel = 'On-device · Private') {
    this.clearHideTimer()
    this.cancelFn = onCancel
    this.state = startTranscriptionState(jobId, sublabel)
    this.emit()
  }

  update(event: TranscriptionProgressEvent) {
    const next = reduceTranscriptionProgress(this.state, event)
    if (
      next === this.state ||
      (next.percent === this.state.percent &&
        next.phase === this.state.phase &&
        next.label === this.state.label &&
        next.sublabel === this.state.sublabel)
    ) {
      this.state = next
      return
    }
    this.state = next
    this.emit()
  }

  complete(jobId: string) {
    if (this.state.jobId !== jobId) return
    this.clearHideTimer()
    this.cancelFn = null
    this.state = {
      ...this.state,
      active: false,
      phase: 'done',
      percent: 100,
      label: 'Captions ready',
      error: null,
    }
    this.emit()
    this.hideTimer = setTimeout(() => {
      if (this.state.jobId === jobId && this.state.phase === 'done') {
        this.state = createInitialTranscriptionState()
        this.emit()
      }
    }, 1200)
  }

  fail(jobId: string, message: string) {
    if (this.state.jobId !== jobId) return
    this.clearHideTimer()
    this.cancelFn = null
    this.state = {
      ...this.state,
      active: false,
      phase: 'error',
      label: 'Transcription stopped',
      error: message,
    }
    this.emit()
    this.hideTimer = setTimeout(() => {
      if (this.state.jobId === jobId && this.state.phase === 'error') {
        this.state = createInitialTranscriptionState()
        this.emit()
      }
    }, 4000)
  }

  cancel() {
    const fn = this.cancelFn
    this.cancelFn = null
    this.clearHideTimer()
    this.state = createInitialTranscriptionState()
    this.emit()
    fn?.()
  }

  dismiss() {
    this.clearHideTimer()
    this.cancelFn = null
    this.state = createInitialTranscriptionState()
    this.emit()
  }
}

export const transcriptionProgressStore = new TranscriptionProgressStore()
