// SPDX-License-Identifier: MIT
// Adapted from Maskot's BeamySvg (see ./NOTICE.txt and LICENSE.md).
import { useId } from 'react'
import type { BotFrame, DotRender } from './engine/bot-types'
import { NOTIF_BLUE } from './engine/decor'
import { mixHex } from './engine/skins'
import { DEMI_VIEWBOX, RAYON } from './engine/repere'

interface MascotSvgProps {
  frame: BotFrame
  color: string
  size?: number
  blush?: boolean | number
  paper?: string
  label?: string
  portrait?: boolean
  eyeColor?: string
  minDotRadius?: number
  opacityScale?: number
}

export function MascotSvg({
  frame,
  color,
  size = 320,
  blush = false,
  paper = '#f9f9f9',
  label = 'Agent mascot',
  portrait = false,
  eyeColor,
  minDotRadius = 0,
  opacityScale = 1,
}: MascotSvgProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  // Dense orbs stay vector artwork, with at most twelve painted paths instead
  // of hundreds of React circle nodes changing on every animation frame.
  const buckets = new Map<number, string[]>()
  if (
    frame.dots.length > 64 &&
    frame.dots.every((dot) => !dot.d && !dot.color && dot.depth === undefined)
  ) {
    for (const dot of frame.dots) {
      if (dot.r <= 0 || dot.opacity <= 0.01) continue
      const opacity = Math.max(1, Math.min(12, Math.round(dot.opacity * 12)))
      const paths = buckets.get(opacity) ?? []
      const x = Number(dot.x.toFixed(2))
      const y = Number(dot.y.toFixed(2))
      const r = Number(Math.max(dot.r, minDotRadius).toFixed(2))
      paths.push(
        `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`,
      )
      buckets.set(opacity, paths)
    }
  }
  const dots = buckets.size
    ? [...buckets].map(([opacity, paths]) => (
        <path
          key={opacity}
          d={paths.join('')}
          fill={color}
          opacity={Math.min(1, (opacity / 12) * opacityScale)}
        />
      ))
    : frame.dots.map((dot: DotRender, i) => {
        const fill =
          dot.color ??
          (dot.depth === undefined || !color.startsWith('#')
            ? color
            : mixHex(paper, color, dot.depth))
        return dot.d ? (
          <path
            key={i}
            d={dot.d}
            fill={fill}
            opacity={Math.min(1, dot.opacity * opacityScale)}
            transform={`translate(${dot.x} ${dot.y}) rotate(${dot.rot ?? 0}) scale(${RAYON})`}
          />
        ) : (
          <circle
            key={i}
            fill={fill}
            opacity={Math.min(1, dot.opacity * opacityScale)}
            cx={dot.x}
            cy={dot.y}
            r={dot.r > 0 ? Math.max(dot.r, minDotRadius) : 0}
          />
        )
      })

  return (
    <svg
      width={size}
      height={size}
      viewBox={
        portrait
          ? frame.accessory?.kind === 'hat' || frame.accessory?.kind === 'crown'
            ? '-132 -148 264 264' : '-116 -116 232 232'
          : `${-DEMI_VIEWBOX} ${-DEMI_VIEWBOX} ${DEMI_VIEWBOX * 2} ${DEMI_VIEWBOX * 2}`
      }
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={label}
    >
      <defs>
        <clipPath id={`${id}-body`}>
          <path d={frame.bodyPath} />
        </clipPath>
        {frame.arcs.map((arc) => (
          <linearGradient
            id={`${id}-${arc.id}`}
            key={arc.id}
            gradientUnits="userSpaceOnUse"
            x1={arc.grad.x1}
            y1={arc.grad.y1}
            x2={arc.grad.x2}
            y2={arc.grad.y2}
          >
            {arc.grad.stops.map((stop, i) => (
              <stop
                key={i}
                offset={i / (arc.grad.stops.length - 1)}
                stopColor={stop}
              />
            ))}
          </linearGradient>
        ))}
      </defs>
      <g fill="none" strokeLinecap="round">
        {frame.arcs.map((arc) => (
          <path
            key={arc.id}
            d={arc.back}
            stroke={`url(#${id}-${arc.id})`}
            strokeWidth={arc.width}
            opacity={arc.opacity}
          />
        ))}
      </g>
      {frame.dotsBehind && <g>{dots}</g>}
      <g opacity={frame.bodyAlpha}>
        <path d={frame.bodyPath} fill={color} />
        <g clipPath={`url(#${id}-body)`} fill={eyeColor ?? 'var(--mascot-eye)'}>
          {frame.facets?.map(({ d, shade }, i) => (
            <path key={i} d={d} fill={shade > 0 ? 'white' : 'black'} opacity={Math.abs(shade)} />
          ))}
          {frame.eyes.map((eye, i) => (
            <path
              key={i}
              d={eye.d}
              transform={eye.matrix}
              opacity={eye.alpha}
            />
          ))}
          {frame.notch && (
            <circle cx={frame.notch.x} cy={frame.notch.y} r={frame.notch.r} />
          )}
        </g>
        {frame.accessory && (
          <g transform={frame.accessory.transform} opacity={frame.accessory.opacity}
            fill="#212135" stroke="#131320" strokeLinejoin="round" strokeWidth="5">
            {frame.accessory.kind === 'hat' ? <>
              <path d="M-39 1L-34 -40Q-31 -47 -22 -45Q0 -41 22 -45Q31 -47 34 -40L39 1Z" />
              <path fill="#ed9364" stroke="none" d="M-36 -16H36L38 -5H-38Z" />
              <rect x="-57" y="-6" width="114" height="12" rx="6" />
            </> : frame.accessory.kind === 'crown' ? <>
              <path fill="#ffcc47" stroke="#b16718" d="M-38 4L-46 -36L-20 -17L0 -47L20 -17L46 -36L38 4Z" />
              <path fill="#fff5c3" stroke="none" d="M-6 -15L0 -24L6 -15L0 -7Z" />
            </> : <>
              <path d="M-8 -3Q0 -10 8 -3M-48 -6H-56M48 -6H56" fill="none" />
              {[-27, 27].map(x => frame.accessory?.kind === 'shades' ?
                <g key={x} transform={`translate(${x} 0)`}>
                  <rect x="-21" y="-16" width="42" height="33" rx="11" />
                  <path d="M-12 0L-5 -8M-5 5L6 -8" stroke="#878fa5" strokeWidth="3" />
                </g> :
                <circle key={x} cx={x} r="21" fill="white" fillOpacity=".14" />)}
            </>}
          </g>
        )}
        {blush ? (
          <g clipPath={`url(#${id}-body)`}>
            {frame.eyes.map((eye, i) => (
              <ellipse
                key={i}
                cx="0"
                cy="29"
                rx="12"
                ry="5"
                transform={eye.matrix}
                fill="#fffaf3"
                opacity={eye.alpha * 0.22 * Number(blush)}
              />
            ))}
          </g>
        ) : null}
      </g>
      {!frame.dotsBehind && <g>{dots}</g>}
      {frame.notif && (
        <circle
          cx={frame.notif.x}
          cy={frame.notif.y}
          r={frame.notif.r}
          fill={NOTIF_BLUE}
        />
      )}
      <g fill="none" strokeLinecap="round">
        {frame.arcs.map((arc) => (
          <path
            key={arc.id}
            d={arc.front}
            stroke={`url(#${id}-${arc.id})`}
            strokeWidth={arc.width}
            opacity={arc.opacity}
          />
        ))}
      </g>
    </svg>
  )
}
