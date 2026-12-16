import { uiText } from '../lib/language'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Check, ChevronDown, Loader2, Paperclip, Phone, Reply, Square, Workflow, X, Zap } from 'lucide-react'
import { sensitive } from '../lib/vault'
import { VaultOffer } from './settings/Vault'
import { AttachmentChips } from './FileAttachment'
import { ORCHESTRATOR_PROVIDER } from './data'
import type { ChatAttachment, ChatModel, MessageQuote, ModelGroup, ModelOption } from './data'
import { displayModelName } from '../lib/models'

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
  const currentGroup: ModelGroup = {
    provider: 'Current',
    providerId: '__current',
    models: [{
      id: model.id,
      label: model.label || displayModelName(model.id),
      note: '',
    }],
  }
  const normalModels = [
    currentGroup,
    ...groups.filter((group) => group.providerId !== ORCHESTRATOR_PROVIDER),
  ]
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

  function chooseOption(group: ModelGroup, option: ModelOption) {
    choose({
      id: option.id,
      label: option.label,
      provider: group.providerId === '__current' ? model.provider : group.providerId,
    })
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
        aria-label={`Choose model, ${model.label || displayModelName(model.id)}`}
        aria-expanded={view === 'models' && !disabled}
        title={normalModels.length ? `Model: ${model.label || displayModelName(model.id)}` : 'No model catalog from the gateway'}
        disabled={disabled || !normalModels.length}
        onClick={(event) => toggle('models', event.currentTarget)}
      >
        <span>{model.label || displayModelName(model.id)}</span>
        <ChevronDown
          size={14}
          strokeWidth={1.6}
          className={`chats-model-chevron${view === 'models' ? ' is-open' : ''}`}
        />
      </button>
      {showOrchestrator ? (
        <button
          type="button"
          className={`model-pill chats-orchestrator${orchestrating ? ' is-selected' : ''}`}
          aria-label={orchestrating ? uiText('Orchestrator active') : uiText('Orchestrator')}
          aria-expanded={orchestratorView && !disabled}
          title={uiText("Orchestrator")}
          disabled={disabled}
          onClick={(event) => toggle('orchestrator', event.currentTarget)}
        >
          <Workflow size={15} strokeWidth={1.6} />
          <span>{uiText("Orchestrator")}</span>
        </button>
      ) : null}
      {view && !disabled ? (
        <div
          className={`glass menu chats-model-menu${closing ? ' is-closing' : ''}`}
          role="group"
          aria-label={orchestratorView ? uiText('Orchestrator presets') : uiText('Models')}
        >
          {orchestratorView ? (
            <p className="chats-model-description">{uiText("Several models propose answers. A final model combines their findings.")}</p>
          ) : null}
          {catalog.length ? <input
            key={view}
            type="search"
            className="field field-sm"
            placeholder={orchestratorView ? uiText('Search presets') : uiText('Search models')}
            aria-label={orchestratorView ? uiText('Search presets') : uiText('Search models')}
            value={query}
            autoFocus
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              const first = filtered[0]
              if (first && event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                chooseOption(first, first.models[0])
              }
            }}
          /> : null}
          <div className="chats-model-options">
            {filtered.map((group) => (
              <div key={group.providerId ?? group.provider}>
                <div className="t-eyebrow model-group-label">{group.provider}</div>
                {group.models.map((option) => {
                  const selected = group.providerId === '__current'
                    || (model.id === option.id && (!model.provider || model.provider === group.providerId))
                  return (
                    <button
                      type="button"
                      key={option.id}
                      className={`model-item${selected ? ' is-active' : ''}`}
                      aria-pressed={selected}
                      onClick={() => chooseOption(group, option)}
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
                  : orchestratorView ? uiText('No matching presets.') : uiText('No matching models.')}
              </p>
            ) : null}
          </div>
          {orchestratorView && onRefresh ? (
            <button type="button" className="chats-refresh-models" disabled={refreshing} onClick={onRefresh}>
              {refreshing ? uiText('Refreshing…') : uiText('Refresh presets')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

interface ChatComposerProps {
  previous?: string
  value: string
  onChange: (value: string) => void
  attachments: File[]
  onFilesChange: (files: File[]) => void
  model: ChatModel
  modelGroups: ModelGroup[]
  showOrchestrator?: boolean
  showAttachments?: boolean
  showModel?: boolean
  changingModel: boolean
  refreshingModels: boolean
  blocked: boolean
  autoFocus: boolean
  pending: boolean
  stopping: boolean
  replyTo?: MessageQuote
  onCancelReply?: () => void
  onModelChange: (choice: ChatModel) => void
  onRefreshModels?: () => void
  onSend: (text: string) => void
  onStop?: () => void
  quick?: boolean
  onToggleQuick?: () => void
  chatMode?: 'text' | 'tools'
  onToggleMode?: () => void
  onSteer?: (text: string) => Promise<boolean>
  onStartCall?: () => void
  onOpenAttachment?: (item: ChatAttachment, items?: ChatAttachment[]) => void
}

export function ChatComposer({
  previous,
  value,
  onChange,
  attachments,
  onFilesChange,
  model,
  modelGroups,
  showOrchestrator = true,
  showAttachments = true,
  showModel = true,
  changingModel,
  refreshingModels,
  blocked,
  autoFocus,
  pending,
  stopping,
  replyTo,
  onCancelReply,
  onModelChange,
  onRefreshModels,
  onSend,
  onStop,
  chatMode,
  quick,
  onToggleQuick,
  onToggleMode,
  onSteer,
  onStartCall,
  onOpenAttachment,
}: ChatComposerProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const commandMode = previous !== undefined
  const [helpOpen, setHelpOpen] = useState(false)
  const canRecall = Boolean(previous) && !value

  function recall() {
    if (previous && canRecall) onChange(previous)
    inputRef.current?.focus()
  }

  function toggleHelp() {
    setHelpOpen(open => !open)
    inputRef.current?.focus()
  }
  const fileRef = useRef<HTMLInputElement>(null)
  const inputActivityTimer = useRef(0)
  const [inputActive, setInputActive] = useState(false)
  const [fileError, setFileError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [steering, setSteering] = useState(false)

  useLayoutEffect(() => {
    const textarea = inputRef.current
    if (!textarea) return
    textarea.style.removeProperty('height')
    if (value && textarea.scrollHeight > textarea.clientHeight) {
      textarea.style.height = `${Math.min(textarea.scrollHeight, 144)}px`
    }
  }, [value])

  useEffect(() => {
    if (replyTo) inputRef.current?.focus()
  }, [replyTo])

  useEffect(() => () => window.clearTimeout(inputActivityTimer.current), [])

  useEffect(() => {
    if (!pending && !onStop) setSteering(false)
  }, [pending])

  function stopInputActivity() {
    window.clearTimeout(inputActivityTimer.current)
    setInputActive(false)
  }

  function changeInput(next: string) {
    onChange(next)
    window.clearTimeout(inputActivityTimer.current)
    setInputActive(true)
    inputActivityTimer.current = window.setTimeout(() => setInputActive(false), 520)
  }

  function addFiles(files: FileList | File[]) {
    if (quick) {
      setFileError(uiText('Turn off Quick reply to attach files.'))
      return
    }
    if (chatMode === 'text') {
      setFileError('Use Tools in a new chat for attachments.')
      return
    }
    if (pending) {
      setFileError('Attachments can be sent after the current reply finishes.')
      return
    }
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

  const attachmentItems = useMemo(
    () =>
      attachments.map((file) => ({
        name: file.name,
        type: file.type,
        size: file.size,
        file,
      })),
    [attachments],
  )

  const canSend = !steering && !blocked && !pending && !changingModel
    && Boolean(value.trim() || attachments.length)
  const canSteer = pending && !blocked && !stopping && Boolean(onSteer) && !changingModel
    && !steering && Boolean(value.trim()) && attachments.length === 0

  const [offer, setOffer] = useState(false)
  async function send(confirmed = false) {
    if (!confirmed && sensitive(value)) {
      setOffer(true)
      return
    }
    if (pending) {
      if (!canSteer || !onSteer) return
      const text = value.trim()
      stopInputActivity()
      setFileError('')
      setSteering(true)
      try {
        const accepted = await onSteer(text)
        if (accepted && onStop && inputRef.current?.value.trim() === text) onChange('')
        if (!accepted) setFileError(uiText('The running turn is no longer active. Send the message again.'))
      } catch (error) {
        setFileError(
          error instanceof Error && error.message
            ? error.message
            : 'Could not send the follow-up to the running agent.',
        )
      } finally {
        setSteering(false)
        inputRef.current?.focus()
      }
      return
    }
    if (!canSend) return
    stopInputActivity()
    setFileError('')
    onSend(value.trim())
    inputRef.current?.focus()
  }

  return (
    <div
      className={`composer chats-composer${dragging ? ' is-dragging' : ''}${value ? ' is-writing' : ''}`}
      data-input-active={inputActive || undefined}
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
      {offer && <VaultOffer text={value} onCancel={() => setOffer(false)}
        onSend={() => { setOffer(false); void send(true) }}
        onSaved={() => { setOffer(false); onChange('') }} />}
      {replyTo ? (
        <div className="chats-reply-draft">
          <Reply size={14} strokeWidth={1.6} aria-hidden="true" />
          <span className="chats-reply-draft-text" title={replyTo.excerpt}>
            “{replyTo.excerpt}”
          </span>
          <button
            type="button"
            className="chats-reply-draft-close"
            aria-label={uiText("Cancel reply")}
            title={uiText("Cancel reply")}
            onClick={onCancelReply}
          >
            <X size={13} strokeWidth={1.7} />
          </button>
        </div>
      ) : null}
      {showAttachments ? (
        <AttachmentChips
          items={attachmentItems}
          onRemove={(index) => {
            onFilesChange(attachments.filter((_, position) => position !== index))
            setFileError('')
          }}
          onOpen={onOpenAttachment}
        />
      ) : null}
      {commandMode && helpOpen && (
        <div className="command-help" role="status">
          <div>{uiText("ENTER        Send message")}</div>
          <div>{uiText("SHIFT+ENTER  Insert line break")}</div>
          <div>{uiText("F3           Recall last request into an empty prompt")}</div>
          <div>{uiText("F1           Toggle this help")}</div>
        </div>
      )}
      {commandMode && <span className="command-prompt" aria-hidden="true">{'C:\\Hermes>'}</span>}
      <textarea
        ref={inputRef}
        className="composer-input"
        rows={1}
        value={value}
        autoFocus={autoFocus}
        aria-label={uiText("Message")}
        placeholder={commandMode ? '_' : replyTo ? uiText('Reply…') : pending ? onStop ? uiText('Send a new message to interrupt…') : uiText('Message the agent mid-task…') : uiText('Ask anything…')}
        onChange={(event) => changeInput(event.target.value)}
        onBlur={stopInputActivity}
        onKeyDown={(event) => {
          if (commandMode && !event.nativeEvent.isComposing && !event.ctrlKey && !event.altKey && !event.shiftKey &&
              (event.key === 'F1' || event.key === 'F3')) {
            event.preventDefault()
            if (!event.repeat) {
              if (event.key === 'F1') toggleHelp()
              else recall()
            }
            return
          }
          if (event.key === 'Escape' && pending && onStop && !stopping && !event.nativeEvent.isComposing) {
            event.preventDefault()
            onStop()
            return
          }
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            void send()
          }
        }}
      />
      {fileError ? <p className="chats-composer-error" role="alert">{fileError}</p> : null}
      <div className="composer-bar">
        <input ref={fileRef} type="file" multiple hidden onChange={(event) => {
          if (event.currentTarget.files) addFiles(event.currentTarget.files)
          event.currentTarget.value = ''
        }} />
        {onToggleQuick && (
          <button type="button" className="windows-chat-mode win-quick-btn"
            aria-pressed={quick} disabled={attachments.length > 0 || steering || stopping}
            onClick={() => { setFileError(''); onToggleQuick() }}
            title={uiText('Text only. No tools. Quick replies stay on this PC.')}>
            <Zap size={14} fill={quick ? 'currentColor' : 'none'} />{uiText('Quick reply')}
          </button>
        )}
        {chatMode && (
          <button type="button" className="windows-chat-mode"
            disabled={!onToggleMode || pending || attachments.length > 0}
            onClick={onToggleMode}
            title={chatMode === 'text'
              ? 'Text only · history on this PC. Switch to Tools for files, agents and model selection.'
              : 'Tools · server history, files and model selection.'}
          >
            {uiText(chatMode === 'text' ? 'Chat · This PC' : 'Tools')}
          </button>
        )}
        {showAttachments && !quick && chatMode !== 'text' ? (
          <button
            type="button"
            className="chats-compose-icon"
            aria-label={uiText("Attach files")}
            title={pending ? uiText('Attachments can be sent after the current reply finishes') : uiText('Attach files')}
            disabled={pending}
            onClick={() => fileRef.current?.click()}
          >
            <Paperclip size={17} strokeWidth={1.6} />
          </button>
        ) : null}
        {showModel && chatMode !== 'text' ? (
          <ModelPicker
            model={model}
            groups={modelGroups}
            disabled={changingModel || pending}
            refreshing={refreshingModels}
            showOrchestrator={showOrchestrator}
            onChange={onModelChange}
            onRefresh={onRefreshModels}
          />
        ) : null}
        <span className="chats-composer-spacer" />
        {commandMode && (
          <>
            <button type="button" className="command-key" aria-expanded={helpOpen} onClick={toggleHelp}>
              F1<span> {uiText("Help")}</span>
            </button>
            <button type="button" className="command-key" title={uiText("Recall last request")} disabled={!canRecall} onClick={recall}>
              F3<span> {uiText("Recall")}</span>
            </button>
          </>
        )}
        <button
          type="button"
          className="chats-compose-icon chats-phone-btn"
          aria-label="Start voice call"
          title="Start voice call"
          disabled={!onStartCall || Boolean(quick)}
          onClick={onStartCall}
        >
          <Phone size={17} strokeWidth={1.7} />
        </button>
        {pending && onStop && (
          <button type="button" className="send-btn windows-stop" disabled={stopping}
            aria-label={uiText('Stop response')} title={uiText('Stop response (Esc)')} onClick={onStop}>
            {stopping ? <Loader2 className="spin" size={16} /> : <Square size={13} fill="currentColor" />}
          </button>
        )}
        <button
          type="button"
          className="send-btn"
          aria-label={uiText(pending && onStop ? 'Interrupt and send' : pending ? 'Send follow-up to running agent' : 'Send message')}
          title={uiText(pending && onStop ? 'Interrupt and send' : pending ? 'Send to the running agent without stopping it' : 'Send message')}
          disabled={pending ? !canSteer : !canSend}
          onClick={() => void send()}
        >
          {steering ? (
            <Loader2 size={16} strokeWidth={1.8} className="spin" aria-hidden="true" />
          ) : (
            <ArrowUp size={18} strokeWidth={1.9} />
          )}
        </button>
      </div>
    </div>
  )
}
