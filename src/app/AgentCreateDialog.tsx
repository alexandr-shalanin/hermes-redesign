import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '../ui/Button'
import { Mascot } from '../mascot/Mascot'
import { DEFAULT_EYE_GEOMETRY } from '../mascot/engine/eye-geometry'
import { SHAPE_LABELS } from '../mascot/mascot-catalog'
import type { ShapeId } from '../mascot/engine/bot-types'
import type { MascotLook } from '../mascot/mascot-types'
import {
  AGENT_COLORS,
  AGENT_SHAPES,
  agentColorLabel,
} from './agentLook'
import { AutoSizeInput } from './AutoSizeInput'

export interface CreateAgentInput {
  name: string
  mascot: MascotLook
}

interface AgentCreateDialogProps {
  onClose: () => void
  onCreate: (input: CreateAgentInput) => void
}

/** Compact version of the Maskot studio: name, silhouette, color. */
export function AgentCreateDialog({
  onClose,
  onCreate,
}: AgentCreateDialogProps) {
  const [name, setName] = useState('')
  const [shape, setShape] = useState<ShapeId>('cercle')
  const [color, setColor] = useState('#e152b0')
  const canCreate = name.trim().length > 0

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
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="modal-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="agent-create"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-agent-title"
      >
        <div className="agent-create-head">
          <h2 className="t-h3" id="create-agent-title">
            Create new agent
          </h2>
          <button
            type="button"
            className="head-circle"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="agent-create-body">
          <div className="agent-create-preview">
            <Mascot look={look} size={132} animated lively label="New agent" />
          </div>

          <AutoSizeInput
            className="agent-create-name"
            placeholder="Name your agent"
            aria-label="Agent name"
            autoFocus
            minWidth={96}
            maxWidth={300}
            padding={36}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && canCreate) {
                onCreate({ name: name.trim(), mascot: look })
              }
            }}
          />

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
                <Mascot
                  look={{ ...look, shape: option }}
                  size={52}
                />
              </button>
            ))}
          </div>

          <div
            className="agent-create-colors"
            role="group"
            aria-label="Color"
          >
            {AGENT_COLORS.map((option) => (
              <button
                key={option}
                type="button"
                className={`agent-color${color === option ? ' is-selected' : ''}`}
                style={{ background: option }}
                aria-label={`Color ${agentColorLabel(option)}`}
                aria-pressed={color === option}
                onClick={() => setColor(option)}
              />
            ))}
          </div>
        </div>

        <div className="agent-create-foot">
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!canCreate}
            onClick={() => onCreate({ name: name.trim(), mascot: look })}
          >
            Create
          </Button>
        </div>
      </div>
    </div>
  )
}
