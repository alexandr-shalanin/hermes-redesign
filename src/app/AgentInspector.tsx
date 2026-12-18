import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getUiScale } from '../lib/useAppearance'
import type {
  CSSProperties,
  ChangeEvent,
  MouseEvent as ReactMouseEvent,
} from 'react'
import {
  LibraryBig,
  MessageSquareText,
  ChevronLeft,
  Pencil,
  Search,
  Settings2,
  X,
} from 'lucide-react'
import { AgentPortrait } from './AgentPortrait'
import { AgentColorPicker } from './AgentColorPicker'
import { SHAPE_LABELS } from '../mascot/mascot-catalog'
import type { Agent, ChatAttachment, ChatMessage } from './data'
import type { AgentActivity } from './agentStatus'
import { AttachmentChips, AttachmentPreview } from './FileAttachment'
import { ModelMark } from './ModelMark'
import { displayModelName } from '../lib/models'
import { formatSessionTime } from '../lib/hermes'
import { AgentAvatar } from './AgentAvatar'
import { AutoSizeInput } from './AutoSizeInput'
import { Segmented } from '../ui/Segmented'
import { AGENT_WORK_MODES, AGENT_MODE_DESCRIPTIONS } from '../lib/agentMode'
import type { AgentWorkMode } from '../lib/agentMode'
import {
  AGENT_SHAPES,
  agentRoleStyle,
  defaultMascot,
  randomMascot,
} from './agentLook'

interface AgentInspectorProps {
  agent: Agent
  messages: ChatMessage[]
  activity?: AgentActivity
  preview: ChatAttachment | null
  onClosePreview: () => void
  onOpenAttachment: (item: ChatAttachment) => void
  onUpdate: (id: string, patch: Partial<Agent>) => void
  onClose: () => void
  onOpenSettings: () => void
  onWorkModeChange: (id: string, mode: AgentWorkMode) => Promise<void>
  closing?: boolean
}

interface EditorAnchor {
  left: number
  top: number
  width: number
}

const EDITOR_WIDTH = 360
const EDITOR_ESTIMATED_HEIGHT = 450
const COMPACT_EDITOR_HEIGHT = 420

export function AgentInspector({
  agent,
  messages,
  activity,
  preview,
  onClosePreview,
  onOpenAttachment,
  onUpdate,
  onClose,
  onOpenSettings,
  onWorkModeChange,
  closing = false,
}: AgentInspectorProps) {
  const [tab, setTab] = useState<'activity' | 'library'>('activity')
  const [editor, setEditor] = useState<EditorAnchor | null>(null)
  const [libraryQuery, setLibraryQuery] = useState('')
  const [changingMode, setChangingMode] = useState(false)
  const [modeError, setModeError] = useState('')
  const requests = useMemo(() =>
    messages.filter((message) => message.role === 'user' && !message.call).slice(-3).reverse(),
  [messages])
  const files = useMemo(() => {
    if (tab !== 'library') return []
    const query = libraryQuery.trim().toLowerCase()
    return messages.flatMap((message) => message.attachments ?? [])
      .filter((file) => file.name.toLowerCase().includes(query)).reverse()
  }, [messages, libraryQuery, tab])

  function showRequest(id: string) {
    const target = document.getElementById(`chat-prompt-${id}`)
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target?.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'instant' : 'smooth' })
    target?.animate([{ outline: '2px solid var(--text-3)' }, { outline: '2px solid transparent' }], 1200)
  }

  async function changeMode(mode: AgentWorkMode) {
    if (changingMode || mode === (agent.workMode ?? 'auto')) return
    setChangingMode(true)
    setModeError('')
    try {
      await onWorkModeChange(agent.id, mode)
    } catch (reason) {
      setModeError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setChangingMode(false)
    }
  }

  useEffect(() => {
    if (!editor) return

    function onPointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement
      if (
        !target.closest('.avatar-editor') &&
        !target.closest('.agent-avatar-button')
      ) {
        setEditor(null)
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setEditor(null)
    }

    function onMove(event: Event) {
      if (event.target instanceof Element && event.target.closest('.avatar-editor')) return
      setEditor(null)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
    }
  }, [editor])

  function toggleAvatarEditor(event: ReactMouseEvent<HTMLButtonElement>) {
    if (editor) {
      setEditor(null)
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const scale = getUiScale()
    const viewportWidth = window.innerWidth / scale
    const viewportHeight = window.innerHeight / scale
    const width = Math.min(EDITOR_WIDTH, viewportWidth - 24)
    const left = Math.max(
      12,
      Math.min(
        (rect.left + rect.width / 2) / scale - width / 2,
        viewportWidth - width - 12,
      ),
    )
    const top = Math.max(
      12,
      Math.min(
        rect.bottom / scale + 10,
        viewportHeight - (viewportHeight <= 660 ? COMPACT_EDITOR_HEIGHT : EDITOR_ESTIMATED_HEIGHT) - 12,
      ),
    )
    setEditor({ left, top, width })
  }

  function update(patch: Partial<Agent>) {
    onUpdate(agent.id, patch)
  }

  return (
    <aside
      className={`agent-panel${closing ? ' is-closing' : ''}`}
      aria-label={`${agent.name} details`}
      data-agent={agent.id}
    >
      <div className="agent-panel-inner">
        <div className="agent-panel-head" data-tauri-drag-region>
          {preview ? (
            <button type="button" className="head-circle" aria-label="Back to agent" onClick={onClosePreview}>
              <ChevronLeft size={17} />
            </button>
          ) : null}
          <span className="panel-title">{preview ? 'File preview' : 'Agent details'}</span>
          <button
            type="button"
            className="head-circle"
            aria-label="Open settings"
            onClick={onOpenSettings}
          >
            <Settings2 size={16} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            className="head-circle"
            aria-label="Close agent details"
            onClick={onClose}
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        {preview ? (
          <div className="agent-file-view">
            <AttachmentPreview items={[preview]} index={0} />
          </div>
        ) : (
          <div className="agent-panel-scroll">
            <div className="agent-panel-hero">
              <div
                style={{ '--portrait-color': agent.mascot.color } as CSSProperties}
                className={`agent-avatar-stage${editor ? ' is-editing' : ''}`}
              >
                <button
                  type="button"
                  className="agent-avatar-button"
                  aria-label={`Edit avatar for ${agent.name}`}
                  aria-haspopup="dialog"
                  aria-expanded={Boolean(editor)}
                  onClick={toggleAvatarEditor}
                >
                  <AgentAvatar
                    agent={agent}
                    size={96}
                    activity={activity}
                    followCursor="panel"
                  />
                  <span className="agent-avatar-veil" aria-hidden="true">
                    <Pencil size={26} strokeWidth={2} />
                  </span>
                </button>
              </div>

              <InlineName
                name={agent.name}
                onSave={(name) => update({ name })}
              />
              <RoleEditor key={agent.id} agent={agent} onSave={role => update({ role })} />

              {agent.currentModel && (
                <div className="agent-model-caption" title={agent.currentModel.id}>
                  <ModelMark model={agent.currentModel} />
                  <span>{displayModelName(agent.currentModel.id)}</span>
                </div>
              )}

              <div className="agent-tabs" role="tablist" aria-label="Agent details">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'activity'}
                  className={`agent-tab${tab === 'activity' ? ' is-active' : ''}`}
                  onClick={() => setTab('activity')}
                >
                  Activity
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'library'}
                  className={`agent-tab${tab === 'library' ? ' is-active' : ''}`}
                  onClick={() => setTab('library')}
                >
                  Library
                </button>
              </div>
            </div>

            <div className="agent-panel-body" key={tab}>
              {tab === 'activity' ? (
                <>
                  {requests.length > 0 && (
                    <section className="agent-panel-section recent-requests">
                      <h3 className="settings-label">Recent requests</h3>
                      {requests.map((message) => {
                        const text = message.blocks.find((block) => block.kind === 'text')?.text
                        const label = text || message.attachments?.[0]?.name || 'Attachment'
                        return (
                          <button key={message.id} type="button" title={label} onClick={() => showRequest(message.id)}>
                            <MessageSquareText size={15} strokeWidth={1.6} />
                            <span>{label}</span>
                            <time>{formatSessionTime(message.timestamp)}</time>
                          </button>
                        )
                      })}
                    </section>
                  )}
                  <div className="agent-panel-section">
                    <InlineField
                      label="Description"
                      value={agent.tagline}
                      placeholder="Add a description"
                      onSave={(tagline) => update({ tagline })}
                    />
                  </div>
                  <div className="agent-panel-section agent-create-config-field">
                    <span className="settings-label">Work mode</span>
                    <Segmented label="Agent work mode" full options={AGENT_WORK_MODES}
                      value={agent.workMode ?? 'auto'} onChange={(workMode) => void changeMode(workMode)} />
                    <p className="field-hint">{AGENT_MODE_DESCRIPTIONS[agent.workMode ?? 'auto']}</p>
                    {changingMode ? <p className="field-hint" role="status">Saving…</p> : null}
                    {modeError ? <p className="settings-row-danger" role="alert">{modeError}</p> : null}
                  </div>
                </>
              ) : (
                <>
                  <label className="field-wrap agent-library-search">
                    <Search size={15} strokeWidth={1.5} />
                    <input
                      className="field field-sm"
                      placeholder="Search library"
                      aria-label="Search agent library"
                      value={libraryQuery}
                      onChange={(event) => setLibraryQuery(event.target.value)}
                    />
                  </label>
                  {files.length ? (
                    <AttachmentChips items={files} onOpen={onOpenAttachment} />
                  ) : (
                    <div className="agent-library-empty">
                      <LibraryBig size={22} strokeWidth={1.4} />
                      <div className="agent-library-title">
                        {libraryQuery.trim() ? 'Nothing found' : 'No library items yet'}
                      </div>
                      <p>
                        Files shared with {agent.name} in this session appear here.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {editor
        ? createPortal(
            <AvatarEditor
              agent={agent}
              anchor={editor}
              onUpdate={update}
              onClose={() => setEditor(null)}
            />,
            document.body,
          )
        : null}
    </aside>
  )
}

function RoleEditor({ agent, onSave }: { agent: Agent; onSave: (role: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const style = agentRoleStyle(agent.mascot.color)
  if (draft === null) {
    return (
      <button
        type="button"
        className="agent-edit-role"
        aria-label="Edit agent role"
        title={agent.role || 'Add role'}
        style={agent.role ? style : undefined}
        onClick={() => setDraft(agent.role)}
      >
        <span>{agent.role || 'Add role'}</span>
        <Pencil size={12} />
      </button>
    )
  }
  return (
    <AutoSizeInput
      className="agent-role-input"
      aria-label="Agent role"
      placeholder="Agent role"
      autoFocus
      value={draft}
      inputStyle={draft.trim() ? style : undefined}
      onFocus={event => event.currentTarget.select()}
      onChange={event => setDraft(event.target.value)}
      onBlur={() => {
        if (draft.trim() !== agent.role) onSave(draft.trim())
        setDraft(null)
      }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') {
          event.stopPropagation()
          setDraft(null)
        }
      }}
    />
  )
}

function InlineName({
  name,
  onSave,
}: {
  name: string
  onSave: (name: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  const cancelled = useRef(false)

  useEffect(() => {
    if (!editing) setDraft(name)
  }, [name, editing])

  function commit() {
    const next = draft.trim()
    if (next && next !== name) onSave(next)
    setEditing(false)
  }

  if (editing) {
    return (
      <AutoSizeInput
        className="agent-name-input"
        aria-label="Agent name"
        autoFocus
        padding={28}
        value={draft}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (cancelled.current) {
            cancelled.current = false
            return
          }
          commit()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            cancelled.current = true
            setDraft(name)
            setEditing(false)
          }
        }}
      />
    )
  }

  return (
    <button
      type="button"
      className="agent-inline-name"
      title="Rename agent"
      onClick={() => {
        setDraft(name)
        cancelled.current = false
        setEditing(true)
      }}
    >
      <span>{name}</span>
    </button>
  )
}

/** Multi-line description box with room to write. */
function InlineField({
  label,
  value,
  placeholder,
  onSave,
}: {
  label: string
  value: string
  placeholder?: string
  onSave: (value: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const cancelled = useRef(false)
  const editorRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!editing) setDraft(value)
  }, [value, editing])

  useLayoutEffect(() => {
    if (!editing) return
    const editor = editorRef.current
    if (!editor) return
    editor.style.height = 'auto'
    editor.style.height = `${Math.min(Math.max(editor.scrollHeight, 104), 190)}px`
  }, [draft, editing])

  function commit() {
    const next = draft.trim()
    if (next && next !== value) onSave(next)
    setEditing(false)
  }

  function begin() {
    setDraft(value)
    cancelled.current = false
    setEditing(true)
  }

  return (
    <div className={`agent-field${editing ? ' is-editing' : ''}`}>
      <span className="agent-field-label">{label}</span>
      {editing ? (
        <textarea
          ref={editorRef}
          className="agent-description-editor"
          aria-label={label}
          autoFocus
          value={draft}
          placeholder={placeholder || `Add ${label.toLowerCase()}`}
          onFocus={(event) => {
            const end = event.currentTarget.value.length
            event.currentTarget.setSelectionRange(end, end)
          }}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            if (cancelled.current) {
              cancelled.current = false
              return
            }
            commit()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              cancelled.current = true
              setDraft(value)
              setEditing(false)
            } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              commit()
            }
          }}
        />
      ) : (
        <button
          type="button"
          className="agent-field-value is-multiline"
          title={`Edit ${label.toLowerCase()}`}
          onClick={begin}
        >
          <span>{value || placeholder || `Add ${label.toLowerCase()}`}</span>
          <Pencil size={13} strokeWidth={1.6} className="agent-field-pencil" />
        </button>
      )}
    </div>
  )
}

function AvatarEditor({
  agent,
  anchor,
  onUpdate,
  onClose,
}: {
  agent: Agent
  anchor: EditorAnchor
  onUpdate: (patch: Partial<Agent>) => void
  onClose: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const style: CSSProperties = {
    left: anchor.left,
    top: anchor.top,
    width: anchor.width,
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') return
      onUpdate({ avatar: reader.result })
      onClose()
    }
    reader.readAsDataURL(file)
  }

  return (
    <div
      className="avatar-editor"
      role="dialog"
      aria-label={`Avatar for ${agent.name}`}
      style={style}
    >
      <div className="avatar-editor-head">
        <span className="avatar-editor-tab">Bot</span>
        <button
          type="button"
          className="avatar-editor-action"
          onClick={() =>
            onUpdate({
              avatar: undefined,
              mascot: randomMascot(agent.mascot),
            })
          }
        >
          Generate
        </button>
        <button
          type="button"
          className="avatar-editor-action"
          onClick={() => fileRef.current?.click()}
        >
          Upload
        </button>
        <button
          type="button"
          className="avatar-editor-action is-reset"
          onClick={() =>
            onUpdate({ avatar: undefined, mascot: defaultMascot() })
          }
        >
          Reset
        </button>
        <input
          ref={fileRef}
          className="avatar-editor-file"
          type="file"
          accept="image/*"
          aria-hidden="true"
          tabIndex={-1}
          onChange={handleFile}
        />
      </div>

      <div className="avatar-editor-body">
        <div
          className="avatar-shapes"
          role="group"
          aria-label="Silhouette"
        >
          {AGENT_SHAPES.map((shape) => {
            const selected = !agent.avatar && agent.mascot.shape === shape
            return (
              <button
                key={shape}
                type="button"
                className={`avatar-shape${selected ? ' is-selected' : ''}`}
                aria-label={SHAPE_LABELS[shape]}
                title={SHAPE_LABELS[shape]}
                aria-pressed={selected}
                onClick={() =>
                  onUpdate({
                    avatar: undefined,
                    mascot: { ...agent.mascot, shape },
                  })
                }
              >
                <AgentPortrait look={{ ...agent.mascot, shape }} size={52} thumbnail />
              </button>
            )
          })}
        </div>

        <AgentColorPicker
          color={agent.mascot.color}
          onChange={color => onUpdate({ avatar: undefined, mascot: { ...agent.mascot, color } })}
        />
      </div>
    </div>
  )
}
