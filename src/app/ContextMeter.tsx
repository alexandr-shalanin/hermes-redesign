import { uiText } from '../lib/language'
import { useEffect, useId, useRef, useState } from 'react'
import type { ContextUsage } from '../lib/hermes'
import { IconButton } from '../ui/IconButton'

const tokens = new Intl.NumberFormat()
const percentage = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 })

export function ContextMeter({ usage, preview, onInspect }: {
  usage?: ContextUsage
  preview: boolean
  onInspect?: () => Promise<void>
}) {
  const detailsId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [pinned, setPinned] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [loading, setLoading] = useState(false)
  const requesting = useRef(false)
  const free = usage ? usage.limit - usage.used : 0
  const percentUsed = usage ? 100 * usage.used / usage.limit : 0

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (rootRef.current?.contains(event.target as Node)) return
      setPinned(false)
      setDismissed(true)
      rootRef.current?.querySelector('button')?.blur()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [])

  async function inspect() {
    if (usage || !onInspect || requesting.current) return
    requesting.current = true
    setLoading(true)
    try {
      await onInspect()
    } finally {
      requesting.current = false
      setLoading(false)
    }
  }

  return (
    <div
      ref={rootRef}
      className="chats-context"
      data-pinned={pinned}
      data-dismissed={dismissed}
      onPointerEnter={() => {
        setDismissed(false)
        void inspect()
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPinned(false)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && pinned) {
          event.preventDefault()
          setPinned(false)
          event.currentTarget.querySelector('button')?.blur()
        }
      }}
    >
      <IconButton
        small
        label={uiText("Context window")}
        aria-describedby={detailsId}
        onFocus={() => void inspect()}
        onClick={() => {
          setDismissed(false)
          setPinned((current) => !current)
          void inspect()
        }}
      >
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle className="chats-context-track" cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.7" />
          <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.7" pathLength="100"
            strokeLinecap="round" strokeDasharray={usage ? `${percentUsed} 100` : '0 100'} transform="rotate(-90 10 10)" />
          <circle cx="10" cy="10" r="1.25" fill="currentColor" />
        </svg>
      </IconButton>
      <div className="chats-context-tooltip" id={detailsId} role="tooltip">
        <strong>{uiText("Context window")}</strong>
        {usage ? (
          <>
            <span>{usage.estimated ? '≈ ' : ''}{tokens.format(free)} {uiText("tokens free ·")} {percentage.format(free / usage.limit)}</span>
            <span className="chats-context-detail">
              {tokens.format(usage.used)} {uiText("of")} {tokens.format(usage.limit)} {uiText("used")}{preview ? ' · Demo' : ''}
            </span>
          </>
        ) : <span className="chats-context-detail">{loading ? 'Checking context…' : 'Waiting for context data from the gateway.'}</span>}
      </div>
    </div>
  )
}
