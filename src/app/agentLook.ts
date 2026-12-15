import { DEFAULT_LOOK, PALETTE } from '../mascot/mascot-catalog'
import type { ShapeId } from '../mascot/engine/bot-types'
import type { MascotLook } from '../mascot/mascot-types'

/** The silhouettes offered in the compact agent studio. */
export const AGENT_SHAPES = [
  'cercle',
  'galet',
  'squircle',
  'capsule',
  'triangle',
  'hexagone',
  'nuage',
  'goutte',
  'coussin',
  'coeur',
  'etoile5',
  'fleur5',
  'etoile4',
  'octopus',
  'fish',
  'cube',
  'hydrant',
  'cat',
] as const satisfies readonly ShapeId[]

/**
 * The mono swatch is not a fixed colour: it resolves to black on the light
 * theme and white on the dark one, so agents and pickers follow the theme.
 */
export const AGENT_MONO_COLOR = 'var(--agent-mono)'

export const AGENT_COLORS = [
  ...PALETTE.filter((color) => color !== '#f1efe9' && color !== '#0a0a0c'),
  AGENT_MONO_COLOR,
]

// Keep the palette used to assign profile colours by hash stable.
export const AGENT_SWATCHES = ['#fc2c3e', '#15c372', ...AGENT_COLORS]

export function agentColorLabel(color: string): string {
  return color === AGENT_MONO_COLOR ? 'Theme contrast' : color
}

/* Readable pairing for a user bubble painted in the agent's colour. */
export interface AgentBubbleTone {
  '--agent-bubble-bg': string
  '--agent-bubble-text': string
}

function relativeLuminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16)
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255]
  const linear = channels.map((channel) => {
    const srgb = channel / 255
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

// Keep the eyes legible when a custom colour approaches the paper or ink.
export function agentEyeColor(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return undefined
  const light = relativeLuminance(color)
  if (light < 0.13) return '#fff'
  if (light > 0.30) return '#1c1c1f'
  return undefined
}

function contrastRatio(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

export function agentRoleStyle(color: string) {
  const ink = color === AGENT_MONO_COLOR
    ? 'var(--agent-role-ink)'
    : contrastRatio(color, '#000000') >= contrastRatio(color, '#ffffff') ? '#000' : '#fff'
  return { backgroundColor: color, color: ink }
}

/**
 * Picks near-black or white text by contrast. Checked against every palette
 * colour: each pairing clears 4.5:1, including white on blue and ink on amber.
 */
export function agentBubbleTone(color: string): AgentBubbleTone {
  if (color === AGENT_MONO_COLOR) {
    return {
      '--agent-bubble-bg': 'var(--agent-mono)',
      '--agent-bubble-text': 'var(--inverse-text)',
    }
  }

  const ink = '#0a0a0a'
  const paper = '#ffffff'
  if (!/^#[0-9a-f]{6}$/i.test(color)) {
    return { '--agent-bubble-bg': color, '--agent-bubble-text': paper }
  }

  return {
    '--agent-bubble-bg': color,
    '--agent-bubble-text': contrastRatio(color, ink) >= contrastRatio(color, paper) ? ink : paper,
  }
}

export function defaultMascot(): MascotLook {
  return { ...DEFAULT_LOOK, eyeGeometry: { ...DEFAULT_LOOK.eyeGeometry } }
}

/** A fresh silhouette and colour without touching the face. */
export function randomMascot(look: MascotLook): MascotLook {
  const shapes = AGENT_SHAPES.filter((shape) => shape !== look.shape)
  const colors = AGENT_COLORS.filter((color) => color !== look.color)
  return {
    ...look,
    shape: shapes[Math.floor(Math.random() * shapes.length)] ?? 'cercle',
    color: colors[Math.floor(Math.random() * colors.length)] ?? '#ff5a1f',
  }
}
