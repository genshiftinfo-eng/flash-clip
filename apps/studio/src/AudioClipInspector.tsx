import { useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  MagicWand,
  Scissors,
  SlidersHorizontal,
  SpeakerHigh,
  SpeakerSlash,
  Trash,
  Waveform,
} from '@phosphor-icons/react';
import {
  computeNormalizeGain,
  detectSilencesFromRms,
} from './lib/audio/analysis-core';
import {
  audioAnalysisClient,
  extractChannelsFromBuffer,
} from './lib/audio/audio-decoder';
import { audioScheduler } from './lib/audio/audio-scheduler';
import { audioEngineStore } from './lib/audio/audio-store';
import {
  DEFAULT_SILENCE_SCAN_CONFIG,
  VOICE_PRESET_DSP,
  formatDb,
  type SilenceScanConfig,
  type VoicePreset,
} from './lib/audio/types';

type InspectorTab = 'mix' | 'enhance' | 'smart';

interface AudioClipInspectorProps {
  playhead: number;
  onBackToHub: () => void;
  onPersistAudio: () => void;
  onApplyLinkedVideoCuts: (keptSpans: { start: number; end: number }[]) => void;
  toast: (msg: string) => void;
}

const VOICE_PRESETS: { id: VoicePreset; label: string }[] = [
  { id: 'flat', label: 'Flat' },
  { id: 'podcast-pro', label: 'Podcast Pro' },
  { id: 'broadcast-warmth', label: 'Broadcast Warmth' },
  { id: 'crisp-narration', label: 'Crisp Narration' },
  { id: 'radio-lofi', label: 'Radio Lo-Fi' },
];

export function AudioClipInspector({
  playhead,
  onBackToHub,
  onPersistAudio,
  onApplyLinkedVideoCuts,
  toast,
}: AudioClipInspectorProps) {
  const snap = useSyncExternalStore(
    audioEngineStore.subscribeUI,
    audioEngineStore.getSnapshot,
    audioEngineStore.getSnapshot,
  );
  const [tab, setTab] = useState<InspectorTab>('mix');
  const [silenceCfg, setSilenceCfg] = useState<SilenceScanConfig>({ ...DEFAULT_SILENCE_SCAN_CONFIG });
  const [cutLinkedVideo, setCutLinkedVideo] = useState(false);
  const [normalizing, setNormalizing] = useState(false);
  const [detectingBeats, setDetectingBeats] = useState(false);

  const clip = snap.clips.find((c) => c.id === snap.selectedClipId) ?? null;
  if (!clip) return null;

  const asset = snap.assets.get(clip.assetId);
  const track = snap.tracks.find((t) => t.id === clip.trackId);
  const silences = snap.silenceHighlights.get(clip.id) ?? [];

  const updateClipAndSync = (patch: Parameters<typeof audioEngineStore.updateClip>[1], persist = false) => {
    audioEngineStore.updateClip(clip.id, patch);
    audioScheduler.scheduleRebuildIfPlaying();
    if (persist) onPersistAudio();
  };

  const applyVoicePreset = (preset: VoicePreset) => {
    const base = VOICE_PRESET_DSP[preset];
    updateClipAndSync(
      {
        dsp: {
          ...clip.dsp,
          ...base,
          radioLowPassHz: base.radioLowPassHz,
        },
      },
      true,
    );
  };

  const handleNormalize = async (target: -14 | -16 | null) => {
    if (target === null) {
      updateClipAndSync(
        {
          dsp: {
            ...clip.dsp,
            normalizeLufs: null,
            computedNormalizeGain: 1,
          },
        },
        true,
      );
      return;
    }

    setNormalizing(true);
    try {
      let lufs = asset?.integratedLufs;
      if (lufs === undefined) {
        const buf = audioEngineStore.getBuffer(clip.assetId);
        if (buf) {
          lufs = await audioAnalysisClient.measureLufs(extractChannelsFromBuffer(buf), buf.sampleRate);
          audioEngineStore.updateAsset(clip.assetId, { integratedLufs: lufs });
        }
      }
      const gain = computeNormalizeGain(lufs ?? -20, target);
      updateClipAndSync(
        {
          dsp: {
            ...clip.dsp,
            normalizeLufs: target,
            computedNormalizeGain: Number(gain.toFixed(4)),
          },
        },
        true,
      );
      toast(`Normalized to ${target} LUFS (${formatDb(gain)}).`);
    } finally {
      setNormalizing(false);
    }
  };

  const handleScanSilences = () => {
    if (!asset) return;
    const found = detectSilencesFromRms(
      asset.peaks.rmsEnvelope,
      clip.sourceOffset,
      clip.duration,
      clip.playbackRate,
      silenceCfg,
    );
    audioEngineStore.setSilenceHighlights(clip.id, found);
    if (found.length === 0) {
      toast('No silent gaps matched the current threshold.');
    } else {
      const totalSec = found.reduce((s, r) => s + (r.end - r.start), 0);
      toast(`Found ${found.length} silent gap${found.length > 1 ? 's' : ''} (${totalSec.toFixed(1)}s).`);
    }
  };

  const handleRemoveSilences = () => {
    if (silences.length === 0) return;
    const keptSpans = audioEngineStore.removeSilencesRipple(clip.id, silences);
    audioScheduler.scheduleRebuildIfPlaying();
    onPersistAudio();
    if (cutLinkedVideo && keptSpans.length > 0) {
      onApplyLinkedVideoCuts(keptSpans);
    }
    toast(`Removed ${silences.length} silent gap${silences.length > 1 ? 's' : ''} cleanly.`);
  };

  const handleDetectBeats = async () => {
    const buf = audioEngineStore.getBuffer(clip.assetId);
    if (!buf || !asset) return;
    setDetectingBeats(true);
    try {
      const ch0 = buf.getChannelData(0);
      const beats = await audioAnalysisClient.detectBeats(ch0, buf.sampleRate);
      audioEngineStore.updateAsset(asset.id, {
        peaks: {
          ...asset.peaks,
          beatTimestamps: beats,
        },
      });
      onPersistAudio();
      toast(`Detected ${beats.length} beat markers.`);
    } finally {
      setDetectingBeats(false);
    }
  };

  const canSplitAtPlayhead =
    playhead > clip.startTime + 0.05 && playhead < clip.startTime + clip.duration - 0.05;

  return (
    <div className="audio-inspector">
      <div className="audio-insp-head">
        <button type="button" className="audio-back-btn" onClick={onBackToHub}>
          <ArrowLeft size={13} weight="bold" />
          <span>Audio Hub</span>
        </button>
        <div className="audio-insp-title-row">
          <span className="audio-insp-title" title={asset?.name ?? 'Audio Clip'}>
            {asset?.name ?? 'Audio Clip'}
          </span>
          <span className="audio-insp-meta tabular">
            {track?.name ?? 'Audio'} · {clip.duration.toFixed(2)}s
          </span>
        </div>
      </div>

      <div className="audio-seg-tabs" role="tablist">
        {(
          [
            { id: 'mix', label: 'Mix', icon: SlidersHorizontal },
            { id: 'enhance', label: 'Enhance', icon: Waveform },
            { id: 'smart', label: 'Smart Tools', icon: MagicWand },
          ] as const
        ).map((item) => {
          const TabIcon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={'audio-seg-tab' + (active ? ' on' : '')}
              onClick={() => setTab(item.id)}
            >
              <TabIcon size={13} weight={active ? 'duotone' : 'regular'} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'mix' && (
        <div className="audio-sec-stack">
          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>Volume</span>
              <span className="tabular">
                {Math.round(clip.volume * 100)}% ({formatDb(clip.volume)})
              </span>
            </div>
            <input
              type="range"
              className="audio-slider"
              min={0}
              max={2}
              step={0.02}
              value={clip.volume}
              onChange={(ev) => updateClipAndSync({ volume: Number(ev.target.value) })}
              onPointerUp={() => onPersistAudio()}
            />
          </div>

          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>Stereo Pan</span>
              <span className="tabular">
                {Math.abs(clip.pan) < 0.02
                  ? 'Center'
                  : clip.pan < 0
                    ? `L ${Math.round(Math.abs(clip.pan) * 100)}%`
                    : `R ${Math.round(clip.pan * 100)}%`}
              </span>
            </div>
            <input
              type="range"
              className="audio-slider"
              min={-1}
              max={1}
              step={0.02}
              value={clip.pan}
              onChange={(ev) => updateClipAndSync({ pan: Number(ev.target.value) })}
              onPointerUp={() => onPersistAudio()}
            />
          </div>

          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>Fade In</span>
              <span className="tabular">{clip.fadeInSec.toFixed(2)}s</span>
            </div>
            <input
              type="range"
              className="audio-slider"
              min={0}
              max={Number(Math.min(5, clip.duration * 0.5).toFixed(2))}
              step={0.05}
              value={clip.fadeInSec}
              onChange={(ev) => updateClipAndSync({ fadeInSec: Number(ev.target.value) })}
              onPointerUp={() => onPersistAudio()}
            />
          </div>

          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>Fade Out</span>
              <span className="tabular">{clip.fadeOutSec.toFixed(2)}s</span>
            </div>
            <input
              type="range"
              className="audio-slider"
              min={0}
              max={Number(Math.min(5, clip.duration * 0.5).toFixed(2))}
              step={0.05}
              value={clip.fadeOutSec}
              onChange={(ev) => updateClipAndSync({ fadeOutSec: Number(ev.target.value) })}
              onPointerUp={() => onPersistAudio()}
            />
          </div>

          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>Fade Curve</span>
            </div>
            <div className="audio-chip-grid">
              {(['equal-power', 'linear'] as const).map((curve) => (
                <button
                  key={curve}
                  type="button"
                  className={'audio-chip-btn' + (clip.fadeCurve === curve ? ' on' : '')}
                  onClick={() => updateClipAndSync({ fadeCurve: curve }, true)}
                >
                  {curve === 'equal-power' ? 'Equal Power' : 'Linear'}
                </button>
              ))}
            </div>
          </div>

          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>Speed</span>
              <span className="tabular">{clip.playbackRate.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              className="audio-slider"
              min={0.5}
              max={2}
              step={0.05}
              value={clip.playbackRate}
              onChange={(ev) => updateClipAndSync({ playbackRate: Number(ev.target.value) })}
              onPointerUp={() => onPersistAudio()}
            />
          </div>

          <div className="audio-divider" />

          <div className="audio-action-row">
            <button
              type="button"
              className="audio-action-btn"
              disabled={!canSplitAtPlayhead}
              title="Split audio clip at playhead (S)"
              onClick={() => {
                const pair = audioEngineStore.splitClipAt(clip.id, playhead);
                if (pair) {
                  audioScheduler.scheduleRebuildIfPlaying();
                  onPersistAudio();
                  toast('Split audio clip at playhead.');
                }
              }}
            >
              <Scissors size={13} />
              <span>Split (S)</span>
            </button>
            <button
              type="button"
              className={'audio-action-btn' + (clip.muted ? ' on' : '')}
              onClick={() => updateClipAndSync({ muted: !clip.muted }, true)}
            >
              {clip.muted ? <SpeakerSlash size={13} /> : <SpeakerHigh size={13} />}
              <span>{clip.muted ? 'Unmute' : 'Mute'}</span>
            </button>
          </div>

          <button
            type="button"
            className="audio-action-btn danger full"
            onClick={() => {
              audioEngineStore.deleteClip(clip.id);
              audioScheduler.scheduleRebuildIfPlaying();
              onPersistAudio();
              toast('Removed audio clip.');
            }}
          >
            <Trash size={13} />
            <span>Delete Clip</span>
          </button>
        </div>
      )}

      {tab === 'enhance' && (
        <div className="audio-sec-stack">
          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>Voice Clarity Preset</span>
            </div>
            <div className="audio-chip-grid">
              {VOICE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={'audio-chip-btn' + (clip.dsp.preset === p.id ? ' on' : '')}
                  onClick={() => applyVoicePreset(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="audio-divider" />

          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>High-Pass Filter (Rumble Cut)</span>
              <span className="tabular">{clip.dsp.highPassHz === 0 ? 'Off' : `${clip.dsp.highPassHz} Hz`}</span>
            </div>
            <input
              type="range"
              className="audio-slider"
              min={0}
              max={250}
              step={5}
              value={clip.dsp.highPassHz}
              onChange={(ev) =>
                updateClipAndSync({ dsp: { ...clip.dsp, highPassHz: Number(ev.target.value) } })
              }
              onPointerUp={() => onPersistAudio()}
            />
          </div>

          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>Vocal Presence (3.2 kHz)</span>
              <span className="tabular">
                {clip.dsp.presenceDb >= 0 ? '+' : ''}
                {clip.dsp.presenceDb.toFixed(1)} dB
              </span>
            </div>
            <input
              type="range"
              className="audio-slider"
              min={-6}
              max={6}
              step={0.5}
              value={clip.dsp.presenceDb}
              onChange={(ev) =>
                updateClipAndSync({ dsp: { ...clip.dsp, presenceDb: Number(ev.target.value) } })
              }
              onPointerUp={() => onPersistAudio()}
            />
          </div>

          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>De-Esser (6.8 kHz)</span>
              <span className="tabular">{clip.dsp.deEssDb.toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              className="audio-slider"
              min={-8}
              max={0}
              step={0.5}
              value={clip.dsp.deEssDb}
              onChange={(ev) =>
                updateClipAndSync({ dsp: { ...clip.dsp, deEssDb: Number(ev.target.value) } })
              }
              onPointerUp={() => onPersistAudio()}
            />
          </div>

          <label className="audio-toggle-row">
            <span>Dynamics Compressor</span>
            <input
              type="checkbox"
              checked={clip.dsp.compressorEnabled}
              onChange={(ev) =>
                updateClipAndSync(
                  { dsp: { ...clip.dsp, compressorEnabled: ev.target.checked } },
                  true,
                )
              }
            />
          </label>

          {clip.dsp.compressorEnabled && (
            <>
              <div className="audio-param-row">
                <div className="audio-param-label">
                  <span>Threshold</span>
                  <span className="tabular">{clip.dsp.compressorThresholdDb} dB</span>
                </div>
                <input
                  type="range"
                  className="audio-slider"
                  min={-36}
                  max={-6}
                  step={1}
                  value={clip.dsp.compressorThresholdDb}
                  onChange={(ev) =>
                    updateClipAndSync({
                      dsp: { ...clip.dsp, compressorThresholdDb: Number(ev.target.value) },
                    })
                  }
                  onPointerUp={() => onPersistAudio()}
                />
              </div>
              <div className="audio-param-row">
                <div className="audio-param-label">
                  <span>Ratio</span>
                  <span className="tabular">{clip.dsp.compressorRatio.toFixed(1)}:1</span>
                </div>
                <input
                  type="range"
                  className="audio-slider"
                  min={1.5}
                  max={10}
                  step={0.5}
                  value={clip.dsp.compressorRatio}
                  onChange={(ev) =>
                    updateClipAndSync({
                      dsp: { ...clip.dsp, compressorRatio: Number(ev.target.value) },
                    })
                  }
                  onPointerUp={() => onPersistAudio()}
                />
              </div>
            </>
          )}

          <div className="audio-divider" />

          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>Loudness Normalization</span>
              <span className="tabular">
                {asset?.integratedLufs !== undefined
                  ? `Measured ${asset.integratedLufs.toFixed(1)} LUFS`
                  : 'LUFS'}
              </span>
            </div>
            <div className="audio-chip-grid">
              <button
                type="button"
                disabled={normalizing}
                className={'audio-chip-btn' + (clip.dsp.normalizeLufs === -14 ? ' on' : '')}
                onClick={() => void handleNormalize(clip.dsp.normalizeLufs === -14 ? null : -14)}
              >
                -14 LUFS (Social)
              </button>
              <button
                type="button"
                disabled={normalizing}
                className={'audio-chip-btn' + (clip.dsp.normalizeLufs === -16 ? ' on' : '')}
                onClick={() => void handleNormalize(clip.dsp.normalizeLufs === -16 ? null : -16)}
              >
                -16 LUFS (Podcast)
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'smart' && (
        <div className="audio-sec-stack">
          <div className="audio-smart-card">
            <div className="audio-smart-card-head">
              <strong>Auto-Ducking (Music under Voice)</strong>
              <input
                type="checkbox"
                checked={snap.duckingConfig.enabled}
                onChange={(ev) => {
                  audioEngineStore.setDuckingConfig({ enabled: ev.target.checked });
                  audioScheduler.scheduleRebuildIfPlaying();
                  onPersistAudio();
                }}
              />
            </div>
            <p className="audio-hint">
              Automatically lowers Music tracks whenever Voice or Detached Video Audio is speaking.
            </p>
            {snap.duckingConfig.enabled && (
              <>
                <div className="audio-param-row">
                  <div className="audio-param-label">
                    <span>Duck Depth</span>
                    <span className="tabular">{snap.duckingConfig.duckAmountDb} dB</span>
                  </div>
                  <input
                    type="range"
                    className="audio-slider"
                    min={-24}
                    max={-4}
                    step={1}
                    value={snap.duckingConfig.duckAmountDb}
                    onChange={(ev) => {
                      audioEngineStore.setDuckingConfig({ duckAmountDb: Number(ev.target.value) });
                      audioScheduler.scheduleRebuildIfPlaying();
                    }}
                    onPointerUp={() => onPersistAudio()}
                  />
                </div>
                <div className="audio-param-row">
                  <div className="audio-param-label">
                    <span>Voice Threshold</span>
                    <span className="tabular">{snap.duckingConfig.thresholdDb} dB</span>
                  </div>
                  <input
                    type="range"
                    className="audio-slider"
                    min={-48}
                    max={-16}
                    step={1}
                    value={snap.duckingConfig.thresholdDb}
                    onChange={(ev) => {
                      audioEngineStore.setDuckingConfig({ thresholdDb: Number(ev.target.value) });
                      audioScheduler.scheduleRebuildIfPlaying();
                    }}
                    onPointerUp={() => onPersistAudio()}
                  />
                </div>
                {track && (
                  <label className="audio-toggle-row">
                    <span>Duck this track ({track.name})</span>
                    <input
                      type="checkbox"
                      checked={track.autoDuckTarget}
                      onChange={(ev) => {
                        audioEngineStore.updateTrack(track.id, { autoDuckTarget: ev.target.checked });
                        audioScheduler.scheduleRebuildIfPlaying();
                        onPersistAudio();
                      }}
                    />
                  </label>
                )}
              </>
            )}
          </div>

          <div className="audio-smart-card">
            <div className="audio-smart-card-head">
              <strong>Smart Silence Remover</strong>
            </div>
            <div className="audio-param-row">
              <div className="audio-param-label">
                <span>Silence Threshold</span>
                <span className="tabular">{silenceCfg.thresholdDb} dB</span>
              </div>
              <input
                type="range"
                className="audio-slider"
                min={-55}
                max={-20}
                step={1}
                value={silenceCfg.thresholdDb}
                onChange={(ev) =>
                  setSilenceCfg((prev) => ({ ...prev, thresholdDb: Number(ev.target.value) }))
                }
              />
            </div>
            <div className="audio-param-row">
              <div className="audio-param-label">
                <span>Min Silence Duration</span>
                <span className="tabular">{silenceCfg.minSilenceMs} ms</span>
              </div>
              <input
                type="range"
                className="audio-slider"
                min={200}
                max={1500}
                step={50}
                value={silenceCfg.minSilenceMs}
                onChange={(ev) =>
                  setSilenceCfg((prev) => ({ ...prev, minSilenceMs: Number(ev.target.value) }))
                }
              />
            </div>
            <div className="audio-param-row">
              <div className="audio-param-label">
                <span>Speech Padding</span>
                <span className="tabular">{silenceCfg.paddingMs} ms</span>
              </div>
              <input
                type="range"
                className="audio-slider"
                min={0}
                max={250}
                step={10}
                value={silenceCfg.paddingMs}
                onChange={(ev) =>
                  setSilenceCfg((prev) => ({ ...prev, paddingMs: Number(ev.target.value) }))
                }
              />
            </div>
            <label className="audio-toggle-row">
              <span>Also create jump-cut video clips</span>
              <input
                type="checkbox"
                checked={cutLinkedVideo}
                onChange={(ev) => setCutLinkedVideo(ev.target.checked)}
              />
            </label>
            <div className="audio-action-row">
              <button type="button" className="audio-action-btn" onClick={handleScanSilences}>
                Scan Silences
              </button>
              <button
                type="button"
                className="audio-action-btn primary"
                disabled={silences.length === 0}
                onClick={handleRemoveSilences}
              >
                Remove ({silences.length})
              </button>
            </div>
            {silences.length > 0 && (
              <div className="audio-silence-summary tabular">
                {silences.length} silent gap{silences.length > 1 ? 's' : ''} highlighted (
                {silences.reduce((s, r) => s + (r.end - r.start), 0).toFixed(1)}s)
              </div>
            )}
          </div>

          <div className="audio-smart-card">
            <div className="audio-smart-card-head">
              <strong>Beat Markers (Snap to Beat)</strong>
              <span className="audio-insp-meta tabular">
                {asset?.peaks.beatTimestamps.length ?? 0} beats
              </span>
            </div>
            <p className="audio-hint">
              Detects rhythmic transients on music clips for magnetic snapping on the timeline.
            </p>
            <button
              type="button"
              className="audio-action-btn full"
              disabled={detectingBeats}
              onClick={() => void handleDetectBeats()}
            >
              {detectingBeats ? 'Analyzing Beats…' : 'Detect Beats on Clip'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
