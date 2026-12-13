export const CUSTOM_THEMES = [
  { id: 'violet-veil', name: 'Violet Veil' },
  { id: 'endgame', name: 'Endgame' },
  { id: 'ivory', name: 'Ivory' },
] as const

export type CustomThemeId = (typeof CUSTOM_THEMES)[number]['id']
