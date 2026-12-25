import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Microphone,
  MusicNotes,
  SpeakerHigh,
  Waveform,
} from '@phosphor-icons/react';
import { clamp } from '../../../packages/shared/model';
import {
  LOD_HIGH_RATE,
  LOD_LOW_RATE,
  LOD_MED_RATE,
} from './lib/audio/analysis-core';
import { audioScheduler } from './lib/audio/audio-scheduler';
import { audioEngineStore } from './lib/audio/audio-store';
import {
  formatDb,
  type AudioAsset,
  type AudioClip,
  type AudioTrack,
  type AudioTrackRole,
  type SilentRegion,
} from './lib/audio/types';

export const AUDIO_LANE_HEIGHT = 44;

const ROLE_PALETTE: Record<
  AudioTrackRole,
  { bg: string; fill: string; stroke: string; badge: string; border: string; shortLabel: string }
> = {
  voice: {
    bg: '#112233',
    fill: 'rgba(56, 189, 248, 0.55)',
    stroke: '#38BDF8',
    badge: '#38BDF8',
    border: 'rgba(56, 189, 248, 0.28)',
    shortLabel: 'Voice',
  },
  'video-extracted': {
    bg: '#112233',
    fill: 'rgba(56, 189, 248, 0.55)',
    stroke: '#38BDF8',
    badge: '#38BDF8',
    border: 'rgba(56, 189, 248, 0.28)',
    shortLabel: 'Detached',
  },
  music: {
    bg: '#0F2922',
    fill: 'rgba(52, 211, 153, 0.55)',
    stroke: '#34D399',
    badge: '#34D399',
    border: 'rgba(52, 211, 153, 0.28)',
    shortLabel: 'Music',
  },
  sfx: {
    bg: '#2A2112',
    fill: 'rgba(251, 191, 36, 0.55)',
    stroke: '#FBBF24',
    badge: '#FBBF24',
    border: 'rgba(251, 191, 36, 0.28)',
    shortLabel: 'SFX',
  },
};

function RoleIcon({ role, active }: { role: AudioTrackRole; active?: boolean }) {
  const color = ROLE_PALETTE[role].badge;
  const weight = active ? 'duotone' : 'regular';
  if (role === 'voice') return <Microphone size={12} weight={weight} color={color} />;
  if (role === 'music') return <MusicNotes size={12} weight={weight} color={color} />;
  if (role === 'sfx') return <SpeakerHigh size={12} weight={weight} color={color} />;
  return <Waveform size={12} weight={weight} color={color} />;
}

interface ClipWaveformCanvasProps {
  asset: AudioAsset | undefined;
  clip: AudioClip;
  role: AudioTrackRole;
  widthPx: number;
  pixelsPerSecond: number;
  silences?: SilentRegion[];
}

function ClipWaveformCanvas({
  asset,
  clip,
  role,
  widthPx,
  pixelsPerSecond,
  silences,
}: ClipWaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clampedWidth = Math.max(12, Math.min(4096, Math.round(widthPx)));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const heightPx = 38;
    canvas.width = Math.max(1, Math.round(clampedWidth * dpr));
    canvas.height = Math.max(1, Math.round(heightPx * dpr));

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, clampedWidth, heightPx);

    const palette = ROLE_PALETTE[role];

    if (silences && silences.length > 0 && clip.duration > 0) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      for (const s of silences) {
        const x0 = (s.start / clip.duration) * clampedWidth;
        const x1 = (s.end / clip.duration) * clampedWidth;
        if (x1 > x0) {
          ctx.fillRect(x0, 0, x1 - x0, heightPx);
        }
      }
    }

    if (!asset) return;

    const peaks = asset.peaks;
    let lod: Float32Array;
    let lodRate: number;
    if (pixelsPerSecond < 35) {
      lod = peaks.lodLow;
      lodRate = LOD_LOW_RATE;
    } else if (pixelsPerSecond < 140) {
      lod = peaks.lodMed;
      lodRate = LOD_MED_RATE;
    } else {
      lod = peaks.lodHigh;
      lodRate = LOD_HIGH_RATE;
    }

    const totalBuckets = Math.floor(lod.length / 2);
    if (totalBuckets <= 0) return;

    const rate = clip.playbackRate || 1;
    const gainVisual = Math.min(1.6, Math.max(0.08, clip.volume * (clip.dsp.computedNormalizeGain || 1)));
    const baselineY = heightPx;
    const maxWaveH = heightPx - 12; // reserve top 12px for crisp clip label legibility

    // Continuous dense rectified Path2D waveform (1px horizontal density, CapCut / Descript precision)
    const stepX = clampedWidth > 1400 ? 2 : 1;
    const fillPath = new Path2D();
    const strokePath = new Path2D();
    let started = false;

    for (let x = 0; x <= clampedWidth; x += stepX) {
      const localSec0 = (x / clampedWidth) * clip.duration;
      const localSec1 = ((x + stepX) / clampedWidth) * clip.duration;
      const b0 = Math.max(0, Math.floor((clip.sourceOffset + localSec0 * rate) * lodRate));
      const b1 = Math.min(
        totalBuckets - 1,
        Math.max(b0, Math.floor((clip.sourceOffset + localSec1 * rate) * lodRate)),
      );

      let peak = 0;
      for (let b = b0; b <= b1; b++) {
        const lo = Math.abs(lod[b * 2]);
        const hi = Math.abs(lod[b * 2 + 1]);
        if (lo > peak) peak = lo;
        if (hi > peak) peak = hi;
      }

      const ampH = Math.min(maxWaveH, Math.max(1.2, Math.pow(peak, 0.85) * maxWaveH * gainVisual));
      const y = baselineY - ampH;

      if (!started) {
        fillPath.moveTo(x, baselineY);
        fillPath.lineTo(x, y);
        strokePath.moveTo(x, y);
        started = true;
      } else {
        fillPath.lineTo(x, y);
        strokePath.lineTo(x, y);
      }
    }

    if (started) {
      fillPath.lineTo(clampedWidth, baselineY);
      fillPath.closePath();

      ctx.fillStyle = clip.muted ? 'rgba(140, 150, 165, 0.32)' : palette.fill;
      ctx.fill(fillPath);

      ctx.strokeStyle = clip.muted ? 'rgba(160, 170, 185, 0.5)' : palette.stroke;
      ctx.lineWidth = 1;
      ctx.lineJoin = 'round';
      ctx.stroke(strokePath);
    }

    // Subtle beat ticks for music tracks
    if (role === 'music' && peaks.beatTimestamps.length > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      for (const beat of peaks.beatTimestamps) {
        const localSec = (beat - clip.sourceOffset) / rate;
        if (localSec <= 0 || localSec >= clip.duration) continue;
        const bx = (localSec / clip.duration) * clampedWidth;
        ctx.fillRect(bx, heightPx - 5, 1, 5);
      }
    }

    // Diagonal fade-in / fade-out overlay curves
    const drawFadeOverlay = (isIn: boolean, fadeSec: number) => {
      if (fadeSec <= 0.01 || clip.duration <= 0) return;
      const fadeW = Math.min(clampedWidth * 0.5, (fadeSec / clip.duration) * clampedWidth);
      if (fadeW < 2) return;
      ctx.save();
      ctx.beginPath();
      const steps = 18;
      if (isIn) {
        ctx.moveTo(0, 0);
        ctx.lineTo(fadeW, 0);
        for (let i = steps; i >= 0; i--) {
          const p = i / steps;
          const gain = clip.fadeCurve === 'equal-power' ? Math.sin(p * Math.PI * 0.5) : p;
          ctx.lineTo(p * fadeW, (1 - gain) * heightPx);
        }
        ctx.closePath();
      } else {
        const startX = clampedWidth - fadeW;
        ctx.moveTo(startX, 0);
        ctx.lineTo(clampedWidth, 0);
        ctx.lineTo(clampedWidth, heightPx);
        for (let i = steps; i >= 0; i--) {
          const p = i / steps;
          const gain = clip.fadeCurve === 'equal-power' ? Math.cos(p * Math.PI * 0.5) : 1 - p;
          ctx.lineTo(startX + p * fadeW, (1 - gain) * heightPx);
        }
        ctx.closePath();
      }
      ctx.fillStyle = 'rgba(7, 8, 10, 0.52)';
      ctx.fill();

      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const p = i / steps;
        const gain =
          clip.fadeCurve === 'equal-power'
            ? isIn
              ? Math.sin(p * Math.PI * 0.5)
              : Math.cos(p * Math.PI * 0.5)
            : isIn
              ? p
              : 1 - p;
        const px = isIn ? p * fadeW : clampedWidth - fadeW + p * fadeW;
        const py = (1 - gain) * heightPx;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    };

    drawFadeOverlay(true, clip.fadeInSec);
    drawFadeOverlay(false, clip.fadeOutSec);
  }, [
    asset,
    clip.duration,
    clip.sourceOffset,
    clip.playbackRate,
    clip.volume,
    clip.muted,
    clip.fadeInSec,
    clip.fadeOutSec,
    clip.fadeCurve,
    clip.dsp.computedNormalizeGain,
    clampedWidth,
    pixelsPerSecond,
    role,
    silences,
  ]);

  return <canvas ref={canvasRef} className="audio-clip-wave-canvas" />;
}

export function AudioTrackHeaders({ onPersistAudio }: { onPersistAudio: () => void }) {
  const snap = useSyncExternalStore(
    audioEngineStore.subscribeUI,
    audioEngineStore.getSnapshot,
    audioEngineStore.getSnapshot,
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const commitRename = (trackId: string) => {
    const trimmed = draftName.trim();
    if (trimmed) {
      audioEngineStore.updateTrack(trackId, { name: trimmed });
      onPersistAudio();
    }
    setEditingId(null);
  };

  return (
    <>
      {snap.tracks.map((track, idx) => {
        const palette = ROLE_PALETTE[track.role];
        const badgeLabel = `A${idx + 1}`;
        return (
          <div
            key={track.id}
            className={
              'tl-hdr-row audio' +
              (track.muted ? ' muted' : '') +
              (track.solo ? ' solo' : '') +
              (track.locked ? ' locked' : '')
            }
            style={{ height: AUDIO_LANE_HEIGHT }}
          >
            <span className="tl-hdr-badge" style={{ color: palette.badge }}>
              {badgeLabel}
            </span>
            <RoleIcon role={track.role} active={track.solo || !track.muted} />
            {editingId === track.id ? (
              <input
                className="audio-track-rename"
                value={draftName}
                autoFocus
                onChange={(ev) => setDraftName(ev.target.value)}
                onBlur={() => commitRename(track.id)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') commitRename(track.id);
                  if (ev.key === 'Escape') setEditingId(null);
                }}
              />
            ) : (
              <span
                className="tl-hdr-label"
                title={`${track.name} (double-click to rename)`}
                onDoubleClick={() => {
                  setEditingId(track.id);
                  setDraftName(track.name);
                }}
              >
                {track.name}
              </span>
            )}
            <div className="tl-hdr-actions">
              <button
                type="button"
                className={'tl-ms-btn' + (track.muted ? ' on-mute' : '')}
                title={track.muted ? 'Unmute track' : 'Mute track'}
                aria-pressed={track.muted}
                onClick={() => {
                  audioEngineStore.updateTrack(track.id, { muted: !track.muted });
                  audioScheduler.scheduleRebuildIfPlaying();
                  onPersistAudio();
                }}
              >
                M
              </button>
              <button
                type="button"
                className={'tl-ms-btn' + (track.solo ? ' on-solo' : '')}
                title={track.solo ? 'Unsolo track' : 'Solo track'}
                aria-pressed={track.solo}
                onClick={() => {
                  audioEngineStore.updateTrack(track.id, { solo: !track.solo });
                  audioScheduler.scheduleRebuildIfPlaying();
                  onPersistAudio();
                }}
              >
                S
              </button>
            </div>
          </div>
        );
      })}
    </>
  );
}

interface AudioTrackLanesProps {
  duration: number;
  width: number;
  playhead: number;
  rangeStart: number;
  rangeEnd: number;
  snapEnabled: boolean;
  onSelectClip: (clipId: string) => void;
  onPersistAudio: () => void;
}

type ClipDragMode = 'move' | 'trim-left' | 'trim-right' | 'volume' | 'fade-in' | 'fade-out';

interface DragSession {
  mode: ClipDragMode;
  clipId: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  origStartTime: number;
  origDuration: number;
  origSourceOffset: number;
  origTrackId: string;
  origTrackIndex: number;
  origVolume: number;
  origFadeIn: number;
  origFadeOut: number;
  assetDuration: number;
  playbackRate: number;
}

export function AudioTrackLanes({
  duration,
  width,
  playhead,
  rangeStart,
  rangeEnd,
  snapEnabled,
  onSelectClip,
  onPersistAudio,
}: AudioTrackLanesProps) {
  const snap = useSyncExternalStore(
    audioEngineStore.subscribeUI,
    audioEngineStore.getSnapshot,
    audioEngineStore.getSnapshot,
  );
  const [liveBadge, setLiveBadge] = useState<{ clipId: string; text: string } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSession | null>(null);

  const safeDur = Math.max(0.5, duration);
  const pixelsPerSecond = width / safeDur;
  const snapThresholdSec = clamp((9 / Math.max(120, width)) * safeDur, 0.03, 0.25);

  const snapTargets = useMemo(() => {
    const pts = new Set<number>([0, playhead, rangeStart, rangeEnd, safeDur]);
    for (const c of snap.clips) {
      pts.add(c.startTime);
      pts.add(c.startTime + c.duration);
      const asset = snap.assets.get(c.assetId);
      if (asset && asset.peaks.beatTimestamps.length > 0) {
        const rate = c.playbackRate || 1;
        for (const bt of asset.peaks.beatTimestamps) {
          const timelineBt = c.startTime + (bt - c.sourceOffset) / rate;
          if (timelineBt >= c.startTime && timelineBt <= c.startTime + c.duration) {
            pts.add(timelineBt);
          }
        }
      }
    }
    return Array.from(pts);
  }, [playhead, rangeStart, rangeEnd, safeDur, snap.clips, snap.assets]);

  const snapTime = (raw: number, altKey: boolean, ignoreClip?: AudioClip): number => {
    if (!snapEnabled || altKey) return raw;
    let best = raw;
    let bestDist = snapThresholdSec;
    for (const pt of snapTargets) {
      if (
        ignoreClip &&
        (Math.abs(pt - ignoreClip.startTime) < 0.001 ||
          Math.abs(pt - (ignoreClip.startTime + ignoreClip.duration)) < 0.001)
      ) {
        continue;
      }
      const dist = Math.abs(pt - raw);
      if (dist < bestDist) {
        bestDist = dist;
        best = pt;
      }
    }
    return best;
  };

  const beginDrag = (
    ev: ReactPointerEvent,
    mode: ClipDragMode,
    clip: AudioClip,
    track: AudioTrack,
    trackIndex: number,
  ) => {
    ev.stopPropagation();
    ev.preventDefault();
    if (track.locked) return;
    audioEngineStore.setSelectedClipId(clip.id);
    onSelectClip(clip.id);

    const asset = snap.assets.get(clip.assetId);
    containerRef.current?.setPointerCapture(ev.pointerId);
    dragRef.current = {
      mode,
      clipId: clip.id,
      pointerId: ev.pointerId,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      origStartTime: clip.startTime,
      origDuration: clip.duration,
      origSourceOffset: clip.sourceOffset,
      origTrackId: clip.trackId,
      origTrackIndex: trackIndex,
      origVolume: clip.volume,
      origFadeIn: clip.fadeInSec,
      origFadeOut: clip.fadeOutSec,
      assetDuration: asset?.duration ?? clip.sourceOffset + clip.duration * (clip.playbackRate || 1),
      playbackRate: clip.playbackRate || 1,
    };

    if (mode === 'volume') {
      setLiveBadge({ clipId: clip.id, text: `${Math.round(clip.volume * 100)}% (${formatDb(clip.volume)})` });
    } else if (mode === 'fade-in') {
      setLiveBadge({ clipId: clip.id, text: `Fade In ${clip.fadeInSec.toFixed(2)}s` });
    } else if (mode === 'fade-out') {
      setLiveBadge({ clipId: clip.id, text: `Fade Out ${clip.fadeOutSec.toFixed(2)}s` });
    }
  };

  const onPointerMove = (ev: ReactPointerEvent) => {
    const sess = dragRef.current;
    if (!sess) return;
    ev.stopPropagation();

    const dxPx = ev.clientX - sess.startClientX;
    const dyPx = ev.clientY - sess.startClientY;
    const dtSec = dxPx / Math.max(1, pixelsPerSecond);
    const currentClip = snap.clips.find((c) => c.id === sess.clipId);
    if (!currentClip) return;

    if (sess.mode === 'move') {
      let nextStart = Math.max(0, sess.origStartTime + dtSec);
      const snappedStart = snapTime(nextStart, ev.altKey, currentClip);
      if (snappedStart !== nextStart) {
        nextStart = snappedStart;
      } else {
        const snappedEnd = snapTime(nextStart + sess.origDuration, ev.altKey, currentClip);
        if (snappedEnd !== nextStart + sess.origDuration) {
          nextStart = Math.max(0, snappedEnd - sess.origDuration);
        }
      }
      const trackDelta = Math.round(dyPx / AUDIO_LANE_HEIGHT);
      const targetIdx = clamp(sess.origTrackIndex + trackDelta, 0, Math.max(0, snap.tracks.length - 1));
      const targetTrack = snap.tracks[targetIdx];
      const nextTrackId = targetTrack && !targetTrack.locked ? targetTrack.id : sess.origTrackId;

      audioEngineStore.updateClip(sess.clipId, {
        startTime: Number(nextStart.toFixed(3)),
        trackId: nextTrackId,
      });
      setLiveBadge({ clipId: sess.clipId, text: `${nextStart.toFixed(2)}s` });
      audioScheduler.scheduleRebuildIfPlaying();
      return;
    }

    if (sess.mode === 'trim-left') {
      const origEnd = sess.origStartTime + sess.origDuration;
      const minDeltaBySource = -sess.origSourceOffset / sess.playbackRate;
      const maxDelta = sess.origDuration - 0.1;
      const clampedDelta = clamp(dtSec, Math.max(-sess.origStartTime, minDeltaBySource), maxDelta);
      let nextStart = sess.origStartTime + clampedDelta;
      nextStart = snapTime(nextStart, ev.altKey, currentClip);
      const finalDelta = clamp(
        nextStart - sess.origStartTime,
        Math.max(-sess.origStartTime, minDeltaBySource),
        maxDelta,
      );
      const finalStart = sess.origStartTime + finalDelta;
      const finalDur = origEnd - finalStart;
      const finalOffset = sess.origSourceOffset + finalDelta * sess.playbackRate;
      audioEngineStore.updateClip(sess.clipId, {
        startTime: Number(finalStart.toFixed(3)),
        duration: Number(finalDur.toFixed(3)),
        sourceOffset: Number(Math.max(0, finalOffset).toFixed(3)),
      });
      setLiveBadge({ clipId: sess.clipId, text: `Dur ${finalDur.toFixed(2)}s` });
      audioScheduler.scheduleRebuildIfPlaying();
      return;
    }

    if (sess.mode === 'trim-right') {
      const maxTimelineDur = Math.max(0.1, (sess.assetDuration - sess.origSourceOffset) / sess.playbackRate);
      let nextEnd = sess.origStartTime + clamp(sess.origDuration + dtSec, 0.1, maxTimelineDur);
      nextEnd = snapTime(nextEnd, ev.altKey, currentClip);
      const finalDur = clamp(nextEnd - sess.origStartTime, 0.1, maxTimelineDur);
      audioEngineStore.updateClip(sess.clipId, {
        duration: Number(finalDur.toFixed(3)),
      });
      setLiveBadge({ clipId: sess.clipId, text: `Dur ${finalDur.toFixed(2)}s` });
      audioScheduler.scheduleRebuildIfPlaying();
      return;
    }

    if (sess.mode === 'volume') {
      const usableH = 32;
      const deltaVol = (-dyPx / usableH) * 2;
      const nextVol = clamp(Math.round((sess.origVolume + deltaVol) * 50) / 50, 0, 2);
      audioEngineStore.updateClip(sess.clipId, { volume: nextVol });
      setLiveBadge({
        clipId: sess.clipId,
        text: `${Math.round(nextVol * 100)}% (${formatDb(nextVol)})`,
      });
      audioScheduler.scheduleRebuildIfPlaying();
      return;
    }

    if (sess.mode === 'fade-in') {
      const maxFade = sess.origDuration * 0.5;
      const nextFade = clamp(sess.origFadeIn + dtSec, 0, maxFade);
      audioEngineStore.updateClip(sess.clipId, { fadeInSec: Number(nextFade.toFixed(2)) });
      setLiveBadge({ clipId: sess.clipId, text: `Fade In ${nextFade.toFixed(2)}s` });
      audioScheduler.scheduleRebuildIfPlaying();
      return;
    }

    if (sess.mode === 'fade-out') {
      const maxFade = sess.origDuration * 0.5;
      const nextFade = clamp(sess.origFadeOut - dtSec, 0, maxFade);
      audioEngineStore.updateClip(sess.clipId, { fadeOutSec: Number(nextFade.toFixed(2)) });
      setLiveBadge({ clipId: sess.clipId, text: `Fade Out ${nextFade.toFixed(2)}s` });
      audioScheduler.scheduleRebuildIfPlaying();
    }
  };

  const endDrag = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setLiveBadge(null);
    onPersistAudio();
  };

  return (
    <div
      ref={containerRef}
      className="audio-track-lanes"
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onLostPointerCapture={endDrag}
    >
      {snap.tracks.map((track, trackIdx) => {
        const laneClips = snap.clips.filter((c) => c.trackId === track.id);
        const palette = ROLE_PALETTE[track.role];
        return (
          <div
            key={track.id}
            className={'tl-lane-row audio' + (track.muted ? ' muted' : '') + (track.locked ? ' locked' : '')}
            style={{ height: AUDIO_LANE_HEIGHT }}
            aria-label={`${track.name} audio lane`}
          >
            {laneClips.map((clip) => {
              const asset = snap.assets.get(clip.assetId);
              const leftPct = (clip.startTime / safeDur) * 100;
              const widthPct = (clip.duration / safeDur) * 100;
              const widthPx = (clip.duration / safeDur) * width;
              const selected = snap.selectedClipId === clip.id;
              const silences = snap.silenceHighlights.get(clip.id);
              const volLineTopPct = clamp((1 - clip.volume / 2) * 100, 12, 92);
              const fadeInPx = Math.min(widthPx * 0.5, (clip.fadeInSec / Math.max(0.05, clip.duration)) * widthPx);
              const fadeOutPx = Math.min(widthPx * 0.5, (clip.fadeOutSec / Math.max(0.05, clip.duration)) * widthPx);

              return (
                <div
                  key={clip.id}
                  className={
                    'audio-clip-block' +
                    (selected ? ' selected' : '') +
                    (clip.muted ? ' muted' : '')
                  }
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    backgroundColor: palette.bg,
                    borderColor: selected ? '#FFFFFF' : palette.border,
                  }}
                  onPointerDown={(ev) => beginDrag(ev, 'move', clip, track, trackIdx)}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    audioEngineStore.setSelectedClipId(clip.id);
                    onSelectClip(clip.id);
                  }}
                >
                  <ClipWaveformCanvas
                    asset={asset}
                    clip={clip}
                    role={track.role}
                    widthPx={widthPx}
                    pixelsPerSecond={pixelsPerSecond}
                    silences={silences}
                  />

                  <div className="audio-clip-header">
                    <span className="audio-clip-name">{asset?.name ?? 'Audio Clip'}</span>
                  </div>

                  <div
                    className="audio-clip-vol-line"
                    style={{ top: `${volLineTopPct}%` }}
                    title={`Clip Volume: ${Math.round(clip.volume * 100)}% (${formatDb(clip.volume)}) — drag up/down`}
                    onPointerDown={(ev) => beginDrag(ev, 'volume', clip, track, trackIdx)}
                  />

                  <button
                    type="button"
                    className="audio-clip-fade-handle left"
                    style={{ left: `${Math.max(8, fadeInPx)}px` }}
                    title={`Fade In: ${clip.fadeInSec.toFixed(2)}s — drag horizontally`}
                    aria-label="Fade in duration"
                    onPointerDown={(ev) => beginDrag(ev, 'fade-in', clip, track, trackIdx)}
                  />

                  <button
                    type="button"
                    className="audio-clip-fade-handle right"
                    style={{ right: `${Math.max(8, fadeOutPx)}px` }}
                    title={`Fade Out: ${clip.fadeOutSec.toFixed(2)}s — drag horizontally`}
                    aria-label="Fade out duration"
                    onPointerDown={(ev) => beginDrag(ev, 'fade-out', clip, track, trackIdx)}
                  />

                  <span
                    className="tl-clip-handle left"
                    title="Trim clip start"
                    onPointerDown={(ev) => beginDrag(ev, 'trim-left', clip, track, trackIdx)}
                  />
                  <span
                    className="tl-clip-handle right"
                    title="Trim clip end"
                    onPointerDown={(ev) => beginDrag(ev, 'trim-right', clip, track, trackIdx)}
                  />

                  {liveBadge && liveBadge.clipId === clip.id && (
                    <div className="audio-clip-live-badge">{liveBadge.text}</div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
