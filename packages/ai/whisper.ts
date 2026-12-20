import { pipeline, env } from '@huggingface/transformers'
env.allowLocalModels = false
env.useBrowserCache = true
const wasm = env.backends.onnx.wasm!
wasm.wasmPaths = new URL('/runtime/', location.href).href
wasm.numThreads = 1
self.onmessage = async ({ data: { audio, language, model } }) => {
  try {
    const transcribe = await pipeline('automatic-speech-recognition', model, {
      device: 'wasm',
      dtype: 'q8',
      progress_callback: (event: { status: string; progress?: number; file?: string }) => {
        if (event.status === 'progress')
          postMessage({ status: 'Loading ' + event.file, fraction: (event.progress || 0) / 100 })
      },
    })
    postMessage({ status: 'Transcribing locally' })
    const response = await transcribe(audio, {
      return_timestamps: 'word',
      language: language === 'auto' ? undefined : language,
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
    })
    const out = Array.isArray(response) ? response[0] : response
    postMessage({
      result: out.chunks?.map((c) => ({ text: c.text, start: c.timestamp[0], end: c.timestamp[1] })) ?? [],
    })
  } catch (e) {
    postMessage({ error: 'Local Whisper could not run. Check model access and device memory. ' + String(e) })
  }
}
