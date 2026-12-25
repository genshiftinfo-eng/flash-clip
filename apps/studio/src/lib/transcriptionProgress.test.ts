import test from 'node:test'
import assert from 'node:assert/strict'
import {
  reduceTranscriptionProgress,
  sanitizeProgressLabel,
  startTranscriptionState,
} from './transcriptionProgress'

test('multi-file ONNX shard downloads stay strictly monotonic and never jump backwards', () => {
  let s = startTranscriptionState('job-1')
  const seq = [
    { jobId: 'job-1', phase: 'setup' as const, fileKey: 'onnx/encoder_model_quantized.onnx', loadedBytes: 40, totalBytes: 100, label: 'Loading onnx/encoder_model_quantized.onnx' },
    { jobId: 'job-1', phase: 'setup' as const, fileKey: 'onnx/encoder_model_quantized.onnx', loadedBytes: 100, totalBytes: 100 },
    { jobId: 'job-1', phase: 'setup' as const, fileKey: 'onnx/decoder_model_merged_q8.onnx', loadedBytes: 10, totalBytes: 200 },
    { jobId: 'job-1', phase: 'setup' as const, fileKey: 'onnx/decoder_model_merged_q8.onnx', loadedBytes: 200, totalBytes: 200 },
    { jobId: 'job-1', phase: 'transcribe' as const, progress: 0.4 },
    { jobId: 'job-1', phase: 'transcribe' as const, progress: 0.1 },
    { jobId: 'job-1', phase: 'finalize' as const, progress: 0.8 },
  ]
  let prev = s.percent
  for (const ev of seq) {
    s = reduceTranscriptionProgress(s, ev)
    assert.ok(s.percent >= prev, `expected monotonic progress ${s.percent} >= ${prev}`)
    assert.ok(!/\.onnx|q8|encoder_model/i.test(s.label), `raw technical label leaked: ${s.label}`)
    prev = s.percent
  }
})

test('ignores stale jobId events and sanitizes technical filenames', () => {
  const s = startTranscriptionState('job-2')
  const same = reduceTranscriptionProgress(s, { jobId: 'job-1', phase: 'transcribe', progress: 0.9 })
  assert.equal(same, s)
  assert.equal(sanitizeProgressLabel('Loading onnx/decoder_model_merged_q8.onnx', 'setup'), 'Setting up on-device engine…')
})
