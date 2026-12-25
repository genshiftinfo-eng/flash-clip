'use client'

export type QlipixTheme = 'light'

const THEME_KEY = 'qlipix.theme'

export function readStoredTheme(): QlipixTheme {
  return 'light'
}

export function applyTheme(): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = 'light'
    document.documentElement.style.colorScheme = 'light'
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(THEME_KEY)
    }
  } catch {
    /* ignore */
  }
}
