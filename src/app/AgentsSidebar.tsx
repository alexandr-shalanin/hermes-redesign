import { Bot, Cpu } from 'lucide-react'
import { Avatar } from '../ui/Avatar'
import { SidebarFooter } from './ChatsSidebar'
import type { Agent } from './data'

export function AgentAvatar({
  agent,
  size = 28,
}: {
  agent: Agent
  size?: number
}) {
  const Icon = agent.glyph === 'cpu' ? Cpu : Bot

  return agent.glyph ? (
    <Avatar size={size} icon={Icon} label={agent.name} />
  ) : (
    <Avatar size={size} initials={agent.initials} label={agent.name} />
  )
}

interface AgentsSidebarProps {
  open: boolean
  agents: Agent[]
  selectedAgentId: string
  onSelectAgent: (id: string) => void
}

export function AgentsSidebar({
  open,
  agents,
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
          {agents.map((agent) => (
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
                <AgentAvatar agent={agent} />
                <span className="agent-name">{agent.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <SidebarFooter />
    </aside>
  )
}
