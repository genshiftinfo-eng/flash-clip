'use client'

export type QlipixTheme = 'dark' | 'light'

const THEME_KEY = 'qlipix.theme'

export function readStoredTheme(): QlipixTheme {
  if (typeof window === 'undefined') return 'dark'
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    /* ignore */
  }
  return 'dark'
}

export function applyTheme(theme: QlipixTheme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_KEY, theme)
    }
  } catch {
    /* ignore */
  }
}
