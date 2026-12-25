import { z } from 'zod'

export type Range = { start: number; end: number }
export type Word = Range & { text: string; behindSubject?: boolean }
export type Clip = Range & { id: string; name: string; reason?: string; score?: number }
export type Info = {
  duration: number
  width: number
  height: number
  fps: number
  audio: boolean
  codec: string
  thumbs: string[]
  peaks: number[]
  focus: number[]
}
export type Asset = { id: string; name: string; bytes: number; info: Info }
export type FramingMode = 'Auto' | 'Fill' | 'Fit' | 'Blur'
export type Framing = { ratio: string; mode: FramingMode; x: number; y: number; zoom: number }
export type Layer = Range & {
  id: string
  offset: number
  x: number
  y: number
  scale: number
  opacity: number
}
export function layerBox(layer: Layer, aspect: number, width: number, height: number) {
  const w = Math.min(width, height * aspect) * layer.scale
  const h = w / aspect
  return { x: (width - w) * layer.x, y: (height - h) * layer.y, w, h }
}
export type KineticPresetId =
  | 'none'
  | 'spring-pop'
  | 'karaoke-pill'
  | 'punch-scale'
  | 'slide-snap'
  | 'typewriter-beam'
  | 'word-glow'
export type KineticStyle = {
  preset: KineticPresetId
  accentColor: string
  textColor: string
  strokeColor: string
  strokeWidth: number
  springDamping: number
  springStiffness: number
  activeScale: number
  uppercase: boolean
  customFontId?: string
  customFontName?: string
  customFontLabel?: string
}
export type OcclusionMode = 'none' | 'behind-subject' | 'auto-hero-behind'
export type MotionPresetOverrides = {
  layoutEngine?: string
  activeWordShader?: string
  typographyPairId?: string
  surfaceMaterial?: string
  paletteId?: string
  accentColor?: string
  textColor?: string
  occlusionMode?: OcclusionMode
  vocalEcho?: boolean
}
export type SpeedRampPresetId = 'none' | 'montage' | 'hero-slowmo' | 'bullet-time' | 'flash-whip' | 'custom'
export type SpeedRampPoint = {
  x: number
  speed: number
}
export type SpeedRamp = {
  enabled: boolean
  preset: SpeedRampPresetId
  points: SpeedRampPoint[]
  curveTension: number
  shutterAngle: number
  preservePitch: boolean
}
export type CustomFontRef = {
  id: string
  name: string
  label: string
}
export type BeatDensity = 'bars' | 'beats' | 'all'
export type DuckingConfig = {
  enabled: boolean
  thresholdDb: number
  reductionDb: number
  attackMs: number
  releaseMs: number
  useTranscript: boolean
}
export type AudioPro = {
  bpm: number
  confidence: number
  beats: number[]
  bars: number[]
  onsets: number[]
  snapToBeats: boolean
  beatDensity: BeatDensity
  ducking: DuckingConfig
}
export type ColorPresetId = string

export type HslBandKey = 'red' | 'orange' | 'yellow' | 'green' | 'aqua' | 'blue' | 'purple' | 'magenta'
export type HslBand = { h: number; s: number; l: number }
export type ColorWheelValue = { r: number; g: number; b: number; luma: number }
export type ColorGrade = {
  enabled: boolean
  preset: ColorPresetId
  lutIntensity: number
  customLutId?: string
  customLutName?: string
  exposure: number
  contrast: number
  saturation: number
  temperature: number
  tint?: number
  halation: number
  halationThreshold: number
  bloom: number
  bloomThreshold: number
  grain: number
  vignette: number
  hsl?: Partial<Record<HslBandKey, HslBand>>
  wheels?: {
    lift: ColorWheelValue
    gamma: ColorWheelValue
    gain: ColorWheelValue
    offset: ColorWheelValue
  }
  curves?: {
    luma: number[]
    r: number[]
    g: number[]
    b: number[]
  }
}

export type TimelineTrackKind = 'video' | 'audio' | 'adjustment' | 'text' | 'sticker'
export type TimelineTrack = {
  id: string
  label: string
  kind: TimelineTrackKind
  index: number
  muted: boolean
  solo: boolean
  locked: boolean
  hidden: boolean
  compound?: boolean
  clipIds?: string[]
  opacity?: number
}

export type KeyframeEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'bezier'
export type Keyframe = {
  id: string
  t: number
  x: number
  y: number
  scale: number
  rotation: number
  opacity: number
  easing: KeyframeEasing
  bezier?: [number, number, number, number]
}

export type ClipTransform = {
  rotation: number
  flipH: boolean
  flipV: boolean
  reverse: boolean
  freezeAt?: number
  freezeDuration?: number
  cropTop: number
  cropRight: number
  cropBottom: number
  cropLeft: number
}

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity'
  | 'plus-lighter'

export type MaskShape = 'none' | 'rect' | 'circle' | 'rounded' | 'split' | 'star' | 'text'
export type TrackMatteMode = 'none' | 'alpha' | 'alpha-inverted' | 'luma' | 'luma-inverted'

export type PlacedSticker = {
  id: string
  stickerId: string
  label: string
  x: number
  y: number
  scale: number
  rotation: number
  start: number
  end: number
  pinnedToTrack?: boolean
}

export type VisualEffects = {
  bgRemoval: boolean
  bgThreshold: number
  captionsBehindSubject: boolean
  chromaKey: {
    enabled: boolean
    color: string
    similarity: number
    smoothness: number
    spill: number
  }
  mask: {
    shape: MaskShape
    invert: boolean
    feather: number
    x: number
    y: number
    scale: number
    text: string
    trackMatte: TrackMatteMode
  }
  motionTrack: {
    enabled: boolean
    x: number
    y: number
    label: string
    points: { t: number; x: number; y: number }[]
  }
  transitionIn: string
  transitionOut: string
  transitionDuration: number
  blendMode: BlendMode
  opacity: number
  stabilization: number
  flickerRemoval: 'off' | '50hz' | '60hz' | 'auto'
  skinSmooth: number
  filterId: string
  filterStrength: number
  overlayId: string
  overlayOpacity: number
  motionTemplateId: string
  stickers: PlacedSticker[]
}

export type VoiceEffectId =
  | 'none'
  | 'studio'
  | 'warm'
  | 'radio'
  | 'deep'
  | 'bright'
  | 'echo'
  | 'megaphone'
  | 'robot'

export type AudioStudioFx = {
  noiseReduction: boolean
  noiseStrength: number
  lufsTarget: -14 | -16 | -23 | 0
  voiceEffect: VoiceEffectId
  pitchSemitones: number
  vocalIsolation: boolean
  webgpuOnnxOptIn: boolean
  sfxPins: { id: string; sfxId: string; name: string; t: number; volume: number }[]
}

export type CaptionExtras = {
  lyricsMode: boolean
  glow: number
  pillBg: boolean
  speechBubble: boolean
  deletedWordIndices: number[]
}

export type CaptionBgMode = 'phrase' | 'line' | 'word'
export type CaptionBgStyle = 'solid' | 'glass' | 'outline' | 'brutalist'

export type CaptionBackground = {
  enabled: boolean
  mode: CaptionBgMode
  style: CaptionBgStyle
  color: string
  opacity: number
  paddingX: number
  paddingY: number
  radius: number
  borderWidth: number
  borderColor: string
}

export const DEFAULT_CAPTION_BG: CaptionBackground = {
  enabled: false,
  mode: 'phrase',
  style: 'solid',
  color: '#09090B',
  opacity: 0.78,
  paddingX: 0.42,
  paddingY: 0.22,
  radius: 0.24,
  borderWidth: 0,
  borderColor: '#FFFFFF',
}

export type AspectSafeZone = 'none' | 'tiktok' | 'reels' | 'shorts'

export type SerializedSocialComment = {
  id: string
  avatarStorageId?: string | null
  handle: string
  timeAgo: string
  text: string
  likes: string
  repliesCount?: string
}

export type SerializedSocialOverlayClip = {
  id: string
  templateId: string
  startTime: number
  duration: number
  x: number
  y: number
  scale: number
  rotation: number
  opacity: number
  props: {
    avatarStorageId?: string | null
    displayName: string
    handle: string
    subtext: string
    verified: boolean
    postsCount: string
    followersCount: string
    followingCount: string
    headline: string
    bioText: string
    gridThumbnailStorageIds?: (string | null)[]
    buttonIdleText: string
    buttonActiveText: string
    showBell: boolean
    showCursorClick: boolean
    clickAtRatio: number
    comments: SerializedSocialComment[]
    highlightPhrase: string
    highlightColor: string
    typingSpeed: number
    startCount: number
    endCount: number
    counterLabel: string
    confettiColors: string[]
    theme: 'dark' | 'light'
    accentColor: string
    backgroundColor: string
    textColor: string
    fontFamily: string
    borderRadius: number
    scaleShadow: boolean
  }
}

export type SerializedMultiTrackAudio = {
  tracks: {
    id: string
    name: string
    role: 'video-extracted' | 'voice' | 'music' | 'sfx'
    volume: number
    muted: boolean
    solo: boolean
    locked: boolean
    autoDuckTarget: boolean
    order: number
  }[]
  clips: {
    id: string
    trackId: string
    assetId: string
    startTime: number
    duration: number
    sourceOffset: number
    playbackRate: number
    volume: number
    pan: number
    fadeInSec: number
    fadeOutSec: number
    fadeCurve: 'linear' | 'equal-power'
    muted: boolean
    dsp: {
      preset: 'flat' | 'podcast-pro' | 'broadcast-warmth' | 'crisp-narration' | 'radio-lofi'
      highPassHz: number
      presenceDb: number
      deEssDb: number
      compressorEnabled: boolean
      compressorThresholdDb: number
      compressorRatio: number
      normalizeLufs: -14 | -16 | null
      computedNormalizeGain: number
      radioLowPassHz?: number
    }
  }[]
  assets: {
    id: string
    name: string
    mimeType: string
    duration: number
    sampleRate: number
    channels: number
    storageKey: string
    integratedLufs?: number
    beatTimestamps?: number[]
    sourceVideoClipId?: string
  }[]
  duckingConfig?: {
    enabled: boolean
    duckAmountDb: number
    attackMs: number
    releaseMs: number
    holdMs: number
    thresholdDb: number
  }
}

export type Edit = {
  layer?: Layer
  range: Range
  clips: Clip[]
  frame: Framing
  words: Word[]
  phraseLength?: number
  style: number
  size: number
  position: number
  captions: boolean
  captionFont?: string
  customFont?: CustomFontRef
  muted: boolean
  title: string
  titleUntil: number
  language: string
  motionPresetId?: string
  motionPresetOverrides?: MotionPresetOverrides
  kinetic?: KineticStyle
  speedRamp?: SpeedRamp
  audioPro?: AudioPro
  colorGrade?: ColorGrade
  tracks?: TimelineTrack[]
  keyframes?: Keyframe[]
  transform?: ClipTransform
  visuals?: VisualEffects
  audioFx?: AudioStudioFx
  captionExtras?: CaptionExtras
  captionBg?: CaptionBackground
  safeZone?: AspectSafeZone
  socialOverlays?: SerializedSocialOverlayClip[]
  multiTrackAudio?: SerializedMultiTrackAudio
}
export type Project = { revision?: string; asset: Asset; edit: Edit; modified: number }
export type Format = 'MP4' | 'WebM' | 'WebMAlpha' | 'Copy' | 'M4A' | 'WAV'
export type Render = {
  joined?: boolean
  asset: Asset
  edit: Edit
  format: Format
  quality: 'Medium' | 'High' | 'Very high'
  resolution: number
  fps?: number
  bitrateMbps?: number
  codec?: 'avc' | 'hevc' | 'vp9' | 'av1'
  alpha?: boolean
  alphaOverlayOnly?: boolean
  hardwareAcceleration?: 'no-preference' | 'prefer-hardware' | 'prefer-software'
}
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))
export const basename = (name: string) => name.replace(/\.[^.]+$/, '')
export const safeName = (name: string) =>
  Array.from(name, (c) => (c.charCodeAt(0) < 32 || /[\u202a-\u202e\u2066-\u2069]/u.test(c) ? '-' : c))
    .join('')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 150) || 'Flash Clip'
export function time(t: number, ms = true) {
  const n = Math.max(0, Math.round(t * 1000)),
    pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
  const h = pad(n / 3600000),
    m = pad((n / 60000) % 60),
    s = pad((n / 1000) % 60)
  return (ms || h !== '00' ? h + ':' : '') + m + ':' + s + (ms ? '.' + String(n % 1000).padStart(3, '0') : '')
}
export function parse(t: string) {
  const s = t.trim().replace(',', '.')
  if (!/^(?:\d+:){0,2}\d+(?:\.\d+)?$/.test(s)) return NaN
  return s.split(':').reduce((a, n) => a * 60 + Number(n), 0)
}
export function bound(r: Range, d: number, frame = 0.001) {
  const start = clamp(r.start, 0, Math.max(d - frame, 0))
  return { start, end: clamp(r.end, Math.min(d, start + frame), d) }
}
export function bytes(n: number) {
  return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB'
}
export const initialFrame: Framing = { ratio: 'Source', mode: 'Auto', x: 0.5, y: 0.5, zoom: 1 }
export function newEdit(duration: number): Edit {
  return {
    range: { start: 0, end: duration },
    clips: [],
    frame: initialFrame,
    words: [],
    style: 60,
    size: 1,
    position: 79,
    captions: true,
    muted: false,
    title: '',
    titleUntil: 3,
    language: 'auto',
  }
}
export function dimensions(info: Info, frame: Framing, height = 0) {
  const [w, h] = frame.ratio.split(':').map(Number),
    ratio = w / h || info.width / info.height
  const H = height || Math.min(info.width / ratio, info.height)
  const even = (x: number) => Math.max(2, Math.round(x / 2) * 2)
  return { w: even(H * ratio), h: even(H) }
}
export function computeCoverBox(info: Pick<Info, 'width' | 'height'>, w: number, h: number, zoom = 1) {
  const scale = Math.max(w / Math.max(1, info.width), h / Math.max(1, info.height)) * Math.max(1, zoom)
  const dw = info.width * scale
  const dh = info.height * scale
  return { x: (w - dw) * 0.5, y: (h - dh) * 0.5, dw, dh }
}
export function place(info: Info, frame: Framing, t: number, w: number, h: number) {
  const fit = frame.mode === 'Fit' || frame.mode === 'Blur',
    auto = frame.mode === 'Auto',
    p = info.focus
  const scale = (fit ? Math.min : Math.max)(w / info.width, h / info.height) * frame.zoom
  const dw = info.width * scale,
    dh = info.height * scale
  const idx = clamp((t / Math.max(0.001, info.duration)) * p.length - 0.5, 0, Math.max(0, p.length - 1)),
    i = Math.floor(idx)
  const fx = p.length ? p[i] + ((p[i + 1] ?? p[i]) - p[i]) * (idx - i) : 0.5
  const autoBaseX = dw > w ? clamp((fx * dw - w / 2) / (dw - w), 0, 1) : 0.5
  const x = auto ? clamp(autoBaseX + (frame.x - 0.5), 0, 1) : frame.x
  const y = auto ? clamp(frame.y, 0, 1) : frame.y
  return { x: (w - dw) * x, y: (h - dh) * y, dw, dh }
}
const r = { start: z.number().nonnegative(), end: z.number().positive() }
const unit = z.number().min(0).max(1)
export const projectSchema = z.object({
  layer: z
    .object({
      ...r,
      id: z.string().uuid(),
      offset: z.number().nonnegative(),
      x: unit,
      y: unit,
      opacity: unit,
      scale: unit.min(0.05),
    })
    .optional(),
  range: z.object(r),
  clips: z.array(
    z.object({
      ...r,
      id: z.string(),
      name: z.string(),
      reason: z.string().optional(),
      score: z.number().optional(),
    }),
  ),
  frame: z.object({
    ratio: z.enum(['Source', '16:9', '9:16', '1:1', '4:5', '4:3', '21:9']),
    mode: z.enum(['Auto', 'Fill', 'Fit', 'Blur']),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    zoom: z.number().min(1).max(4),
  }),
  words: z.array(z.object({ ...r, text: z.string(), behindSubject: z.boolean().optional() })),
  phraseLength: z.number().int().min(1).max(8).optional(),
  style: z.number().int().min(0).max(71),
  size: z.number().min(0.4).max(3),
  position: z.number().min(0).max(100),
  captions: z.boolean(),
  captionFont: z.string().max(80).optional(),
  customFont: z
    .object({
      id: z.string(),
      name: z.string(),
      label: z.string(),
    })
    .optional(),
  muted: z.boolean(),
  title: z.string(),
  titleUntil: z.number().nonnegative(),
  language: z.string(),
  motionPresetId: z.string().max(120).optional(),
  motionPresetOverrides: z
    .object({
      layoutEngine: z.string().max(64).optional(),
      activeWordShader: z.string().max(64).optional(),
      typographyPairId: z.string().max(64).optional(),
      surfaceMaterial: z.string().max(64).optional(),
      paletteId: z.string().max(64).optional(),
      accentColor: z.string().max(32).optional(),
      textColor: z.string().max(32).optional(),
      occlusionMode: z.enum(['none', 'behind-subject', 'auto-hero-behind']).optional(),
      vocalEcho: z.boolean().optional(),
    })
    .optional(),
  kinetic: z
    .object({
      preset: z.enum([
        'none',
        'spring-pop',
        'karaoke-pill',
        'punch-scale',
        'slide-snap',
        'typewriter-beam',
        'word-glow',
      ]),
      accentColor: z.string(),
      textColor: z.string(),
      strokeColor: z.string(),
      strokeWidth: z.number().min(0).max(0.3),
      springDamping: z.number().min(2).max(30),
      springStiffness: z.number().min(8).max(50),
      activeScale: z.number().min(1).max(1.6),
      uppercase: z.boolean(),
      customFontId: z.string().optional(),
      customFontName: z.string().optional(),
      customFontLabel: z.string().optional(),
    })
    .optional(),
  speedRamp: z
    .object({
      enabled: z.boolean(),
      preset: z.enum(['none', 'montage', 'hero-slowmo', 'bullet-time', 'flash-whip', 'custom']),
      points: z
        .array(
          z.object({
            x: z.number().min(0).max(1),
            speed: z.number().min(0.1).max(8),
          }),
        )
        .min(2)
        .max(12),
      curveTension: z.number().min(0).max(1),
      shutterAngle: z.number().min(0).max(360),
      preservePitch: z.boolean(),
    })
    .optional(),
  audioPro: z
    .object({
      bpm: z.number().min(0).max(300),
      confidence: z.number().min(0).max(1),
      beats: z.array(z.number().nonnegative()).max(4000),
      bars: z.array(z.number().nonnegative()).max(2000),
      onsets: z.array(z.number().nonnegative()).max(6000),
      snapToBeats: z.boolean(),
      beatDensity: z.enum(['bars', 'beats', 'all']),
      ducking: z.object({
        enabled: z.boolean(),
        thresholdDb: z.number().min(-48).max(-3),
        reductionDb: z.number().min(-30).max(0),
        attackMs: z.number().min(5).max(500),
        releaseMs: z.number().min(40).max(2000),
        useTranscript: z.boolean(),
      }),
    })
    .optional(),
  colorGrade: z
    .object({
      enabled: z.boolean(),
      preset: z.string(),
      lutIntensity: z.number().min(0).max(1),
      customLutId: z.string().optional(),
      customLutName: z.string().optional(),
      exposure: z.number().min(-2).max(2),
      contrast: z.number().min(-0.5).max(0.5),
      saturation: z.number().min(-1).max(1),
      temperature: z.number().min(-1).max(1),
      tint: z.number().min(-1).max(1).optional(),
      halation: z.number().min(0).max(1),
      halationThreshold: z.number().min(0.4).max(0.99),
      bloom: z.number().min(0).max(1),
      bloomThreshold: z.number().min(0.4).max(0.99),
      grain: z.number().min(0).max(1),
      vignette: z.number().min(0).max(1),
      hsl: z.record(z.string(), z.object({ h: z.number(), s: z.number(), l: z.number() })).optional(),
      wheels: z
        .object({
          lift: z.object({ r: z.number(), g: z.number(), b: z.number(), luma: z.number() }),
          gamma: z.object({ r: z.number(), g: z.number(), b: z.number(), luma: z.number() }),
          gain: z.object({ r: z.number(), g: z.number(), b: z.number(), luma: z.number() }),
          offset: z.object({ r: z.number(), g: z.number(), b: z.number(), luma: z.number() }),
        })
        .optional(),
      curves: z
        .object({
          luma: z.array(z.number()),
          r: z.array(z.number()),
          g: z.array(z.number()),
          b: z.array(z.number()),
        })
        .optional(),
    })
    .optional(),
  tracks: z.array(z.any()).optional(),
  keyframes: z.array(z.any()).optional(),
  transform: z.any().optional(),
  visuals: z.any().optional(),
  audioFx: z.any().optional(),
  captionExtras: z.any().optional(),
  captionBg: z
    .object({
      enabled: z.boolean().default(false),
      mode: z.enum(['phrase', 'line', 'word']).default('phrase'),
      style: z.enum(['solid', 'glass', 'outline', 'brutalist']).default('solid'),
      color: z.string().default('#09090B'),
      opacity: z.number().min(0).max(1).default(0.78),
      paddingX: z.number().min(0).max(1.8).default(0.42),
      paddingY: z.number().min(0).max(1.4).default(0.22),
      radius: z.number().min(0).max(1.4).default(0.24),
      borderWidth: z.number().min(0).max(8).default(0),
      borderColor: z.string().default('#FFFFFF'),
    })
    .optional(),
  safeZone: z.enum(['none', 'tiktok', 'reels', 'shorts']).optional(),
  socialOverlays: z.array(z.any()).optional(),
  multiTrackAudio: z.any().optional(),
})
export function readEdit(json: string, d: number) {
  const e = projectSchema.parse(JSON.parse(json))
  if (
    [e.range, ...e.clips, ...e.words, ...(e.layer ? [e.layer] : [])].some(
      (r) => r.start >= r.end || r.end > d + 0.01,
    )
  )
    throw Error('Edit times are outside this source.')
  if (new Set(e.clips.map((c) => c.id)).size !== e.clips.length || e.clips.some((c) => !c.id.trim()))
    throw Error('Clip identifiers must be unique.')
  if (e.words.some((w, i) => !w.text.trim() || (i > 0 && w.start < e.words[i - 1].start)))
    throw Error('Caption words must be nonempty and ordered by time.')
  return e
}
