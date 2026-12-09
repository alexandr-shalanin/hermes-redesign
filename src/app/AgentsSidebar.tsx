import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { AccountRow } from './AccountRow'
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
  onNewConversation: () => void
  onOpenSettings: () => void
}

export function AgentsSidebar({
  open,
  agents,
  statuses,
  previews,
  selectedAgentId,
  onSelectAgent,
  onNewConversation,
  onOpenSettings,
}: AgentsSidebarProps) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const visible = agents.filter(
    (agent) =>
      !q ||
      agent.name.toLowerCase().includes(q) ||
      agent.role.toLowerCase().includes(q) ||
      (previews[agent.id] ?? '').toLowerCase().includes(q),
  )

  return (
    <aside
      className={`sidebar app-sidebar${open ? ' is-open' : ' is-collapsed'}`}
      aria-label="Agents"
    >
      <div className="sidebar-head agents-head">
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
          onClick={onNewConversation}
        >
          <Plus size={18} strokeWidth={1.6} />
        </button>
      </div>

      <div className="sidebar-body">
        <ul className="agent-list">
          {visible.map((agent) => {
            const status = statuses[agent.id] ?? 'idle'
            const working = isWorking(status)
            const selected = selectedAgentId === agent.id
            return (
              <li key={agent.id}>
                <button
                  type="button"
                  className={`agent-item${selected ? ' is-selected' : ''}`}
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => onSelectAgent(agent.id)}
                >
                  <AgentAvatar agent={agent} status={status} size={36} />
                  <span className="agent-item-main">
                    <span className="agent-name">{agent.name}</span>
                    <span className={`agent-line${working ? ' is-status' : ''}`}>
                      {working ? AGENT_STATUS[status].label : previews[agent.id]}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>

        {visible.length === 0 ? (
          <p className="t-caption side-empty">
            Nothing matches “{query.trim()}”.
          </p>
        ) : null}
      </div>

      <AccountRow onOpenSettings={onOpenSettings} />
    </aside>
  )
}
