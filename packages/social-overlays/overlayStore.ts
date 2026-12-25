import type { SocialOverlayClip, SocialOverlayProps } from './types'

type Listener = () => void

export interface InspectorSession {
  clipId: string
  isNewInsertion: boolean
  initialSnapshot: SocialOverlayClip
}

function cloneClip(clip: SocialOverlayClip): SocialOverlayClip {
  return {
    ...clip,
    props: {
      ...clip.props,
      confettiColors: [...clip.props.confettiColors],
      gridThumbnails: [...clip.props.gridThumbnails],
      gridThumbnailStorageIds: clip.props.gridThumbnailStorageIds
        ? [...clip.props.gridThumbnailStorageIds]
        : undefined,
      comments: clip.props.comments.map((cm) => ({ ...cm })),
    },
  }
}

/**
 * High-frequency pub-sub store for SocialOverlayClip state.
 * Decouples 60fps canvas dragging/resizing/rotating from React tree re-renders;
 * commits cleanly back to Edit.socialOverlays on pointer-up or Save.
 */
class SocialOverlayStore {
  private clips: SocialOverlayClip[] = []
  private selectedId: string | null = null
  private session: InspectorSession | null = null
  private frameListeners = new Set<Listener>()
  private uiListeners = new Set<Listener>()
  private version = 0

  getVersion(): number {
    return this.version
  }

  getClips(): readonly SocialOverlayClip[] {
    return this.clips
  }

  getSelectedId(): string | null {
    return this.selectedId
  }

  getSelectedClip(): SocialOverlayClip | null {
    if (!this.selectedId) return null
    return this.clips.find((c) => c.id === this.selectedId) ?? null
  }

  getInspectorSession(): InspectorSession | null {
    return this.session
  }

  /** Subscribes ONLY to live canvas frame updates (60fps pointer drags, zero React re-renders) */
  subscribeFrame(listener: Listener): () => void {
    this.frameListeners.add(listener)
    return () => {
      this.frameListeners.delete(listener)
    }
  }

  /** Subscribes to structural UI changes (selection, inspector open/close, prop edits, add/remove) */
  subscribeUI(listener: Listener): () => void {
    this.uiListeners.add(listener)
    return () => {
      this.uiListeners.delete(listener)
    }
  }

  private emitFrame() {
    this.version++
    for (const l of this.frameListeners) l()
  }

  private emitUI() {
    this.version++
    for (const l of this.frameListeners) l()
    for (const l of this.uiListeners) l()
  }

  setClipsFromProject(nextClips: SocialOverlayClip[]) {
    this.clips = nextClips
    if (this.selectedId && !this.clips.some((c) => c.id === this.selectedId)) {
      this.selectedId = null
      this.session = null
    }
    this.emitUI()
  }

  selectClip(clipId: string | null, openInspectorPanel = false) {
    this.selectedId = clipId
    if (!clipId) {
      this.session = null
    } else if (openInspectorPanel) {
      const target = this.clips.find((c) => c.id === clipId)
      if (target && this.session?.clipId !== clipId) {
        this.session = {
          clipId,
          isNewInsertion: false,
          initialSnapshot: cloneClip(target),
        }
      }
    }
    this.emitUI()
  }

  insertDraftClip(clip: SocialOverlayClip): SocialOverlayClip {
    const next = cloneClip(clip)
    this.clips = [...this.clips, next]
    this.selectedId = next.id
    this.session = {
      clipId: next.id,
      isNewInsertion: true,
      initialSnapshot: cloneClip(next),
    }
    this.emitUI()
    return next
  }

  openInspectorFor(clipId: string, isNewInsertion = false) {
    const target = this.clips.find((c) => c.id === clipId)
    if (!target) return
    this.selectedId = clipId
    this.session = {
      clipId,
      isNewInsertion,
      initialSnapshot: cloneClip(target),
    }
    this.emitUI()
  }

  /** High-frequency mutable update used during 60fps canvas drags/resizes (emits frame listeners ONLY) */
  updateTransformLive(
    clipId: string,
    patch: Partial<Pick<SocialOverlayClip, 'x' | 'y' | 'scale' | 'rotation' | 'opacity' | 'startTime' | 'duration'>>,
  ) {
    let changed = false
    this.clips = this.clips.map((c) => {
      if (c.id !== clipId) return c
      changed = true
      return { ...c, ...patch }
    })
    if (changed) this.emitFrame()
  }

  /** Structural clip update (emits both frame and UI listeners) */
  updateClip(clipId: string, patch: Partial<SocialOverlayClip>) {
    this.clips = this.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
    this.emitUI()
  }

  updateClipProps(clipId: string, propPatch: Partial<SocialOverlayProps>) {
    this.clips = this.clips.map((c) =>
      c.id === clipId
        ? {
            ...c,
            props: {
              ...c.props,
              ...propPatch,
            },
          }
        : c,
    )
    this.emitUI()
  }

  replaceClipTemplate(clipId: string, nextTemplateId: string, nextProps: SocialOverlayProps) {
    this.clips = this.clips.map((c) =>
      c.id === clipId
        ? {
            ...c,
            templateId: nextTemplateId,
            props: nextProps,
          }
        : c,
    )
    this.emitUI()
  }

  deleteClip(clipId: string) {
    this.clips = this.clips.filter((c) => c.id !== clipId)
    if (this.selectedId === clipId) this.selectedId = null
    if (this.session?.clipId === clipId) this.session = null
    this.emitUI()
  }

  /**
   * Clean Cancel / Discard:
   * - If newly dropped, removes the clip from the timeline cleanly.
   * - If editing an existing overlay, restores exact initialSnapshot.
   */
  cancelInspector(): SocialOverlayClip[] {
    const sess = this.session
    if (!sess) return this.clips
    if (sess.isNewInsertion) {
      this.clips = this.clips.filter((c) => c.id !== sess.clipId)
      if (this.selectedId === sess.clipId) this.selectedId = null
    } else {
      this.clips = this.clips.map((c) =>
        c.id === sess.clipId ? cloneClip(sess.initialSnapshot) : c,
      )
    }
    this.session = null
    this.emitUI()
    return this.clips
  }

  commitInspector(): SocialOverlayClip[] {
    this.session = null
    this.emitUI()
    return this.clips
  }
}

export const socialOverlayStore = new SocialOverlayStore()
