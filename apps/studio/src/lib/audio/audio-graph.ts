import {
  computeDuckingGainCurve,
  generateFadeCurve,
  isTrackAudible,
} from './analysis-core';
import type {
  AudioAsset,
  AudioClip,
  AudioTrack,
  DuckingConfig,
} from './types';

export interface SourceVideoAudioMixInput {
  buffer: AudioBuffer;
  segments: {
    sourceStart: number;
    timelineStart: number;
    duration: number;
    volume?: number;
  }[];
}

export interface BuildAudioGraphParams {
  tracks: AudioTrack[];
  clips: AudioClip[];
  assets: ReadonlyMap<string, AudioAsset>;
  buffers: ReadonlyMap<string, AudioBuffer>;
  duckingConfig: DuckingConfig;
  startTime: number;
  endTime?: number;
  contextStartTime: number;
  playbackSpeed?: number;
  masterVolume?: number;
  includeAnalyser?: boolean;
  sourceVideoAudio?: SourceVideoAudioMixInput | null;
}

export interface BuiltAudioGraph {
  masterGain: GainNode;
  limiter: DynamicsCompressorNode;
  analyser: AnalyserNode | null;
  sources: AudioBufferSourceNode[];
  dispose: (fadeOutSec?: number) => void;
}

export function buildAudioGraph(
  ctx: BaseAudioContext,
  params: BuildAudioGraphParams,
): BuiltAudioGraph {
  const {
    tracks,
    clips,
    assets,
    buffers,
    duckingConfig,
    startTime,
    contextStartTime,
    sourceVideoAudio,
  } = params;
  const speed = Math.max(0.25, Math.min(4, params.playbackSpeed ?? 1));
  const masterVolume = Math.max(0, Math.min(2, params.masterVolume ?? 1));

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(masterVolume, contextStartTime);

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-1.0, contextStartTime);
  limiter.knee.setValueAtTime(0.5, contextStartTime);
  limiter.ratio.setValueAtTime(20, contextStartTime);
  limiter.attack.setValueAtTime(0.002, contextStartTime);
  limiter.release.setValueAtTime(0.06, contextStartTime);

  let analyser: AnalyserNode | null = null;
  masterGain.connect(limiter);
  if (params.includeAnalyser) {
    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.65;
    limiter.connect(analyser);
    analyser.connect(ctx.destination);
  } else {
    limiter.connect(ctx.destination);
  }

  const sources: AudioBufferSourceNode[] = [];
  const allNodes: AudioNode[] = [masterGain, limiter];
  if (analyser) allNodes.push(analyser);

  const trackMap = new Map<string, AudioTrack>(tracks.map((t) => [t.id, t]));
  const maxClipEnd = clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0);
  const effectiveEnd = params.endTime ?? Math.max(startTime + 0.1, maxClipEnd);
  const windowDuration = Math.max(0, effectiveEnd - startTime);

  const anyDuckTargets =
    duckingConfig.enabled &&
    tracks.some((t) => t.autoDuckTarget && isTrackAudible(t, tracks));
  const duckCurve =
    anyDuckTargets && windowDuration > 0.05
      ? computeDuckingGainCurve({
          tracks,
          clips,
          assets,
          config: duckingConfig,
          startTime,
          duration: windowDuration,
        })
      : null;

  if (sourceVideoAudio) {
    for (const seg of sourceVideoAudio.segments) {
      if (seg.duration <= 0.005) continue;
      const src = ctx.createBufferSource();
      src.buffer = sourceVideoAudio.buffer;
      src.playbackRate.setValueAtTime(speed, contextStartTime);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(seg.volume ?? 1, contextStartTime);
      src.connect(gain);
      gain.connect(masterGain);

      const when = contextStartTime + seg.timelineStart / speed;
      const safeOffset = Math.max(0, Math.min(sourceVideoAudio.buffer.duration - 0.01, seg.sourceStart));
      const maxSourceDur = Math.max(0.005, sourceVideoAudio.buffer.duration - safeOffset);
      const playSourceDur = Math.min(maxSourceDur, seg.duration * speed);
      src.start(when, safeOffset, playSourceDur);
      sources.push(src);
      allNodes.push(src, gain);
    }
  }

  for (const clip of clips) {
    if (clip.muted) continue;
    const track = trackMap.get(clip.trackId);
    if (!track || !isTrackAudible(track, tracks)) continue;

    const buffer = buffers.get(clip.assetId);
    if (!buffer) continue;

    const clipStart = clip.startTime;
    const clipEnd = clip.startTime + clip.duration;
    if (clipEnd <= startTime + 0.001) continue;
    if (params.endTime !== undefined && clipStart >= params.endTime - 0.001) continue;

    const visibleStart = Math.max(clipStart, startTime);
    const visibleEnd = params.endTime !== undefined ? Math.min(clipEnd, params.endTime) : clipEnd;
    const visibleTimelineDur = visibleEnd - visibleStart;
    if (visibleTimelineDur <= 0.005) continue;

    const clipRate = Math.max(0.5, Math.min(2, clip.playbackRate || 1));
    const effectiveRate = clipRate * speed;
    const trimmedLeadingTimeline = visibleStart - clipStart;
    const sourceOffsetSec = clip.sourceOffset + trimmedLeadingTimeline * clipRate;
    if (sourceOffsetSec >= buffer.duration - 0.005) continue;

    const maxAvailableSourceDur = buffer.duration - sourceOffsetSec;
    const neededSourceDur = Math.min(maxAvailableSourceDur, visibleTimelineDur * clipRate);
    if (neededSourceDur <= 0.005) continue;

    const when = contextStartTime + (visibleStart - startTime) / speed;
    const scheduledPlayDur = neededSourceDur / effectiveRate;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(effectiveRate, when);

    let tail: AudioNode = src;
    allNodes.push(src);

    if (clip.dsp.highPassHz > 20) {
      const hpf = ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.setValueAtTime(clip.dsp.highPassHz, when);
      hpf.Q.setValueAtTime(0.707, when);
      tail.connect(hpf);
      tail = hpf;
      allNodes.push(hpf);
    }

    if (Math.abs(clip.dsp.presenceDb) > 0.05) {
      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.setValueAtTime(3200, when);
      presence.Q.setValueAtTime(1.1, when);
      presence.gain.setValueAtTime(clip.dsp.presenceDb, when);
      tail.connect(presence);
      tail = presence;
      allNodes.push(presence);
    }

    if (Math.abs(clip.dsp.deEssDb) > 0.05) {
      const deEss = ctx.createBiquadFilter();
      deEss.type = 'peaking';
      deEss.frequency.setValueAtTime(6800, when);
      deEss.Q.setValueAtTime(2.6, when);
      deEss.gain.setValueAtTime(clip.dsp.deEssDb, when);
      tail.connect(deEss);
      tail = deEss;
      allNodes.push(deEss);
    }

    if (clip.dsp.radioLowPassHz && clip.dsp.radioLowPassHz > 500) {
      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(clip.dsp.radioLowPassHz, when);
      lpf.Q.setValueAtTime(0.85, when);
      tail.connect(lpf);
      tail = lpf;
      allNodes.push(lpf);
    }

    if (clip.dsp.compressorEnabled) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(clip.dsp.compressorThresholdDb, when);
      comp.ratio.setValueAtTime(clip.dsp.compressorRatio, when);
      comp.knee.setValueAtTime(8, when);
      comp.attack.setValueAtTime(0.008, when);
      comp.release.setValueAtTime(0.14, when);
      tail.connect(comp);
      tail = comp;
      allNodes.push(comp);
    }

    if (Math.abs(clip.pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, clip.pan)), when);
      tail.connect(panner);
      tail = panner;
      allNodes.push(panner);
    }

    const baseGainVal =
      Math.max(0, clip.volume) *
      Math.max(0, track.volume) *
      (clip.dsp.normalizeLufs !== null ? clip.dsp.computedNormalizeGain || 1 : 1);

    const clipGain = ctx.createGain();
    clipGain.gain.setValueAtTime(baseGainVal, when);
    tail.connect(clipGain);
    tail = clipGain;
    allNodes.push(clipGain);

    const fadeGain = ctx.createGain();
    fadeGain.gain.setValueAtTime(1, when);

    const fadeIn = Math.min(clip.fadeInSec, clip.duration * 0.5);
    if (fadeIn > 0.01 && trimmedLeadingTimeline < fadeIn) {
      const remainingFadeIn = fadeIn - trimmedLeadingTimeline;
      const fracStart = trimmedLeadingTimeline / fadeIn;
      const fullCurve = generateFadeCurve('in', clip.fadeCurve, 48);
      const startIdx = Math.min(fullCurve.length - 2, Math.floor(fracStart * (fullCurve.length - 1)));
      const slice = fullCurve.slice(startIdx);
      const durCtx = Math.max(0.005, remainingFadeIn / speed);
      try {
        fadeGain.gain.setValueCurveAtTime(slice, when, durCtx);
      } catch {
        fadeGain.gain.setValueAtTime(slice[0] ?? 0, when);
        fadeGain.gain.linearRampToValueAtTime(1, when + durCtx);
      }
    }

    const fadeOut = Math.min(clip.fadeOutSec, clip.duration * 0.5);
    const fadeOutTimelineStart = clipEnd - fadeOut;
    if (fadeOut > 0.01 && visibleEnd > fadeOutTimelineStart) {
      const actualFadeStart = Math.max(visibleStart, fadeOutTimelineStart);
      const elapsedIntoFade = actualFadeStart - fadeOutTimelineStart;
      const remainingFadeOut = Math.min(visibleEnd, clipEnd) - actualFadeStart;
      if (remainingFadeOut > 0.005) {
        const fullCurve = generateFadeCurve('out', clip.fadeCurve, 48);
        const startIdx = Math.min(
          fullCurve.length - 2,
          Math.floor((elapsedIntoFade / fadeOut) * (fullCurve.length - 1)),
        );
        const slice = fullCurve.slice(startIdx);
        const fadeStartCtx = contextStartTime + (actualFadeStart - startTime) / speed;
        const durCtx = Math.max(0.005, remainingFadeOut / speed);
        try {
          fadeGain.gain.setValueCurveAtTime(slice, fadeStartCtx, durCtx);
        } catch {
          fadeGain.gain.setValueAtTime(slice[0] ?? 1, fadeStartCtx);
          fadeGain.gain.linearRampToValueAtTime(0, fadeStartCtx + durCtx);
        }
      }
    }

    tail.connect(fadeGain);
    tail = fadeGain;
    allNodes.push(fadeGain);

    if (duckCurve && track.autoDuckTarget) {
      const duckGainNode = ctx.createGain();
      duckGainNode.gain.setValueAtTime(1, when);
      const curveStartRatio = Math.max(0, Math.min(1, (visibleStart - startTime) / Math.max(0.01, windowDuration)));
      const curveEndRatio = Math.max(
        curveStartRatio,
        Math.min(1, (visibleEnd - startTime) / Math.max(0.01, windowDuration)),
      );
      const idx0 = Math.floor(curveStartRatio * (duckCurve.length - 1));
      const idx1 = Math.max(idx0 + 2, Math.ceil(curveEndRatio * (duckCurve.length - 1)) + 1);
      const subCurve = duckCurve.slice(idx0, Math.min(duckCurve.length, idx1));
      if (subCurve.length >= 2) {
        try {
          duckGainNode.gain.setValueCurveAtTime(subCurve, when, Math.max(0.01, scheduledPlayDur));
        } catch {
          duckGainNode.gain.setValueAtTime(subCurve[0] ?? 1, when);
        }
      }
      tail.connect(duckGainNode);
      tail = duckGainNode;
      allNodes.push(duckGainNode);
    }

    tail.connect(masterGain);
    src.start(when, sourceOffsetSec, neededSourceDur);
    sources.push(src);
  }

  let disposed = false;
  const dispose = (fadeOutSec = 0.005) => {
    if (disposed) return;
    disposed = true;
    const now = ctx.currentTime;
    try {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(masterGain.gain.value, now);
      masterGain.gain.linearRampToValueAtTime(0, now + fadeOutSec);
    } catch {
      // OfflineAudioContext or already stopped context
    }
    const stopAt = now + fadeOutSec + 0.002;
    for (const s of sources) {
      try {
        s.stop(stopAt);
      } catch {
        // ignore
      }
    }
    if (typeof setTimeout === 'function' && !(ctx instanceof OfflineAudioContext)) {
      setTimeout(() => {
        for (const node of allNodes) {
          try {
            node.disconnect();
          } catch {
            // ignore
          }
        }
      }, Math.ceil((fadeOutSec + 0.02) * 1000));
    }
  };

  return { masterGain, limiter, analyser, sources, dispose };
}
