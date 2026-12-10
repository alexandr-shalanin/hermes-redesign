import { DEFAULT_LOOK, PALETTE } from '../mascot/mascot-catalog'
import type { ShapeId } from '../mascot/engine/bot-types'
import type { MascotLook } from '../mascot/mascot-types'

/** The silhouettes offered in the compact agent studio. */
export const AGENT_SHAPES: ShapeId[] = [
  'cercle',
  'galet',
  'squircle',
  'capsule',
  'triangle',
  'hexagone',
  'nuage',
  'goutte',
  'ovale',
  'oeuf',
  'coussin',
  'coeur',
  'etoile5',
  'fleur5',
  'fantome',
]

/**
 * The mono swatch is not a fixed colour: it resolves to black on the light
 * theme and white on the dark one, so agents and pickers follow the theme.
 */
export const AGENT_MONO_COLOR = 'var(--agent-mono)'

export const AGENT_COLORS = [
  ...PALETTE.filter((color) => color !== '#f1efe9' && color !== '#0a0a0c'),
  AGENT_MONO_COLOR,
]

export function agentColorLabel(color: string): string {
  return color === AGENT_MONO_COLOR ? 'Theme contrast' : color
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
