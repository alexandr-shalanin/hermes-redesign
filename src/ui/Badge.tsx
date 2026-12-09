import type { ReactNode } from 'react'

export function CountBadge({ children }: { children: ReactNode }) {
  return <span className="badge badge-pill tnum">{children}</span>
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge tnum">{children}</span>
}

export function MonoTag({ children }: { children: ReactNode }) {
  return <span className="tag-mono">{children}</span>
}

export function StatusDot({
  tone,
  children,
}: {
  tone: 'success' | 'warning' | 'danger' | 'idle'
  children: ReactNode
}) {
  return (
    <span className="status">
      <i className={`dot ${tone === 'idle' ? '' : `dot-${tone}`}`} />
      {children}
    </span>
  )
}
