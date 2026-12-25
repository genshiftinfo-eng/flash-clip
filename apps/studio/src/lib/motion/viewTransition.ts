import { prefersReducedMotion } from './tokens'

type DocumentWithTransition = Document & {
  startViewTransition?: (callback: () => void | Promise<void>) => {
    finished: Promise<void>
    ready: Promise<void>
  }
}

export interface RouterLike {
  push: (href: string) => void
}

/**
 * Triggers immediate navigation wrapped in the native View Transition API
 * when supported and reduced motion is not active. Never introduces artificial delay.
 */
export function navigateWithTransition(router: RouterLike, href: string): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    router.push(href)
    return
  }

  const doc = document as DocumentWithTransition
  if (typeof doc.startViewTransition !== 'function') {
    router.push(href)
    return
  }

  try {
    doc.startViewTransition(() => {
      router.push(href)
    })
  } catch {
    router.push(href)
  }
}

/**
 * Spawns a clipped click-origin ripple inside an interactive button.
 * Pure DOM node cleanup; causes zero React re-renders.
 */
export function spawnButtonRipple(
  button: HTMLElement,
  clientX: number,
  clientY: number,
): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) return
  const rect = button.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return

  const size = Math.max(rect.width, rect.height) * 1.9
  const x = clientX > 0 ? clientX - rect.left : rect.width * 0.5
  const y = clientY > 0 ? clientY - rect.top : rect.height * 0.5

  const ripple = document.createElement('span')
  ripple.className = 'ql-btn-ripple'
  ripple.setAttribute('aria-hidden', 'true')
  ripple.style.width = `${size}px`
  ripple.style.height = `${size}px`
  ripple.style.left = `${x - size * 0.5}px`
  ripple.style.top = `${y - size * 0.5}px`

  button.appendChild(ripple)
  const cleanup = () => {
    if (ripple.parentNode) ripple.parentNode.removeChild(ripple)
  }
  ripple.addEventListener('animationend', cleanup, { once: true })
  window.setTimeout(cleanup, 520)
}
