import {
  dbToLinear,
  linearToDb,
  type AudioAsset,
  type AudioClip,
  type AudioTrack,
  type DuckingConfig,
  type FadeCurve,
  type SilenceScanConfig,
  type SilentRegion,
  type WaveformPeaks,
} from './types';

export const LOD_LOW_RATE = 50;
export const LOD_MED_RATE = 200;
export const LOD_HIGH_RATE = 800;
export const RMS_HOP_SEC = 0.02;

function mixToMono(channels: Float32Array[]): Float32Array {
  const numCh = channels.length;
  const len = channels[0]?.length ?? 0;
  if (numCh === 0 || len === 0) return new Float32Array(0);
  if (numCh === 1) return channels[0];
  const mono = new Float32Array(len);
  const inv = 1 / numCh;
  for (let i = 0; i < len; i++) {
    let sum = 0;
    for (let c = 0; c < numCh; c++) sum += channels[c][i] ?? 0;
    mono[i] = sum * inv;
  }
  return mono;
}

function buildPeakLod(mono: Float32Array, sampleRate: number, bucketsPerSec: number): Float32Array {
  const len = mono.length;
  if (len === 0 || sampleRate <= 0) return new Float32Array(0);
  const duration = len / sampleRate;
  const bucketCount = Math.max(1, Math.ceil(duration * bucketsPerSec));
  const out = new Float32Array(bucketCount * 2);
  const samplesPerBucket = sampleRate / bucketsPerSec;

  for (let b = 0; b < bucketCount; b++) {
    const start = Math.floor(b * samplesPerBucket);
    const end = Math.min(len, Math.max(start + 1, Math.floor((b + 1) * samplesPerBucket)));
    let minVal = 1;
    let maxVal = -1;
    for (let i = start; i < end; i++) {
      const s = mono[i];
      if (s < minVal) minVal = s;
      if (s > maxVal) maxVal = s;
    }
    if (start >= len) {
      minVal = 0;
      maxVal = 0;
    }
    out[b * 2] = minVal;
    out[b * 2 + 1] = maxVal;
  }
  return out;
}

export function buildRmsEnvelope(mono: Float32Array, sampleRate: number, hopSec = RMS_HOP_SEC): Float32Array {
  const len = mono.length;
  if (len === 0 || sampleRate <= 0) return new Float32Array(0);
  const hopSamples = Math.max(1, Math.round(sampleRate * hopSec));
  const count = Math.max(1, Math.ceil(len / hopSamples));
  const env = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const start = i * hopSamples;
    const end = Math.min(len, start + hopSamples);
    let sq = 0;
    const n = end - start;
    if (n <= 0) continue;
    for (let j = start; j < end; j++) {
      const s = mono[j];
      sq += s * s;
    }
    env[i] = Math.sqrt(sq / n);
  }
  return env;
}

export function detectBeatsFromMono(mono: Float32Array, sampleRate: number): number[] {
  const len = mono.length;
  if (len < sampleRate * 0.5 || sampleRate <= 0) return [];
  const hopSec = 0.01;
  const hopSamples = Math.max(1, Math.round(sampleRate * hopSec));
  const frameCount = Math.floor(len / hopSamples);
  if (frameCount < 16) return [];

  const energy = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const start = f * hopSamples;
    const end = Math.min(len, start + hopSamples);
    let sum = 0;
    for (let i = start; i < end; i++) {
      const s = mono[i];
      sum += s * s;
    }
    energy[f] = Math.sqrt(sum / Math.max(1, end - start));
  }

  const flux = new Float32Array(frameCount);
  for (let f = 1; f < frameCount; f++) {
    flux[f] = Math.max(0, energy[f] - energy[f - 1]);
  }

  const winRadius = 18;
  const minGapFrames = Math.round(0.24 / hopSec);
  const beats: number[] = [];
  let lastBeat = -minGapFrames;

  for (let f = 2; f < frameCount - 2; f++) {
    const val = flux[f];
    if (val < 0.018) continue;
    if (val < flux[f - 1] || val < flux[f + 1]) continue;

    const wStart = Math.max(0, f - winRadius);
    const wEnd = Math.min(frameCount, f + winRadius + 1);
    let mean = 0;
    for (let k = wStart; k < wEnd; k++) mean += flux[k];
    mean /= Math.max(1, wEnd - wStart);

    if (val > mean * 2.15 + 0.012 && f - lastBeat >= minGapFrames) {
      beats.push(Number((f * hopSec).toFixed(3)));
      lastBeat = f;
    }
  }
  return beats;
}

export function computeWaveformPeaks(
  channels: Float32Array[],
  sampleRate: number,
  _duration: number,
  includeBeats = true,
): WaveformPeaks {
  const mono = mixToMono(channels);
  return {
    lodLow: buildPeakLod(mono, sampleRate, LOD_LOW_RATE),
    lodMed: buildPeakLod(mono, sampleRate, LOD_MED_RATE),
    lodHigh: buildPeakLod(mono, sampleRate, LOD_HIGH_RATE),
    rmsEnvelope: buildRmsEnvelope(mono, sampleRate, RMS_HOP_SEC),
    beatTimestamps: includeBeats ? detectBeatsFromMono(mono, sampleRate) : [],
  };
}

function applyBiquad(
  input: Float32Array,
  b0: number,
  b1: number,
  b2: number,
  a1: number,
  a2: number,
): Float32Array {
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

function kWeightChannel(channel: Float32Array, sampleRate: number): Float32Array {
  const fs = sampleRate > 0 ? sampleRate : 48000;
  const f0Shelf = 1681.974450955533;
  const gShelf = 3.999843853973347;
  const qShelf = 0.7071752369554196;
  const kShelf = Math.tan((Math.PI * f0Shelf) / fs);
  const vh = Math.pow(10, gShelf / 20);
  const vb = Math.pow(vh, 0.4996667741545416);
  const a0Shelf = 1 + kShelf / qShelf + kShelf * kShelf;
  const b0s = (vh + (vb * kShelf) / qShelf + kShelf * kShelf) / a0Shelf;
  const b1s = (2 * (kShelf * kShelf - vh)) / a0Shelf;
  const b2s = (vh - (vb * kShelf) / qShelf + kShelf * kShelf) / a0Shelf;
  const a1s = (2 * (kShelf * kShelf - 1)) / a0Shelf;
  const a2s = (1 - kShelf / qShelf + kShelf * kShelf) / a0Shelf;
  const shelved = applyBiquad(channel, b0s, b1s, b2s, a1s, a2s);

  const f0Hp = 38.13547087602444;
  const qHp = 0.5003270373238773;
  const kHp = Math.tan((Math.PI * f0Hp) / fs);
  const a0Hp = 1 + kHp / qHp + kHp * kHp;
  const b0h = 1 / a0Hp;
  const b1h = -2 / a0Hp;
  const b2h = 1 / a0Hp;
  const a1h = (2 * (kHp * kHp - 1)) / a0Hp;
  const a2h = (1 - kHp / qHp + kHp * kHp) / a0Hp;
  return applyBiquad(shelved, b0h, b1h, b2h, a1h, a2h);
}

export function computeIntegratedLufs(channels: Float32Array[], sampleRate: number): number {
  if (channels.length === 0 || (channels[0]?.length ?? 0) === 0) return -70;
  const weighted = channels.map((ch) => kWeightChannel(ch, sampleRate));
  const len = weighted[0].length;
  const blockSamples = Math.max(1, Math.round(sampleRate * 0.4));
  const stepSamples = Math.max(1, Math.round(sampleRate * 0.1));
  const blockPowers: number[] = [];

  for (let start = 0; start + blockSamples <= len; start += stepSamples) {
    let sumSq = 0;
    for (let c = 0; c < weighted.length; c++) {
      const ch = weighted[c];
      let chSum = 0;
      for (let i = start; i < start + blockSamples; i++) {
        const s = ch[i];
        chSum += s * s;
      }
      sumSq += chSum / blockSamples;
    }
    const blockLufs = -0.691 + 10 * Math.log10(Math.max(sumSq, 1e-12));
    if (blockLufs > -70) {
      blockPowers.push(sumSq);
    }
  }

  if (blockPowers.length === 0) {
    let totalPower = 0;
    for (let c = 0; c < weighted.length; c++) {
      let chSum = 0;
      for (let i = 0; i < len; i++) {
        const s = weighted[c][i];
        chSum += s * s;
      }
      totalPower += chSum / Math.max(1, len);
    }
    return Math.max(-70, -0.691 + 10 * Math.log10(Math.max(totalPower, 1e-12)));
  }

  const avgAbsPower = blockPowers.reduce((a, b) => a + b, 0) / blockPowers.length;
  const relGateLufs = -0.691 + 10 * Math.log10(Math.max(avgAbsPower, 1e-12)) - 10;
  const relGatePower = Math.pow(10, (relGateLufs + 0.691) / 10);
  const gated = blockPowers.filter((p) => p >= relGatePower);
  const finalPower =
    gated.length > 0 ? gated.reduce((a, b) => a + b, 0) / gated.length : avgAbsPower;
  return Number(Math.max(-70, -0.691 + 10 * Math.log10(Math.max(finalPower, 1e-12))).toFixed(2));
}

export function computeNormalizeGain(integratedLufs: number, targetLufs: -14 | -16): number {
  if (!Number.isFinite(integratedLufs) || integratedLufs <= -65) return 1;
  const deltaDb = Math.max(-18, Math.min(18, targetLufs - integratedLufs));
  return dbToLinear(deltaDb);
}

export function detectSilencesFromRms(
  rmsEnvelope: Float32Array,
  clipSourceOffset: number,
  clipDuration: number,
  playbackRate: number,
  config: SilenceScanConfig,
  hopSec = RMS_HOP_SEC,
): SilentRegion[] {
  if (rmsEnvelope.length === 0 || clipDuration <= 0) return [];
  const thresholdLinear = dbToLinear(config.thresholdDb);
  const minSilenceSec = Math.max(0.05, config.minSilenceMs / 1000);
  const paddingSec = Math.max(0, config.paddingMs / 1000);
  const rate = playbackRate > 0 ? playbackRate : 1;

  const rawSilences: SilentRegion[] = [];
  const stepTimelineSec = hopSec / rate;
  let inSilence = false;
  let silenceStart = 0;

  for (let localT = 0; localT < clipDuration; localT += stepTimelineSec) {
    const sourceT = clipSourceOffset + localT * rate;
    const idx = Math.floor(sourceT / hopSec);
    const rms = idx >= 0 && idx < rmsEnvelope.length ? rmsEnvelope[idx] : 0;
    const silent = rms < thresholdLinear;

    if (silent && !inSilence) {
      inSilence = true;
      silenceStart = localT;
    } else if (!silent && inSilence) {
      inSilence = false;
      rawSilences.push({ start: silenceStart, end: localT });
    }
  }
  if (inSilence) {
    rawSilences.push({ start: silenceStart, end: clipDuration });
  }

  const trimmed: SilentRegion[] = [];
  for (const seg of rawSilences) {
    const start = Math.min(clipDuration, seg.start + paddingSec);
    const end = Math.max(0, seg.end - paddingSec);
    if (end - start >= minSilenceSec) {
      trimmed.push({ start: Number(start.toFixed(3)), end: Number(end.toFixed(3)) });
    }
  }
  return trimmed;
}

export function generateFadeCurve(
  direction: 'in' | 'out',
  curve: FadeCurve,
  points = 64,
): Float32Array {
  const n = Math.max(2, points);
  const arr = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    if (curve === 'linear') {
      arr[i] = direction === 'in' ? t : 1 - t;
    } else {
      arr[i] = direction === 'in' ? Math.sin(t * Math.PI * 0.5) : Math.cos(t * Math.PI * 0.5);
    }
  }
  return arr;
}

export function computeDuckingGainCurve(params: {
  tracks: AudioTrack[];
  clips: AudioClip[];
  assets: ReadonlyMap<string, AudioAsset>;
  config: DuckingConfig;
  startTime: number;
  duration: number;
  stepSec?: number;
}): Float32Array {
  const { tracks, clips, assets, config, startTime, duration } = params;
  const stepSec = params.stepSec ?? RMS_HOP_SEC;
  const count = Math.max(2, Math.ceil(duration / stepSec) + 1);
  const curve = new Float32Array(count);
  curve.fill(1);
  if (!config.enabled || duration <= 0) return curve;

  const anySolo = tracks.some((t) => t.solo);
  const voiceTrackIds = new Set(
    tracks
      .filter((t) => {
        const active = anySolo ? t.solo : !t.muted;
        return active && (t.role === 'voice' || t.role === 'video-extracted');
      })
      .map((t) => t.id),
  );

  const voiceClips = clips.filter((c) => !c.muted && voiceTrackIds.has(c.trackId));
  if (voiceClips.length === 0) return curve;

  const thresholdLinear = dbToLinear(config.thresholdDb);
  const duckGain = Math.max(0.02, Math.min(1, dbToLinear(config.duckAmountDb)));
  const attackSteps = Math.max(1, Math.round(config.attackMs / 1000 / stepSec));
  const releaseSteps = Math.max(1, Math.round(config.releaseMs / 1000 / stepSec));
  const holdSteps = Math.max(0, Math.round(config.holdMs / 1000 / stepSec));

  const voiceActive = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const t = startTime + i * stepSec;
    for (const clip of voiceClips) {
      if (t < clip.startTime || t >= clip.startTime + clip.duration) continue;
      const asset = assets.get(clip.assetId);
      if (!asset || asset.peaks.rmsEnvelope.length === 0) continue;
      const sourceT = clip.sourceOffset + (t - clip.startTime) * (clip.playbackRate || 1);
      const envIdx = Math.floor(sourceT / RMS_HOP_SEC);
      const rms = envIdx >= 0 && envIdx < asset.peaks.rmsEnvelope.length ? asset.peaks.rmsEnvelope[envIdx] : 0;
      const effRms = rms * clip.volume * (clip.dsp.computedNormalizeGain || 1);
      if (effRms >= thresholdLinear) {
        voiceActive[i] = 1;
        break;
      }
    }
  }

  let current = 1;
  let holdRemaining = 0;
  const attackDelta = (1 - duckGain) / attackSteps;
  const releaseDelta = (1 - duckGain) / releaseSteps;

  for (let i = 0; i < count; i++) {
    if (voiceActive[i]) {
      holdRemaining = holdSteps;
      current = Math.max(duckGain, current - attackDelta);
    } else if (holdRemaining > 0) {
      holdRemaining--;
      current = Math.max(duckGain, current);
    } else {
      current = Math.min(1, current + releaseDelta);
    }
    curve[i] = current;
  }

  return curve;
}

export function isTrackAudible(track: AudioTrack, allTracks: AudioTrack[]): boolean {
  const anySolo = allTracks.some((t) => t.solo);
  return anySolo ? track.solo : !track.muted;
}

export function computePeakDbFromRms(rmsEnvelope: Float32Array): number {
  let maxVal = 0;
  for (let i = 0; i < rmsEnvelope.length; i++) {
    if (rmsEnvelope[i] > maxVal) maxVal = rmsEnvelope[i];
  }
  return linearToDb(maxVal);
}
