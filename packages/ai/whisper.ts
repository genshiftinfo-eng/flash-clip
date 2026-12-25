import { pipeline, env } from '@huggingface/transformers'

env.allowLocalModels = false
env.useBrowserCache = true
const wasm = env.backends.onnx.wasm!
wasm.wasmPaths = new URL('/runtime/', location.href).href
wasm.numThreads = 1

type TransformerProgressEvent = {
  status: string
  progress?: number
  file?: string
  loaded?: number
  total?: number
}

self.onmessage = async ({ data: { audio, language, model } }) => {
  let ticker: ReturnType<typeof setInterval> | null = null
  const lastPostByFile = new Map<string, { time: number; pct: number }>()

  try {
    postMessage({
      status: 'Setting up on-device engine…',
      fraction: 0.02,
      detail: { phase: 'setup', sublabel: 'On-device · Private' },
    })

    const transcribe = await pipeline('automatic-speech-recognition', model, {
      device: 'wasm',
      dtype: 'q8',
      progress_callback: (event: TransformerProgressEvent) => {
        const fileKey = event.file || 'engine'
        if (event.status === 'done') {
          const total = typeof event.total === 'number' && event.total > 0 ? event.total : 100
          postMessage({
            status: 'Setting up on-device engine…',
            fraction: 1,
            detail: {
              phase: 'setup',
              fileKey,
              loadedBytes: total,
              totalBytes: total,
              sublabel: 'On-device · Private',
            },
          })
          return
        }
        if (event.status !== 'progress') return

        const pct = typeof event.progress === 'number' ? Math.max(0, Math.min(100, event.progress)) : 0
        const now = Date.now()
        const prev = lastPostByFile.get(fileKey)
        if (prev && now - prev.time < 150 && Math.abs(pct - prev.pct) < 1 && pct < 100) {
          return
        }
        lastPostByFile.set(fileKey, { time: now, pct })

        postMessage({
          status: 'Setting up on-device engine…',
          fraction: pct / 100,
          detail: {
            phase: 'setup',
            fileKey,
            loadedBytes: typeof event.loaded === 'number' ? event.loaded : undefined,
            totalBytes: typeof event.total === 'number' ? event.total : undefined,
            sublabel: 'On-device · Private',
          },
        })
      },
    })

    const audioDurationSec =
      audio instanceof Float32Array && audio.length > 0 ? Math.max(1, audio.length / 16000) : 15
    const estimatedMs = Math.max(4000, audioDurationSec * 1200)
    const startedAt = Date.now()

    postMessage({
      status: 'Transcribing speech…',
      fraction: 0.04,
      detail: { phase: 'transcribe', sublabel: 'On-device · Private' },
    })

    ticker = setInterval(() => {
      const elapsed = Date.now() - startedAt
      const smoothFraction = Math.min(0.92, 0.04 + 0.88 * (elapsed / (elapsed + estimatedMs)))
      postMessage({
        status: 'Transcribing speech…',
        fraction: smoothFraction,
        detail: { phase: 'transcribe', sublabel: 'On-device · Private' },
      })
    }, 500)

    const response = await transcribe(audio, {
      return_timestamps: 'word',
      language: language === 'auto' ? undefined : language,
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
    })

    postMessage({
      status: 'Finalizing captions…',
      fraction: 0.9,
      detail: { phase: 'finalize', sublabel: 'On-device · Private' },
    })

    const out = Array.isArray(response) ? response[0] : response
    postMessage({
      result: out.chunks?.map((c) => ({ text: c.text, start: c.timestamp[0], end: c.timestamp[1] })) ?? [],
    })
  } catch (e) {
    console.debug('[qlipix-whisper]', e)
    postMessage({
      error: 'On-device transcription could not run. Check model access and available device memory.',
    })
  } finally {
    if (ticker) {
      clearInterval(ticker)
    }
  }
}
