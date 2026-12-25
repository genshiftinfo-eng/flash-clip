import { loadLocalSocialImage } from './brandKitStore'
import { getSocialTemplateById } from './catalog'
import {
  deserializeSocialClip,
  type SerializedSocialOverlayClip,
  type SocialCanvas2D,
  type SocialOverlayClip,
  type SocialOverlayProps,
  type SocialTemplate,
} from './types'

type ScratchCanvas = HTMLCanvasElement | OffscreenCanvas

let pooledScratch: ScratchCanvas | null = null

function getScratchCanvas(w: number, h: number): ScratchCanvas {
  const sw = Math.max(4, Math.ceil(w))
  const sh = Math.max(4, Math.ceil(h))
  if (!pooledScratch) {
    pooledScratch =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(sw, sh)
        : Object.assign(document.createElement('canvas'), { width: sw, height: sh })
  }
  if (pooledScratch.width !== sw || pooledScratch.height !== sh) {
    pooledScratch.width = sw
    pooledScratch.height = sh
  }
  return pooledScratch
}

/**
 * Computes responsive scale mapping a template's logical dimensions onto any target canvas
 * (1080x1920 9:16, 1920x1080 16:9, or 1080x1080 1:1) with clean proportional sizing.
 */
export function computeOverlayDisplaySize(
  template: SocialTemplate,
  canvasW: number,
  canvasH: number,
  clipScale: number,
): { drawW: number; drawH: number } {
  const baseRef = Math.min(canvasW, canvasH)
  const responsiveFactor = baseRef / 720
  const maxWidthGuard = (canvasW * 0.88) / Math.max(1, template.baseWidth * responsiveFactor)
  const baseFit = Math.min(1, maxWidthGuard) * responsiveFactor
  return {
    drawW: template.baseWidth * baseFit * clipScale,
    drawH: template.baseHeight * baseFit * clipScale,
  }
}

/**
 * Renders every active SocialOverlayClip at timeline timestamp `timeSec` onto `ctx`
 * using a 2x supersampled internal scratch canvas composited with (x, y, scale, rotation, opacity).
 * Shared identically by 60fps browser preview and mediabunny WebCodecs export.
 */
export function renderSocialOverlaysFrame(
  ctx: SocialCanvas2D,
  clips: readonly SocialOverlayClip[],
  timeSec: number,
) {
  if (!clips.length) return
  const canvasW = ctx.canvas.width
  const canvasH = ctx.canvas.height

  for (const clip of clips) {
    if (timeSec < clip.startTime || timeSec > clip.startTime + clip.duration) continue
    const template = getSocialTemplateById(clip.templateId)
    if (!template) continue

    const localT = Math.max(0, Math.min(clip.duration, timeSec - clip.startTime))
    const supersample = 2
    const scratch = getScratchCanvas(template.baseWidth * supersample, template.baseHeight * supersample)
    const sCtx = scratch.getContext('2d') as SocialCanvas2D | null
    if (!sCtx) continue

    sCtx.save()
    sCtx.setTransform(1, 0, 0, 1, 0, 0)
    sCtx.clearRect(0, 0, scratch.width, scratch.height)
    sCtx.scale(supersample, supersample)
    template.render(sCtx, clip.props, localT, clip.duration)
    sCtx.restore()

    const { drawW, drawH } = computeOverlayDisplaySize(template, canvasW, canvasH, clip.scale)
    const cx = clip.x * canvasW
    const cy = clip.y * canvasH

    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, clip.opacity))
    ctx.translate(cx, cy)
    if (clip.rotation) {
      ctx.rotate((clip.rotation * Math.PI) / 180)
    }
    ctx.drawImage(scratch as CanvasImageSource, -drawW * 0.5, -drawH * 0.5, drawW, drawH)
    ctx.restore()
  }
}

/**
 * Renders a crisp high-DPI template thumbnail or hover-preview frame inside a gallery mini-canvas.
 */
export function renderSocialTemplateSnapshot(
  ctx: SocialCanvas2D,
  template: SocialTemplate,
  props: SocialOverlayProps,
  t: number,
) {
  const cw = ctx.canvas.width
  const ch = ctx.canvas.height
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, cw, ch)

  const fitScale = Math.min((cw * 0.86) / Math.max(1, template.baseWidth), (ch * 0.78) / Math.max(1, template.baseHeight))
  const ox = (cw - template.baseWidth * fitScale) * 0.5
  const oy = (ch - template.baseHeight * fitScale) * 0.5

  ctx.translate(ox, oy)
  ctx.scale(fitScale, fitScale)
  template.render(ctx, props, t, template.defaultDuration)
  ctx.restore()
}

/**
 * Decodes all persisted local Blob avatar & grid thumbnail storage IDs into zero-CORS ImageBitmaps
 * before running mediabunny WebCodecs export or restoring a saved project.
 */
export async function hydrateSocialOverlayClips(
  serialized: readonly SerializedSocialOverlayClip[] | undefined,
  existingClips?: readonly SocialOverlayClip[],
): Promise<SocialOverlayClip[]> {
  if (!serialized || !serialized.length) return []
  const existingMap = new Map<string, SocialOverlayClip>(
    (existingClips ?? []).map((c) => [c.id, c]),
  )

  return Promise.all(
    serialized.map(async (raw) => {
      const clip = deserializeSocialClip(raw, existingMap.get(raw.id))
      if (clip.props.avatarStorageId && !clip.props.avatarBitmap) {
        const loaded = await loadLocalSocialImage(clip.props.avatarStorageId)
        clip.props.avatarBlobUrl = loaded.blobUrl
        clip.props.avatarBitmap = loaded.bitmap
      }
      if (clip.props.gridThumbnailStorageIds?.length) {
        clip.props.gridThumbnails = await Promise.all(
          clip.props.gridThumbnailStorageIds.map(async (id, idx) => {
            if (!id) return null
            if (clip.props.gridThumbnails[idx]) return clip.props.gridThumbnails[idx]
            const loaded = await loadLocalSocialImage(id)
            return loaded.bitmap
          }),
        )
      }
      if (clip.props.comments.length) {
        await Promise.all(
          clip.props.comments.map(async (cm) => {
            if (cm.avatarStorageId && !cm.avatarBitmap) {
              const loaded = await loadLocalSocialImage(cm.avatarStorageId)
              cm.avatarBlobUrl = loaded.blobUrl
              cm.avatarBitmap = loaded.bitmap
            }
          }),
        )
      }
      return clip
    }),
  )
}
