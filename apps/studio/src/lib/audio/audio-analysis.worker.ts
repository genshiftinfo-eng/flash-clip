import {
  computeIntegratedLufs,
  computeWaveformPeaks,
  detectBeatsFromMono,
} from './analysis-core';
import type { WaveformPeaks } from './types';

export type AudioWorkerRequest =
  | {
      id: number;
      type: 'analyze';
      channels: Float32Array[];
      sampleRate: number;
      duration: number;
      includeBeats: boolean;
    }
  | {
      id: number;
      type: 'lufs';
      channels: Float32Array[];
      sampleRate: number;
    }
  | {
      id: number;
      type: 'beats';
      mono: Float32Array;
      sampleRate: number;
    };

export type AudioWorkerResponse =
  | {
      id: number;
      type: 'analyze';
      peaks: WaveformPeaks;
      integratedLufs: number;
    }
  | {
      id: number;
      type: 'lufs';
      integratedLufs: number;
    }
  | {
      id: number;
      type: 'beats';
      beatTimestamps: number[];
    }
  | {
      id: number;
      type: 'error';
      message: string;
    };

const workerSelf = globalThis as unknown as {
  onmessage: ((event: MessageEvent<AudioWorkerRequest>) => void) | null;
  postMessage: (message: AudioWorkerResponse, transfer?: Transferable[]) => void;
};

if (typeof workerSelf.postMessage === 'function') {
  workerSelf.onmessage = (event: MessageEvent<AudioWorkerRequest>) => {
    const req = event.data;
    try {
      if (req.type === 'analyze') {
        const peaks = computeWaveformPeaks(
          req.channels,
          req.sampleRate,
          req.duration,
          req.includeBeats,
        );
        const integratedLufs = computeIntegratedLufs(req.channels, req.sampleRate);
        const res: AudioWorkerResponse = {
          id: req.id,
          type: 'analyze',
          peaks,
          integratedLufs,
        };
        workerSelf.postMessage(res, [
          peaks.lodLow.buffer as ArrayBuffer,
          peaks.lodMed.buffer as ArrayBuffer,
          peaks.lodHigh.buffer as ArrayBuffer,
          peaks.rmsEnvelope.buffer as ArrayBuffer,
        ]);
        return;
      }

      if (req.type === 'lufs') {
        const integratedLufs = computeIntegratedLufs(req.channels, req.sampleRate);
        workerSelf.postMessage({ id: req.id, type: 'lufs', integratedLufs });
        return;
      }

      if (req.type === 'beats') {
        const beatTimestamps = detectBeatsFromMono(req.mono, req.sampleRate);
        workerSelf.postMessage({ id: req.id, type: 'beats', beatTimestamps });
      }
    } catch (err) {
      workerSelf.postMessage({
        id: req.id,
        type: 'error',
        message: err instanceof Error ? err.message : 'Audio analysis worker error',
      });
    }
  };
}
