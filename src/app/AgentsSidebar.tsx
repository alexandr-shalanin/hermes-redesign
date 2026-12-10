import { AgentAvatar } from './AgentAvatar'
import { SidebarFooter } from './ChatsSidebar'
import { AGENT_STATUS } from './agentStatus'
import type { AgentStatus } from './agentStatus'
import type { Agent } from './data'

interface AgentsSidebarProps {
  open: boolean
  agents: Agent[]
  statuses: Record<string, AgentStatus>
  selectedAgentId: string
  onSelectAgent: (id: string) => void
}

export function AgentsSidebar({
  open,
  agents,
  statuses,
  selectedAgentId,
  onSelectAgent,
}: AgentsSidebarProps) {
  return (
    <aside
      id="agents-sidebar"
      className={`sidebar app-sidebar${open ? ' is-open' : ' is-collapsed'}`}
      aria-label="Agents"
      inert={!open}
    >
      <div className="sidebar-head" aria-hidden="true" />
      <div className="sidebar-body">
        <ul className="agent-list">
          {agents.map((agent) => {
            const status = statuses[agent.id] ?? 'idle'
            const info = AGENT_STATUS[status]
            return (
              <li key={agent.id}>
                <button
                  type="button"
                  className={`agent-item${
                    selectedAgentId === agent.id ? ' is-selected' : ''
                  }`}
                  aria-current={
                    selectedAgentId === agent.id ? 'page' : undefined
                  }
                  onClick={() => onSelectAgent(agent.id)}
                >
                  <AgentAvatar
                    agent={agent}
                    status={status}
                    size={30}
                  />
                  <span className="agent-item-main">
                    <span className="agent-name">{agent.name}</span>
                    <span className="agent-status-row">
                      {info.active || status === 'done' || status === 'error' ? (
                        <span
                          className={`agent-activity-dot${
                            status === 'error'
                              ? ' is-error'
                              : status === 'done'
                                ? ' is-done'
                                : ''
                          }`}
                          aria-hidden="true"
                        />
                      ) : null}
                      <span
                        className={`agent-status-text${
                          info.active ? ' is-active' : ''
                        }`}
                      >
                        {info.label}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
      <SidebarFooter />
    </aside>
  )
}
