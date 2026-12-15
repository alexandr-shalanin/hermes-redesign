import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getUiScale } from '../lib/useAppearance'
import type { MouseEvent as ReactMouseEvent } from 'react'
import {
  ChevronDown,
  Eye,
  EyeOff,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { AgentAvatar } from './AgentAvatar'
import { agentRoleStyle } from './agentLook'
import { AGENT_STATUS, isWorking } from './agentStatus'
import type { AgentActivity } from './agentStatus'
import type { Agent } from './data'

interface AgentsSidebarProps {
  open: boolean
  agents: Agent[]
  activity: Record<string, AgentActivity>
  previews: Record<string, string>
  selectedAgentId: string
  onSelectAgent: (id: string) => void
  onEditAgent: (id: string) => void
  onTogglePinned: (agent: Agent) => void
  onToggleHidden: (id: string) => void
  onRequestDeleteAgent: (agent: Agent) => void
  onCreateAgent: () => void
}

interface MenuState {
  agent: Agent
  top: number
  left: number
}

export function AgentsSidebar({
  open,
  agents,
  activity,
  previews,
  selectedAgentId,
  onSelectAgent,
  onEditAgent,
  onTogglePinned,
  onToggleHidden,
  onRequestDeleteAgent,
  onCreateAgent,
}: AgentsSidebarProps) {
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [hiddenOpen, setHiddenOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const node = menuRef.current
    if (!node || !menu) return
    const scale = getUiScale()
    node.style.left = `${Math.max(8, Math.min(menu.left, window.innerWidth / scale - node.offsetWidth - 8))}px`
    node.style.top = `${Math.max(8, Math.min(menu.top, window.innerHeight / scale - node.offsetHeight - 8))}px`
  }, [menu])

  useEffect(() => {
    if (!menu) return

    function onPointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement
      if (!target.closest('.agent-menu')) setMenu(null)
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMenu(null)
      }
    }

    function onMove(event: Event) {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return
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
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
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
    setMenu({ agent, top: y, left: x })
  }

  function renderAgent(agent: Agent) {
    const status = activity[agent.id]?.status ?? 'idle'
    const working = isWorking(status)
    const selected = selectedAgentId === agent.id
    return (
      <li key={agent.id}>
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
            activity={activity[agent.id]}
            size={40}
            followCursor={working ? undefined : 'row'}
          />
          <span className="agent-item-main">
            <span className="agent-heading">
              <span className="agent-name" title={agent.name}>{agent.name}</span>
              {agent.role && (
                <span className="agent-role" title={agent.role} style={agentRoleStyle(agent.mascot.color)}>
                  {agent.role}
                </span>
              )}
            </span>
            <span className={`agent-line${working ? ' is-status is-live' : ''}`}>
              <span
                className="agent-line-text"
                key={working ? status : `${agent.id}:${previews[agent.id] ?? ''}`}
              >
                {working ? AGENT_STATUS[status].label : previews[agent.id]}
              </span>
              {agent.pinned && <Pin className="agent-pin" size={12} aria-label="Pinned" />}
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


      {menu ? createPortal(
        <div
          ref={menuRef}
          className="glass menu chat-menu agent-menu"
          role="menu"
          aria-label={`Actions for ${menu.agent.name}`}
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
            onClick={() => {
              setMenu(null)
              onTogglePinned(menu.agent)
            }}
          >
            {menu.agent.pinned ? <PinOff size={15} /> : <Pin size={15} />}
            {menu.agent.pinned ? 'Unpin agent' : 'Pin agent'}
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
        </div>,
        document.body,
      ) : null}
    </aside>
  )
}
