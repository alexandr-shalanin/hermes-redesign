import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, Check, ChevronDown, FileText, Mic, Paperclip, Square, Workflow, X } from 'lucide-react'
import { useChatDictation } from './useChatDictation'
import { ORCHESTRATOR_PROVIDER } from './data'
import type { ChatModel, ModelGroup } from './data'

const FILE_LIMIT = 10
const FILE_LIMIT_BYTES = 10 * 1024 * 1024

interface ModelPickerProps {
  model: ChatModel
  groups: ModelGroup[]
  disabled: boolean
  refreshing: boolean
  showOrchestrator: boolean
  onChange: (choice: ChatModel) => void
  onRefresh?: () => void
}

function ModelPicker({ model, groups, disabled, refreshing, showOrchestrator, onChange, onRefresh }: ModelPickerProps) {
  const [view, setView] = useState<'models' | 'orchestrator' | null>(null)
  const [closing, setClosing] = useState(false)
  const [query, setQuery] = useState('')
  const closeTimer = useRef(0)
  const menuRef = useRef<HTMLDivElement>(null)
  const lastTrigger = useRef<HTMLButtonElement>(null)
  const orchestrating = model.provider === ORCHESTRATOR_PROVIDER
  const orchestratorView = view === 'orchestrator'
  const normalModels = groups.filter((group) => group.providerId !== ORCHESTRATOR_PROVIDER)
  const presets = groups.filter((group) => group.providerId === ORCHESTRATOR_PROVIDER)
  const catalog = orchestratorView ? presets : normalModels
  const search = query.trim().toLocaleLowerCase()
  const filtered = catalog.map((group) => ({
    ...group,
    models: group.models.filter((option) =>
      `${group.provider} ${option.label} ${option.id}`.toLocaleLowerCase().includes(search),
    ),
  })).filter((group) => group.models.length)

  useEffect(() => {
    if (!view) return
    function dismiss(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) closeView()
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [view])

  useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current)
    },
    [],
  )

  function closeView() {
    if (!view) return
    setClosing(true)
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => {
      setView(null)
      setClosing(false)
      closeTimer.current = 0
    }, 140)
  }

  function choose(choice: ChatModel) {
    closeView()
    lastTrigger.current?.focus()
    onChange(choice)
  }

  function toggle(next: 'models' | 'orchestrator', trigger: HTMLButtonElement) {
    lastTrigger.current = trigger
    setQuery('')
    if (view === next) closeView()
    else {
      setClosing(false)
      setView(next)
    }
  }

  return (
    <div
      className="model-wrap chats-model-wrap"
      ref={menuRef}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && view) {
          event.preventDefault()
          closeView()
          lastTrigger.current?.focus()
        }
      }}
    >
      <button
        type="button"
        className="model-pill chats-model-pill"
        aria-label={`Choose model, ${model.label || model.id}`}
        aria-expanded={view === 'models' && !disabled}
        title={normalModels.length ? `Model: ${model.label || model.id}` : 'No model catalog from the gateway'}
        disabled={disabled || !normalModels.length}
        onClick={(event) => toggle('models', event.currentTarget)}
      >
        <span>{model.label || model.id}</span>
        <ChevronDown size={14} strokeWidth={1.6} />
      </button>
      {showOrchestrator ? (
        <button
          type="button"
          className={`model-pill chats-orchestrator${orchestrating ? ' is-selected' : ''}`}
          aria-label={orchestrating ? 'Orchestrator active' : 'Orchestrator'}
          aria-expanded={orchestratorView && !disabled}
          title="Orchestrator"
          disabled={disabled}
          onClick={(event) => toggle('orchestrator', event.currentTarget)}
        >
          <Workflow size={15} strokeWidth={1.6} />
          <span>Orchestrator</span>
        </button>
      ) : null}
      {view && !disabled ? (
        <div
          className={`glass menu chats-model-menu${closing ? ' is-closing' : ''}`}
          role="group"
          aria-label={orchestratorView ? 'Orchestrator presets' : 'Models'}
        >
          {orchestratorView ? (
            <p className="chats-model-description">Several models propose answers. A final model combines their findings.</p>
          ) : null}
          {catalog.length ? <input
            key={view}
            type="search"
            className="field field-sm"
            placeholder={orchestratorView ? 'Search presets' : 'Search models'}
            aria-label={orchestratorView ? 'Search presets' : 'Search models'}
            value={query}
            autoFocus
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              const first = filtered[0]
              if (first && event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                const { id, label } = first.models[0]
                choose({ id, label, provider: first.providerId })
              }
            }}
          /> : null}
          <div className="chats-model-options">
            {filtered.map((group) => (
              <div key={group.providerId ?? group.provider}>
                <div className="t-eyebrow model-group-label">{group.provider}</div>
                {group.models.map((option) => {
                  const selected = model.id === option.id && (!model.provider || model.provider === group.providerId)
                  return (
                    <button
                      type="button"
                      key={option.id}
                      className={`model-item${selected ? ' is-active' : ''}`}
                      aria-pressed={selected}
                      onClick={() => choose({ id: option.id, label: option.label, provider: group.providerId })}
                    >
                      <span className="model-item-main">
                        <span className="model-item-name" title={option.label}>{option.label}</span>
                        {option.note ? <span className="model-item-note">{option.note}</span> : null}
                      </span>
                      {selected ? <Check size={15} strokeWidth={1.6} /> : null}
                    </button>
                  )
                })}
              </div>
            ))}
            {!filtered.length ? (
              <p className="chats-model-empty">
                {!catalog.length
                  ? 'Configure a Mixture of Agents preset on your gateway to use this mode.'
                  : orchestratorView ? 'No matching presets.' : 'No matching models.'}
              </p>
            ) : null}
          </div>
          {orchestratorView && onRefresh ? (
            <button type="button" className="chats-refresh-models" disabled={refreshing} onClick={onRefresh}>
              {refreshing ? 'Refreshing…' : 'Refresh presets'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

interface ChatComposerProps {
  value: string
  onChange: (value: string) => void
  attachments: File[]
  onFilesChange: (files: File[]) => void
  onDictation: (text: string) => void
  transcribe?: (recording: Blob, signal: AbortSignal) => Promise<string>
  model: ChatModel
  modelGroups: ModelGroup[]
  showOrchestrator?: boolean
  showAttachments?: boolean
  changingModel: boolean
  refreshingModels: boolean
  blocked: boolean
  autoFocus: boolean
  pending: boolean
  stopping: boolean
  onModelChange: (choice: ChatModel) => void
  onRefreshModels?: () => void
  onSend: (text: string) => void
  onStop: () => void
}

export function ChatComposer({
  value,
  onChange,
  attachments,
  onFilesChange,
  onDictation,
  transcribe,
  model,
  modelGroups,
  showOrchestrator = true,
  showAttachments = true,
  changingModel,
  refreshingModels,
  blocked,
  autoFocus,
  pending,
  stopping,
  onModelChange,
  onRefreshModels,
  onSend,
  onStop,
}: ChatComposerProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [fileError, setFileError] = useState('')
  const [dragging, setDragging] = useState(false)
  const voice = useChatDictation(transcribe, (text) => {
    onDictation(text)
    inputRef.current?.focus()
  })

  useLayoutEffect(() => {
    const textarea = inputRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 144)}px`
  }, [value])

  function addFiles(files: FileList | File[]) {
    let error = ''
    const next = [...attachments]
    for (const file of Array.from(files)) {
      if (next.some((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) continue
      if (!file.size || file.size > FILE_LIMIT_BYTES) {
        error = `${file.name} must be between 1 byte and 10 MB.`
        continue
      }
      if (next.length >= FILE_LIMIT) {
        error = 'You can attach up to 10 files per message.'
        break
      }
      next.push(file)
    }
    onFilesChange(next)
    setFileError(error)
    inputRef.current?.focus()
  }

  const canSend = !blocked && !pending && !changingModel && voice.state === 'idle'
    && Boolean(value.trim() || attachments.length)
  const voiceLabel = voice.state === 'listening' ? 'Finish dictation' : 'Dictate message'

  function send() {
    if (!canSend) return
    setFileError('')
    onSend(value.trim())
    inputRef.current?.focus()
  }

  return (
    <div
      className={`composer chats-composer${dragging ? ' is-dragging' : ''}`}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
          setDragging(true)
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(event) => {
        setDragging(false)
        if (event.dataTransfer.files.length) {
          event.preventDefault()
          addFiles(event.dataTransfer.files)
        }
      }}
      onPaste={(event) => {
        if (event.clipboardData.files.length) {
          event.preventDefault()
          addFiles(event.clipboardData.files)
        }
      }}
    >
      {showAttachments && attachments.length ? (
        <ul className="chats-attachments" aria-label="Attachments">
          {attachments.map((file, index) => (
            <li className="chats-attachment" key={`${file.name}:${file.size}:${file.lastModified}`}>
              <FileText size={15} strokeWidth={1.5} />
              <span title={file.name}>{file.name}</span>
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                onClick={() => {
                  onFilesChange(attachments.filter((_, position) => position !== index))
                  setFileError('')
                }}
              >
                <X size={14} strokeWidth={1.6} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <textarea
        ref={inputRef}
        className="composer-input"
        rows={1}
        value={value}
        autoFocus={autoFocus}
        aria-label="Message"
        placeholder="Ask anything…"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            send()
          }
        }}
      />
      {fileError || voice.error ? <p className="chats-composer-error" role="alert">{fileError || voice.error}</p> : null}
      <div className="composer-bar">
        <input ref={fileRef} type="file" multiple hidden onChange={(event) => {
          if (event.currentTarget.files) addFiles(event.currentTarget.files)
          event.currentTarget.value = ''
        }} />
        {showAttachments ? (
          <button type="button" className="chats-compose-icon" aria-label="Attach files" title="Attach files" onClick={() => fileRef.current?.click()}>
            <Paperclip size={17} strokeWidth={1.6} />
          </button>
        ) : null}
        <ModelPicker
          model={model}
          groups={modelGroups}
          disabled={changingModel || pending}
          refreshing={refreshingModels}
          showOrchestrator={showOrchestrator}
          onChange={onModelChange}
          onRefresh={onRefreshModels}
        />
        <span className="chats-composer-spacer" />
        {voice.state !== 'idle' ? (
          <span className="chats-voice-state" role="status">
            {voice.state === 'listening' ? 'Listening…' : voice.state === 'starting' ? 'Opening mic…' : 'Transcribing…'}
          </span>
        ) : null}
        <button
          type="button"
          className="chats-compose-icon"
          aria-pressed={voice.state === 'listening'}
          aria-label={voiceLabel}
          title={voiceLabel}
          disabled={voice.state === 'starting' || voice.state === 'transcribing'}
          onClick={() => void voice.toggle()}
        >
          <Mic size={17} strokeWidth={1.6} />
        </button>
        {pending ? (
          <button type="button" className="send-btn" aria-label="Stop response" title="Stop response" disabled={stopping} onClick={onStop}>
            <Square size={13} strokeWidth={1.7} fill="currentColor" />
          </button>
        ) : (
          <button type="button" className="send-btn" aria-label="Send message" title="Send message" disabled={!canSend} onClick={send}>
            <ArrowUp size={18} strokeWidth={1.9} />
          </button>
        )}
      </div>
    </div>
  )
}
