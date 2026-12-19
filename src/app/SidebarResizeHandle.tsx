import { useEffect, useRef, useState } from 'react'
import { getUiScale } from '../lib/useAppearance'

const DEFAULT_SIDEBAR_WIDTH = 296
const RAIL_WIDTH = 82
const MIN_SIDEBAR_WIDTH = 216
const MAX_SIDEBAR_WIDTH = 560
const WIDTH_KEY = 'hermes-sidebar-width'

function readSidebarWidth() {
  try {
    const savedWidth = Number(localStorage.getItem(WIDTH_KEY))
    if (savedWidth === RAIL_WIDTH || (savedWidth >= MIN_SIDEBAR_WIDTH && savedWidth <= MAX_SIDEBAR_WIDTH)) {
      return savedWidth
    }
  } catch {
    return DEFAULT_SIDEBAR_WIDTH
  }
  return DEFAULT_SIDEBAR_WIDTH
}

export function useSidebarWidth(inspectorOpen = false, scale = 1) {
  const [preferredWidth, setPreferredWidth] = useState(readSidebarWidth)
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth)

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(WIDTH_KEY, String(preferredWidth))
    } catch { /* Storage may be unavailable. */ }
  }, [preferredWidth])

  // Match the docked agent panel's breakpoint and --detail-width.
  const layoutWidth = viewportWidth / scale
  const inspectorWidth = inspectorOpen && viewportWidth >= 1120
    ? Math.max(284, Math.min(368, layoutWidth * 0.27)) : 0
  const availableWidth = Math.floor(layoutWidth - inspectorWidth - 340)
  const maxWidth = Math.max(RAIL_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, availableWidth))
  const compact = preferredWidth === RAIL_WIDTH || maxWidth < MIN_SIDEBAR_WIDTH
  const width = compact ? RAIL_WIDTH : Math.min(preferredWidth, maxWidth)

  function setWidth(value: number) {
    if (maxWidth < MIN_SIDEBAR_WIDTH) return
    setPreferredWidth(value === RAIL_WIDTH ? RAIL_WIDTH : Math.min(maxWidth, Math.max(MIN_SIDEBAR_WIDTH, Math.round(value))))
  }

  return { width, compact, minWidth: RAIL_WIDTH, maxWidth, setWidth }
}

interface SidebarResizeHandleProps {
  width: number
  minWidth: number
  maxWidth: number
  onResize: (width: number) => void
  controls?: string
}

export function SidebarResizeHandle({ width, minWidth, maxWidth, onResize, controls }: SidebarResizeHandleProps) {
  const [resizing, setResizing] = useState(false)
  const drag = useRef<{
    pointerId: number
    x: number
    width: number
    next: number
    frame: number
    panels: NodeListOf<HTMLElement>
  } | null>(null)

  useEffect(() => () => {
    if (drag.current) cancelAnimationFrame(drag.current.frame)
  }, [])

  function moveDrag(pointerId: number, x: number) {
    const start = drag.current
    if (!start || start.pointerId !== pointerId || maxWidth < MIN_SIDEBAR_WIDTH) return
    const raw = start.width + (x - start.x) / getUiScale()
    const compact = start.next === RAIL_WIDTH
    // A short pull opens the rail. Keep separate thresholds to avoid flicker.
    const threshold = start.width === RAIL_WIDTH
      ? RAIL_WIDTH + (compact ? 18 : 6)
      : MIN_SIDEBAR_WIDTH - (compact ? 8 : 24)
    const next = raw < threshold ? RAIL_WIDTH : Math.min(maxWidth, Math.max(MIN_SIDEBAR_WIDTH, Math.round(raw)))
    if (next === start.next) return
    start.next = next
    // Only the compact mode changes the React tree. Preview intermediate
    // sizes once per frame without rendering the conversation or saving them.
    if (compact !== (next === RAIL_WIDTH)) onResize(next)
    if (start.frame) return
    start.frame = requestAnimationFrame(() => {
      start.frame = 0
      start.panels.forEach(panel => { panel.style.inlineSize = start.next + 'px' })
    })
  }

  function finishDrag(pointerId: number) {
    const start = drag.current
    if (!start || start.pointerId !== pointerId) return
    cancelAnimationFrame(start.frame)
    start.panels.forEach(panel => panel.style.removeProperty('inline-size'))
    onResize(start.next)
    drag.current = null
    setResizing(false)
  }

  return (
    <div
      className="sidebar-resize-handle"
      role="separator"
      aria-label="Resize sidebar"
      aria-controls={controls}
      aria-orientation="vertical"
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      aria-valuenow={width}
      tabIndex={0}
      data-resizing={resizing}
      onPointerDown={(event) => {
        const shell = event.currentTarget.parentElement
        if (!shell || !event.isPrimary || event.button !== 0) return
        event.preventDefault()
        event.currentTarget.blur()
        event.currentTarget.setPointerCapture(event.pointerId)
        const panels = shell.querySelectorAll<HTMLElement>(':scope > :is(.app-left-toolbar, .app-sidebar)')
        drag.current = { pointerId: event.pointerId, x: event.clientX, width, next: width, frame: 0, panels }
        setResizing(true)
      }}
      onPointerMove={(event) => moveDrag(event.pointerId, event.clientX)}
      onPointerUp={(event) => {
        moveDrag(event.pointerId, event.clientX)
        finishDrag(event.pointerId)
      }}
      onPointerCancel={(event) => finishDrag(event.pointerId)}
      onLostPointerCapture={(event) => finishDrag(event.pointerId)}
      onKeyDown={(event) => {
        let nextWidth: number
        switch (event.key) {
          case 'ArrowLeft': nextWidth = width <= MIN_SIDEBAR_WIDTH ? minWidth : width - 16; break
          case 'ArrowRight': nextWidth = width === minWidth ? MIN_SIDEBAR_WIDTH : width + 16; break
          case 'Home': nextWidth = minWidth; break
          case 'End': nextWidth = maxWidth; break
          default: return
        }
        event.preventDefault()
        onResize(nextWidth)
      }}
    />
  )
}
