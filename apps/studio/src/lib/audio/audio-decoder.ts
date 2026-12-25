import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from 'mediabunny';
import { read, remove, store } from '../../../../../packages/storage';
import {
  computeIntegratedLufs,
  computeWaveformPeaks,
  detectBeatsFromMono,
} from './analysis-core';
import type { AudioWorkerRequest, AudioWorkerResponse } from './audio-analysis.worker';
import type {
  AudioAsset,
  SerializedAudioAssetMeta,
  WaveformPeaks,
} from './types';

let sharedDecodeCtx: AudioContext | null = null;

export function getDecodeAudioContext(): AudioContext {
  if (typeof window === 'undefined') {
    throw new Error('Web Audio API is only available in the browser.');
  }
  if (!sharedDecodeCtx || sharedDecodeCtx.state === 'closed') {
    const AudioCtx = window.AudioContext;
    sharedDecodeCtx = new AudioCtx();
  }
  return sharedDecodeCtx;
}

class AudioAnalysisWorkerClient {
  private worker: Worker | null = null;
  private reqId = 0;
  private pending = new Map<
    number,
    { resolve: (res: AudioWorkerResponse) => void; reject: (err: Error) => void }
  >();

  private getWorker(): Worker | null {
    if (typeof window === 'undefined' || typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;
    try {
      const worker = new Worker('/runtime/audio-analysis.js');
      worker.onmessage = (event: MessageEvent<AudioWorkerResponse>) => {
        const res = event.data;
        const entry = this.pending.get(res.id);
        if (!entry) return;
        this.pending.delete(res.id);
        if (res.type === 'error') {
          entry.reject(new Error(res.message));
        } else {
          entry.resolve(res);
        }
      };
      worker.onerror = () => {
        for (const [, entry] of this.pending) {
          entry.reject(new Error('Audio analysis worker crashed'));
        }
        this.pending.clear();
        this.worker = null;
      };
      this.worker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  async analyze(
    channels: Float32Array[],
    sampleRate: number,
    duration: number,
    includeBeats: boolean,
  ): Promise<{ peaks: WaveformPeaks; integratedLufs: number }> {
    const worker = this.getWorker();
    if (!worker) {
      return {
        peaks: computeWaveformPeaks(channels, sampleRate, duration, includeBeats),
        integratedLufs: computeIntegratedLufs(channels, sampleRate),
      };
    }

    const cloned = channels.map((c) => new Float32Array(c));
    const transfers = cloned.map((c) => c.buffer);
    const id = ++this.reqId;

    return new Promise((resolve) => {
      this.pending.set(id, {
        resolve: (res) => {
          if (res.type === 'analyze') {
            resolve({ peaks: res.peaks, integratedLufs: res.integratedLufs });
          } else {
            resolve({
              peaks: computeWaveformPeaks(channels, sampleRate, duration, includeBeats),
              integratedLufs: computeIntegratedLufs(channels, sampleRate),
            });
          }
        },
        reject: () => {
          resolve({
            peaks: computeWaveformPeaks(channels, sampleRate, duration, includeBeats),
            integratedLufs: computeIntegratedLufs(channels, sampleRate),
          });
        },
      });
      const req: AudioWorkerRequest = {
        id,
        type: 'analyze',
        channels: cloned,
        sampleRate,
        duration,
        includeBeats,
      };
      worker.postMessage(req, transfers);
    });
  }

  async measureLufs(channels: Float32Array[], sampleRate: number): Promise<number> {
    const worker = this.getWorker();
    if (!worker) {
      return computeIntegratedLufs(channels, sampleRate);
    }
    const cloned = channels.map((c) => new Float32Array(c));
    const transfers = cloned.map((c) => c.buffer);
    const id = ++this.reqId;

    return new Promise((resolve) => {
      this.pending.set(id, {
        resolve: (res) => {
          resolve(res.type === 'lufs' ? res.integratedLufs : computeIntegratedLufs(channels, sampleRate));
        },
        reject: () => {
          resolve(computeIntegratedLufs(channels, sampleRate));
        },
      });
      const req: AudioWorkerRequest = { id, type: 'lufs', channels: cloned, sampleRate };
      worker.postMessage(req, transfers);
    });
  }

  async detectBeats(mono: Float32Array, sampleRate: number): Promise<number[]> {
    const worker = this.getWorker();
    if (!worker) {
      return detectBeatsFromMono(mono, sampleRate);
    }
    const copy = new Float32Array(mono);
    const id = ++this.reqId;

    return new Promise((resolve) => {
      this.pending.set(id, {
        resolve: (res) => {
          resolve(res.type === 'beats' ? res.beatTimestamps : detectBeatsFromMono(mono, sampleRate));
        },
        reject: () => {
          resolve(detectBeatsFromMono(mono, sampleRate));
        },
      });
      const req: AudioWorkerRequest = { id, type: 'beats', mono: copy, sampleRate };
      worker.postMessage(req, [copy.buffer]);
    });
  }
}

export const audioAnalysisClient = new AudioAnalysisWorkerClient();

export function extractChannelsFromBuffer(buffer: AudioBuffer): Float32Array[] {
  const count = Math.min(2, Math.max(1, buffer.numberOfChannels));
  const out: Float32Array[] = [];
  for (let ch = 0; ch < count; ch++) {
    out.push(new Float32Array(buffer.getChannelData(ch)));
  }
  return out;
}

export function encodeChannelsToWav(channels: Float32Array[], sampleRate: number): Blob {
  const numChannels = Math.max(1, channels.length);
  const numFrames = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] ?? 0));
      view.setInt16(offset, sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff), true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export function encodeAudioBufferToWav(audioBuffer: AudioBuffer): Blob {
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
    channels.push(audioBuffer.getChannelData(ch));
  }
  return encodeChannelsToWav(channels, audioBuffer.sampleRate);
}

export async function decodeBlobWithMediabunny(
  blob: Blob,
  startSec = 0,
  endSec?: number,
): Promise<AudioBuffer> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const audioTrack = await input.getPrimaryAudioTrack();
    if (!audioTrack) {
      throw new Error('This media file does not contain an audio track.');
    }
    const sink = new AudioSampleSink(audioTrack);
    const chunks: Float32Array[][] = [];
    let sampleRate = audioTrack.sampleRate || 48000;
    let numChannels = Math.min(2, Math.max(1, audioTrack.numberOfChannels || 2));
    let totalFrames = 0;

    for await (const sample of sink.samples(startSec, endSec)) {
      try {
        sampleRate = sample.sampleRate || sampleRate;
        numChannels = Math.min(2, Math.max(1, sample.numberOfChannels || numChannels));
        const frames = sample.numberOfFrames;
        if (frames > 0) {
          const perCh: Float32Array[] = [];
          for (let ch = 0; ch < numChannels; ch++) {
            const plane = new Float32Array(frames);
            sample.copyTo(plane, { planeIndex: ch, format: 'f32-planar' });
            perCh.push(plane);
          }
          chunks.push(perCh);
          totalFrames += frames;
        }
      } finally {
        sample.close();
      }
    }

    if (totalFrames === 0) {
      throw new Error('No decodable audio samples were found in this file.');
    }

    const ctx = getDecodeAudioContext();
    const out = ctx.createBuffer(numChannels, totalFrames, sampleRate);
    for (let ch = 0; ch < numChannels; ch++) {
      const dest = out.getChannelData(ch);
      let cursor = 0;
      for (const chunk of chunks) {
        const src = chunk[ch] ?? chunk[0];
        dest.set(src, cursor);
        cursor += src.length;
      }
    }
    return out;
  } finally {
    input.dispose();
  }
}

export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const ctx = getDecodeAudioContext();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    return await ctx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    return await decodeBlobWithMediabunny(blob);
  }
}

export async function importAudioBlob(params: {
  blob: Blob;
  name: string;
  mimeType?: string;
  includeBeats?: boolean;
  sourceVideoClipId?: string;
}): Promise<{ asset: AudioAsset; buffer: AudioBuffer }> {
  const buffer = await decodeAudioBlob(params.blob);
  const id = `aasset-${crypto.randomUUID().slice(0, 10)}`;
  const storageKey = `audio-${id}`;
  await store(storageKey, params.blob);

  const channels = extractChannelsFromBuffer(buffer);
  const { peaks, integratedLufs } = await audioAnalysisClient.analyze(
    channels,
    buffer.sampleRate,
    buffer.duration,
    params.includeBeats ?? true,
  );

  const asset: AudioAsset = {
    id,
    name: params.name,
    mimeType: params.mimeType || params.blob.type || 'audio/wav',
    duration: buffer.duration,
    sampleRate: buffer.sampleRate,
    channels: buffer.numberOfChannels,
    storageKey,
    peaks,
    integratedLufs,
    sourceVideoClipId: params.sourceVideoClipId,
  };
  return { asset, buffer };
}

export async function createAudioAssetFromBuffer(params: {
  buffer: AudioBuffer;
  name: string;
  includeBeats?: boolean;
  sourceVideoClipId?: string;
  existingId?: string;
}): Promise<{ asset: AudioAsset; buffer: AudioBuffer }> {
  const wavBlob = encodeAudioBufferToWav(params.buffer);
  const id = params.existingId ?? `aasset-${crypto.randomUUID().slice(0, 10)}`;
  const storageKey = `audio-${id}`;
  await store(storageKey, wavBlob);

  const channels = extractChannelsFromBuffer(params.buffer);
  const { peaks, integratedLufs } = await audioAnalysisClient.analyze(
    channels,
    params.buffer.sampleRate,
    params.buffer.duration,
    params.includeBeats ?? false,
  );

  const asset: AudioAsset = {
    id,
    name: params.name,
    mimeType: 'audio/wav',
    duration: params.buffer.duration,
    sampleRate: params.buffer.sampleRate,
    channels: params.buffer.numberOfChannels,
    storageKey,
    peaks,
    integratedLufs,
    sourceVideoClipId: params.sourceVideoClipId,
  };
  return { asset, buffer: params.buffer };
}

export async function extractAudioFromVideoBlob(
  videoBlob: Blob,
  videoName: string,
  sourceVideoClipId: string,
): Promise<{ asset: AudioAsset; buffer: AudioBuffer }> {
  const buffer = await decodeBlobWithMediabunny(videoBlob);
  const cleanName = `${videoName.replace(/\.[^.]+$/, '')} (Detached Audio)`;
  return createAudioAssetFromBuffer({
    buffer,
    name: cleanName,
    includeBeats: false,
    sourceVideoClipId,
  });
}

export async function hydrateStoredAudioAsset(
  meta: SerializedAudioAssetMeta,
): Promise<{ asset: AudioAsset; buffer: AudioBuffer } | null> {
  try {
    const blob = await read(meta.storageKey);
    if (!blob) return null;
    const buffer = await decodeAudioBlob(blob);
    const channels = extractChannelsFromBuffer(buffer);
    const includeBeats = !meta.beatTimestamps || meta.beatTimestamps.length === 0;
    const { peaks, integratedLufs } = await audioAnalysisClient.analyze(
      channels,
      buffer.sampleRate,
      buffer.duration,
      includeBeats,
    );
    if (meta.beatTimestamps && meta.beatTimestamps.length > 0) {
      peaks.beatTimestamps = [...meta.beatTimestamps];
    }
    const asset: AudioAsset = {
      id: meta.id,
      name: meta.name,
      mimeType: meta.mimeType,
      duration: buffer.duration,
      sampleRate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
      storageKey: meta.storageKey,
      peaks,
      integratedLufs: meta.integratedLufs ?? integratedLufs,
      sourceVideoClipId: meta.sourceVideoClipId,
    };
    return { asset, buffer };
  } catch {
    return null;
  }
}

export async function deleteStoredAudioAsset(storageKey: string): Promise<void> {
  await remove(storageKey).catch(() => {});
}
