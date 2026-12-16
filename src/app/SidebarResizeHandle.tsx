import { uiText } from '../lib/language'
import { useEffect, useRef, useState } from 'react'
import { getUiScale } from '../lib/useAppearance'

const DEFAULT_SIDEBAR_WIDTH = 296
const MIN_SIDEBAR_WIDTH = 216
const MAX_SIDEBAR_WIDTH = 560
const WIDTH_KEY = 'hermes-sidebar-width'

function readSidebarWidth() {
  try {
    const savedWidth = Number(localStorage.getItem(WIDTH_KEY))
    if (Number.isFinite(savedWidth) && savedWidth >= MIN_SIDEBAR_WIDTH && savedWidth <= MAX_SIDEBAR_WIDTH) {
      return savedWidth
    }
  } catch {
    return DEFAULT_SIDEBAR_WIDTH
  }
  return DEFAULT_SIDEBAR_WIDTH
}

export function useSidebarWidth(workspaceOpen = false, scale = 1) {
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

  // The left drawer overlays the conversation below 901px, and the workspace
  // overlays it below 1121px. Only visible sidebars in the layout reserve space.
  const layoutWidth = viewportWidth / scale
  const workspaceWidth = workspaceOpen && viewportWidth > 1120 ? Math.min(420, layoutWidth * 0.37) : 0
  const availableWidth = viewportWidth <= 900 ? layoutWidth - 24 : layoutWidth - workspaceWidth - 340
  const maxWidth = Math.max(0, Math.min(MAX_SIDEBAR_WIDTH, Math.floor(availableWidth)))
  const minWidth = Math.min(MIN_SIDEBAR_WIDTH, maxWidth)
  const width = Math.min(preferredWidth, maxWidth)

  function setWidth(value: number) {
    if (minWidth !== maxWidth) setPreferredWidth(Math.min(maxWidth, Math.max(minWidth, Math.round(value))))
  }

  return { width, minWidth, maxWidth, setWidth }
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
      aria-label={uiText("Resize sidebar")}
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
        event.currentTarget.focus({ preventScroll: true })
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
          case 'ArrowLeft': nextWidth = width - 16; break
          case 'ArrowRight': nextWidth = width + 16; break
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
