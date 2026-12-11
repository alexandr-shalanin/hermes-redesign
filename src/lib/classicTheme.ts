import type { ResolvedTheme } from './useTheme'

export interface ClassicTheme {
  id: string
  name: string
  color: string
  interfaceFont: string
  messageFont: string
}

const DEFAULT_THEME_COLOR = '#8064b4'

export function randomThemeColor() {
  const color = Math.floor(Math.random() * 0x1000000)
  return `#${color.toString(16).padStart(6, '0')}`
}

type RGB = [number, number, number]
const BLACK: RGB = [0, 0, 0]
const WHITE: RGB = [255, 255, 255]

export function normalizeThemeColor(value: string) {
  const hex = value.trim().replace(/^#/, '')
  return /^[\da-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : null
}

function mix(from: RGB, to: RGB, amount: number): RGB {
  return [
    Math.round(from[0] + (to[0] - from[0]) * amount),
    Math.round(from[1] + (to[1] - from[1]) * amount),
    Math.round(from[2] + (to[2] - from[2]) * amount),
  ]
}

function hex(color: RGB) {
  return '#' + color.map((channel) => channel.toString(16).padStart(2, '0')).join('')
}

function luminance(color: RGB) {
  const [red, green, blue] = color.map((channel) => {
    const srgb = channel / 255
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  })
  return red * 0.2126 + green * 0.7152 + blue * 0.0722
}

function contrast(first: RGB, second: RGB) {
  const light = luminance(first) + 0.05
  const dark = luminance(second) + 0.05
  return Math.max(light, dark) / Math.min(light, dark)
}

/** Adjust toward the mode's foreground until the chosen contrast is met. */
function readable(color: RGB, background: RGB, foreground: RGB, ratio: number) {
  for (let step = 0; step < 32; step += 1) {
    const candidate = mix(color, foreground, step / 32)
    if (contrast(candidate, background) >= ratio) return candidate
  }
  return foreground
}

export function classicThemePalette(color: string, mode: ResolvedTheme) {
  const seed = Number.parseInt((normalizeThemeColor(color) ?? DEFAULT_THEME_COLOR).slice(1), 16)
  const hue: RGB = [seed >> 16, (seed >> 8) & 255, seed & 255]
  const light = mode === 'light'
  const neutral: RGB = light ? [255, 255, 255] : [16, 17, 22]
  const foreground = light ? BLACK : WHITE
  const background = mix(neutral, hue, light ? 0.07 : 0.16)
  const sidebar = mix(neutral, hue, light ? 0.13 : 0.10)
  const card = mix(neutral, hue, light ? 0.11 : 0.22)
  const bubble = mix(neutral, hue, light ? 0.18 : 0.29)
  const hover = mix(neutral, hue, light ? 0.24 : 0.36)
  const selected = mix(hover, hue, 0.08)
  const text = readable(mix(foreground, hue, 0.12), selected, foreground, 7)
  const muted = readable(mix(foreground, hue, 0.42), selected, foreground, 4.5)
  const faint = readable(mix(foreground, hue, 0.66), selected, foreground, 3)
  const accent = readable(hue, hover, foreground, 3)
  const onAccent = contrast(accent, WHITE) >= contrast(accent, BLACK) ? WHITE : BLACK
  const line = (opacity: number) => `rgb(${text.join(' ')} / ${opacity})`

  return {
    '--bg': hex(background),
    '--bg-elevated': hex(sidebar),
    '--surface-1': hex(card),
    '--surface-2': hex(bubble),
    '--surface-3': hex(hover),
    '--pill-bg': hex(card),
    '--bubble-user': hex(bubble),
    '--bubble-user-text': hex(text),
    '--bubble-assistant': hex(sidebar),
    '--border': line(0.13),
    '--border-strong': line(0.24),
    '--border-emphasis': line(0.40),
    '--text-1': hex(text),
    '--text-2': hex(muted),
    '--text-3': hex(muted),
    '--text-4': hex(faint),
    '--inverse-bg': hex(accent),
    '--inverse-text': hex(onAccent),
    '--focus-ring': hex(accent),
    '--focus-halo': `rgb(${accent.join(' ')} / 0.24)`,
    '--classic-accent-fill': hex(selected),
    '--agent-mono': hex(text),
    '--mascot-eye': hex(sidebar),
  }
}

export function normalizeFontFamily(name: string) {
  return name.replace(/[\x00-\x1f\x7f]/g, '').trim()
}

export function classicThemeStyle(theme: ClassicTheme, mode: ResolvedTheme): Record<string, string> {
  const interfaceFont = normalizeFontFamily(theme.interfaceFont)
  const messageFont = normalizeFontFamily(theme.messageFont)
  return {
    ...classicThemePalette(theme.color, mode),
    '--font-ui': interfaceFont ? `${JSON.stringify(interfaceFont)}, system-ui, sans-serif` : 'var(--font-ui-default)',
    '--font-message': messageFont ? `${JSON.stringify(messageFont)}, var(--font-ui)` : 'var(--font-message-default)',
    '--weight-message': 'var(--weight-text)',
  }
}
