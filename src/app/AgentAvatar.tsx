import { Mascot } from '../mascot/Mascot'
import { AGENT_STATUS } from './agentStatus'
import type { AgentStatus } from './agentStatus'
import type { Agent } from './data'

interface AgentAvatarProps {
  agent: Agent
  status?: AgentStatus
  size?: number
  animated?: boolean
  decorative?: boolean
  className?: string
}

export function AgentAvatar({
  agent,
  status = 'idle',
  size = 28,
  animated = false,
  decorative = true,
  className,
}: AgentAvatarProps) {
  const info = AGENT_STATUS[status]
  const expression =
    status === 'idle' ? agent.mascot.expression : info.expression

  return (
    <Mascot
      look={agent.mascot}
      motion="idle"
      expression={expression}
      size={size}
      animated={animated}
      decorative={decorative}
      portrait
      label={`${agent.name} mascot`}
      className={`agent-avatar${info.active ? ' is-active' : ''}${
        className ? ` ${className}` : ''
      }`}
    />
  )
}

/** The same mascot as an inline status glyph (used next to status text). */
export function AgentStatusOrb({
  agent,
  status,
  size = 18,
  animated = true,
}: {
  agent: Agent
  status: AgentStatus
  size?: number
  animated?: boolean
}) {
  const info = AGENT_STATUS[status]
  const isOrb = info.motion.startsWith('orb-')
  return (
    <Mascot
      look={agent.mascot}
      motion={info.motion}
      expression={info.expression}
      size={size}
      animated={animated}
      decorative
      portrait
      minDotRadius={isOrb ? 4.5 : 0}
      opacityScale={isOrb ? 2.2 : 1}
      label={`${agent.name} status`}
      className="agent-orb"
    />
  )
}
