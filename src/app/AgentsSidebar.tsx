import { useEffect, useState } from 'react'
import { getUiScale } from '../lib/useAppearance'
import type { MouseEvent as ReactMouseEvent } from 'react'
import {
  ChevronDown,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { AgentAvatar } from './AgentAvatar'
import { AGENT_STATUS, isWorking } from './agentStatus'
import type { AgentStatus } from './agentStatus'
import type { Agent } from './data'

interface AgentsSidebarProps {
  open: boolean
  agents: Agent[]
  statuses: Record<string, AgentStatus>
  previews: Record<string, string>
  selectedAgentId: string
  onSelectAgent: (id: string) => void
  onReorderAgent: (sourceId: string, targetId: string) => void
  onEditAgent: (id: string) => void
  onToggleHidden: (id: string) => void
  onRequestDeleteAgent: (agent: Agent) => void
  onCreateAgent: () => void
}

interface MenuState {
  agent: Agent
  top: number
  left: number
}

const MENU_WIDTH = 212

export function AgentsSidebar({
  open,
  agents,
  statuses,
  previews,
  selectedAgentId,
  onSelectAgent,
  onReorderAgent,
  onEditAgent,
  onToggleHidden,
  onRequestDeleteAgent,
  onCreateAgent,
}: AgentsSidebarProps) {
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [hiddenOpen, setHiddenOpen] = useState(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)

  useEffect(() => {
    if (!menu) return

    function onPointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement
      if (!target.closest('.agent-menu')) setMenu(null)
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenu(null)
    }

    function onMove() {
      setMenu(null)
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
  }, [menu])

  const q = query.trim().toLowerCase()
  const matches = (agent: Agent) =>
    !q ||
    agent.name.toLowerCase().includes(q) ||
    agent.role.toLowerCase().includes(q) ||
    (previews[agent.id] ?? '').toLowerCase().includes(q)

  const visible = agents.filter((agent) => !agent.hidden && matches(agent))
  const hidden = agents.filter((agent) => agent.hidden && matches(agent))
  const hiddenCount = agents.filter((agent) => agent.hidden).length
  const hiddenExpanded = hiddenOpen || Boolean(q)
  const lastAgent = agents.length <= 1
  const lastVisible =
    agents.filter((agent) => !agent.hidden).length <= 1

  function openMenu(
    event: ReactMouseEvent<HTMLButtonElement>,
    agent: Agent,
  ) {
    event.preventDefault()
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    const scale = getUiScale()
    const keyboard = event.clientX === 0 && event.clientY === 0
    const x = keyboard ? rect.left / scale + 36 : event.clientX / scale
    const y = keyboard ? rect.top / scale + 18 : event.clientY / scale
    const left = Math.max(
      8,
      Math.min(x, window.innerWidth / scale - MENU_WIDTH - 8),
    )
    const top = Math.max(8, Math.min(y, window.innerHeight / scale - 212))
    setMenu({ agent, top, left })
  }

  function renderAgent(agent: Agent) {
    const status = statuses[agent.id] ?? 'idle'
    const working = isWorking(status)
    const selected = selectedAgentId === agent.id
    const dragging = draggingId === agent.id
    const dropTarget = dropTargetId === agent.id && draggingId !== agent.id
    return (
      <li
        key={agent.id}
        className={[
          dragging ? 'is-dragging' : '',
          dropTarget ? 'is-drop-target' : '',
        ].filter(Boolean).join(' ') || undefined}
        draggable
        onDragStart={(event) => {
          setDraggingId(agent.id)
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', agent.id)
        }}
        onDragOver={(event) => {
          if (!draggingId || draggingId === agent.id) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
          setDropTargetId(agent.id)
        }}
        onDragLeave={() => {
          setDropTargetId((current) => (current === agent.id ? null : current))
        }}
        onDrop={(event) => {
          event.preventDefault()
          const source = draggingId || event.dataTransfer.getData('text/plain')
          if (source && source !== agent.id) onReorderAgent(source, agent.id)
          setDraggingId(null)
          setDropTargetId(null)
        }}
        onDragEnd={() => {
          setDraggingId(null)
          setDropTargetId(null)
        }}
      >
        <button
          type="button"
          className={`agent-item${selected ? ' is-selected' : ''}${agent.hidden ? ' is-hidden-agent' : ''}`}
          aria-current={selected ? 'page' : undefined}
          onClick={() => {
            setMenu(null)
            onSelectAgent(agent.id)
          }}
          onContextMenu={(event) => openMenu(event, agent)}
        >
          <AgentAvatar
            agent={agent}
            status={status}
            size={40}
            followCursor={working ? undefined : 'row'}
          />
          <span className="agent-item-main">
            <span className="agent-name">{agent.name}</span>
            <span className={`agent-line${working ? ' is-status is-live' : ''}`}>
              <span
                className="agent-line-text"
                key={working ? status : `${agent.id}:${previews[agent.id] ?? ''}`}
              >
                {working ? AGENT_STATUS[status].label : previews[agent.id]}
              </span>
            </span>
          </span>
        </button>
      </li>
    )
  }

  return (
    <aside
      id="agents-sidebar"
      className={`sidebar app-sidebar${open ? ' is-open' : ' is-collapsed'}`}
      aria-label="Agents"
      inert={!open}
    >
      <div className="sidebar-head" aria-hidden="true" />
      <div className="agents-head">
        <div className="field-wrap agent-search">
          <Search size={15} strokeWidth={1.5} />
          <input
            className="field field-sm"
            placeholder="Search agents"
            aria-label="Search agents"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <button
          type="button"
          className="head-plus"
          aria-label="New conversation"
          onClick={onCreateAgent}
        >
          <Plus size={18} strokeWidth={1.6} />
        </button>
      </div>

      <div className="sidebar-body">
        <ul className="agent-list">
          {visible.map((agent) => renderAgent(agent))}
        </ul>

        {hidden.length > 0 ? (
          <div className="side-section agent-hidden-section">
            <button
              type="button"
              className={`hidden-toggle${hiddenExpanded ? ' is-open' : ''}`}
              aria-expanded={hiddenExpanded}
              onClick={() => setHiddenOpen((current) => !current)}
            >
              <ChevronDown
                size={14}
                strokeWidth={1.75}
                className="tree-chevron hidden-chevron"
              />
              <span>Hidden agents</span>
              <span className="hidden-count tnum">
                {q ? hidden.length : hiddenCount}
              </span>
            </button>
            {hiddenExpanded ? (
              <ul className="agent-list agent-hidden-list">
                {hidden.map((agent) => renderAgent(agent))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {visible.length === 0 && hidden.length === 0 ? (
          <p className="t-caption side-empty">
            Nothing matches “{query.trim()}”.
          </p>
        ) : null}
      </div>


      {menu ? (
        <div
          className="glass menu chat-menu agent-menu"
          role="menu"
          aria-label={`Actions for ${menu.agent.name}`}
          style={{ left: menu.left, top: menu.top }}
        >
          <div className="t-eyebrow menu-label chat-menu-title">
            {menu.agent.name}
          </div>
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            onClick={() => {
              setMenu(null)
              onEditAgent(menu.agent.id)
            }}
          >
            <Pencil size={15} strokeWidth={1.5} />
            Edit agent
          </button>
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            disabled={!menu.agent.hidden && lastVisible}
            title={
              !menu.agent.hidden && lastVisible
                ? 'Keep at least one visible agent'
                : undefined
            }
            onClick={() => {
              setMenu(null)
              onToggleHidden(menu.agent.id)
            }}
          >
            {menu.agent.hidden ? (
              <Eye size={15} strokeWidth={1.5} />
            ) : (
              <EyeOff size={15} strokeWidth={1.5} />
            )}
            {menu.agent.hidden ? 'Show agent' : 'Hide agent'}
          </button>
          <div className="menu-sep" />
          <button
            type="button"
            className="menu-item is-danger"
            role="menuitem"
            disabled={lastAgent || menu.agent.server}
            title={
              menu.agent.server
                ? 'Delete server agents in Settings → Agents'
                : lastAgent
                  ? 'Keep at least one agent'
                  : undefined
            }
            onClick={() => {
              setMenu(null)
              onRequestDeleteAgent(menu.agent)
            }}
          >
            <Trash2 size={15} strokeWidth={1.5} />
            Delete agent
          </button>
        </div>
      ) : null}
    </aside>
  )
}
