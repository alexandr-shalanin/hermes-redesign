import { uiText } from '../lib/language'
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '../ui/Button'
import { AgentPortrait } from './AgentPortrait'
import { Accessories } from './Accessories'
import { AgentColorPicker } from './AgentColorPicker'
import { DEFAULT_EYE_GEOMETRY } from '../mascot/engine/eye-geometry'
import { SHAPE_LABELS } from '../mascot/mascot-catalog'
import type { ShapeId } from '../mascot/engine/bot-types'
import type { MascotLook } from '../mascot/mascot-types'
import { AGENT_SHAPES, agentRoleStyle } from './agentLook'

export interface CreateAgentInput {
  name: string
  role: string
  mascot: MascotLook
}

interface AgentCreateDialogProps {
  onClose: () => void
  onCreate: (input: CreateAgentInput) => void
}

/** Compact editor for agent identity and appearance. */
export function AgentCreateDialog({
  onClose,
  onCreate,
}: AgentCreateDialogProps) {
  const [name, setName] = useState('')
  const [role, setRole] = useState('')
  const [shape, setShape] = useState<ShapeId>('cercle')
  const [color, setColor] = useState('#e152b0')
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef(0)
  const canCreate = name.trim().length > 0

  const [accessory, setAccessory] = useState<MascotLook['accessory']>()
  const look: MascotLook = {
    accessory,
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
    if (closing) return
    setClosing(true)
    closeTimer.current = window.setTimeout(onClose, 180)
  }

  function submit() {
    if (!canCreate || closing) return
    const input = { name: name.trim(), role: role.trim(), mascot: look }
    setClosing(true)
    closeTimer.current = window.setTimeout(() => onCreate(input), 180)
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
            {uiText("Create new agent")}
          </h2>
          <button
            type="button"
            className="head-circle"
            aria-label={uiText("Close")}
            onClick={requestClose}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="agent-create-body">
          <div className="agent-create-preview">
            <AgentPortrait look={look} size={132} followZone=".agent-create" label={uiText("New agent")} />
          </div>

          <div className="agent-create-name" onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit()
          }}>
            <input
              placeholder={uiText("Agent name")}
              aria-label={uiText("Agent name")}
              autoFocus
              value={name}
              onChange={event => setName(event.target.value)}
            />
            <input
              placeholder={uiText("Role (optional)")}
              aria-label={uiText("Agent role")}
              value={role}
              style={role.trim() ? agentRoleStyle(color) : undefined}
              onChange={event => setRole(event.target.value)}
            />
          </div>

          <div
            className="agent-create-shapes"
            role="group"
            aria-label={uiText("Silhouette")}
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

          <Accessories look={look} onChange={next => setAccessory(next.accessory)} />
          <AgentColorPicker color={color} onChange={setColor} />
        </div>

        <div className="agent-create-foot">
          <Button size="sm" variant="ghost" onClick={requestClose}>
            {uiText("Cancel")}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!canCreate}
            onClick={submit}
          >
            {uiText("Create")}
          </Button>
        </div>
      </div>
    </div>
  )
}
