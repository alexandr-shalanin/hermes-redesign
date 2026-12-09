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
  /** Occasional random expressions while the mascot is idle. */
  lively?: boolean
  label?: string
  decorative?: boolean
  portrait?: boolean
  minDotRadius?: number
  opacityScale?: number
  className?: string
  style?: CSSProperties
}

const FRAME_MS = 16
const EMOTIONS: ExpressionId[] = [
  'heureux',
  'curieux',
  'amuse',
  'fier',
  'charmeur',
  'reveur',
  'intrigue',
  'malicieux',
  'timide',
  'paisible',
  'excite',
]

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
  lively = false,
  label = 'Agent mascot',
  decorative = false,
  portrait = false,
  minDotRadius = 0,
  opacityScale = 1,
  className,
  style,
}: MascotProps) {
  const [emotion, setEmotion] = useState<ExpressionId | null>(null)
  const [frame, setFrame] = useState<BotFrame>(() =>
    makeFrame(look, motion, expression),
  )
  const engineRef = useRef<ReturnType<typeof createMascotEngine> | null>(null)
  const clockRef = useRef(0.2)
  const activeExpression = expression ?? emotion ?? look.expression

  // The engine owns shape, expression and state transitions. Recreate it only
  // when the structural look changes; everything else morphs in place.
  const structuralKey = `${look.eyes}|${JSON.stringify(look.eyeGeometry)}|${look.expression}`

  useEffect(() => {
    const engine = createMascotEngine(
      { ...look, expression: activeExpression },
      motion,
    )
    engineRef.current = engine
    clockRef.current = 0.2
    setFrame(engine.sample(0.2, 0.2))
    // Shape, motion and expression are updated by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structuralKey])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.setFigure(look.shape, clockRef.current, clockRef.current)
    setFrame(engine.sample(clockRef.current))
  }, [look.shape])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.setState(motion, clockRef.current, clockRef.current)
    setFrame(engine.sample(clockRef.current))
  }, [motion])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.setExpression(
      EXPRESSION_BY_ID.get(activeExpression)!,
      clockRef.current,
    )
    setFrame(engine.sample(clockRef.current))
  }, [activeExpression])

  useEffect(() => {
    if (!lively || paused) {
      setEmotion(null)
      return
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    let nextTimer = 0
    let holdTimer = 0
    let first = true

    const schedule = () => {
      const delay = first ? 3200 + Math.random() * 3200 : 8000 + Math.random() * 6000
      first = false
      nextTimer = window.setTimeout(() => {
        setEmotion(EMOTIONS[Math.floor(Math.random() * EMOTIONS.length)])
        holdTimer = window.setTimeout(() => {
          setEmotion(null)
          schedule()
        }, 2800 + Math.random() * 1400)
      }, delay)
    }

    schedule()
    return () => {
      window.clearTimeout(nextTimer)
      window.clearTimeout(holdTimer)
    }
  }, [lively, paused])

  useEffect(() => {
    if (!animated || paused) return
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    let raf = 0
    let last = performance.now()
    let lastDraw = 0

    const tick = (now: number) => {
      const engine = engineRef.current
      if (engine) {
        const delta = Math.min((now - last) / 1000, 0.064)
        last = now
        clockRef.current += delta

        // 60 fps on 60 Hz displays, halved on high-refresh screens.
        if (now - lastDraw >= FRAME_MS) {
          lastDraw = now
          setFrame(engine.sample(clockRef.current))
        }
      }
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [animated, paused])

  return (
    <span
      className={`mascot${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size, ...style }}
      data-motion={motion}
      data-expression={activeExpression}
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
