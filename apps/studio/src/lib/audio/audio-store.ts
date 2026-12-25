import {
  DEFAULT_DSP_SETTINGS,
  DEFAULT_DUCKING_CONFIG,
  cloneDsp,
  type AudioAsset,
  type AudioClip,
  type AudioTrack,
  type AudioTrackRole,
  type DuckingConfig,
  type SerializedMultiTrackAudio,
  type SilentRegion,
} from './types';

export interface MeterState {
  leftDb: number;
  rightDb: number;
  peakDb: number;
}

export interface AudioDragPreview {
  clipId: string;
  startTime: number;
  duration: number;
  sourceOffset: number;
  trackId: string;
  volume?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
}

type Listener = () => void;

export interface AudioStoreSnapshot {
  tracks: AudioTrack[];
  clips: AudioClip[];
  assets: ReadonlyMap<string, AudioAsset>;
  selectedClipId: string | null;
  duckingConfig: DuckingConfig;
  silenceHighlights: ReadonlyMap<string, SilentRegion[]>;
  hydrating: boolean;
}

export class AudioEngineStore {
  private tracks: AudioTrack[] = [];
  private clips: AudioClip[] = [];
  private assets = new Map<string, AudioAsset>();
  private buffers = new Map<string, AudioBuffer>();
  private selectedClipId: string | null = null;
  private duckingConfig: DuckingConfig = { ...DEFAULT_DUCKING_CONFIG };
  private silenceHighlights = new Map<string, SilentRegion[]>();
  private hydrating = false;

  private meter: MeterState = { leftDb: -96, rightDb: -96, peakDb: -96 };
  private dragPreview: AudioDragPreview | null = null;
  private masterVolume = 1;

  private uiListeners = new Set<Listener>();
  private frameListeners = new Set<Listener>();
  private snapshot: AudioStoreSnapshot;

  constructor() {
    this.snapshot = this.buildSnapshot();
  }

  private buildSnapshot(): AudioStoreSnapshot {
    return {
      tracks: this.tracks,
      clips: this.clips,
      assets: this.assets,
      selectedClipId: this.selectedClipId,
      duckingConfig: this.duckingConfig,
      silenceHighlights: this.silenceHighlights,
      hydrating: this.hydrating,
    };
  }

  private emitUI(): void {
    this.snapshot = this.buildSnapshot();
    for (const listener of this.uiListeners) {
      listener();
    }
  }

  private emitFrame(): void {
    for (const listener of this.frameListeners) {
      listener();
    }
  }

  subscribeUI = (listener: Listener): (() => void) => {
    this.uiListeners.add(listener);
    return () => {
      this.uiListeners.delete(listener);
    };
  };

  subscribeFrame = (listener: Listener): (() => void) => {
    this.frameListeners.add(listener);
    return () => {
      this.frameListeners.delete(listener);
    };
  };

  getSnapshot = (): AudioStoreSnapshot => this.snapshot;

  getMasterVolume(): number {
    return this.masterVolume;
  }

  setMasterVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(2, Number.isFinite(volume) ? volume : 1));
    this.masterVolume = clamped;
    this.emitFrame();
  }

  getMeter(): MeterState {
    return this.meter;
  }

  setMeter(leftDb: number, rightDb: number): void {
    this.meter = {
      leftDb,
      rightDb,
      peakDb: Math.max(leftDb, rightDb),
    };
    this.emitFrame();
  }

  getDragPreview(): AudioDragPreview | null {
    return this.dragPreview;
  }

  setDragPreview(preview: AudioDragPreview | null): void {
    this.dragPreview = preview;
    this.emitFrame();
  }

  getBuffer(assetId: string): AudioBuffer | undefined {
    return this.buffers.get(assetId);
  }

  setBuffer(assetId: string, buffer: AudioBuffer): void {
    this.buffers.set(assetId, buffer);
  }

  getBuffersMap(): ReadonlyMap<string, AudioBuffer> {
    return this.buffers;
  }

  getTracks(): AudioTrack[] {
    return this.tracks;
  }

  getClips(): AudioClip[] {
    return this.clips;
  }

  getAssets(): ReadonlyMap<string, AudioAsset> {
    return this.assets;
  }

  getSelectedClip(): AudioClip | null {
    if (!this.selectedClipId) return null;
    return this.clips.find((c) => c.id === this.selectedClipId) ?? null;
  }

  setSelectedClipId(id: string | null): void {
    if (this.selectedClipId === id) return;
    this.selectedClipId = id;
    this.emitUI();
  }

  setHydrating(hydrating: boolean): void {
    if (this.hydrating === hydrating) return;
    this.hydrating = hydrating;
    this.emitUI();
  }

  addAsset(asset: AudioAsset, buffer?: AudioBuffer): void {
    const next = new Map(this.assets);
    next.set(asset.id, asset);
    this.assets = next;
    if (buffer) {
      this.buffers.set(asset.id, buffer);
    }
    this.emitUI();
  }

  updateAsset(assetId: string, patch: Partial<AudioAsset>): void {
    const existing = this.assets.get(assetId);
    if (!existing) return;
    const next = new Map(this.assets);
    next.set(assetId, { ...existing, ...patch });
    this.assets = next;
    this.emitUI();
  }

  addTrack(role: AudioTrackRole, name?: string): AudioTrack {
    const sameRoleCount = this.tracks.filter((t) => t.role === role).length;
    const baseLabel =
      role === 'voice'
        ? 'Voiceover'
        : role === 'music'
          ? 'Music'
          : role === 'sfx'
            ? 'SFX'
            : 'Video Audio';
    const track: AudioTrack = {
      id: `track-${role}-${crypto.randomUUID().slice(0, 8)}`,
      name: name ?? (sameRoleCount === 0 ? baseLabel : `${baseLabel} ${sameRoleCount + 1}`),
      role,
      volume: role === 'music' ? 0.85 : 1,
      muted: false,
      solo: false,
      locked: false,
      autoDuckTarget: role === 'music',
      order: this.tracks.length,
    };
    this.tracks = [...this.tracks, track];
    this.emitUI();
    return track;
  }

  ensureTrackForRole(role: AudioTrackRole): AudioTrack {
    const existing = this.tracks.find((t) => t.role === role && !t.locked);
    if (existing) return existing;
    return this.addTrack(role);
  }

  updateTrack(trackId: string, patch: Partial<AudioTrack>): void {
    this.tracks = this.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t));
    this.emitUI();
  }

  deleteTrack(trackId: string): void {
    this.tracks = this.tracks
      .filter((t) => t.id !== trackId)
      .map((t, index) => ({ ...t, order: index }));
    const removedClipIds = new Set(this.clips.filter((c) => c.trackId === trackId).map((c) => c.id));
    this.clips = this.clips.filter((c) => c.trackId !== trackId);
    if (this.selectedClipId && removedClipIds.has(this.selectedClipId)) {
      this.selectedClipId = null;
    }
    this.emitUI();
  }

  addClip(params: {
    assetId: string;
    trackId: string;
    startTime: number;
    duration?: number;
    sourceOffset?: number;
  }): AudioClip | null {
    const asset = this.assets.get(params.assetId);
    if (!asset) return null;
    const clip: AudioClip = {
      id: `aclip-${crypto.randomUUID().slice(0, 8)}`,
      trackId: params.trackId,
      assetId: params.assetId,
      startTime: Math.max(0, Number(params.startTime.toFixed(4))),
      duration: Math.max(0.05, Number((params.duration ?? asset.duration).toFixed(4))),
      sourceOffset: Math.max(0, Number((params.sourceOffset ?? 0).toFixed(4))),
      playbackRate: 1,
      volume: 1,
      pan: 0,
      fadeInSec: 0,
      fadeOutSec: 0,
      fadeCurve: 'equal-power',
      muted: false,
      dsp: cloneDsp(DEFAULT_DSP_SETTINGS),
    };
    this.clips = [...this.clips, clip];
    this.selectedClipId = clip.id;
    this.emitUI();
    return clip;
  }

  updateClip(clipId: string, patch: Partial<AudioClip>): void {
    this.clips = this.clips.map((c) => {
      if (c.id !== clipId) return c;
      const merged: AudioClip = {
        ...c,
        ...patch,
        dsp: patch.dsp ? { ...c.dsp, ...patch.dsp } : c.dsp,
      };
      const maxFade = Math.max(0, merged.duration * 0.5);
      merged.fadeInSec = Math.max(0, Math.min(maxFade, merged.fadeInSec));
      merged.fadeOutSec = Math.max(0, Math.min(maxFade, merged.fadeOutSec));
      merged.startTime = Math.max(0, merged.startTime);
      merged.duration = Math.max(0.05, merged.duration);
      merged.sourceOffset = Math.max(0, merged.sourceOffset);
      merged.volume = Math.max(0, Math.min(2, merged.volume));
      merged.pan = Math.max(-1, Math.min(1, merged.pan));
      merged.playbackRate = Math.max(0.5, Math.min(2, merged.playbackRate));
      return merged;
    });
    this.emitUI();
  }

  deleteClip(clipId: string): void {
    this.clips = this.clips.filter((c) => c.id !== clipId);
    const occupiedTrackIds = new Set(this.clips.map((c) => c.trackId));
    this.tracks = this.tracks
      .filter((t) => occupiedTrackIds.has(t.id))
      .map((t, index) => ({ ...t, order: index }));
    if (this.selectedClipId === clipId) {
      this.selectedClipId = null;
    }
    if (this.silenceHighlights.has(clipId)) {
      const next = new Map(this.silenceHighlights);
      next.delete(clipId);
      this.silenceHighlights = next;
    }
    this.emitUI();
  }

  splitClipAt(clipId: string, timelineTime: number): [AudioClip, AudioClip] | null {
    const clip = this.clips.find((c) => c.id === clipId);
    if (!clip) return null;
    const rel = timelineTime - clip.startTime;
    if (rel <= 0.05 || rel >= clip.duration - 0.05) return null;

    const rate = clip.playbackRate || 1;
    const leftDuration = Number(rel.toFixed(4));
    const rightDuration = Number((clip.duration - rel).toFixed(4));
    const rightSourceOffset = Number((clip.sourceOffset + leftDuration * rate).toFixed(4));

    const leftClip: AudioClip = {
      ...clip,
      duration: leftDuration,
      fadeOutSec: Math.min(clip.fadeOutSec, leftDuration * 0.5),
      fadeInSec: Math.min(clip.fadeInSec, leftDuration * 0.5),
      dsp: cloneDsp(clip.dsp),
    };

    const rightClip: AudioClip = {
      ...clip,
      id: `aclip-${crypto.randomUUID().slice(0, 8)}`,
      startTime: Number((clip.startTime + leftDuration).toFixed(4)),
      duration: rightDuration,
      sourceOffset: rightSourceOffset,
      fadeInSec: 0,
      fadeOutSec: Math.min(clip.fadeOutSec, rightDuration * 0.5),
      dsp: cloneDsp(clip.dsp),
    };

    this.clips = this.clips.flatMap((c) => (c.id === clipId ? [leftClip, rightClip] : [c]));
    this.selectedClipId = rightClip.id;
    if (this.silenceHighlights.has(clipId)) {
      const next = new Map(this.silenceHighlights);
      next.delete(clipId);
      this.silenceHighlights = next;
    }
    this.emitUI();
    return [leftClip, rightClip];
  }

  setSilenceHighlights(clipId: string, regions: SilentRegion[]): void {
    const next = new Map(this.silenceHighlights);
    if (regions.length === 0) {
      next.delete(clipId);
    } else {
      next.set(clipId, regions);
    }
    this.silenceHighlights = next;
    this.emitUI();
  }

  removeSilencesRipple(clipId: string, silences: SilentRegion[]): { start: number; end: number }[] {
    const clip = this.clips.find((c) => c.id === clipId);
    if (!clip || silences.length === 0) return [];

    const sorted = [...silences].sort((a, b) => a.start - b.start);
    const keepLocal: { start: number; end: number }[] = [];
    let cursor = 0;

    for (const s of sorted) {
      const sStart = Math.max(0, Math.min(clip.duration, s.start));
      const sEnd = Math.max(sStart, Math.min(clip.duration, s.end));
      if (sStart - cursor >= 0.04) {
        keepLocal.push({ start: cursor, end: sStart });
      }
      cursor = Math.max(cursor, sEnd);
    }
    if (clip.duration - cursor >= 0.04) {
      keepLocal.push({ start: cursor, end: clip.duration });
    }
    if (keepLocal.length === 0) return [];

    const rate = clip.playbackRate || 1;
    let writeTime = clip.startTime;
    const replacementClips: AudioClip[] = [];
    const keptOriginalTimelineSpans: { start: number; end: number }[] = [];

    for (let i = 0; i < keepLocal.length; i++) {
      const seg = keepLocal[i];
      const segDur = Number((seg.end - seg.start).toFixed(4));
      keptOriginalTimelineSpans.push({
        start: Number((clip.startTime + seg.start).toFixed(4)),
        end: Number((clip.startTime + seg.end).toFixed(4)),
      });
      replacementClips.push({
        ...clip,
        id: i === 0 ? clip.id : `aclip-${crypto.randomUUID().slice(0, 8)}`,
        startTime: Number(writeTime.toFixed(4)),
        duration: segDur,
        sourceOffset: Number((clip.sourceOffset + seg.start * rate).toFixed(4)),
        fadeInSec: i === 0 ? Math.min(clip.fadeInSec, segDur * 0.5) : 0.008,
        fadeOutSec: i === keepLocal.length - 1 ? Math.min(clip.fadeOutSec, segDur * 0.5) : 0.008,
        dsp: cloneDsp(clip.dsp),
      });
      writeTime += segDur;
    }

    this.clips = this.clips.flatMap((c) => (c.id === clipId ? replacementClips : [c]));
    this.selectedClipId = replacementClips[0]?.id ?? null;
    const nextHighlights = new Map(this.silenceHighlights);
    nextHighlights.delete(clipId);
    this.silenceHighlights = nextHighlights;
    this.emitUI();
    return keptOriginalTimelineSpans;
  }

  setDuckingConfig(patch: Partial<DuckingConfig>): void {
    this.duckingConfig = { ...this.duckingConfig, ...patch };
    this.emitUI();
  }

  serialize(): SerializedMultiTrackAudio {
    return {
      tracks: this.tracks.map((t) => ({ ...t })),
      clips: this.clips.map((c) => ({ ...c, dsp: cloneDsp(c.dsp) })),
      assets: Array.from(this.assets.values()).map((a) => ({
        id: a.id,
        name: a.name,
        mimeType: a.mimeType,
        duration: a.duration,
        sampleRate: a.sampleRate,
        channels: a.channels,
        storageKey: a.storageKey,
        integratedLufs: a.integratedLufs,
        beatTimestamps: a.peaks.beatTimestamps.length > 0 ? [...a.peaks.beatTimestamps] : undefined,
        sourceVideoClipId: a.sourceVideoClipId,
      })),
      duckingConfig: { ...this.duckingConfig },
    };
  }

  reset(): void {
    this.tracks = [];
    this.clips = [];
    this.assets = new Map();
    this.buffers = new Map();
    this.selectedClipId = null;
    this.duckingConfig = { ...DEFAULT_DUCKING_CONFIG };
    this.silenceHighlights = new Map();
    this.dragPreview = null;
    this.emitUI();
  }

  loadSerializedState(serialized: SerializedMultiTrackAudio | undefined): void {
    if (!serialized) {
      this.tracks = [];
      this.clips = [];
      this.selectedClipId = null;
      this.duckingConfig = { ...DEFAULT_DUCKING_CONFIG };
      this.silenceHighlights = new Map();
      this.emitUI();
      return;
    }
    this.clips = (serialized.clips ?? []).map((c) => ({
      ...c,
      dsp: cloneDsp(c.dsp ?? DEFAULT_DSP_SETTINGS),
    }));
    const occupiedIds = new Set(this.clips.map((c) => c.trackId));
    this.tracks = (serialized.tracks ?? [])
      .filter((t) => occupiedIds.has(t.id))
      .map((t, index) => ({ ...t, order: index }));
    this.duckingConfig = {
      ...DEFAULT_DUCKING_CONFIG,
      ...(serialized.duckingConfig ?? {}),
    };
    if (this.selectedClipId && !this.clips.some((c) => c.id === this.selectedClipId)) {
      this.selectedClipId = null;
    }
    this.emitUI();
  }
}

export const audioEngineStore = new AudioEngineStore();
