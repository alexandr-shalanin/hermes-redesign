import { Mascot } from '../mascot/Mascot'
import { AGENT_STATUS } from './agentStatus'
import type { AgentStatus } from './agentStatus'
import type { Agent } from './data'

interface AgentAvatarProps {
  agent: Agent
  status?: AgentStatus
  size?: number
  animated?: boolean
  lively?: boolean
  /** Follow the pointer with the eyes; `row` activates over the whole list row. */
  followCursor?: 'self' | 'row'
  className?: string
}

/** Maskot avatar. Motion follows the status and runs only while the agent works. */
export function AgentAvatar({
  agent,
  status = 'idle',
  size = 36,
  animated,
  lively = false,
  followCursor,
  className,
}: AgentAvatarProps) {
  if (agent.avatar) {
    return (
      <span
        className={`agent-avatar agent-avatar-photo${className ? ` ${className}` : ''}`}
        style={{ width: size, height: size }}
      >
        <img
          src={agent.avatar}
          alt=""
          draggable={false}
        />
      </span>
    )
  }

  const info = AGENT_STATUS[status]

  return (
    <Mascot
      look={agent.mascot}
      motion={info.motion}
      expression={info.expression}
      size={size}
      animated={animated ?? info.active}
      lively={lively}
      followCursor={Boolean(followCursor)}
      followZone={followCursor === 'row' ? '.agent-item' : undefined}
      decorative
      portrait
      label={`${agent.name} mascot`}
      className={className ? `agent-avatar ${className}` : 'agent-avatar'}
    />
  )
}
