import type {
  AspectSafeZone,
  SerializedSocialComment,
  SerializedSocialOverlayClip,
} from '../shared/model'

export type { AspectSafeZone, SerializedSocialComment, SerializedSocialOverlayClip }

export type SocialPlatform =
  | 'instagram'
  | 'youtube'
  | 'tiktok'
  | 'twitch'
  | 'kick'
  | 'x'
  | 'reddit'
  | 'generic'

export type SocialCategory =
  | 'follow'
  | 'profile'
  | 'comment'
  | 'milestone'
  | 'interaction'

export interface SocialBrandKit {
  avatarStorageId: string | null
  avatarBlobUrl: string | null
  avatarBitmap: ImageBitmap | null
  displayName: string
  handle: string
  followersCount: string
  postsCount: string
  followingCount: string
  verified: boolean
  accentColor: string
  fontFamily: string
}

export interface CommentItem {
  id: string
  avatarStorageId?: string | null
  avatarBlobUrl: string | null
  avatarBitmap: ImageBitmap | null
  handle: string
  timeAgo: string
  text: string
  likes: string
  repliesCount?: string
}

export interface SocialOverlayProps {
  avatarStorageId?: string | null
  avatarBlobUrl: string | null
  avatarBitmap: ImageBitmap | null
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
  gridThumbnails: (ImageBitmap | null)[]

  buttonIdleText: string
  buttonActiveText: string
  showBell: boolean
  showCursorClick: boolean
  clickAtRatio: number

  comments: CommentItem[]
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

export type FieldType =
  | 'avatar'
  | 'text'
  | 'textarea'
  | 'number'
  | 'toggle'
  | 'color'
  | 'select'
  | 'font'
  | 'slider'
  | 'comments-list'
  | 'color-array'

export interface FieldSchema {
  key: keyof SocialOverlayProps
  label: string
  type: FieldType
  group: 'content' | 'style' | 'motion'
  options?: { label: string; value: string }[]
  min?: number
  max?: number
  step?: number
}

export type SocialCanvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export interface SocialTemplate {
  id: string
  name: string
  platform: SocialPlatform
  category: SocialCategory
  defaultDuration: number
  baseWidth: number
  baseHeight: number
  defaultPosition: { x: number; y: number }
  schema: FieldSchema[]
  defaults: Partial<SocialOverlayProps>
  render: (
    ctx: SocialCanvas2D,
    props: SocialOverlayProps,
    t: number,
    duration: number,
  ) => void
}

export interface SocialOverlayClip {
  id: string
  templateId: string
  startTime: number
  duration: number
  x: number
  y: number
  scale: number
  rotation: number
  opacity: number
  props: SocialOverlayProps
}

export const SOCIAL_FONT_OPTIONS: { label: string; value: string }[] = [
  { label: 'Plus Jakarta Sans', value: 'Plus Jakarta Sans' },
  { label: 'Bricolage Grotesque', value: 'Bricolage Grotesque' },
  { label: 'Space Grotesk', value: 'Space Grotesk' },
  { label: 'Syne', value: 'Syne' },
  { label: 'Anton', value: 'Anton' },
  { label: 'Oswald', value: 'Oswald' },
  { label: 'Instrument Serif', value: 'Instrument Serif' },
  { label: 'Playfair Display', value: 'Playfair Display' },
  { label: 'JetBrains Mono', value: 'JetBrains Mono' },
]

export function serializeSocialClip(clip: SocialOverlayClip): SerializedSocialOverlayClip {
  const p = clip.props
  return {
    id: clip.id,
    templateId: clip.templateId,
    startTime: clip.startTime,
    duration: clip.duration,
    x: clip.x,
    y: clip.y,
    scale: clip.scale,
    rotation: clip.rotation,
    opacity: clip.opacity,
    props: {
      avatarStorageId: p.avatarStorageId ?? null,
      displayName: p.displayName,
      handle: p.handle,
      subtext: p.subtext,
      verified: p.verified,
      postsCount: p.postsCount,
      followersCount: p.followersCount,
      followingCount: p.followingCount,
      headline: p.headline,
      bioText: p.bioText,
      gridThumbnailStorageIds: p.gridThumbnailStorageIds ?? [null, null, null],
      buttonIdleText: p.buttonIdleText,
      buttonActiveText: p.buttonActiveText,
      showBell: p.showBell,
      showCursorClick: p.showCursorClick,
      clickAtRatio: p.clickAtRatio,
      comments: p.comments.map((cm) => ({
        id: cm.id,
        avatarStorageId: cm.avatarStorageId ?? null,
        handle: cm.handle,
        timeAgo: cm.timeAgo,
        text: cm.text,
        likes: cm.likes,
        repliesCount: cm.repliesCount,
      })),
      highlightPhrase: p.highlightPhrase,
      highlightColor: p.highlightColor,
      typingSpeed: p.typingSpeed,
      startCount: p.startCount,
      endCount: p.endCount,
      counterLabel: p.counterLabel,
      confettiColors: [...p.confettiColors],
      theme: p.theme,
      accentColor: p.accentColor,
      backgroundColor: p.backgroundColor,
      textColor: p.textColor,
      fontFamily: p.fontFamily,
      borderRadius: p.borderRadius,
      scaleShadow: p.scaleShadow,
    },
  }
}

export function deserializeSocialClip(
  raw: SerializedSocialOverlayClip,
  existing?: SocialOverlayClip,
): SocialOverlayClip {
  const p = raw.props
  const existingCommentMap = new Map<string, CommentItem>(
    existing?.props.comments.map((c) => [c.id, c]) ?? [],
  )
  const avatarMatches =
    existing && (existing.props.avatarStorageId ?? null) === (p.avatarStorageId ?? null)
  const existingThumbs = existing?.props.gridThumbnails ?? [null, null, null]
  const existingThumbIds = existing?.props.gridThumbnailStorageIds ?? [null, null, null]
  const thumbIds = p.gridThumbnailStorageIds ?? [null, null, null]

  return {
    id: raw.id,
    templateId: raw.templateId,
    startTime: raw.startTime,
    duration: raw.duration,
    x: raw.x,
    y: raw.y,
    scale: raw.scale,
    rotation: raw.rotation,
    opacity: raw.opacity,
    props: {
      avatarStorageId: p.avatarStorageId ?? null,
      avatarBlobUrl: avatarMatches ? existing.props.avatarBlobUrl : null,
      avatarBitmap: avatarMatches ? existing.props.avatarBitmap : null,
      displayName: p.displayName,
      handle: p.handle,
      subtext: p.subtext,
      verified: p.verified,
      postsCount: p.postsCount,
      followersCount: p.followersCount,
      followingCount: p.followingCount,
      headline: p.headline,
      bioText: p.bioText,
      gridThumbnailStorageIds: [...thumbIds],
      gridThumbnails: thumbIds.map((id, idx) =>
        id && id === existingThumbIds[idx] ? existingThumbs[idx] ?? null : null,
      ),
      buttonIdleText: p.buttonIdleText,
      buttonActiveText: p.buttonActiveText,
      showBell: p.showBell,
      showCursorClick: p.showCursorClick,
      clickAtRatio: p.clickAtRatio,
      comments: (p.comments ?? []).map((cm) => {
        const prev = existingCommentMap.get(cm.id)
        const sameAvatar =
          prev && (prev.avatarStorageId ?? null) === (cm.avatarStorageId ?? null)
        return {
          id: cm.id,
          avatarStorageId: cm.avatarStorageId ?? null,
          avatarBlobUrl: sameAvatar ? prev.avatarBlobUrl : null,
          avatarBitmap: sameAvatar ? prev.avatarBitmap : null,
          handle: cm.handle,
          timeAgo: cm.timeAgo,
          text: cm.text,
          likes: cm.likes,
          repliesCount: cm.repliesCount,
        }
      }),
      highlightPhrase: p.highlightPhrase,
      highlightColor: p.highlightColor,
      typingSpeed: p.typingSpeed,
      startCount: p.startCount,
      endCount: p.endCount,
      counterLabel: p.counterLabel,
      confettiColors: [...(p.confettiColors ?? ['#D4FF00', '#00F0FF', '#FF3B1D', '#F4F0EA'])],
      theme: p.theme === 'light' ? 'light' : 'dark',
      accentColor: p.accentColor,
      backgroundColor: p.backgroundColor,
      textColor: p.textColor,
      fontFamily: p.fontFamily,
      borderRadius: p.borderRadius,
      scaleShadow: p.scaleShadow,
    },
  }
}
