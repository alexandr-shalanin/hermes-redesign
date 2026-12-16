import { useEffect, useRef, useState } from 'react'
import { Square } from 'lucide-react'
import { describeHermesError } from '../lib/hermes'
import type { HermesGateway } from '../lib/hermes'
import { uiText } from '../lib/language'
import { sensitive } from '../lib/vault'

type Child = { subagent_id: string; goal?: string; last_tool?: string }
type Process = { session_id: string; command: string; status: string }
type Task = { id: string; kind: 'child' | 'process'; label: string }
type Session = { gateway: HermesGateway; runtime: string }

function processLabel(command: string) {
  // Process arguments and output can contain credentials. Show only the executable and host.
  const exe = command.trim().match(/^[\w.-]+/)?.[0]
  const link = command.match(/https?:\/\/[^\s'"]+/)?.[0]
  let host = ''
  if (link) {
    try { host = new URL(link).hostname } catch { /* incomplete command preview */ }
  }
  return [exe, host].filter(Boolean).join(' · ')
}

export function BackgroundTasks({ profile, connect }: {
  profile: string
  connect: () => Promise<Session | null>
}) {
  const latest = useRef(connect)
  const [tasks, setTasks] = useState<Task[]>([])
  const [partial, setPartial] = useState(false)
  const [error, setError] = useState('')
  const [stopping, setStopping] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const session = useRef<Session | null>(null)
  useEffect(() => { latest.current = connect })
  useEffect(() => {
    let disposed = false
    let timer = 0
    async function poll() {
      try {
        if (document.hidden) return
        const current = await latest.current()
        if (!current || disposed) return
        const { gateway, runtime } = current
        const params = { session_id: runtime, profile }
        const [children, processes] = await Promise.all([
          gateway.request<{ subagents: Child[] }>('subagent.list', params, 8000).catch(() => null),
          gateway.request<{ processes: Process[] }>('process.list', params, 8000).catch(() => null),
        ])
        if (disposed) return
        session.current = current
        setPartial(!children || !processes)
        setTasks([
          ...(children?.subagents || []).map(child => ({
            kind: 'child' as const, id: child.subagent_id,
            label: child.goal && !sensitive(child.goal) ? child.goal : child.last_tool || child.subagent_id,
          })),
          ...(processes?.processes || []).filter(proc => proc.status === 'running').map(proc => ({
            kind: 'process' as const, id: proc.session_id, label: processLabel(proc.command || '') || proc.session_id,
          })),
        ])
      } catch {
        if (!disposed) setPartial(true)
      } finally {
        if (!disposed) timer = window.setTimeout(poll, 8000)
      }
    }
    void poll()
    return () => { disposed = true; clearTimeout(timer) }
  }, [profile, refresh])

  async function stop(task: Task) {
    const current = session.current
    if (!current || !window.confirm(uiText('Stop this task?') + ' ' + task.label)) return
    const params = { session_id: current.runtime, profile }
    setStopping(true)
    setError('')
    try {
      const result = task.kind === 'child'
        ? await current.gateway.request('subagent.interrupt', { ...params, subagent_id: task.id })
        : await current.gateway.request('process.kill', { ...params, process_id: task.id })
      if (result.found === false || result.error || result.success === false) {
        throw new Error(uiText('The gateway could not stop this task.'))
      }
    } catch (reason) { setError(describeHermesError(reason)) }
    finally { setStopping(false); setRefresh(value => value + 1) }
  }

  if (!tasks.length && !partial && !error) return null
  return <section className="ac-stack">
    <strong>{uiText('Background tasks')}</strong>
    {tasks.map(task => <article className="ac-item ac-stack" key={task.kind + task.id}>
      <small>{uiText(task.kind === 'child' ? 'Delegated task' : 'Background process')} · {task.id}</small>
      <p>{task.label}</p>
      <button disabled={stopping} onClick={() => void stop(task)}>
        <Square size={12} />{uiText('Stop task')}
      </button>
    </article>)}
    {partial && <small>{uiText('Some live tasks are unavailable.')}</small>}
    {error && <small role="alert">{error}</small>}
  </section>
}
