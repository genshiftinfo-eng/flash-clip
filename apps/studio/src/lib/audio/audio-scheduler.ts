import { linearToDb } from './types';
import { buildAudioGraph, type BuiltAudioGraph } from './audio-graph';
import { audioEngineStore } from './audio-store';

class AudioMasterScheduler {
  private ctx: AudioContext | null = null;
  private activeGraph: BuiltAudioGraph | null = null;
  private playing = false;
  private anchorTimelineTime = 0;
  private anchorContextTime = 0;
  private playbackSpeed = 1;
  private mutedForRecording = false;
  private meterRaf: number | null = null;
  private meterBuffer = new Float32Array(1024);
  private rescheduleTimer: ReturnType<typeof setTimeout> | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new window.AudioContext();
    }
    return this.ctx;
  }

  getAudioContext(): AudioContext | null {
    return this.ensureContext();
  }

  isPlaying(): boolean {
    return this.playing;
  }

  setMutedForRecording(muted: boolean): void {
    this.mutedForRecording = muted;
    if (this.activeGraph && this.ctx) {
      const now = this.ctx.currentTime;
      const target = muted ? 0 : audioEngineStore.getMasterVolume();
      this.activeGraph.masterGain.gain.cancelScheduledValues(now);
      this.activeGraph.masterGain.gain.setTargetAtTime(target, now, 0.005);
    }
  }

  setMasterVolume(volume: number): void {
    audioEngineStore.setMasterVolume(volume);
    if (this.activeGraph && this.ctx) {
      const now = this.ctx.currentTime;
      const target = this.mutedForRecording ? 0 : audioEngineStore.getMasterVolume();
      this.activeGraph.masterGain.gain.cancelScheduledValues(now);
      this.activeGraph.masterGain.gain.setTargetAtTime(target, now, 0.01);
    }
  }

  getCurrentTimelineTime(): number {
    if (!this.playing || !this.ctx) return this.anchorTimelineTime;
    const elapsed = Math.max(0, this.ctx.currentTime - this.anchorContextTime);
    return this.anchorTimelineTime + elapsed * this.playbackSpeed;
  }

  private tearDownActiveGraph(): void {
    if (this.activeGraph) {
      this.activeGraph.dispose(0.005);
      this.activeGraph = null;
    }
  }

  private startMeterLoop(): void {
    if (this.meterRaf !== null || typeof requestAnimationFrame === 'undefined') return;
    const tick = () => {
      if (!this.playing || !this.activeGraph?.analyser) {
        audioEngineStore.setMeter(-96, -96);
        this.meterRaf = null;
        return;
      }
      const analyser = this.activeGraph.analyser;
      if (this.meterBuffer.length !== analyser.fftSize) {
        this.meterBuffer = new Float32Array(analyser.fftSize);
      }
      analyser.getFloatTimeDomainData(this.meterBuffer);
      let peak = 0;
      for (let i = 0; i < this.meterBuffer.length; i++) {
        const v = Math.abs(this.meterBuffer[i]);
        if (v > peak) peak = v;
      }
      const db = linearToDb(peak);
      audioEngineStore.setMeter(db, db);
      this.meterRaf = requestAnimationFrame(tick);
    };
    this.meterRaf = requestAnimationFrame(tick);
  }

  private stopMeterLoop(): void {
    if (this.meterRaf !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.meterRaf);
      this.meterRaf = null;
    }
    audioEngineStore.setMeter(-96, -96);
  }

  play(timelineTime: number, playbackSpeed = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.tearDownActiveGraph();
    this.playing = true;
    this.playbackSpeed = Math.max(0.25, Math.min(4, playbackSpeed || 1));

    const snap = audioEngineStore.getSnapshot();
    if (snap.clips.length === 0) {
      this.anchorTimelineTime = timelineTime;
      this.anchorContextTime = ctx.currentTime;
      this.stopMeterLoop();
      return;
    }

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const lookAhead = 0.015;
    const startAt = ctx.currentTime + lookAhead;
    this.anchorTimelineTime = Math.max(0, timelineTime);
    this.anchorContextTime = startAt;

    this.activeGraph = buildAudioGraph(ctx, {
      tracks: snap.tracks,
      clips: snap.clips,
      assets: snap.assets,
      buffers: audioEngineStore.getBuffersMap(),
      duckingConfig: snap.duckingConfig,
      startTime: this.anchorTimelineTime,
      contextStartTime: startAt,
      playbackSpeed: this.playbackSpeed,
      masterVolume: this.mutedForRecording ? 0 : audioEngineStore.getMasterVolume(),
      includeAnalyser: true,
    });

    this.startMeterLoop();
  }

  pause(): void {
    if (this.playing) {
      this.anchorTimelineTime = this.getCurrentTimelineTime();
    }
    this.playing = false;
    this.tearDownActiveGraph();
    this.stopMeterLoop();
  }

  seek(timelineTime: number, playbackSpeed?: number): void {
    const nextSpeed = playbackSpeed ?? this.playbackSpeed;
    this.anchorTimelineTime = Math.max(0, timelineTime);
    if (this.playing) {
      this.play(this.anchorTimelineTime, nextSpeed);
    }
  }

  syncWithVideo(videoTime: number, videoPlaying: boolean, videoPlaybackRate = 1): void {
    const hasClips = audioEngineStore.getClips().length > 0;
    if (!videoPlaying || !hasClips) {
      if (this.playing) this.pause();
      return;
    }
    if (!this.playing) {
      this.play(videoTime, videoPlaybackRate);
      return;
    }
    const speedChanged = Math.abs(videoPlaybackRate - this.playbackSpeed) > 0.02;
    const drift = Math.abs(this.getCurrentTimelineTime() - videoTime);
    if (speedChanged || drift > 0.045) {
      this.play(videoTime, videoPlaybackRate);
    }
  }

  scheduleRebuildIfPlaying(): void {
    if (!this.playing) return;
    if (this.rescheduleTimer !== null) {
      clearTimeout(this.rescheduleTimer);
    }
    this.rescheduleTimer = setTimeout(() => {
      this.rescheduleTimer = null;
      if (!this.playing) return;
      const currentT = this.getCurrentTimelineTime();
      this.play(currentT, this.playbackSpeed);
    }, 16);
  }

  previewBuffer(buffer: AudioBuffer, gain = 0.85): () => void {
    const ctx = this.ensureContext();
    if (!ctx) return () => {};
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    src.connect(g);
    g.connect(ctx.destination);
    src.start();
    return () => {
      try {
        src.stop();
        src.disconnect();
        g.disconnect();
      } catch {
        // ignore
      }
    };
  }
}

export const audioScheduler = new AudioMasterScheduler();
