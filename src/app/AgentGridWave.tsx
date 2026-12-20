import { useState } from 'react'

const cooldown = 2 * 60 * 60 * 1000
const sessionTimes = new Map<string, number>()

function shouldPlay(key: string) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  let last = sessionTimes.get(key) ?? 0
  try {
    last = Math.max(last, Number(localStorage.getItem(key)) || 0)
  } catch { /* Storage is disabled. Use the current tab's timestamps. */ }
  const elapsed = Date.now() - last
  return !last || elapsed < 0 || elapsed >= cooldown
}

// Mounted once per chat entry. Only the opening flash starts the cooldown.
export function AgentGridWave({ agentId, color }: { agentId: string; color: string }) {
  const key = 'hermes-grid-wave:' + agentId
  const [visible, setVisible] = useState(() => shouldPlay(key))
  if (!visible) return null

  return (
    <div
      className="agent-grid-wave"
      aria-hidden="true"
      style={{ color }}
      onAnimationStart={event => {
        if (event.animationName !== 'agent-flash') return
        const now = Date.now()
        sessionTimes.set(key, now)
        try { localStorage.setItem(key, String(now)) } catch { /* Tab fallback above. */ }
      }}
      onAnimationEnd={event => {
        if (event.animationName === 'grid-wave') setVisible(false)
      }}
    />
  )
}
