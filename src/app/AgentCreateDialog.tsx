import { useEffect, useRef, useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import { Button } from '../ui/Button'
import { AgentPortrait } from './AgentPortrait'
import { AgentColorPicker } from './AgentColorPicker'
import { DEFAULT_EYE_GEOMETRY } from '../mascot/engine/eye-geometry'
import { SHAPE_LABELS } from '../mascot/mascot-catalog'
import type { ShapeId } from '../mascot/engine/bot-types'
import type { MascotLook } from '../mascot/mascot-types'
import { AGENT_SHAPES, agentRoleStyle } from './agentLook'
import { ModelMark } from './ModelMark'
import { Segmented } from '../ui/Segmented'
import { AGENT_MODE_DESCRIPTIONS, AGENT_WORK_MODES } from '../lib/agentMode'
import type { AgentWorkMode } from '../lib/agentMode'
import type { ChatModel, ModelGroup } from './data'
import { ORCHESTRATOR_PROVIDER } from './data'

export interface CreateAgentInput {
  id: string
  name: string
  role: string
  mascot: MascotLook
  model: ChatModel
  workMode: AgentWorkMode
}

interface AgentCreateDialogProps {
  onClose: () => void
  onCreate: (input: CreateAgentInput) => Promise<void>
  modelGroups: ModelGroup[]
  defaultModel?: ChatModel
  onRefreshModels?: () => void
}

/** Compact editor for agent identity and appearance. */
export function AgentCreateDialog({
  onClose,
  onCreate,
  modelGroups,
  defaultModel,
  onRefreshModels,
}: AgentCreateDialogProps) {
  const [id] = useState(() => `agent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [shape, setShape] = useState<ShapeId>('cercle')
  const [color, setColor] = useState('#e152b0')
  const [closing, setClosing] = useState(false)
  const [step, setStep] = useState<'appearance' | 'configuration'>('appearance')
  const [model, setModel] = useState<ChatModel>()
  const [workMode, setWorkMode] = useState<AgentWorkMode>('auto')
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const closeTimer = useRef(0)
  const canCreate = name.trim().length > 0
  const catalog = modelGroups.filter((group) => group.providerId !== ORCHESTRATOR_PROVIDER)
    .map((group) => ({ ...group, providerId: group.providerId ?? group.provider.toLowerCase() }))
  const options = catalog.flatMap((group) => group.models.map((item) => ({
    id: item.id, label: item.label, provider: group.providerId,
  })))
  const selectedModel = options.find((item) => item.id === model?.id && item.provider === model.provider) ?? options.find((item) =>
    item.id === defaultModel?.id && item.provider === defaultModel?.provider) ?? options[0]
  const filtered = catalog.map((group) => ({
    ...group,
    models: group.models.filter((item) =>
      `${group.provider} ${item.label} ${item.id}`.toLowerCase().includes(query.trim().toLowerCase())),
  })).filter((group) => group.models.length)

  const look: MascotLook = {
    shape,
    color,
    eyes: 'capsule',
    expression: 'neutre',
    blush: false,
    eyeGeometry: { ...DEFAULT_EYE_GEOMETRY },
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') requestClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  })

  useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current)
    },
    [],
  )

  function requestClose() {
    if (closing || creating) return
    setClosing(true)
    closeTimer.current = window.setTimeout(onClose, 180)
  }

  function next() {
    if (!canCreate || closing || creating) return
    setStep('configuration')
    setError('')
  }

  async function submit() {
    if (!canCreate || !selectedModel?.provider || closing || creating) return
    setCreating(true)
    setError('')
    try {
      await onCreate({ id, name: name.trim(), role: role.trim(), mascot: look, model: selectedModel, workMode })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setCreating(false)
    }
  }

  return (
    <div
      className={`modal-scrim${closing ? ' is-closing' : ''}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose()
      }}
    >
      <div
        className={`agent-create${closing ? ' is-closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-agent-title"
      >
        <div className="agent-create-head">
          <h2 className="t-h3" id="create-agent-title">
            {step === 'appearance' ? 'Create new agent' : 'Configure agent'}
          </h2>
          <button
            type="button"
            className="head-circle"
            aria-label="Close"
            disabled={creating}
            onClick={requestClose}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        {step === 'appearance' ? <div className="agent-create-body">
          <div className="agent-create-preview">
            <AgentPortrait look={look} size={132} followZone=".agent-create" label="New agent" />
          </div>

          <div className="agent-create-name" onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) next()
          }}>
            <input
              placeholder="Agent name"
              aria-label="Agent name"
              autoFocus={!window.matchMedia('(pointer: coarse)').matches}
              value={name}
              onChange={event => setName(event.target.value)}
            />
            <input
              placeholder="Role (optional)"
              aria-label="Agent role"
              value={role}
              style={role.trim() ? agentRoleStyle(color) : undefined}
              onChange={event => setRole(event.target.value)}
            />
          </div>

          <div
            className="agent-create-shapes"
            role="group"
            aria-label="Silhouette"
          >
            {AGENT_SHAPES.map((option) => (
              <button
                key={option}
                type="button"
                className={`agent-shape${shape === option ? ' is-selected' : ''}`}
                aria-label={SHAPE_LABELS[option]}
                aria-pressed={shape === option}
                title={SHAPE_LABELS[option]}
                onClick={() => setShape(option)}
              >
                <AgentPortrait
                  look={{ ...look, shape: option }}
                  size={52}
                  thumbnail
                />
              </button>
            ))}
          </div>

          <AgentColorPicker color={color} onChange={setColor} />
        </div> : (
          <div className="agent-create-config">
            <div className="agent-create-identity">
              <AgentPortrait look={look} size={44} thumbnail />
              <div><strong>{name.trim()}</strong>{role.trim() ? <p>{role.trim()}</p> : null}</div>
            </div>
            <div className="agent-create-config-field">
              <span className="settings-label">Model</span>
              <label className="field-wrap">
                <Search size={16} strokeWidth={1.6} />
                <input className="field field-sm" aria-label="Search models" placeholder="Search models"
                  value={query} onChange={(event) => setQuery(event.target.value)} />
              </label>
              <div className="agent-create-models" role="group" aria-label="Available models">
                {filtered.map((group) => (
                  <div key={group.providerId} className="agent-create-model-group">
                    <span className="t-caption">{group.provider}</span>
                    {group.models.map((option) => {
                      const choice = { id: option.id, label: option.label, provider: group.providerId }
                      const selected = choice.id === selectedModel?.id && choice.provider === selectedModel.provider
                      return <button type="button" className="agent-create-model" key={option.id} aria-pressed={selected}
                        disabled={creating} onClick={() => setModel(choice)}>
                        <ModelMark model={choice} />
                        <span>{option.label}</span>
                        {selected ? <Check size={15} strokeWidth={1.7} /> : null}
                      </button>
                    })}
                  </div>
                ))}
                {!filtered.length ? <p className="field-hint">{options.length ? 'No matching models.' : 'No models available from Hermes.'}</p> : null}
              </div>
              {!options.length && onRefreshModels ? <Button size="sm" variant="ghost" onClick={onRefreshModels}>Refresh models</Button> : null}
            </div>
            <div className="agent-create-config-field">
              <span className="settings-label">Work mode</span>
              <Segmented label="Agent work mode" full options={AGENT_WORK_MODES} value={workMode}
                onChange={(value) => { if (!creating) setWorkMode(value) }} />
              <p className="field-hint">{AGENT_MODE_DESCRIPTIONS[workMode]}</p>
            </div>
            {error ? <p className="settings-row-danger" role="alert">{error}</p> : null}
          </div>
        )}

        <div className="agent-create-foot">
          <Button size="sm" variant="ghost" disabled={creating}
            onClick={step === 'appearance' ? requestClose : () => setStep('appearance')}>
            {step === 'appearance' ? 'Cancel' : 'Back'}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!canCreate || (step === 'configuration' && !selectedModel?.provider)}
            loading={creating}
            onClick={step === 'appearance' ? next : () => void submit()}
          >
            {step === 'appearance' ? 'Continue' : 'Create agent'}
          </Button>
        </div>
      </div>
    </div>
  )
}
