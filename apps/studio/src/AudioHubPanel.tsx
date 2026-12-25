import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  Circle,
  Microphone,
  MusicNotes,
  Play,
  Plus,
  SpeakerHigh,
  Stop,
  UploadSimple,
  Waveform,
} from '@phosphor-icons/react';
import { clamp } from '../../../packages/shared/model';
import { Select } from './common';
import { AudioClipInspector } from './AudioClipInspector';
import {
  createAudioAssetFromBuffer,
  importAudioBlob,
} from './lib/audio/audio-decoder';
import { audioScheduler } from './lib/audio/audio-scheduler';
import { audioEngineStore } from './lib/audio/audio-store';
import {
  defaultSfxProvider,
  type SfxCategory,
  type SfxItem,
} from './lib/audio/sfx-library';
import {
  AUDIO_TRACK_ROLE_COLORS,
  linearToDb,
  type AudioTrackRole,
} from './lib/audio/types';

type HubTab = 'import' | 'record' | 'sfx';

interface AudioHubPanelProps {
  playhead: number;
  hasVideoAudio: boolean;
  videoMuted: boolean;
  initialTab?: HubTab;
  onDetachVideoAudio: () => Promise<void>;
  onPersistAudio: () => void;
  onApplyLinkedVideoCuts: (keptSpans: { start: number; end: number }[]) => void;
  toast: (msg: string) => void;
}

const SFX_CATEGORIES: { id: 'all' | SfxCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'whoosh', label: 'Whoosh' },
  { id: 'pop', label: 'Pop' },
  { id: 'click', label: 'Click' },
  { id: 'notification', label: 'Notify' },
  { id: 'riser', label: 'Riser' },
  { id: 'impact', label: 'Impact' },
  { id: 'bleep', label: 'Bleep' },
];

export function AudioHubPanel({
  playhead,
  hasVideoAudio,
  videoMuted,
  initialTab,
  onDetachVideoAudio,
  onPersistAudio,
  onApplyLinkedVideoCuts,
  toast,
}: AudioHubPanelProps) {
  const snap = useSyncExternalStore(
    audioEngineStore.subscribeUI,
    audioEngineStore.getSnapshot,
    audioEngineStore.getSnapshot,
  );
  const [hubTab, setHubTab] = useState<HubTab>(initialTab ?? 'import');
  const [showHubOverride, setShowHubOverride] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setHubTab(initialTab);
      setShowHubOverride(true);
    }
  }, [initialTab]);
  const [importing, setImporting] = useState(false);
  const [detaching, setDetaching] = useState(false);
  const [dragHover, setDragHover] = useState(false);

  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState('');
  const [countdownEnabled, setCountdownEnabled] = useState(true);
  const [muteTimelineDuringRec, setMuteTimelineDuringRec] = useState(true);
  const [countdownVal, setCountdownVal] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordElapsed, setRecordElapsed] = useState(0);
  const [micPeakDb, setMicPeakDb] = useState(-96);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recStartPlayheadRef = useRef<number>(0);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recMeterRafRef = useRef<number | null>(null);
  const recAudioCtxRef = useRef<AudioContext | null>(null);
  const auditionStopRef = useRef<(() => void) | null>(null);

  const [sfxCategory, setSfxCategory] = useState<'all' | SfxCategory>('all');
  const [playingSfxId, setPlayingSfxId] = useState<string | null>(null);
  const [addingSfxId, setAddingSfxId] = useState<string | null>(null);

  const prevSelectedRef = useRef<string | null>(snap.selectedClipId);
  useEffect(() => {
    if (snap.selectedClipId && snap.selectedClipId !== prevSelectedRef.current) {
      setShowHubOverride(false);
    }
    prevSelectedRef.current = snap.selectedClipId;
  }, [snap.selectedClipId]);

  useEffect(() => {
    if (hubTab !== 'record' || typeof navigator === 'undefined' || !navigator.mediaDevices) return;
    let mounted = true;
    void navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        if (!mounted) return;
        const inputs = devices.filter((d) => d.kind === 'audioinput');
        setMicDevices(inputs);
        if (inputs.length > 0) {
          setSelectedMicId((prev) => prev || inputs[0].deviceId);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [hubTab]);

  useEffect(() => {
    return () => {
      auditionStopRef.current?.();
      if (recTimerRef.current) clearInterval(recTimerRef.current);
      if (recMeterRafRef.current) cancelAnimationFrame(recMeterRafRef.current);
      recStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioScheduler.setMutedForRecording(false);
    };
  }, []);

  const showInspector = Boolean(snap.selectedClipId && !showHubOverride);

  if (showInspector) {
    return (
      <AudioClipInspector
        playhead={playhead}
        onBackToHub={() => setShowHubOverride(true)}
        onPersistAudio={onPersistAudio}
        onApplyLinkedVideoCuts={onApplyLinkedVideoCuts}
        toast={toast}
      />
    );
  }

  const guessRoleFromName = (name: string, duration: number): AudioTrackRole => {
    const lower = name.toLowerCase();
    if (/(sfx|whoosh|pop|click|hit|impact|bell|ping|riser|bleep)/.test(lower) || duration < 4.5) {
      return 'sfx';
    }
    if (/(voice|vocal|narration|mic|podcast|speech|vo_)/.test(lower)) {
      return 'voice';
    }
    return 'music';
  };

  const handleImportFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setImporting(true);
    let added = 0;
    try {
      for (const file of list) {
        const { asset, buffer } = await importAudioBlob({
          blob: file,
          name: file.name,
          mimeType: file.type,
          includeBeats: true,
        });
        audioEngineStore.addAsset(asset, buffer);
        const role = guessRoleFromName(file.name, asset.duration);
        const track = audioEngineStore.ensureTrackForRole(role);
        audioEngineStore.addClip({
          assetId: asset.id,
          trackId: track.id,
          startTime: playhead,
        });
        added++;
      }
      if (added > 0) {
        audioScheduler.scheduleRebuildIfPlaying();
        onPersistAudio();
        toast(`Imported ${added} audio file${added > 1 ? 's' : ''} to timeline.`);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to decode audio file.');
    } finally {
      setImporting(false);
    }
  };

  const handleFileChange = (ev: ChangeEvent<HTMLInputElement>) => {
    if (ev.target.files?.length) {
      void handleImportFiles(ev.target.files);
      ev.target.value = '';
    }
  };

  const handleDropZone = (ev: DragEvent<HTMLDivElement>) => {
    ev.preventDefault();
    setDragHover(false);
    if (ev.dataTransfer.files?.length) {
      void handleImportFiles(ev.dataTransfer.files);
    }
  };

  const stopMicMeter = () => {
    if (recMeterRafRef.current !== null) {
      cancelAnimationFrame(recMeterRafRef.current);
      recMeterRafRef.current = null;
    }
    if (recAudioCtxRef.current) {
      void recAudioCtxRef.current.close().catch(() => {});
      recAudioCtxRef.current = null;
    }
    setMicPeakDb(-96);
  };

  const startVoiceoverRecording = async () => {
    if (recording || countdownVal !== null) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast('Microphone recording is unavailable in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedMicId
          ? {
              deviceId: { exact: selectedMicId },
              echoCancellation: true,
              noiseSuppression: true,
            }
          : { echoCancellation: true, noiseSuppression: true },
      });
      recStreamRef.current = stream;

      const devices = await navigator.mediaDevices.enumerateDevices();
      setMicDevices(devices.filter((d) => d.kind === 'audioinput'));

      const meterCtx = new window.AudioContext();
      recAudioCtxRef.current = meterCtx;
      const srcNode = meterCtx.createMediaStreamSource(stream);
      const analyser = meterCtx.createAnalyser();
      analyser.fftSize = 512;
      srcNode.connect(analyser);
      const dataBuf = new Float32Array(analyser.fftSize);
      const pollMeter = () => {
        if (!recAudioCtxRef.current) return;
        analyser.getFloatTimeDomainData(dataBuf);
        let peak = 0;
        for (let i = 0; i < dataBuf.length; i++) {
          const a = Math.abs(dataBuf[i]);
          if (a > peak) peak = a;
        }
        setMicPeakDb(linearToDb(peak));
        recMeterRafRef.current = requestAnimationFrame(pollMeter);
      };
      recMeterRafRef.current = requestAnimationFrame(pollMeter);

      if (countdownEnabled) {
        for (const n of [3, 2, 1]) {
          setCountdownVal(n);
          await new Promise((r) => setTimeout(r, 750));
          if (!recStreamRef.current) return;
        }
        setCountdownVal(null);
      }

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recChunksRef.current = [];
      recStartPlayheadRef.current = playhead;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(recChunksRef.current, { type: mime });
        recStreamRef.current?.getTracks().forEach((t) => t.stop());
        recStreamRef.current = null;
        stopMicMeter();
        audioScheduler.setMutedForRecording(false);
        if (recTimerRef.current) {
          clearInterval(recTimerRef.current);
          recTimerRef.current = null;
        }
        setRecording(false);
        setRecordElapsed(0);

        if (blob.size < 256) return;
        try {
          const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
          const { asset, buffer } = await importAudioBlob({
            blob,
            name: `Voiceover ${stamp}`,
            mimeType: mime,
            includeBeats: false,
          });
          audioEngineStore.addAsset(asset, buffer);
          const voiceTrack = audioEngineStore.ensureTrackForRole('voice');
          audioEngineStore.addClip({
            assetId: asset.id,
            trackId: voiceTrack.id,
            startTime: recStartPlayheadRef.current,
          });
          onPersistAudio();
          toast(`Recorded ${asset.duration.toFixed(1)}s voiceover onto ${voiceTrack.name}.`);
        } catch (err) {
          toast(err instanceof Error ? err.message : 'Failed to decode voiceover.');
        }
      };

      if (muteTimelineDuringRec) {
        audioScheduler.setMutedForRecording(true);
      }
      recorderRef.current = recorder;
      recorder.start(150);
      setRecording(true);
      const startedAt = performance.now();
      recTimerRef.current = setInterval(() => {
        setRecordElapsed((performance.now() - startedAt) / 1000);
      }, 100);
    } catch (err) {
      stopMicMeter();
      setCountdownVal(null);
      toast(err instanceof Error ? err.message : 'Microphone access denied.');
    }
  };

  const stopVoiceoverRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleAuditionSfx = async (item: SfxItem) => {
    auditionStopRef.current?.();
    setPlayingSfxId(item.id);
    try {
      const buf = await defaultSfxProvider.renderAudioBuffer(item.id);
      const stop = audioScheduler.previewBuffer(buf, 0.85);
      auditionStopRef.current = stop;
      setTimeout(() => {
        setPlayingSfxId((prev) => (prev === item.id ? null : prev));
      }, Math.ceil(item.durationSec * 1000) + 60);
    } catch {
      setPlayingSfxId(null);
    }
  };

  const handleDropSfx = async (item: SfxItem) => {
    setAddingSfxId(item.id);
    try {
      const existing = snap.assets.get(item.id);
      if (!existing) {
        const buf = await defaultSfxProvider.renderAudioBuffer(item.id);
        const { asset, buffer } = await createAudioAssetFromBuffer({
          buffer: buf,
          name: item.name,
          includeBeats: false,
          existingId: item.id,
        });
        audioEngineStore.addAsset(asset, buffer);
      }
      const sfxTrack = audioEngineStore.ensureTrackForRole('sfx');
      audioEngineStore.addClip({
        assetId: item.id,
        trackId: sfxTrack.id,
        startTime: playhead,
      });
      audioScheduler.scheduleRebuildIfPlaying();
      onPersistAudio();
      toast(`Added "${item.name}" at ${playhead.toFixed(1)}s.`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not add SFX.');
    } finally {
      setAddingSfxId(null);
    }
  };

  const assetList = Array.from(snap.assets.values());
  const sfxItems = defaultSfxProvider
    .listItems()
    .filter((item) => sfxCategory === 'all' || item.category === sfxCategory);
  const micMeterNorm = clamp((micPeakDb + 60) / 60, 0, 1);

  return (
    <div className="audio-hub">
      <div className="audio-seg-tabs" role="tablist">
        {(
          [
            { id: 'import', label: 'Import', icon: MusicNotes },
            { id: 'record', label: 'Record', icon: Microphone },
            { id: 'sfx', label: 'SFX', icon: SpeakerHigh },
          ] as const
        ).map((tab) => {
          const TabIcon = tab.icon;
          const active = hubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={'audio-seg-tab' + (active ? ' on' : '')}
              onClick={() => setHubTab(tab.id)}
            >
              <TabIcon size={13} weight={active ? 'duotone' : 'regular'} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {hubTab === 'import' && (
        <div className="audio-sec-stack">
          <div
            className={'audio-dropzone' + (dragHover ? ' hover' : '')}
            onDragOver={(ev) => {
              ev.preventDefault();
              setDragHover(true);
            }}
            onDragLeave={() => setDragHover(false)}
            onDrop={handleDropZone}
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadSimple size={20} weight="regular" />
            <strong>{importing ? 'Decoding audio…' : 'Drop audio files or browse'}</strong>
            <span>MP3, WAV, M4A, AAC, OGG, FLAC, WebM</span>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.webm,audio/*"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </div>

          <button
            type="button"
            className="audio-action-btn full"
            disabled={!hasVideoAudio || detaching}
            onClick={async () => {
              setDetaching(true);
              try {
                await onDetachVideoAudio();
              } finally {
                setDetaching(false);
              }
            }}
          >
            <Waveform size={14} weight="regular" />
            <span>
              {detaching
                ? 'Detaching Video Audio…'
                : videoMuted
                  ? 'Detach Video Audio Again'
                  : 'Detach Audio from Video'}
            </span>
          </button>

          {assetList.length > 0 && (
            <>
              <div className="audio-divider" />
              <div className="audio-param-label">
                <span>Project Audio ({assetList.length})</span>
              </div>
              <div className="audio-asset-list">
                {assetList.map((asset) => {
                  const role = guessRoleFromName(asset.name, asset.duration);
                  return (
                    <div key={asset.id} className="audio-asset-row">
                      <span
                        className="audio-role-dot"
                        style={{ backgroundColor: AUDIO_TRACK_ROLE_COLORS[role] }}
                      />
                      <div className="audio-asset-info">
                        <span className="audio-asset-name" title={asset.name}>
                          {asset.name}
                        </span>
                        <span className="audio-asset-meta tabular">
                          {asset.duration.toFixed(1)}s
                          {asset.integratedLufs !== undefined
                            ? ` · ${asset.integratedLufs.toFixed(1)} LUFS`
                            : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="audio-mini-add"
                        title="Add to timeline at playhead"
                        onClick={() => {
                          const track = audioEngineStore.ensureTrackForRole(role);
                          audioEngineStore.addClip({
                            assetId: asset.id,
                            trackId: track.id,
                            startTime: playhead,
                          });
                          audioScheduler.scheduleRebuildIfPlaying();
                          onPersistAudio();
                        }}
                      >
                        <Plus size={12} weight="bold" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {hubTab === 'record' && (
        <div className="audio-sec-stack">
          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>Microphone Input</span>
            </div>
            <Select
              label="Microphone input"
              value={selectedMicId}
              disabled={recording}
              options={
                micDevices.length === 0
                  ? { '': 'Default Microphone' }
                  : Object.fromEntries(
                      micDevices.map((d, idx) => [
                        d.deviceId || String(idx),
                        d.label || `Microphone ${idx + 1}`,
                      ]),
                    )
              }
              change={setSelectedMicId}
            />
          </div>

          <div className="audio-param-row">
            <div className="audio-param-label">
              <span>Input Level</span>
              <span className="tabular">
                {micPeakDb <= -90 ? '-∞ dB' : `${micPeakDb.toFixed(1)} dB`}
              </span>
            </div>
            <div className="audio-mic-meter">
              <div
                className="audio-mic-meter-fill"
                style={{
                  transform: `scaleX(${micMeterNorm})`,
                  backgroundColor:
                    micPeakDb > -3 ? '#e05a52' : micPeakDb > -12 ? '#d8a64d' : '#58a882',
                }}
              />
            </div>
          </div>

          <label className="audio-toggle-row">
            <span>3-2-1 Countdown</span>
            <input
              type="checkbox"
              checked={countdownEnabled}
              disabled={recording}
              onChange={(ev) => setCountdownEnabled(ev.target.checked)}
            />
          </label>

          <label className="audio-toggle-row">
            <span>Mute timeline while recording</span>
            <input
              type="checkbox"
              checked={muteTimelineDuringRec}
              disabled={recording}
              onChange={(ev) => setMuteTimelineDuringRec(ev.target.checked)}
            />
          </label>

          <div className="audio-record-cta">
            {countdownVal !== null ? (
              <div className="audio-countdown-pill tabular">Starting in {countdownVal}…</div>
            ) : recording ? (
              <button
                type="button"
                className="audio-record-btn stop"
                onClick={stopVoiceoverRecording}
              >
                <Stop size={14} weight="fill" />
                <span className="tabular">Stop Recording ({recordElapsed.toFixed(1)}s)</span>
              </button>
            ) : (
              <button
                type="button"
                className="audio-record-btn start"
                onClick={() => void startVoiceoverRecording()}
              >
                <Circle size={13} weight="fill" />
                <span>Record at {playhead.toFixed(1)}s</span>
              </button>
            )}
          </div>
        </div>
      )}

      {hubTab === 'sfx' && (
        <div className="audio-sec-stack">
          <div className="audio-sfx-cats">
            {SFX_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={'audio-cat-btn' + (sfxCategory === cat.id ? ' on' : '')}
                onClick={() => setSfxCategory(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="audio-sfx-list">
            {sfxItems.map((item) => (
              <div key={item.id} className="audio-sfx-row">
                <button
                  type="button"
                  className={'audio-sfx-play' + (playingSfxId === item.id ? ' on' : '')}
                  title={`Preview ${item.name}`}
                  onClick={() => void handleAuditionSfx(item)}
                >
                  <Play size={11} weight="fill" />
                </button>
                <div className="audio-sfx-info" onClick={() => void handleAuditionSfx(item)}>
                  <span className="audio-sfx-name">{item.name}</span>
                  <span className="audio-sfx-dur tabular">{item.durationSec.toFixed(2)}s</span>
                </div>
                <button
                  type="button"
                  className="audio-mini-add"
                  disabled={addingSfxId === item.id}
                  title="Drop on SFX track at playhead"
                  onClick={() => void handleDropSfx(item)}
                >
                  <Plus size={12} weight="bold" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
