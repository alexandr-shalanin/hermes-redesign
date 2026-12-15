import { useEffect, useRef } from 'react'
import type { CSSProperties } from 'react'

export function usePearlLight(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    // Load the Markdown renderer before the first reply starts streaming.
    void import('./ChatMarkdown')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const style = document.documentElement.style
    let frame = 0
    let x = 0
    let y = 0
    function move(event: PointerEvent) {
      x = event.clientX / window.innerWidth
      y = event.clientY / window.innerHeight
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        style.setProperty('--pearl-x', (100 - x * 100) + '%')
        style.setProperty('--pearl-y', (100 - y * 100) + '%')
      })
    }
    window.addEventListener('pointermove', move)
    return () => {
      window.removeEventListener('pointermove', move)
      cancelAnimationFrame(frame)
      style.removeProperty('--pearl-x')
      style.removeProperty('--pearl-y')
    }
  }, [enabled])
}

// Sample a mask in the actual font. The text itself stays selectable and wraps normally.
function assemble(word: HTMLSpanElement) {
  const box = word.getBoundingClientRect()
  if (!box.width || box.top > innerHeight || box.bottom < 0 ||
      word.getClientRects().length !== 1 || word.offsetWidth > 640) return
  const font = getComputedStyle(word)
  const size = parseFloat(font.fontSize)
  const pad = 32
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.width = word.offsetWidth + 2 * pad
  canvas.height = word.offsetHeight + 2 * pad
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.font = font.fontWeight + ' ' + font.fontSize + ' ' + font.fontFamily
  ctx.textBaseline = 'middle'
  ctx.fillText(word.innerText, pad, canvas.height / 2)
  const { width, height } = canvas
  const mask = ctx.getImageData(0, 0, width, height).data
  ctx.clearRect(0, 0, width, height)
  const dots: { x: number; y: number; dx: number; dy: number }[] = []
  for (let i = 3; i < mask.length; i += 4) {
    if (mask[i] < 60) continue
    const pixel = i >> 2
    const x = pixel % width
    const y = Math.floor(pixel / width)
    const drift = Math.random() ** 2 * 23 + Math.sin(y / 3) * 5
    dots.push({ x, y, dx: -drift + Math.random() * 6, dy: drift * 0.62 + (Math.random() - 0.5) * size })
  }
  word.append(canvas)
  const start = performance.now() + Number(font.getPropertyValue('--reveal-order')) * 42
  ctx.fillStyle = font.getPropertyValue('--nacre-dust').trim()
  let frame = requestAnimationFrame(draw)
  function draw(now: number) {
    const t = (now - start) / 650
    if (t >= 1) {
      canvas.remove()
      return
    }
    if (t > 0 && ctx) {
      ctx.clearRect(0, 0, width, height)
      ctx.globalAlpha = Math.min(t * 5, 0.94, (1 - t) * 3)
      const spread = (1 - t) ** 2
      for (const dot of dots) {
        ctx.fillRect(dot.x + spread * dot.dx, dot.y + spread * dot.dy, 1, 1)
      }
    }
    frame = requestAnimationFrame(draw)
  }
  return () => {
    cancelAnimationFrame(frame)
    canvas.remove()
  }
}

export function PearlWord({ text, style }: { text: string; style?: CSSProperties }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (ref.current) return assemble(ref.current)
  }, [])
  return (
    <span ref={ref} className="pearl-word" style={style}>
      <span>{text}</span>
    </span>
  )
}
