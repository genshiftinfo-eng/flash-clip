export interface FluidImpulse {
  clientX: number
  clientY: number
  strength: number
  radius?: number
}

export interface FluidFocusState {
  active: boolean
  clientX?: number
  clientY?: number
}

type ImpulseListener = (impulse: FluidImpulse) => void
type FocusListener = (state: FluidFocusState) => void
type DragListener = (active: boolean) => void

class FluidSurfaceBus {
  private impulseListeners = new Set<ImpulseListener>()
  private focusListeners = new Set<FocusListener>()
  private dragListeners = new Set<DragListener>()

  subscribeImpulse(fn: ImpulseListener): () => void {
    this.impulseListeners.add(fn)
    return () => {
      this.impulseListeners.delete(fn)
    }
  }

  subscribeFocus(fn: FocusListener): () => void {
    this.focusListeners.add(fn)
    return () => {
      this.focusListeners.delete(fn)
    }
  }

  subscribeDrag(fn: DragListener): () => void {
    this.dragListeners.add(fn)
    return () => {
      this.dragListeners.delete(fn)
    }
  }

  emitImpulse(impulse: FluidImpulse): void {
    for (const fn of this.impulseListeners) {
      fn(impulse)
    }
  }

  setFocusState(state: FluidFocusState): void {
    for (const fn of this.focusListeners) {
      fn(state)
    }
  }

  setDragActive(active: boolean): void {
    for (const fn of this.dragListeners) {
      fn(active)
    }
  }
}

export const fluidBus = new FluidSurfaceBus()
