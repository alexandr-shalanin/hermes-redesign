import { displayTagline, uiText } from '../lib/language'
import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Agent, ChatModel, ModelGroup } from './data'
import { AgentAvatar } from './AgentAvatar'
import { ModelMark } from './ModelMark'
import { SettingsCard } from './settings/SettingsParts'

export function AgentControls({ model, groups, disabled, instructions, onChange, onPick, error, children }: {
  model?: ChatModel
  groups: ModelGroup[]
  disabled: boolean
  instructions: string
  onChange: (text: string) => void
  onPick: (model: ChatModel) => void
  error: string
  children?: ReactNode
}) {
  const options = groups.flatMap(group => group.models.map(item => ({
    id: item.id, label: item.label, provider: group.providerId || group.provider,
  })))
  const selected = options.findIndex(item => item.id === model?.id && (!model?.provider || model.provider === item.provider))
  return <div className="agent-controls">
    <label>
      <span className="ac-line"><ModelMark model={model} />{uiText("Model")}</span>
      <select value={selected} disabled={disabled || !options.length}
        onChange={event => onPick(options[Number(event.target.value)])}>
        <option value={-1} disabled>{model?.id || uiText('Profile default')}</option>
        {options.map((option, i) => <option key={i} value={i}>
          {option.label || option.id} · {option.provider}
        </option>)}
      </select>
    </label>
    <label>{uiText("Instructions")}
      <textarea rows={3} maxLength={4000} value={instructions}
        placeholder={uiText("Write briefly. Ask before posting anything.")}
        onChange={event => onChange(event.target.value)} />
    </label>
    <small>{uiText("Applied to new messages and new routines. Do not include passwords.")}</small>
    {error && <small role="alert">{error}</small>}
    {children}
  </div>
}

export function AgentDirectory({ agents, initial, renderControls }: {
  agents: Agent[]
  initial?: string
  renderControls: (agent: Agent) => ReactNode
}) {
  const [expanded, setExpanded] = useState(initial)
  return <SettingsCard title={uiText("My agents")} description={uiText("Models, instructions and routines for each agent.")}>
    {agents.map(agent => {
      const open = expanded === agent.id
      return <div key={agent.id} className="agent-directory-row">
        <button type="button" className="ac-line" aria-expanded={open}
          onClick={() => setExpanded(open ? undefined : agent.id)}>
          <AgentAvatar agent={agent} size={42} />
          <span><strong className="ac-line">{agent.name}<ModelMark model={agent.currentModel} /></strong>
            <small>{[agent.role, agent.currentModel?.label || agent.currentModel?.id, agent.hidden && uiText('Hidden')].filter(Boolean).join(' · ') || displayTagline(agent.tagline)}</small>
          </span>
          <ChevronRight size={17} />
        </button>
        {open && renderControls(agent)}
      </div>
    })}
  </SettingsCard>
}
