import { FOLLOW_TEMPLATES } from './templatesFollow'
import { PROFILE_TEMPLATES } from './templatesProfile'
import { RICH_TEMPLATES } from './templatesRich'
import type {
  CommentItem,
  SocialBrandKit,
  SocialOverlayClip,
  SocialOverlayProps,
  SocialTemplate,
} from './types'

export const SOCIAL_TEMPLATES: readonly SocialTemplate[] = [
  ...FOLLOW_TEMPLATES,
  ...PROFILE_TEMPLATES,
  ...RICH_TEMPLATES,
]

const TEMPLATE_BY_ID = new Map<string, SocialTemplate>(
  SOCIAL_TEMPLATES.map((tpl) => [tpl.id, tpl]),
)

export function getSocialTemplateById(id: string): SocialTemplate | undefined {
  return TEMPLATE_BY_ID.get(id)
}

export function createDefaultComments(brandKit?: SocialBrandKit): CommentItem[] {
  return [
    {
      id: 'cm-1',
      avatarStorageId: brandKit?.avatarStorageId ?? null,
      avatarBlobUrl: brandKit?.avatarBlobUrl ?? null,
      avatarBitmap: brandKit?.avatarBitmap ?? null,
      handle: brandKit?.handle || '@alexrivera',
      timeAgo: '2h ago',
      text: 'This exact workflow cut my editing time in half. Instant save.',
      likes: '1.4K',
    },
    {
      id: 'cm-2',
      avatarStorageId: null,
      avatarBlobUrl: null,
      avatarBitmap: null,
      handle: '@mayakinematic',
      timeAgo: '1h ago',
      text: 'Cleanest motion typography I have seen all week.',
      likes: '628',
    },
    {
      id: 'cm-3',
      avatarStorageId: null,
      avatarBlobUrl: null,
      avatarBitmap: null,
      handle: '@studioframes',
      timeAgo: '34m ago',
      text: 'Zero export lag right in the browser is wild.',
      likes: '294',
    },
  ]
}

/**
 * Builds canonical SocialOverlayProps populated from BrandKit + template defaults.
 */
export function buildInitialOverlayProps(
  template: SocialTemplate,
  brandKit: SocialBrandKit,
): SocialOverlayProps {
  const base: SocialOverlayProps = {
    avatarStorageId: brandKit.avatarStorageId,
    avatarBlobUrl: brandKit.avatarBlobUrl,
    avatarBitmap: brandKit.avatarBitmap,
    displayName: brandKit.displayName || 'Alex Rivera',
    handle: brandKit.handle || '@alexrivera',
    subtext: `${brandKit.followersCount || '128K'} followers`,
    verified: brandKit.verified,

    postsCount: brandKit.postsCount || '248',
    followersCount: brandKit.followersCount || '128K',
    followingCount: brandKit.followingCount || '412',
    headline: 'Follow Us On Instagram',
    bioText: 'Clean typography + crisp pacing beats noisy effects every time.',
    gridThumbnailStorageIds: [null, null, null],
    gridThumbnails: [null, null, null],

    buttonIdleText: 'Follow',
    buttonActiveText: 'Following',
    showBell: template.platform === 'youtube',
    showCursorClick: true,
    clickAtRatio: 0.48,

    comments: createDefaultComments(brandKit),
    highlightPhrase: 'exact workflow',
    highlightColor: '#D4FF00',
    typingSpeed: 42,

    startCount: 0,
    endCount: 100000,
    counterLabel: 'SUBSCRIBERS',
    confettiColors: ['#D4FF00', '#00F0FF', '#FF3B1D', '#F4F0EA'],

    theme: 'dark',
    accentColor: brandKit.accentColor || '#3897F0',
    backgroundColor: '#111216',
    textColor: '#F5F7FA',
    fontFamily: brandKit.fontFamily || 'Plus Jakarta Sans',
    borderRadius: 20,
    scaleShadow: true,
  }

  return {
    ...base,
    ...template.defaults,
    // Keep Brand Kit identity & font synced unless template explicitly requires a platform accent
    avatarStorageId: brandKit.avatarStorageId,
    avatarBlobUrl: brandKit.avatarBlobUrl,
    avatarBitmap: brandKit.avatarBitmap,
    displayName: brandKit.displayName || base.displayName,
    handle: brandKit.handle || base.handle,
    verified: brandKit.verified,
    postsCount: brandKit.postsCount || template.defaults.postsCount || base.postsCount,
    followersCount: brandKit.followersCount || template.defaults.followersCount || base.followersCount,
    followingCount: brandKit.followingCount || template.defaults.followingCount || base.followingCount,
    fontFamily: brandKit.fontFamily || base.fontFamily,
  }
}

/**
 * Replace / Swap Template:
 * Preserves ALL shared canonical SocialOverlayProps keys (avatarBitmap, displayName, handle,
 * subtext, followersCount, accentColor, theme, fontFamily, comments, etc.) and fills only
 * newly required fields from the target template's defaults + BrandKit.
 */
export function swapTemplateProps(
  currentClip: SocialOverlayClip,
  nextTemplate: SocialTemplate,
  brandKit: SocialBrandKit,
): SocialOverlayProps {
  const prev = currentClip.props
  const fresh = buildInitialOverlayProps(nextTemplate, brandKit)
  const prevTemplate = getSocialTemplateById(currentClip.templateId)
  const prevDefaultIdle = prevTemplate?.defaults.buttonIdleText ?? 'Follow'
  const prevDefaultActive = prevTemplate?.defaults.buttonActiveText ?? 'Following'
  const prevDefaultAccent = prevTemplate?.defaults.accentColor

  const userCustomizedButton =
    prev.buttonIdleText !== prevDefaultIdle || prev.buttonActiveText !== prevDefaultActive
  const userCustomizedAccent = Boolean(prevDefaultAccent && prev.accentColor !== prevDefaultAccent)

  return {
    ...fresh,
    avatarStorageId: prev.avatarStorageId ?? fresh.avatarStorageId,
    avatarBlobUrl: prev.avatarBlobUrl ?? fresh.avatarBlobUrl,
    avatarBitmap: prev.avatarBitmap ?? fresh.avatarBitmap,
    displayName: prev.displayName || fresh.displayName,
    handle: prev.handle || fresh.handle,
    subtext: prev.subtext || fresh.subtext,
    verified: prev.verified,
    postsCount: prev.postsCount || fresh.postsCount,
    followersCount: prev.followersCount || fresh.followersCount,
    followingCount: prev.followingCount || fresh.followingCount,
    headline: prev.headline || fresh.headline,
    bioText: prev.bioText || fresh.bioText,
    gridThumbnailStorageIds: prev.gridThumbnailStorageIds ?? fresh.gridThumbnailStorageIds,
    gridThumbnails: prev.gridThumbnails?.length ? prev.gridThumbnails : fresh.gridThumbnails,
    buttonIdleText: userCustomizedButton ? prev.buttonIdleText : fresh.buttonIdleText,
    buttonActiveText: userCustomizedButton ? prev.buttonActiveText : fresh.buttonActiveText,
    showBell: nextTemplate.defaults.showBell ?? prev.showBell,
    showCursorClick: prev.showCursorClick,
    clickAtRatio: prev.clickAtRatio,
    comments: prev.comments?.length ? prev.comments : fresh.comments,
    highlightPhrase: prev.highlightPhrase || fresh.highlightPhrase,
    highlightColor: prev.highlightColor || fresh.highlightColor,
    typingSpeed: prev.typingSpeed || fresh.typingSpeed,
    startCount: prev.startCount,
    endCount: prev.endCount,
    counterLabel: prev.counterLabel || fresh.counterLabel,
    confettiColors: prev.confettiColors?.length ? prev.confettiColors : fresh.confettiColors,
    theme: prev.theme,
    accentColor: userCustomizedAccent ? prev.accentColor : fresh.accentColor,
    backgroundColor: prev.backgroundColor || fresh.backgroundColor,
    textColor: prev.textColor || fresh.textColor,
    fontFamily: prev.fontFamily || fresh.fontFamily,
    borderRadius: nextTemplate.defaults.borderRadius ?? prev.borderRadius,
    scaleShadow: prev.scaleShadow,
  }
}
