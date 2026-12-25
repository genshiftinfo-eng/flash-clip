'use client'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  FilmStrip,
  Microphone,
  Monitor,
  MusicNotes,
  Plus,
  Stop,
  Trash,
  UploadSimple,
  Waveform,
} from '@phosphor-icons/react'
import { basename, bytes, time, type Project } from '../../../packages/shared/model'
import { socialBrandKitStore } from '../../../packages/social-overlays'
import type { Controls } from './common'
import { AudioClipInspector } from './AudioClipInspector'
import { importAudioBlob } from './lib/audio/audio-decoder'
import { audioScheduler } from './lib/audio/audio-scheduler'
import { audioEngineStore } from './lib/audio/audio-store'
import type { AudioTrackRole } from './lib/audio/types'

export type MediaFilter = 'all' | 'video' | 'audio' | 'images'

export type LocalImageAsset = {
  id: string
  name: string
  url: string
  width: number
  height: number
  bytes: number
}

export function categorizeMediaFile(file: File): 'video' | 'audio' | 'image' | 'unknown' {
  const mime = (file.type || '').toLowerCase()
  const name = (file.name || '').toLowerCase()
  if (mime.startsWith('video/') || /\.(mp4|mov|mkv|webm|m4v|ts)$/i.test(name)) return 'video'
  if (mime.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(name)) return 'audio'
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(name)) return 'image'
  return 'unknown'
}

type Props = {
  c: Controls
  projects: Project[]
  images: LocalImageAsset[]
  onOpenProject: (id: string) => void
  onFilesSelected: (files: File[]) => Promise<void> | void
  onRemoveImage: (id: string) => void
  onDetachVideoAudio: () => Promise<void> | void
  onPersistAudio: () => void
  onApplyLinkedVideoCuts: (keptSpans: { start: number; end: number }[]) => void
  onRecordScreen: () => void
  initialFilter?: MediaFilter
  autoStartVoiceoverToken?: number
}

export function UnifiedMediaPanel({
  c,
  projects,
  images,
  onOpenProject,
  onFilesSelected,
  onRemoveImage,
  onDetachVideoAudio,
  onPersistAudio,
  onApplyLinkedVideoCuts,
  onRecordScreen,
  initialFilter = 'all',
  autoStartVoiceoverToken = 0,
}: Props) {
  const [filter, setFilter] = useState<MediaFilter>(initialFilter)
  const [isRecordingVo, setIsRecordingVo] = useState(false)
  const [recSec, setRecSec] = useState(0)
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recChunksRef = useRef<Blob[]>([])
  const recStartRef = useRef(0)
  const lastVoTokenRef = useRef(autoStartVoiceoverToken)

  const audioSnap = useSyncExternalStore(
    audioEngineStore.subscribeUI,
    audioEngineStore.getSnapshot,
    audioEngineStore.getSnapshot,
  )

  const selectedAudioClip = audioSnap.selectedClipId
    ? audioSnap.clips.find((cl) => cl.id === audioSnap.selectedClipId) ?? null
    : null

  const audioAssets = Array.from(audioSnap.assets.values())

  useEffect(() => {
    if (!isRecordingVo) return
    const id = window.setInterval(() => {
      setRecSec((performance.now() - recStartRef.current) / 1000)
    }, 100)
    return () => window.clearInterval(id)
  }, [isRecordingVo])

  const ensureTrackForRole = (role: AudioTrackRole): string => {
    const existing = audioEngineStore.getTracks().find((tr) => tr.role === role)
    if (existing) return existing.id
    const name = role === 'voice' ? 'Voiceover' : role === 'music' ? 'Music' : role === 'sfx' ? 'SFX' : 'Audio'
    return audioEngineStore.addTrack(role, name).id
  }

  const stopVoiceover = () => {
    const rec = recorderRef.current
    if (rec && rec.state !== 'inactive') {
      rec.stop()
    }
    setIsRecordingVo(false)
  }

  const startVoiceover = async () => {
    if (isRecordingVo) {
      stopVoiceover()
      return
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      c.toast('Microphone recording is not supported in this browser.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : ''
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      recChunksRef.current = []
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data)
      }
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop())
        const blob = new Blob(recChunksRef.current, { type: rec.mimeType || 'audio/webm' })
        if (blob.size < 256) return
        try {
          const decoded = await importAudioBlob({
            blob,
            name: `Voiceover ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.webm`,
            mimeType: blob.type || 'audio/webm',
          })
          audioEngineStore.addAsset(decoded.asset, decoded.buffer)
          const trackId = ensureTrackForRole('voice')
          audioEngineStore.addClip({
            assetId: decoded.asset.id,
            trackId,
            startTime: c.t,
          })
          audioScheduler.scheduleRebuildIfPlaying()
          onPersistAudio()
          c.toast('Recorded voiceover onto timeline.')
        } catch {
          c.toast('Could not decode voiceover recording.')
        }
      }
      recorderRef.current = rec
      recStartRef.current = performance.now()
      setRecSec(0)
      setIsRecordingVo(true)
      rec.start()
    } catch {
      c.toast('Microphone permission was denied.')
    }
  }

  useEffect(() => {
    if (autoStartVoiceoverToken > lastVoTokenRef.current) {
      lastVoTokenRef.current = autoStartVoiceoverToken
      setFilter('audio')
      void startVoiceover()
    }
  }, [autoStartVoiceoverToken])

  const handleAddAudioAssetToTimeline = (assetId: string) => {
    const asset = audioSnap.assets.get(assetId)
    if (!asset) return
    const trackId = ensureTrackForRole('music')
    audioEngineStore.addClip({
      assetId: asset.id,
      trackId,
      startTime: c.t,
    })
    audioScheduler.scheduleRebuildIfPlaying()
    onPersistAudio()
    c.toast(`Added ${basename(asset.name)} to timeline.`)
  }

  if (selectedAudioClip) {
    return (
      <div className="unified-media-panel">
        <AudioClipInspector
          playhead={c.t}
          onBackToHub={() => audioEngineStore.setSelectedClipId(null)}
          onPersistAudio={onPersistAudio}
          onApplyLinkedVideoCuts={onApplyLinkedVideoCuts}
          toast={c.toast}
        />
      </div>
    )
  }

  const showVideos = filter === 'all' || filter === 'video'
  const showAudio = filter === 'all' || filter === 'audio'
  const showImages = filter === 'all' || filter === 'images'
  const hasAnyItems =
    (showVideos && projects.length > 0) ||
    (showAudio && audioAssets.length > 0) ||
    (showImages && images.length > 0)

  return (
    <div className="unified-media-panel">
      <input
        ref={fileInputRef}
        type="file"
        hidden
        multiple
        accept="video/*,audio/*,image/*,.mov,.mkv,.m4v,.ts"
        onChange={(ev) => {
          const picked = Array.from(ev.target.files ?? [])
          ev.target.value = ''
          if (picked.length) void onFilesSelected(picked)
        }}
      />

      <div
        role="button"
        tabIndex={0}
        className={'local-dropzone' + (dragOver ? ' active' : '')}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault()
            fileInputRef.current?.click()
          }
        }}
        onDragOver={(ev) => {
          ev.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(ev) => {
          ev.preventDefault()
          setDragOver(false)
          const dropped = Array.from(ev.dataTransfer.files ?? [])
          if (dropped.length) void onFilesSelected(dropped)
        }}
      >
        <UploadSimple size={20} weight="regular" />
        <strong>Drop video, audio, or images</strong>
        <span>100% local — files never leave your device</span>
      </div>

      <div className="media-secondary-actions">
        <button type="button" className="media-secondary-btn" onClick={onRecordScreen}>
          <Monitor size={14} weight="regular" />
          Record screen
        </button>
        <button
          type="button"
          className={'media-secondary-btn' + (isRecordingVo ? ' is-recording' : '')}
          onClick={() => void startVoiceover()}
        >
          {isRecordingVo ? <Stop size={14} weight="fill" /> : <Microphone size={14} weight="regular" />}
          {isRecordingVo ? `Stop ${recSec.toFixed(1)}s` : 'Record voiceover'}
        </button>
      </div>

      {c.asset.info.audio && (
        <button
          type="button"
          className="secondary wide"
          onClick={() => void onDetachVideoAudio()}
        >
          <Waveform size={15} weight="regular" />
          Detach audio from video
        </button>
      )}

      <div className="ed-subtabs" role="tablist" aria-label="Media filter">
        {(
          [
            ['all', 'All'],
            ['video', 'Video'],
            ['audio', 'Audio'],
            ['images', 'Images'],
          ] as [MediaFilter, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            className={filter === id ? 'on' : ''}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {!hasAnyItems ? (
        <p className="media-empty-hint">
          {filter === 'audio'
            ? 'No audio files yet. Drop MP3/WAV files or record a voiceover.'
            : filter === 'images'
              ? 'No images yet. Drop PNG or JPEG files to use in overlays.'
              : 'Drop local media files above to build your library.'}
        </p>
      ) : (
        <div className="media-list">
          {showVideos &&
            projects.map((p) => {
              const isCurrent = p.asset.id === c.asset.id
              const thumb = p.asset.info.thumbs[0]
              return (
                <div
                  key={p.asset.id}
                  className={'media-item' + (isCurrent ? ' is-active' : '')}
                  onClick={() => {
                    if (!isCurrent) onOpenProject(p.asset.id)
                  }}
                >
                  <div className="media-item-main">
                    <div className="media-item-thumb">
                      {thumb ? <img src={thumb} alt="" /> : <FilmStrip size={15} weight="regular" />}
                    </div>
                    <div className="media-item-info">
                      <span className="media-item-name" title={p.asset.name}>
                        {basename(p.asset.name)}
                      </span>
                      <span className="media-item-meta">
                        Video · {time(p.asset.info.duration).slice(3, -4)} · {bytes(p.asset.bytes)}
                      </span>
                    </div>
                  </div>
                </div>
              )
            })}

          {showAudio &&
            audioAssets.map((a) => (
              <div key={a.id} className="media-item" onClick={() => handleAddAudioAssetToTimeline(a.id)}>
                <div className="media-item-main">
                  <div className="media-item-thumb">
                    <MusicNotes size={15} weight="regular" />
                  </div>
                  <div className="media-item-info">
                    <span className="media-item-name" title={a.name}>
                      {basename(a.name)}
                    </span>
                    <span className="media-item-meta">
                      Audio · {time(a.duration).slice(3, -4)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="ghost-icon-btn"
                  aria-label={`Add ${a.name} to timeline`}
                  title="Add to timeline"
                  onClick={(ev) => {
                    ev.stopPropagation()
                    handleAddAudioAssetToTimeline(a.id)
                  }}
                >
                  <Plus size={14} weight="bold" />
                </button>
              </div>
            ))}

          {showImages &&
            images.map((img) => (
              <div
                key={img.id}
                className="media-item"
                onClick={() => {
                  socialBrandKitStore.update({ avatarBlobUrl: img.url })
                  c.toast(`Applied ${basename(img.name)} to your profile avatar.`)
                }}
              >
                <div className="media-item-main">
                  <div className="media-item-thumb">
                    <img src={img.url} alt={img.name} />
                  </div>
                  <div className="media-item-info">
                    <span className="media-item-name" title={img.name}>
                      {basename(img.name)}
                    </span>
                    <span className="media-item-meta">
                      Image · {img.width}×{img.height}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="ghost-icon-btn"
                  aria-label={`Remove ${img.name}`}
                  onClick={(ev) => {
                    ev.stopPropagation()
                    onRemoveImage(img.id)
                  }}
                >
                  <Trash size={14} weight="regular" />
                </button>
              </div>
            ))}
        </div>
      )}
    </div>
  )
}
