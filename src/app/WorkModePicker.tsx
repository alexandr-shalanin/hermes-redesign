import { useId } from 'react'
import { Brain, Sparkles, Zap } from 'lucide-react'
import { AGENT_WORK_MODES, AGENT_MODE_DESCRIPTIONS } from '../lib/agentMode'
import type { AgentWorkMode } from '../lib/agentMode'

const icons = { fast: Zap, auto: Sparkles, deep: Brain }

export function WorkModePicker({ value, onChange, disabled }: {
  value: AgentWorkMode
  onChange: (mode: AgentWorkMode) => void
  disabled?: boolean
}) {
  const name = useId()
  return (
    <fieldset className="work-mode" disabled={disabled}>
      <legend>Work mode</legend>
      {AGENT_WORK_MODES.map(({ value: mode, label }) => {
        const Icon = icons[mode]
        return (
          <label key={mode}>
            <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
            <span>{label}<small>{AGENT_MODE_DESCRIPTIONS[mode]}</small></span>
            <input type="radio" name={name} value={mode} checked={value === mode}
              onChange={() => onChange(mode)} />
          </label>
        )
      })}
    </fieldset>
  )
}
