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

  const [snapping, setSnapping] = useState(false)
  useEffect(() => {
    if (!snapping) return
    const timer = window.setTimeout(() => setSnapping(false), 240)
    return () => window.clearTimeout(timer)
  }, [snapping, compact])

  function setWidth(value: number) {
    if (maxWidth < MIN_SIDEBAR_WIDTH) return
    // Separate thresholds prevent flicker when dragging around the snap point.
    const threshold = compact ? 160 : 140
    if ((value < threshold) !== compact) setSnapping(true)
    setPreferredWidth(value < threshold ? RAIL_WIDTH : Math.min(maxWidth, Math.max(MIN_SIDEBAR_WIDTH, Math.round(value))))
  }

  return { width, compact, layoutWidth, snapping, minWidth: RAIL_WIDTH, maxWidth, setWidth }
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
  const drag = useRef<{ pointerId: number; x: number; width: number } | null>(null)

  function finishDrag(pointerId: number) {
    if (drag.current?.pointerId !== pointerId) return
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
        if (!event.isPrimary || event.button !== 0) return
        event.preventDefault()
        event.currentTarget.blur()
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { pointerId: event.pointerId, x: event.clientX, width }
        setResizing(true)
      }}
      onPointerMove={(event) => {
        const start = drag.current
        if (start?.pointerId === event.pointerId) onResize(start.width + (event.clientX - start.x) / getUiScale())
      }}
      onPointerUp={(event) => finishDrag(event.pointerId)}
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
