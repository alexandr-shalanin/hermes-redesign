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
  /** Make the eyes follow the pointer without blinking or drifting. */
  followCursor?: boolean
  /** CSS selector for the activation zone; defaults to the mascot box. */
  followZone?: string
  /** Extra pixels around the mascot that still count as the activation zone. */
  followPadding?: number
  label?: string
  decorative?: boolean
  portrait?: boolean
  minDotRadius?: number
  opacityScale?: number
  className?: string
  style?: CSSProperties
}

const FRAME_MS = 16
/** Keep sampling until a status morph and any one-shot pose finish. */
const ONE_SHOT_MS = 2600
/** Seconds (and matching delay) the eyes take to drift back to rest. */
const GAZE_RETURN = 0.24
const GAZE_RETURN_MS = GAZE_RETURN * 1000
/** How far the pupils travel from the centre of the face, in degrees. */
const GAZE_YAW = 32
const GAZE_PITCH = 28
const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches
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
  followCursor = false,
  followZone,
  followPadding = 18,
  label = 'Agent mascot',
  decorative = false,
  portrait = false,
  minDotRadius = 0,
  opacityScale = 1,
  className,
  style,
}: MascotProps) {
  const [emotion, setEmotion] = useState<ExpressionId | null>(null)
  const [tracking, setTracking] = useState(false)
  const [returning, setReturning] = useState(false)
  const [settling, setSettling] = useState(false)
  const [transitioning, setTransitioning] = useState(false)
  const shapeRef = useRef(look.shape)
  const motionRef = useRef(motion)
  const [frame, setFrame] = useState<BotFrame>(() =>
    makeFrame(look, motion, expression),
  )
  const engineRef = useRef<ReturnType<typeof createMascotEngine> | null>(null)
  const clockRef = useRef(0.2)
  const rootRef = useRef<HTMLSpanElement>(null)
  const aimRef = useRef<{ yaw: number; pitch: number } | null>(null)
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
    engine.setReducedMotion(prefersReducedMotion())
    clockRef.current = 0.2
    setFrame(engine.sample(0.2, 0.2))
    // Shape, motion and expression are updated by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structuralKey])

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = () => engineRef.current?.setReducedMotion(query.matches)
    apply()
    query.addEventListener('change', apply)
    return () => query.removeEventListener('change', apply)
  }, [])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    const changed = shapeRef.current !== look.shape
    if (changed) {
      shapeRef.current = look.shape
      engine.setFigure(look.shape, clockRef.current, clockRef.current)
    }
    // A paused avatar (the chat pill, the right-hand inspector) must show the
    // chosen silhouette immediately. There is no RAF to finish a morph, so
    // sample past it instead of freezing on the previous shape.
    if (paused) {
      setSettling(false)
      setFrame(engine.sample(clockRef.current + 1, clockRef.current + 1))
      return
    }
    if (!changed) return
    setFrame(engine.sample(clockRef.current))
    // A static avatar still needs frames to play the silhouette morph.
    setSettling(true)
    const timer = window.setTimeout(() => setSettling(false), 560)
    return () => window.clearTimeout(timer)
  }, [look.shape, paused])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    const changed = motionRef.current !== motion
    motionRef.current = motion
    engine.setState(motion, clockRef.current, clockRef.current)
    if (paused) {
      setTransitioning(false)
      setFrame(engine.sample(clockRef.current + 1, clockRef.current + 1))
      return
    }
    setFrame(engine.sample(clockRef.current))
    // A static avatar still has to finish the morph and any one-shot pose
    // (a wink, the alert glyph). Without this window the loop stops on the
    // first frame of the new state and the mascot looks frozen until hover.
    if (!changed || animated) return
    setTransitioning(true)
    const timer = window.setTimeout(() => setTransitioning(false), ONE_SHOT_MS)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion, animated, paused])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.setExpression(
      EXPRESSION_BY_ID.get(activeExpression)!,
      clockRef.current,
    )
    setFrame(
      engine.sample(
        clockRef.current + (paused ? 1 : 0),
        clockRef.current + (paused ? 1 : 0),
      ),
    )
  }, [activeExpression, paused])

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

  // Pointer gaze: only the eyes move, the body stays still and never blinks.
  useEffect(() => {
    if (!followCursor || paused) return
    const node = rootRef.current
    if (!node) return

    let active = false
    let returnTimer = 0
    const clampUnit = (value: number) => Math.max(-1, Math.min(1, value))

    function aim(
      event: PointerEvent,
      area: DOMRect,
    ): {
      yaw: number
      pitch: number
      mix: number
      spin: number
      wander: number
    } {
      const rect = node!.getBoundingClientRect()
      // The pointer offset is measured from the mascot but normalised by the
      // activation area, so the full ±16° / ±13° range is reachable.
      const nx = clampUnit(
        (event.clientX - (rect.left + rect.width / 2)) /
          Math.max(1, area.width / 2),
      )
      const ny = clampUnit(
        (event.clientY - (rect.top + rect.height / 2)) /
          Math.max(1, area.height / 2),
      )
      // The body stays put; only the pupils look around.
      return {
        yaw: nx * GAZE_YAW,
        pitch: -ny * GAZE_PITCH,
        mix: 1,
        spin: 0,
        wander: 0,
      }
    }

    /** Put the engine back into its resting pose, regardless of the current frame. */
    function settle() {
      const engine = engineRef.current
      if (!engine) return
      engine.setLook(null, clockRef.current, 0)
      setFrame(engine.sample(clockRef.current))
      engine.setStill(false)
    }

    function finishReturn() {
      returnTimer = 0
      if (active) return
      settle()
      setReturning(false)
    }

    /** Slow, animated return to the idle gaze. Keeps rendering until it lands. */
    function beginReturn() {
      const engine = engineRef.current
      setTracking(false)
      if (!engine) {
        setReturning(false)
        return
      }
      engine.setStill(true)
      engine.setLook(null, clockRef.current, GAZE_RETURN)
      setReturning(true)
      if (returnTimer) window.clearTimeout(returnTimer)
      // The trailing tick guarantees a final resting frame even when the tab
      // was hidden and requestAnimationFrame paused mid-transition.
      returnTimer = window.setTimeout(finishReturn, GAZE_RETURN_MS + 40)
    }

    function stop() {
      if (!active) return
      active = false
      aimRef.current = null
      beginReturn()
    }

    function onMove(event: PointerEvent) {
      if (event.pointerType === 'touch') return
      const zone = followZone
        ? (node!.closest(followZone) as HTMLElement | null)
        : node!
      const area = (zone ?? node!).getBoundingClientRect()
      const pad = followZone ? 0 : followPadding
      const inside =
        event.clientX >= area.left - pad &&
        event.clientX <= area.right + pad &&
        event.clientY >= area.top - pad &&
        event.clientY <= area.bottom + pad

      if (!inside) {
        stop()
        return
      }

      const engine = engineRef.current
      if (!engine) return
      if (returnTimer) {
        window.clearTimeout(returnTimer)
        returnTimer = 0
      }
      setReturning(false)
      engine.setStill(true)
      const target = aim(event, area)
      if (!active) {
        active = true
        setTracking(true)
        aimRef.current = { yaw: target.yaw, pitch: target.pitch }
        // Ease in gently; no wake-up spin.
        engine.setLook(target, clockRef.current, 0.4)
        return
      }
      // Ignore micro-movements: the pupils only turn when the pointer has moved
      // a meaningful amount, then catch up with a soft, slower ease.
      const last = aimRef.current
      if (
        last &&
        Math.abs(target.yaw - last.yaw) < 2.5 &&
        Math.abs(target.pitch - last.pitch) < 2.5
      ) {
        return
      }
      aimRef.current = { yaw: target.yaw, pitch: target.pitch }
      engine.setLook(target, clockRef.current, 0.32)
    }

    function onPointerOut(event: PointerEvent) {
      // A null relatedTarget means the pointer left the document (window edge,
      // browser chrome, another app) and no further pointermove will arrive.
      if (!event.relatedTarget) stop()
    }

    function onVisibility() {
      if (document.hidden) stop()
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointercancel', stop)
    window.addEventListener('blur', stop)
    window.addEventListener('scroll', stop, true)
    window.addEventListener('resize', stop)
    document.addEventListener('pointerout', onPointerOut)
    document.addEventListener('visibilitychange', onVisibility)
    document.documentElement.addEventListener('pointerleave', stop)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('blur', stop)
      window.removeEventListener('scroll', stop, true)
      window.removeEventListener('resize', stop)
      document.removeEventListener('pointerout', onPointerOut)
      document.removeEventListener('visibilitychange', onVisibility)
      document.documentElement.removeEventListener('pointerleave', stop)
      if (returnTimer) window.clearTimeout(returnTimer)
      active = false
      aimRef.current = null
      settle()
      setTracking(false)
      setReturning(false)
    }
  }, [followCursor, followZone, followPadding, paused])

  useEffect(() => {
    if ((!animated && !tracking && !returning && !settling && !transitioning) || paused) return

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
  }, [animated, paused, tracking, returning, settling, transitioning])

  return (
    <span
      ref={rootRef}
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
