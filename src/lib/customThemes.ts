import { createContext } from 'react'

export const CUSTOM_THEMES = [
  { id: 'violet-veil', name: 'Violet Veil' },
  { id: 'endgame', name: 'Endgame' },
  { id: 'ivory', name: 'Ivory' },
  { id: 'north-atlantic', name: 'North Atlantic' },
  { id: 'nacre', name: 'Nacre' },
  { id: 'mist', name: 'Mist' },
  { id: 'command-98', name: 'Command 98' },
] as const

export type CustomThemeId = (typeof CUSTOM_THEMES)[number]['id']
export const CustomThemeContext = createContext<CustomThemeId | null>(null)
