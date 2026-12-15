import { invoke, isTauri } from '@tauri-apps/api/core'

export type AppIconId = 'midnight' | 'daylight'

export interface AppIconChoice {
  id: AppIconId
  label: string
  src: string
}

export const DEFAULT_APP_ICON: AppIconId = 'midnight'

export const APP_ICONS: AppIconChoice[] = [
  { id: 'midnight', label: 'Midnight', src: '/app-icons/midnight.png' },
  { id: 'daylight', label: 'Daylight', src: '/app-icons/daylight.png' },
]

export function normalizeAppIcon(value: unknown): AppIconId {
  return value === 'daylight' ? 'daylight' : DEFAULT_APP_ICON
}

export function appIconSrc(id: AppIconId = DEFAULT_APP_ICON): string {
  return APP_ICONS.find((icon) => icon.id === id)?.src ?? APP_ICONS[0].src
}

function setLinkHref(selector: string, href: string) {
  document.querySelector<HTMLLinkElement>(selector)?.setAttribute('href', href)
}

/** Keep the browser favicon and touch icon in sync with the chosen app icon. */
export function applyDocumentAppIcon(id: AppIconId) {
  if (typeof document === 'undefined') return
  const src = appIconSrc(id)
  setLinkHref('link[rel="icon"]', src)
  setLinkHref('link[rel="apple-touch-icon"]', src)
}

/** Update the running desktop app icon (dock on macOS, window icon elsewhere). */
export async function applyDesktopAppIcon(id: AppIconId) {
  if (!isTauri()) return
  try {
    await invoke('set_app_icon', { icon: id })
  } catch {
    /* Keep the bundled icon if the desktop shell cannot switch it. */
  }
}
