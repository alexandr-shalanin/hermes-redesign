import { uiText } from '../../lib/language'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertCircle, LoaderCircle, RefreshCw } from 'lucide-react'
import { Button } from '../../ui/Button'

export interface AsyncResource<T> {
  data: T | null
  loading: boolean
  error: string
  reload: () => void
  setData: (value: T) => void
}

export function useAsyncResource<T>(
  loader: () => Promise<T>,
  deps: React.DependencyList,
): AsyncResource<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    loaderRef
      .current()
      .then((value) => {
        if (alive) setData(value)
      })
      .catch((reason: unknown) => {
        if (alive) setError(reason instanceof Error ? reason.message : 'Request failed.')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
    // The caller decides what invalidates the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt])

  const reload = useCallback(() => setAttempt((value) => value + 1), [])
  return { data, loading, error, reload, setData }
}

export function SettingsCard({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <section className="settings-card">
      <div className="settings-card-head settings-card-head-row">
        <div>
          <h2 className="t-h3">{title}</h2>
          {description ? <p className="t-caption">{description}</p> : null}
        </div>
        {actions ? <div className="settings-card-actions">{actions}</div> : null}
      </div>
      {children}
    </section>
  )
}

export function SettingsLoading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="settings-state">
      <LoaderCircle size={14} strokeWidth={1.5} className="spin" />
      <span>{label}</span>
    </div>
  )
}

export function SettingsError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="settings-state is-error" role="alert">
      <AlertCircle size={14} strokeWidth={1.5} />
      <span>{message}</span>
      {onRetry ? (
        <Button size="sm" variant="ghost" icon={RefreshCw} onClick={onRetry}>
          {uiText("Retry")}
        </Button>
      ) : null}
    </div>
  )
}

export function SettingsNotice({ tone, children }: { tone: 'ok' | 'error'; children: ReactNode }) {
  return (
    <p className={`settings-inline-note${tone === 'error' ? ' is-error' : ''}`} role="status">
      {children}
    </p>
  )
}

export function SettingsMetric({
  label,
  value,
  detail,
}: {
  label: string
  value: ReactNode
  detail?: ReactNode
}) {
  return (
    <div className="settings-metric">
      <span className="t-eyebrow">{label}</span>
      <span className="settings-metric-value tnum">{value}</span>
      {detail ? <span className="t-caption">{detail}</span> : null}
    </div>
  )
}

export function SettingsRow({
  title,
  description,
  meta,
  action,
}: {
  title: ReactNode
  description?: ReactNode
  meta?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="settings-row">
      <div className="settings-row-main">
        <div className="settings-row-title">{title}</div>
        {description ? <div className="settings-row-description">{description}</div> : null}
      </div>
      {meta ? <div className="settings-row-meta">{meta}</div> : null}
      {action ? <div className="settings-row-action">{action}</div> : null}
    </div>
  )
}

export function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : 'The server refused the request.'
}
