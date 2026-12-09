import type { ComponentType } from 'react'

/** Shared shape for lucide icons and small inline glyphs. */
export type IconComponent = ComponentType<{
  size?: number | string
  strokeWidth?: number
  className?: string
}>
