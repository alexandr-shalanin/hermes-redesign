import { useEffect, useState } from 'react'
import { AlertCircle, Check, Clock3 } from 'lucide-react'
import { uiText } from '../lib/language'
import { slowAfter, type Step } from '../lib/windowsTurns'
import type { ChatRun } from './data'

const descriptions: Record<string, string> = {
  terminal: 'Terminal', execute_code: 'Running code', write_file: 'Writing a file',
  read_file: 'Reading a file', tool_describe: 'Checking tools', search_files: 'Searching files',
  skill_manage: 'Managing skills', cronjob_manage: 'Managing schedules', web_search: 'Searching the web',
  web_extract: 'Reading a page', tool_call: 'Calling a tool', browser_navigate: 'Opening a page',
}

function duration(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

function label(step: Step) {
  return [uiText(descriptions[step.name] || step.name), step.detail,
    step.percent !== undefined && step.seconds === undefined ? step.percent + '%' : null].filter(Boolean).join(' · ')
}

export function StepHistory({ steps }: { steps?: Step[] }) {
  if (!steps?.length) return null
  const failures = steps.filter(step => step.failure).length
  return <details className="win-step-history">
    <summary>{uiText('Steps')} · {steps.length}
      {failures > 0 && <span className="win-warning"> · {uiText('Errors')} · {failures}</span>}
    </summary>
    <ol>{steps.map((step, index) => <li key={index}>
      {step.failure ? <AlertCircle size={14} /> : <Check size={14} />}
      <span>{label(step)}{step.failure && <small className="win-warning"> · {uiText(step.failure)}</small>}</span>
      <time>{step.seconds !== undefined && step.seconds < 10
        ? step.seconds.toFixed(1) + uiText('s') : duration(step.seconds ?? 0)}</time>
    </li>)}</ol>
  </details>
}

export function TurnProgress({ run }: { run: ChatRun }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 500)
    return () => window.clearInterval(timer)
  }, [])
  const active = run.steps?.filter(step => step.seconds === undefined) ?? []
  const finished = run.steps?.filter(step => step.seconds !== undefined)
  const waiting = run.stage === 'Stopping' || run.stage === 'Waiting for approval'
  const slow = !waiting && active.some(step => now - step.start >= slowAfter)
  return <div className="win-progress">
    <div className="win-progress-row">
      <span>{uiText(run.stage)}</span>
      <time>{duration((now - run.startedAt) / 1000)}</time>
    </div>
    {active.map(step => <div key={step.id} className="win-progress-row">
      <span>{label(step)}</span><time>{duration((now - step.start) / 1000)}</time>
    </div>)}
    {slow && <div className="win-warning" role="status"><Clock3 size={14} /> {uiText('Over 30 seconds. Press Esc to stop or send a new message.')}</div>}
    <StepHistory steps={finished} />
  </div>
}
