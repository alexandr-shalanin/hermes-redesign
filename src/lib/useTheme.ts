import { useEffect, useState } from 'react'

export type ThemePref = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'hermes-theme'

function readPref(): ThemePref {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored
    }
  } catch {
    /* storage may be unavailable */
  }
  // Dark is the primary theme; System stays one click away.
  return 'dark'
}

function systemTheme(): ResolvedTheme {
  return window.matchMedia('(prefers-color-scheme: light)').matches
    ? 'light'
    : 'dark'
}

/**
 * Three-way preference (system / light / dark). The resolved theme is written
 * to <html data-theme> so every token switches at once.
 */
export function useTheme() {
  const [previewMode] = useState<ResolvedTheme | undefined>(() => {
    const params = new URLSearchParams(location.search)
    if (params.get('demo') !== '1' || !params.has('theme')) return
    const mode = params.get('mode')
    if (mode === 'light' || mode === 'dark') return mode
  })
  const [pref, setPref] = useState<ThemePref>(() => previewMode ?? readPref())
  const [system, setSystem] = useState<ResolvedTheme>(systemTheme)

  const resolved: ResolvedTheme = pref === 'system' ? system : pref

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: light)')
    const onChange = () =>
      setSystem(query.matches ? 'light' : 'dark')
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = resolved
  }, [resolved])

  useEffect(() => {
    if (previewMode) return
    try {
      localStorage.setItem(STORAGE_KEY, pref)
    } catch {
      /* ignore */
    }
  }, [pref, previewMode])

  return { pref, resolved, setPref }
}
