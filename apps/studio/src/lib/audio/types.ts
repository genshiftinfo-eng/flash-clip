export type AudioTrackRole = 'video-extracted' | 'voice' | 'music' | 'sfx';

export type VoicePreset =
  | 'flat'
  | 'podcast-pro'
  | 'broadcast-warmth'
  | 'crisp-narration'
  | 'radio-lofi';

export type FadeCurve = 'linear' | 'equal-power';

export interface WaveformPeaks {
  lodLow: Float32Array;
  lodMed: Float32Array;
  lodHigh: Float32Array;
  rmsEnvelope: Float32Array;
  beatTimestamps: number[];
}

export interface AudioAsset {
  id: string;
  name: string;
  mimeType: string;
  duration: number;
  sampleRate: number;
  channels: number;
  storageKey: string;
  peaks: WaveformPeaks;
  integratedLufs?: number;
  sourceVideoClipId?: string;
}

export interface AudioTrack {
  id: string;
  name: string;
  role: AudioTrackRole;
  volume: number;
  muted: boolean;
  solo: boolean;
  locked: boolean;
  autoDuckTarget: boolean;
  order: number;
}

export interface AudioDSPSettings {
  preset: VoicePreset;
  highPassHz: number;
  presenceDb: number;
  deEssDb: number;
  compressorEnabled: boolean;
  compressorThresholdDb: number;
  compressorRatio: number;
  normalizeLufs: -14 | -16 | null;
  computedNormalizeGain: number;
  radioLowPassHz?: number;
}

export interface AudioClip {
  id: string;
  trackId: string;
  assetId: string;
  startTime: number;
  duration: number;
  sourceOffset: number;
  playbackRate: number;
  volume: number;
  pan: number;
  fadeInSec: number;
  fadeOutSec: number;
  fadeCurve: FadeCurve;
  muted: boolean;
  dsp: AudioDSPSettings;
}

export interface DuckingConfig {
  enabled: boolean;
  duckAmountDb: number;
  attackMs: number;
  releaseMs: number;
  holdMs: number;
  thresholdDb: number;
}

export interface SilenceScanConfig {
  thresholdDb: number;
  minSilenceMs: number;
  paddingMs: number;
}

export interface SilentRegion {
  start: number;
  end: number;
}

export interface SerializedAudioAssetMeta {
  id: string;
  name: string;
  mimeType: string;
  duration: number;
  sampleRate: number;
  channels: number;
  storageKey: string;
  integratedLufs?: number;
  beatTimestamps?: number[];
  sourceVideoClipId?: string;
}

export interface SerializedMultiTrackAudio {
  tracks: AudioTrack[];
  clips: AudioClip[];
  assets: SerializedAudioAssetMeta[];
  duckingConfig?: DuckingConfig;
}

export const AUDIO_TRACK_ROLE_COLORS: Record<AudioTrackRole, string> = {
  'video-extracted': '#5aa9e6',
  voice: '#63b890',
  music: '#8f84e8',
  sfx: '#d9a455',
};

export const DEFAULT_DSP_SETTINGS: AudioDSPSettings = {
  preset: 'flat',
  highPassHz: 0,
  presenceDb: 0,
  deEssDb: 0,
  compressorEnabled: false,
  compressorThresholdDb: -18,
  compressorRatio: 4,
  normalizeLufs: null,
  computedNormalizeGain: 1,
};

export const VOICE_PRESET_DSP: Record<VoicePreset, Omit<AudioDSPSettings, 'normalizeLufs' | 'computedNormalizeGain'>> = {
  flat: {
    preset: 'flat',
    highPassHz: 0,
    presenceDb: 0,
    deEssDb: 0,
    compressorEnabled: false,
    compressorThresholdDb: -18,
    compressorRatio: 4,
  },
  'podcast-pro': {
    preset: 'podcast-pro',
    highPassHz: 85,
    presenceDb: 3.5,
    deEssDb: -3,
    compressorEnabled: true,
    compressorThresholdDb: -20,
    compressorRatio: 4,
  },
  'broadcast-warmth': {
    preset: 'broadcast-warmth',
    highPassHz: 65,
    presenceDb: 2.0,
    deEssDb: -2,
    compressorEnabled: true,
    compressorThresholdDb: -22,
    compressorRatio: 3.2,
  },
  'crisp-narration': {
    preset: 'crisp-narration',
    highPassHz: 110,
    presenceDb: 4.5,
    deEssDb: -4.5,
    compressorEnabled: true,
    compressorThresholdDb: -18,
    compressorRatio: 4.5,
  },
  'radio-lofi': {
    preset: 'radio-lofi',
    highPassHz: 320,
    presenceDb: 3.0,
    deEssDb: -1.5,
    compressorEnabled: true,
    compressorThresholdDb: -24,
    compressorRatio: 8,
    radioLowPassHz: 3400,
  },
};

export const DEFAULT_DUCKING_CONFIG: DuckingConfig = {
  enabled: false,
  duckAmountDb: -14,
  attackMs: 120,
  releaseMs: 420,
  holdMs: 180,
  thresholdDb: -32,
};

export const DEFAULT_SILENCE_SCAN_CONFIG: SilenceScanConfig = {
  thresholdDb: -38,
  minSilenceMs: 450,
  paddingMs: 90,
};

export function createDefaultAudioTracks(): AudioTrack[] {
  return [
    {
      id: 'track-voice-1',
      name: 'Voiceover',
      role: 'voice',
      volume: 1,
      muted: false,
      solo: false,
      locked: false,
      autoDuckTarget: false,
      order: 0,
    },
    {
      id: 'track-music-1',
      name: 'Music',
      role: 'music',
      volume: 0.85,
      muted: false,
      solo: false,
      locked: false,
      autoDuckTarget: true,
      order: 1,
    },
    {
      id: 'track-sfx-1',
      name: 'SFX',
      role: 'sfx',
      volume: 1,
      muted: false,
      solo: false,
      locked: false,
      autoDuckTarget: false,
      order: 2,
    },
  ];
}

export function cloneDsp(dsp: AudioDSPSettings): AudioDSPSettings {
  return { ...dsp };
}

export function dbToLinear(db: number): number {
  if (!Number.isFinite(db) || db <= -96) return 0;
  return Math.pow(10, db / 20);
}

export function linearToDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 1e-5) return -96;
  return 20 * Math.log10(linear);
}

export function formatDb(linear: number): string {
  const db = linearToDb(linear);
  if (db <= -90) return '-∞ dB';
  return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
}
