import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getUiScale } from '../lib/useAppearance'
import type {
  CSSProperties,
  ChangeEvent,
  MouseEvent as ReactMouseEvent,
} from 'react'
import {
  LibraryBig,
  Pencil,
  Search,
  Settings2,
  X,
} from 'lucide-react'
import { Mascot } from '../mascot/Mascot'
import { SHAPE_LABELS } from '../mascot/mascot-catalog'
import { AGENT_STATUS, isWorking } from './agentStatus'
import type { AgentStatus } from './agentStatus'
import type { Agent } from './data'
import { AgentAvatar, AgentStatusOrb } from './AgentAvatar'
import { AutoSizeInput } from './AutoSizeInput'
import {
  AGENT_COLORS,
  AGENT_SHAPES,
  agentColorLabel,
  defaultMascot,
  randomMascot,
} from './agentLook'

interface AgentInspectorProps {
  agent: Agent
  status: AgentStatus
  onUpdate: (id: string, patch: Partial<Agent>) => void
  onClose: () => void
  onOpenSettings: () => void
  closing?: boolean
}

interface EditorAnchor {
  left: number
  top: number
  width: number
}

const EDITOR_WIDTH = 360
const EDITOR_ESTIMATED_HEIGHT = 430

export function AgentInspector({
  agent,
  status,
  onUpdate,
  onClose,
  onOpenSettings,
  closing = false,
}: AgentInspectorProps) {
  const [tab, setTab] = useState<'activity' | 'library'>('activity')
  const [editor, setEditor] = useState<EditorAnchor | null>(null)
  const [libraryQuery, setLibraryQuery] = useState('')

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

    function onMove() {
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
        window.innerHeight / scale - EDITOR_ESTIMATED_HEIGHT - 12,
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
        <div className="agent-panel-head">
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

        <div className="agent-panel-scroll">
          <div className="agent-panel-hero">
            <div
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
                  status="idle"
                  size={104}
                  animated={false}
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
                <div className="agent-panel-section">
                  <InlineField
                    label="Description"
                    value={agent.tagline}
                    placeholder="Add a description"
                    onSave={(tagline) => update({ tagline })}
                  />
                </div>

                <div className="agent-panel-section">
                  <div className="t-eyebrow agent-panel-overline">Status</div>
                  <div className="agent-status-card">
                    <AgentStatusOrb agent={agent} status={status} size={26} paused />
                    <span className="agent-status-copy">
                      <span
                        className={`agent-status-title${isWorking(status) ? ' is-live' : ''}`}
                        key={status}
                      >
                        {AGENT_STATUS[status].label}
                      </span>
                      <span className="agent-status-sub" key={`${status}-sub`}>
                        {isWorking(status)
                          ? 'Working on a task'
                          : agent.hidden
                            ? 'Hidden from the sidebar'
                            : 'Ready for a message'}
                      </span>
                    </span>
                  </div>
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
                <div className="agent-library-empty">
                  <LibraryBig size={22} strokeWidth={1.4} />
                  <div className="agent-library-title">
                    {libraryQuery.trim() ? 'Nothing found' : 'No library items yet'}
                  </div>
                  <p>
                    Files and notes shared with {agent.name} will appear here.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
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
                <Mascot look={{ ...agent.mascot, shape }} size={52} />
              </button>
            )
          })}
        </div>

        <div className="avatar-colors" role="group" aria-label="Color">
          {AGENT_COLORS.map((color) => {
            const selected = !agent.avatar && agent.mascot.color === color
            return (
              <button
                key={color}
                type="button"
                className={`avatar-color${selected ? ' is-selected' : ''}`}
                style={{ background: color }}
                aria-label={`Color ${agentColorLabel(color)}`}
                aria-pressed={selected}
                onClick={() =>
                  onUpdate({
                    avatar: undefined,
                    mascot: { ...agent.mascot, color },
                  })
                }
              />
            )
          })}
        </div>
      </div>
    </div>
  )
}
