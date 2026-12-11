import { invoke, isTauri } from '@tauri-apps/api/core'
import { normalizeFontFamily } from './classicTheme'

const fontWindow = window as Window & {
  queryLocalFonts?: () => Promise<{ family: string }[]>
}

export const nativeFontCatalog = isTauri()
export const browserFontCatalog = typeof fontWindow.queryLocalFonts === 'function'

export async function systemFontFamilies(): Promise<string[]> {
  const families = nativeFontCatalog
    ? await invoke<string[]>('system_font_families')
    : (await fontWindow.queryLocalFonts?.() ?? []).map(({ family }) => family)
  return [...new Set(families.map(normalizeFontFamily).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b))
}
