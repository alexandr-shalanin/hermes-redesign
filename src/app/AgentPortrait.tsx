import { CustomThemeContext } from '../lib/customThemes'
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { MascotSvg } from '../mascot/MascotSvg'
import type { MascotLook } from '../mascot/mascot-types'
import { agentModel, mixModel, projectAgent } from './agentModel'
import { mixPose, motionPose, pointerPose, restPose } from './agentMotion'
import type { AgentPose, PortraitMotion } from './agentMotion'

interface AgentPortraitProps {
  look: MascotLook
  size: number
  motion?: PortraitMotion
  startedAt?: number
  followZone?: string
  thumbnail?: boolean
  label?: string
  className?: string
}

// Show the star's natural angle and the silhouettes of the smaller limbs.
const faceOn = pointerPose(0, 0)
const slightTurn = pointerPose(0.13, -0.13)

function thumbnailPose(shape: MascotLook['shape']) {
  if (shape === 'etoile4') return faceOn
  if (['fish', 'cat', 'octopus', 'hydrant'].includes(shape)) return slightTurn
  return restPose
}

function useAgentModel(shape: MascotLook['shape'], animate: boolean) {
  const next = agentModel(shape)
  const [model, setModel] = useState(next)
  const current = useRef(model)
  useEffect(() => {
    const from = current.current
    if (from === next) return
    if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      current.current = next
      setModel(next)
      return
    }

    const start = performance.now()
    let raf = requestAnimationFrame(morph)
    function morph(now: number) {
      const t = Math.max(0, now - start) / 360
      current.current = t >= 1 ? next : mixModel(from, next, 1 - (1 - t) ** 3)
      setModel(current.current)
      if (t < 1) raf = requestAnimationFrame(morph)
    }
    return () => cancelAnimationFrame(raf)
  }, [next, animate])
  return animate ? model : next
}

export function AgentPortrait({
  look,
  size,
  motion = 'idle',
  startedAt,
  followZone,
  thumbnail = false,
  label,
  className,
}: AgentPortraitProps) {
  const root = useRef<HTMLSpanElement>(null)
  const [pose, setPose] = useState(() => motionPose(motion, 0))
  const current = useRef(pose)
  const commandMode = useContext(CustomThemeContext) === 'command-98'
  const still = thumbnail || commandMode
  const model = useAgentModel(look.shape, !still && Boolean(followZone))
  const displayedPose = still ? thumbnailPose(look.shape) : pose
  const frame = useMemo(() => projectAgent(look, displayedPose, model), [look, displayedPose, model])

  useLayoutEffect(() => {
    const node = root.current
    if (!node || still) return
    const playing = motion === 'work'
    const zone = !playing && followZone ? node.closest<HTMLElement>(followZone) : null
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const start = startedAt ?? performance.now()
    const neutral = motionPose(motion, 0)
    let target: AgentPose = neutral
    let last = start
    let changed = start
    let raf = 0

    function draw(next: AgentPose) {
      current.current = next
      setPose(next)
    }

    function tick(now: number) {
      raf = 0
      if (playing) {
        // All RAF callbacks in this window receive the same frame time.
        // Joining a running request should immediately show its current pose.
        draw(motionPose(motion, Math.max(0, now - start) / 1000))
      } else {
        if (now - changed >= 420) {
          draw(target)
          return
        }
        // Exponential catch-up preserves momentum across rapid pointer events
        // and gives the same response on 60 Hz and high refresh displays.
        const blend = 1 - Math.exp(-Math.max(0, now - last) / 82)
        draw(mixPose(current.current, target, blend))
      }
      last = now
      raf = requestAnimationFrame(tick)
    }

    function aim(next: AgentPose) {
      target = next
      changed = performance.now()
      if (!raf) {
        last = changed
        raf = requestAnimationFrame(tick)
      }
    }

    const follow = (event: PointerEvent) => {
      if (reduced.matches || event.pointerType === 'touch') return
      const box = node.getBoundingClientRect()
      if (!box.width || !box.height) return
      aim(pointerPose(
        (event.clientX - box.left) / box.width - 0.5,
        (event.clientY - box.top) / box.height - 0.5,
      ))
    }

    function release() {
      if (target !== neutral) aim(neutral)
    }

    function sync() {
      cancelAnimationFrame(raf)
      raf = 0
      target = neutral
      if (reduced.matches) draw(playing ? restPose : neutral)
      else if (playing) tick(Number(document.timeline.currentTime ?? performance.now()))
      else if (current.current !== neutral) aim(neutral)
    }

    sync()
    const listeners = new AbortController()
    const options = { signal: listeners.signal }
    reduced.addEventListener('change', sync, options)
    if (zone) {
      zone.addEventListener('pointerenter', follow, options)
      zone.addEventListener('pointermove', follow, options)
      zone.addEventListener('pointerleave', release, options)
      zone.addEventListener('pointercancel', release, options)
      window.addEventListener('blur', release, options)
      window.addEventListener('scroll', release, { ...options, capture: true })
      window.addEventListener('resize', release, options)
    }
    return () => {
      cancelAnimationFrame(raf)
      listeners.abort()
    }
  }, [motion, startedAt, followZone, still])

  return (
    <span
      ref={root}
      className={className ? `mascot ${className}` : 'mascot'}
      style={{ width: size, height: size }}
      aria-hidden={!label || undefined}
    >
      <MascotSvg
        frame={frame}
        size={size}
        portrait={!thumbnail}
        color={look.color}
        blush={look.blush}
        label={label}
      />
    </span>
  )
}
