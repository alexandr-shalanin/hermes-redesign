import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { BrandMark } from '../ui/BrandMark'
import { Segmented } from '../ui/Segmented'
import { MonoTag } from '../ui/Badge'
import { AgentStatusOrb } from '../app/AgentAvatar'
import { AGENT_STATUS } from '../app/agentStatus'
import type { AgentStatus } from '../app/agentStatus'
import { agentBubbleTone } from '../app/agentLook'
import { AGENTS } from '../app/data'
import { useTheme } from '../lib/useTheme'
import type { ThemePref } from '../lib/useTheme'

const THEME_OPTIONS = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const

const STATUS_ORDER: AgentStatus[] = [
  'idle',
  'thinking',
  'searching',
  'reading',
  'working',
  'writing',
  'running',
  'solving',
  'listening',
  'connecting',
  'weaving',
  'composing',
  'shaping',
  'done',
  'error',
  'offline',
]

const ONE_SHOT = new Set<AgentStatus>(['done', 'error', 'offline'])
const AGENT = AGENTS[0]

export default function StatusPreview() {
  const { pref, setPref } = useTheme()
  const [index, setIndex] = useState(0)
  const [cycle, setCycle] = useState(true)
  const [epoch, setEpoch] = useState(0)
  const active = STATUS_ORDER[index]
  const tone = agentBubbleTone(AGENT.mascot.color) as CSSProperties

  useEffect(() => {
    document.title = 'Hermes — Agent statuses'
    return () => {
      document.title = 'Hermes'
    }
  }, [])

  useEffect(() => {
    if (!cycle) return
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % STATUS_ORDER.length),
      2600,
    )
    return () => window.clearInterval(timer)
  }, [cycle])

  // One-shot motions return to their resting pose; replay them in the preview.
  useEffect(() => {
    const timer = window.setInterval(() => setEpoch((value) => value + 1), 4200)
    return () => window.clearInterval(timer)
  }, [])

  function replayKey(status: AgentStatus) {
    return ONE_SHOT.has(status) ? `${status}-${epoch}` : status
  }

  function choose(status: AgentStatus) {
    setIndex(STATUS_ORDER.indexOf(status))
    setCycle(false)
  }

  return (
    <div className="status-page">
      <header className="page-top">
        <div className="status-header">
          <a className="status-brand" href="/">
            <span style={{ color: 'var(--text-1)' }}>
              <BrandMark />
            </span>
            <span>
              <span className="t-h3">Hermes</span>
              <span className="t-caption">Agent statuses · live preview</span>
            </span>
          </a>
          <div className="status-header-actions">
            <a className="btn btn-ghost btn-sm" href="/">
              Open app
            </a>
            <a className="btn btn-ghost btn-sm" href="/styleguide">
              Design system
            </a>
            <MonoTag>demo</MonoTag>
            <Segmented
              label="Theme"
              options={THEME_OPTIONS}
              value={pref as ThemePref}
              onChange={setPref}
            />
          </div>
        </div>
      </header>

      <main className="status-main">
        <p className="t-eyebrow">Live preview</p>
        <h1 className="t-display status-title">Every agent status, running.</h1>
        <p className="t-body-2 status-lede">
          The same motion the sidebar shows, rendered where the agent chat shows
          it: a 32 px mascot in the agent colour next to the shimmering status
          label. One-shot states replay every few seconds.
        </p>

        <section className="status-section">
          <div className="status-section-head">
            <div>
              <h2 className="t-h3">In a chat turn</h2>
              <p className="t-caption">
                Cycling through every status in the catalogue.
              </p>
            </div>
            <div className="status-controls">
              <button
                type="button"
                className={`status-cycle${cycle ? ' is-on' : ''}`}
                aria-pressed={cycle}
                onClick={() => setCycle((value) => !value)}
              >
                {cycle ? 'Pause cycle' : 'Play cycle'}
              </button>
              <span className="status-progress tnum">
                {index + 1} / {STATUS_ORDER.length}
              </span>
            </div>
          </div>

          <div className="status-stage">
            <div className="status-turn">
              <div className="status-bubble" style={tone}>
                Review the workspace and tell me what changed.
              </div>
              <div className="agent-status-line status-line">
                <AgentStatusOrb
                  key={replayKey(active)}
                  agent={AGENT}
                  status={active}
                  size={32}
                />
                <span className="agent-status-text" role="status">
                  {AGENT_STATUS[active].label}
                </span>
              </div>
            </div>
          </div>

          <div className="status-chips" role="group" aria-label="Choose a status">
            {STATUS_ORDER.map((status) => (
              <button
                key={status}
                type="button"
                className={`status-chip${status === active ? ' is-active' : ''}`}
                aria-pressed={status === active}
                onClick={() => choose(status)}
              >
                {AGENT_STATUS[status].label}
              </button>
            ))}
          </div>
        </section>

        <section className="status-section">
          <div className="status-section-head">
            <div>
              <h2 className="t-h3">All statuses</h2>
              <p className="t-caption">
                Each card is the chat status row in the agent’s colour. The
                sidebar uses the same motion at 40 px.
              </p>
            </div>
          </div>

          <div className="status-grid">
            {STATUS_ORDER.map((status) => {
              const info = AGENT_STATUS[status]
              const kind = status === 'idle' ? 'rest' : info.active ? 'live' : 'one-shot'
              return (
                <article
                  className={`status-card${info.active ? '' : ' is-calm'}`}
                  key={status}
                >
                  <header className="status-card-head">
                    <span className="status-card-name">{info.label}</span>
                    <span className="status-card-meta">
                      <span className="tag-mono">{info.motion}</span>
                      <span className="status-kind">
                        {kind}
                      </span>
                    </span>
                  </header>
                  <div className="status-card-body">
                    <div className="agent-status-line status-line">
                      <AgentStatusOrb
                        key={replayKey(status)}
                        agent={AGENT}
                        status={status}
                        size={32}
                      />
                      <span className="agent-status-text">
                        {info.label}
                      </span>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      </main>
    </div>
  )
}
