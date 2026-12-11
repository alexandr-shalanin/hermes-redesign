import { useEffect, useLayoutEffect, useState } from 'react'

export const NIGHT_OWL_COLORS = ['sky', 'stone', 'slate', 'ash', 'ink']
export const FONT_RANGE = { min: 85, max: 130, step: 5 }
export const SCALE_RANGE = { min: 80, max: 125, step: 5 }

export interface Appearance {
  classicTheme: 'default' | 'night-owl'
  fontSize: number
  uiScale: number
  wallpaperId: string | null
}

const STORAGE_KEY = 'hermes-appearance'
const defaults: Appearance = { classicTheme: 'default', fontSize: 100, uiScale: 100, wallpaperId: null }

function readPercent(value: unknown, { min, max }: typeof FONT_RANGE) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : 100
}

function readAppearance(): Appearance {
  try {
    const stored: Partial<Appearance> | null = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return {
      classicTheme: stored?.classicTheme === 'night-owl' ? 'night-owl' : 'default',
      fontSize: readPercent(stored?.fontSize, FONT_RANGE),
      uiScale: readPercent(stored?.uiScale, SCALE_RANGE),
      wallpaperId: typeof stored?.wallpaperId === 'string' ? stored.wallpaperId : null,
    }
  } catch {
    return defaults
  }
}

/** DOM rectangles and pointer positions are measured in viewport pixels. */
export function getUiScale() {
  return Number(document.documentElement.style.getPropertyValue('--app-scale')) || 1
}

export function useAppearance() {
  const [appearance, setAppearance] = useState(readAppearance)

  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.classicTheme = appearance.classicTheme
    root.style.setProperty('--app-font-scale', String(appearance.fontSize / 100))
    root.style.setProperty('--app-scale', String(appearance.uiScale / 100))
  }, [appearance.classicTheme, appearance.fontSize, appearance.uiScale])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance))
    } catch { /* Preferences still work until the app closes. */ }
  }, [appearance])

  function updateAppearance(patch: Partial<Appearance>) {
    setAppearance((current) => ({ ...current, ...patch }))
  }

  return { appearance, updateAppearance }
}
