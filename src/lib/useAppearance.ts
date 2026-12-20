import { useEffect, useLayoutEffect, useState } from 'react'
import { applyDesktopAppIcon, applyDocumentAppIcon, DEFAULT_APP_ICON, normalizeAppIcon } from './appIcons'
import type { AppIconId } from './appIcons'
import { classicThemeStyle, normalizeFontFamily, normalizeThemeColor } from './classicTheme'
import type { ClassicTheme } from './classicTheme'
import { CUSTOM_THEMES } from './customThemes'
import type { CustomThemeId } from './customThemes'
import type { ResolvedTheme } from './useTheme'

export const NIGHT_OWL_COLORS = ['sky', 'stone', 'slate', 'ash', 'ink']
export const FONT_RANGE = { min: 85, max: 130, step: 5 }
export const SCALE_RANGE = { min: 80, max: 125, step: 5 }

export interface Appearance {
  classicTheme: string
  classicThemes: ClassicTheme[]
  customTheme: CustomThemeId | null
  messageFont?: 'standard' | 'serif'
  providerIcons?: boolean
  fontSize: number
  uiScale: number
  wallpaperId: string | null
  appIcon: AppIconId
}

const desktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
const STORAGE_KEY = desktop ? 'hermes-appearance' : 'hermes-web-appearance'
const defaults: Appearance = {
  classicTheme: 'default', classicThemes: [], customTheme: null, fontSize: 100, uiScale: 100, wallpaperId: null, appIcon: DEFAULT_APP_ICON,
}

function readClassicThemes(value: unknown): ClassicTheme[] {
  if (!Array.isArray(value)) return []
  const themes = new Map<string, ClassicTheme>()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const { id, name, color, interfaceFont, messageFont } = entry
    if (typeof id !== 'string' || !/^classic-[a-z0-9-]+$/.test(id) || typeof name !== 'string' || !name.trim()) continue
    const normalized = typeof color === 'string' ? normalizeThemeColor(color) : null
    if (!normalized) continue
    themes.set(id, {
      id,
      name: name.trim(),
      color: normalized,
      interfaceFont: typeof interfaceFont === 'string' ? normalizeFontFamily(interfaceFont) : '',
      messageFont: typeof messageFont === 'string' ? normalizeFontFamily(messageFont) : '',
    })
  }
  return [...themes.values()]
}

function readPercent(value: unknown, { min, max }: typeof FONT_RANGE) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : 100
}

function readAppearance(): Appearance {
  try {
    const stored: Partial<Appearance> | null = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (!desktop) return {
      ...defaults,
      messageFont: stored?.messageFont === 'serif' ? 'serif' : 'standard',
      providerIcons: stored?.providerIcons !== false,
      fontSize: readPercent(stored?.fontSize, FONT_RANGE),
      uiScale: readPercent(stored?.uiScale, SCALE_RANGE),
      appIcon: normalizeAppIcon(stored?.appIcon),
    }
    const classicThemes = readClassicThemes(stored?.classicThemes)
    const selected = stored?.classicTheme ?? defaults.classicTheme
    return {
      classicTheme: selected === 'night-owl' || classicThemes.some(({ id }) => id === selected) ? selected : 'default',
      classicThemes,
      customTheme: CUSTOM_THEMES.find(({ id }) => id === stored?.customTheme)?.id ?? null,
      fontSize: readPercent(stored?.fontSize, FONT_RANGE),
      uiScale: readPercent(stored?.uiScale, SCALE_RANGE),
      wallpaperId: typeof stored?.wallpaperId === 'string' ? stored.wallpaperId : null,
      appIcon: normalizeAppIcon(stored?.appIcon),
    }
  } catch {
    return defaults
  }
}

/** DOM rectangles and pointer positions are measured in viewport pixels. */
export function getUiScale() {
  return Number(document.documentElement.style.getPropertyValue('--app-scale')) || 1
}

export function useAppearance(resolved: ResolvedTheme) {
  // A shared demo link can preview a theme without replacing saved preferences.
  const [preview] = useState(() => {
    const params = new URLSearchParams(location.search)
    if (!desktop || params.get('demo') !== '1') return
    return CUSTOM_THEMES.find(theme => theme.id === params.get('theme'))
  })
  const [appearance, setAppearance] = useState(() => {
    const saved = readAppearance()
    return preview ? { ...saved, customTheme: preview.id } : saved
  })
  const selectedTheme = appearance.classicThemes.find(({ id }) => id === appearance.classicTheme)

  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.messageFont = appearance.messageFont ?? 'standard'
    root.dataset.providerIcons = appearance.providerIcons === false ? 'off' : 'on'
    root.style.setProperty('--app-font-scale', String(appearance.fontSize / 100))
    root.style.setProperty('--app-scale', String(appearance.uiScale / 100))
  }, [appearance.fontSize, appearance.uiScale, appearance.messageFont, appearance.providerIcons])

  useLayoutEffect(() => {
    applyDocumentAppIcon(appearance.appIcon)
    void applyDesktopAppIcon(appearance.appIcon)
  }, [appearance.appIcon])

  useLayoutEffect(() => {
    const root = document.documentElement
    if (appearance.customTheme) {
      root.dataset.customTheme = appearance.customTheme
      root.dataset.classicTheme = 'default'
      return () => { delete root.dataset.customTheme }
    }
    root.dataset.classicTheme = selectedTheme ? 'generated' : appearance.classicTheme
    if (!selectedTheme) return
    const properties = Object.entries(classicThemeStyle(selectedTheme, resolved))
    for (const [key, value] of properties) root.style.setProperty(key, value)
    return () => {
      for (const [key] of properties) root.style.removeProperty(key)
    }
  }, [appearance.classicTheme, appearance.customTheme, resolved, selectedTheme])

  useEffect(() => {
    if (preview) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance))
    } catch { /* Preferences still work until the app closes. */ }
  }, [appearance, preview])

  function updateAppearance(patch: Partial<Appearance>) {
    setAppearance((current) => ({ ...current, ...patch }))
  }

  return { appearance, updateAppearance }
}
