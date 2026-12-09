import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Bot, Check, ChevronDown, Plus } from 'lucide-react'
import type { ModelGroup } from '../app/data'

interface ComposerProps {
  placeholder?: string
  initialValue?: string
  model?: string
  modelGroups?: ModelGroup[]
  autoFocus?: boolean
  busy?: boolean
  onModelChange?: (model: string) => void
  onSend?: (value: string) => void
}

const MAX_HEIGHT = 132

export function Composer({
  placeholder = 'Message Hermes…',
  initialValue = '',
  model = 'hermes-agent',
  modelGroups,
  autoFocus,
  busy,
  onModelChange,
  onSend,
}: ComposerProps) {
  const [value, setValue] = useState(initialValue)
  const [pickerOpen, setPickerOpen] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const pickerRef = useRef<HTMLDivElement>(null)
  const canSend = value.trim().length > 0 && !busy
  const pickable = Boolean(modelGroups && onModelChange)

  const selectedModel = modelGroups
    ?.flatMap((group) => group.models)
    .find((option) => option.id === model)

  useEffect(() => {
    if (!pickerOpen) return

    function onPointerDown(event: MouseEvent) {
      if (!pickerRef.current?.contains(event.target as Node)) {
        setPickerOpen(false)
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setPickerOpen(false)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [pickerOpen])

  function resize() {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${Math.min(input.scrollHeight, MAX_HEIGHT)}px`
  }

  function send() {
    const text = value.trim()
    if (!text || busy) return
    onSend?.(text)
    setValue('')
    const input = inputRef.current
    if (input) {
      input.style.height = 'auto'
      input.focus()
    }
  }

  return (
    <div className="composer">
      <textarea
        ref={inputRef}
        className="composer-input"
        rows={1}
        value={value}
        autoFocus={autoFocus}
        onChange={(event) => {
          setValue(event.target.value)
          resize()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            send()
          }
        }}
        placeholder={placeholder}
        aria-label="Message"
      />
      <div className="composer-bar">
        <button type="button" className="plus-btn" aria-label="Attach file">
          <Plus size={18} strokeWidth={1.75} />
        </button>
        <div className="model-wrap" ref={pickerRef}>
          <button
            type="button"
            className={`model-pill${pickable ? '' : ' is-locked'}`}
            aria-haspopup={pickable ? 'listbox' : undefined}
            aria-expanded={pickable ? pickerOpen : undefined}
            title={pickable ? undefined : 'Model is set by the gateway'}
            onClick={() => {
              if (pickable) setPickerOpen((open) => !open)
            }}
          >
            <Bot size={14} strokeWidth={1.5} />
            <span>{selectedModel?.label ?? model}</span>
            {pickable ? (
              <ChevronDown size={14} strokeWidth={1.5} />
            ) : null}
          </button>

          {pickable && pickerOpen ? (
            <div
              className="glass menu model-menu"
              role="listbox"
              aria-label="Model"
            >
              {modelGroups?.map((group) => (
                <div key={group.provider}>
                  <div className="t-eyebrow model-group-label">
                    {group.provider}
                  </div>
                  {group.models.map((option) => {
                    const active = option.id === model
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={`model-item${active ? ' is-active' : ''}`}
                        onClick={() => {
                          onModelChange?.(option.id)
                          setPickerOpen(false)
                        }}
                      >
                        <span className="model-item-main">
                          <span className="model-item-name">{option.label}</span>
                          <span className="model-item-note">{option.note}</span>
                        </span>
                        {active ? (
                          <Check size={15} strokeWidth={1.5} />
                        ) : null}
                      </button>
                    )
                  })}
                </div>
              ))}
              <div className="menu-sep" />
              <p className="model-foot">
                Switching resets the prompt cache for this chat.
              </p>
            </div>
          ) : null}
        </div>
        <span className="flex-1" />
        <button
          type="button"
          className="send-btn"
          aria-label="Send message"
          disabled={!canSend}
          onClick={send}
        >
          <ArrowUp size={16} strokeWidth={2} />
        </button>
      </div>
    </div>
  )
}
