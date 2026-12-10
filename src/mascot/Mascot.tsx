import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { MascotSvg } from './MascotSvg'
import { createMascotEngine } from './mascot-catalog'
import { EXPRESSION_BY_ID } from './engine/expressions'
import type { BotFrame } from './engine/bot-types'
import type { ExpressionId } from './engine/bot-types'
import type { MotionId } from './motion-types'
import type { MascotLook } from './mascot-types'

interface MascotProps {
  look: MascotLook
  motion?: MotionId
  expression?: ExpressionId
  size?: number
  animated?: boolean
  paused?: boolean
  label?: string
  decorative?: boolean
  portrait?: boolean
  minDotRadius?: number
  opacityScale?: number
  className?: string
  style?: CSSProperties
}

const FRAME_MS = 32

function makeFrame(
  look: MascotLook,
  motion: MotionId,
  expression?: ExpressionId,
): BotFrame {
  const merged = expression ? { ...look, expression } : look
  const engine = createMascotEngine(merged, motion)
  return engine.sample(0.2, 0.2)
}

export function Mascot({
  look,
  motion = 'idle',
  expression,
  size = 40,
  animated = false,
  paused = false,
  label = 'Agent mascot',
  decorative = false,
  portrait = false,
  minDotRadius = 0,
  opacityScale = 1,
  className,
  style,
}: MascotProps) {
  const signature = [
    look.shape,
    look.eyes,
    look.expression,
    JSON.stringify(look.eyeGeometry),
    motion,
    expression ?? '',
  ].join('|')
  const [frame, setFrame] = useState<BotFrame>(() =>
    makeFrame(look, motion, expression),
  )
  const engineRef = useRef<ReturnType<typeof createMascotEngine> | null>(null)
  const clockRef = useRef(0.2)

  useEffect(() => {
    const merged = expression ? { ...look, expression } : look
    const engine = createMascotEngine(merged, motion)
    engineRef.current = engine
    clockRef.current = 0.2
    setFrame(engine.sample(0.2, 0.2))

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (!animated || paused || reduced) return

    let raf = 0
    let last = performance.now()
    let lastDraw = 0

    const tick = (now: number) => {
      const delta = Math.min((now - last) / 1000, 0.064)
      last = now
      clockRef.current += delta
      if (now - lastDraw >= FRAME_MS) {
        lastDraw = now
        setFrame(engine.sample(clockRef.current))
      }
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // signature covers every look field the engine consumes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, animated, paused])

  return (
    <span
      className={`mascot${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size, ...style }}
      data-motion={motion}
      aria-hidden={decorative || undefined}
    >
      <MascotSvg
        frame={frame}
        color={look.color}
        size={size}
        blush={look.blush}
        label={label}
        portrait={portrait}
        minDotRadius={minDotRadius}
        opacityScale={opacityScale}
      />
    </span>
  )
}

export { EXPRESSION_BY_ID }
