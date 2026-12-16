import { uiText } from '../lib/language'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarClock, Plus, RefreshCw, Square, Trash2 } from 'lucide-react'
import { describeHermesError, request } from '../lib/hermes'
import type { HermesEndpoint } from '../lib/hermes'
import type { ChatModel } from './data'
import { visiblePrompt } from './agentPreferences'

type Job = {
  id: string
  name: string
  prompt: string
  schedule_display: string
  state: string
  enabled: boolean
  next_run_at?: string
  last_status?: string
  last_error?: string
}
type Run = { id: string; title?: string; preview?: string; is_active?: boolean }
type Props = {
  agentId: string
  profile: string
  endpoint: HermesEndpoint | null
  instructions?: string
  model?: ChatModel
  active?: { stage: string; prompt: string; stop?: () => Promise<void> }
}

function jobPath(job: Job, action = '') {
  return '/' + encodeURIComponent(job.id) + (action ? '/' + action : '')
}

const marker = /^\[desktop:([^\]]+)\]\s*/
const schedules = [
  ['every 15m', 'Every 15 minutes'], ['every 1h', 'Hourly'], ['every 6h', 'Every 6 hours'],
  ['0 9 * * *', 'Daily at 09:00'], ['0 9 * * 1-5', 'Weekdays at 09:00'], ['', 'Custom schedule'],
]

export function AgentRoutines({ agentId, profile, endpoint, model, instructions, active }: Props) {
  const [jobs, setJobs] = useState<Job[]>()
  const [runs, setRuns] = useState<Record<string, Run[]>>({})
  const [editing, setEditing] = useState<Job | 'new'>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [preset, setPreset] = useState('every 1h')
  const generation = useRef(0)
  const tag = '[desktop:' + encodeURIComponent(agentId) + ']'
  const api = useCallback(<T,>(suffix: string, method = 'GET', body?: unknown) => {
    if (!endpoint) throw new Error('Connect a server to schedule routines.')
    return request<T>(endpoint, '/api/cron/jobs' + suffix + '?profile=' + encodeURIComponent(profile), {
      method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    })
  }, [endpoint, profile])

  const refresh = useCallback(async () => {
    if (!endpoint) return
    const version = ++generation.current
    try {
      const list = await api<Job[]>('')
      const visible = list.filter(job => !marker.test(job.name) || job.name.startsWith(tag))
      if (generation.current !== version) return
      setJobs(visible)
      setLoadError('')
      // Run history is separate from the schedule. A paused job can still have a live run.
      const queue = [...visible]
      async function worker() {
        while (generation.current === version && queue.length) {
          const job = queue.shift()!
          const history = await api<{ runs: Run[] }>(jobPath(job, 'runs')).catch(() => null)
          if (generation.current === version) {
            setRuns(current => ({ ...current, [job.id]: history?.runs ?? [] }))
          }
        }
      }
      await Promise.all([worker(), worker(), worker()])
    } catch (reason) {
      if (version === generation.current) setLoadError(describeHermesError(reason))
    }
  }, [api, endpoint, tag])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, 30000)
    return () => { ++generation.current; clearInterval(timer) }
  }, [refresh, Boolean(active)])

  async function perform(action: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      void refresh()
    } catch (reason) { setError(describeHermesError(reason)) }
    finally { setBusy(false) }
  }

  function edit(job: Job | 'new') {
    setEditing(job)
    setPreset(job === 'new' ? 'every 1h' : '')
    setError('')
  }

  function renderJob(job: Job) {
    const name = job.name.replace(marker, '') || job.id
    const running = runs[job.id]?.some(run => run.is_active)
    const paused = !job.enabled || job.state === 'paused'
    const complete = job.state === 'completed'
    const own = job.name.startsWith(tag)
    const action = (verb: string) => perform(async () => {
      const result = await api<{ cancelled?: boolean }>(jobPath(job, verb), 'POST')
      if (verb === 'cancel' && result.cancelled === false) setNotice(uiText('No active run found.'))
    })
    return <article className="ac-item ac-stack" key={job.id}>
      <strong>{name}</strong>
      <small>{running ? uiText('● Running ·') + ' ' : ''}{complete ? uiText('Completed') : paused ? uiText('Paused') : uiText('Scheduled')} · {job.schedule_display}</small>
      {!paused && !complete && job.next_run_at && <small>{uiText("Next run ·")} {new Date(job.next_run_at).toLocaleString()}</small>}
      {job.last_error && <small role="alert">{job.last_error}</small>}
      <details>
        <summary>{uiText("Task and recent runs")}</summary>
        <p>{visiblePrompt(job.prompt || '')}</p>
        {runs[job.id]?.slice(0, 3).map(run => <small key={run.id}>{run.title} {run.preview}</small>)}
        {!runs[job.id]?.length && <small>{job.last_status || uiText('No recent runs available')}</small>}
      </details>
      <div className="ac-line ac-actions">
        {!complete && <button onClick={() => action(paused ? 'resume' : 'pause')}>{paused ? uiText('Resume') : uiText('Pause')}</button>}
        {running && <button onClick={() => action('cancel')}>{uiText("Stop run")}</button>}
        {own && !complete && <button onClick={() => edit(job)}>{uiText("Edit")}</button>}
        <button aria-label={uiText("Delete routine")} title={uiText("Delete routine")} onClick={() => {
          if (!window.confirm(uiText('Delete routine?') + ' ' + name + ' · ' + profile)) return
          void perform(async () => {
            if (running) await api(jobPath(job, 'cancel'), 'POST')
            await api(jobPath(job), 'DELETE')
            if (existing?.id === job.id) setEditing(undefined)
          })
        }}><Trash2 size={14} /></button>
      </div>
    </article>
  }

  const shared = jobs?.filter(job => !marker.test(job.name)) ?? []
  const owned = jobs?.filter(job => job.name.startsWith(tag)) ?? []
  const existing = editing === 'new' ? undefined : editing
  return <section className="ac-stack ac-routines">
    {active && <article className="ac-item ac-stack">
      <strong className="ac-line"><i />{uiText(active.stage)}</strong>
      <p>{active.prompt}</p>
      {active.stop && <button disabled={busy} onClick={() => perform(active.stop!)}>
        <Square size={12} /> {uiText("Stop task")}
      </button>}
    </article>}
    <div className="ac-line">
      <CalendarClock size={16} /><strong>{uiText("Routines")}</strong>
      {endpoint && <button aria-label={uiText("Refresh")} onClick={() => void refresh()}><RefreshCw size={14} /></button>}
      <button onClick={() => edit('new')}><Plus size={14} /> {uiText("New")}</button>
    </div>
    {!endpoint && <small>{uiText("Connect a server to schedule routines.")}</small>}
    {error && <small role="alert">{error}</small>}
    {loadError && <small role="alert">{loadError}</small>}
    {notice && <small role="status">{notice}</small>}
    {editing && <form className="ac-item ac-stack" key={existing?.id || 'new'} onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      const name = String(fields.get('name')).trim()
      const text = String(fields.get('prompt')).trim()
      const schedule = preset || String(fields.get('schedule') || '').trim()
      if (!name || !text || (!schedule && !existing)) { setError(uiText('Complete the required fields.')); return }
      const prompt = instructions?.trim()
        ? '[Hermes Desktop preferences] ' + JSON.stringify(instructions.trim()) + '\n\n' + text : text
      const data = { name: tag + ' ' + name, prompt, ...(schedule ? { schedule } : {}),
        model: model?.id, provider: model?.provider }
      void perform(async () => {
        if (existing) await api(jobPath(existing), 'PUT', { updates: data })
        else await api('', 'POST', { ...data, deliver: 'local', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })
        setEditing(undefined)
      })
    }}>
      <label>{uiText("Name")}<input name="name" required maxLength={70} placeholder="Kufar" defaultValue={existing?.name.replace(marker, '')} /></label>
      <label>{uiText("Task")}<textarea rows={3} name="prompt" required placeholder={uiText("Check for new listings under 500 BYN.")}
        defaultValue={visiblePrompt(existing?.prompt || '')} /></label>
      <label>{uiText("Schedule")}<select value={preset} onChange={event => setPreset(event.target.value)}>
        {schedules.map(([value, label]) => <option key={value} value={value}>{uiText(label)}</option>)}
      </select></label>
      {!preset && <input name="schedule" aria-label={uiText("Custom schedule")} placeholder={existing?.schedule_display || 'every 30m · 0 9 * * *'} required={!existing} />}
      <small>{existing ? uiText('Leave the schedule blank to keep it.') : uiText('Results are saved on the server.')} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</small>
      <div className="ac-actions ac-line">
        <button type="submit" disabled={!endpoint || busy}>{uiText("Save")}</button>
        <button type="button" onClick={() => setEditing(undefined)}>{uiText("Cancel")}</button>
      </div>
    </form>}
    <fieldset className="ac-stack" disabled={busy || Boolean(loadError)}>
      {!jobs && endpoint && !loadError && <small>{uiText("Loading…")}</small>}
      {jobs && !owned.length && <small>{uiText("No routines for this agent yet.")}</small>}
      {owned.map(renderJob)}
      {shared.length > 0 && <details open>
        <summary>{uiText("Profile tasks ·")} {profile} ({shared.length})</summary>
        <small>{uiText("These tasks have no agent tag. Changes affect the entire profile.")}</small>
        {shared.map(renderJob)}
      </details>}
    </fieldset>
  </section>
}
