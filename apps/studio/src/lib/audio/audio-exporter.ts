import type { Edit, Render } from '../../../../../packages/shared/model';
import {
  decodeBlobWithMediabunny,
  encodeAudioBufferToWav,
  hydrateStoredAudioAsset,
} from './audio-decoder';
import { buildAudioGraph } from './audio-graph';
import { audioEngineStore } from './audio-store';
import type { AudioAsset, AudioClip, AudioTrack, DuckingConfig } from './types';
import { DEFAULT_DUCKING_CONFIG } from './types';

export const EXPORT_AUDIO_SAMPLE_RATE = 48000;

export function hasMultiTrackAudioClips(edit: Edit | undefined): boolean {
  return Boolean(edit?.multiTrackAudio && edit.multiTrackAudio.clips.length > 0);
}

export async function renderMultiTrackMixdownWav(params: {
  sourceVideoBlob: Blob;
  config: Render;
  onProgress?: (status: string, fraction?: number) => void;
}): Promise<Blob | undefined> {
  const { sourceVideoBlob, config, onProgress } = params;
  const edit = config.edit;
  const serialized = edit.multiTrackAudio;
  if (!serialized || serialized.clips.length === 0) return undefined;
  if (config.format === 'Copy') return undefined;

  onProgress?.('Mixing multi-track audio', 0.08);

  const rangeStart = config.joined ? 0 : Math.max(0, edit.range.start);
  const totalDuration = config.joined
    ? Math.max(
        0.1,
        edit.clips.reduce((acc, c) => acc + Math.max(0, c.end - c.start), 0),
      )
    : Math.max(0.1, edit.range.end - edit.range.start);
  const rangeEnd = rangeStart + totalDuration;

  const assetsMap = new Map<string, AudioAsset>(audioEngineStore.getAssets());
  const buffersMap = new Map<string, AudioBuffer>(audioEngineStore.getBuffersMap());

  for (const meta of serialized.assets) {
    if (!assetsMap.has(meta.id) || !buffersMap.has(meta.id)) {
      const hydrated = await hydrateStoredAudioAsset(meta);
      if (hydrated) {
        assetsMap.set(hydrated.asset.id, hydrated.asset);
        buffersMap.set(hydrated.asset.id, hydrated.buffer);
        audioEngineStore.addAsset(hydrated.asset, hydrated.buffer);
      }
    }
  }

  let sourceVideoAudio: {
    buffer: AudioBuffer;
    segments: { sourceStart: number; timelineStart: number; duration: number; volume?: number }[];
  } | null = null;

  if (!edit.muted && config.asset.info.audio) {
    try {
      onProgress?.('Decoding video audio for mixdown', 0.14);
      const vidBuf = await decodeBlobWithMediabunny(sourceVideoBlob);
      if (config.joined && edit.clips.length > 0) {
        let cursor = 0;
        const segments = edit.clips.map((c) => {
          const dur = Math.max(0, c.end - c.start);
          const seg = { sourceStart: c.start, timelineStart: cursor, duration: dur, volume: 1 };
          cursor += dur;
          return seg;
        });
        sourceVideoAudio = { buffer: vidBuf, segments };
      } else {
        sourceVideoAudio = {
          buffer: vidBuf,
          segments: [{ sourceStart: rangeStart, timelineStart: 0, duration: totalDuration, volume: 1 }],
        };
      }
    } catch {
      sourceVideoAudio = null;
    }
  }

  onProgress?.('Rendering offline audio graph', 0.22);
  const totalFrames = Math.max(1, Math.ceil(totalDuration * EXPORT_AUDIO_SAMPLE_RATE));
  const offlineCtx = new OfflineAudioContext(2, totalFrames, EXPORT_AUDIO_SAMPLE_RATE);

  const tracks: AudioTrack[] = serialized.tracks;
  const clips: AudioClip[] = serialized.clips;
  const duckingConfig: DuckingConfig = {
    ...DEFAULT_DUCKING_CONFIG,
    ...(serialized.duckingConfig ?? {}),
  };

  buildAudioGraph(offlineCtx, {
    tracks,
    clips,
    assets: assetsMap,
    buffers: buffersMap,
    duckingConfig,
    startTime: rangeStart,
    endTime: rangeEnd,
    contextStartTime: 0,
    playbackSpeed: 1,
    masterVolume: 1,
    includeAnalyser: false,
    sourceVideoAudio,
  });

  const renderedBuffer = await offlineCtx.startRendering();
  onProgress?.('Encoding audio mixdown', 0.28);
  return encodeAudioBufferToWav(renderedBuffer);
}
