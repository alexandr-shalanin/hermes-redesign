import { Mascot } from '../mascot/Mascot'
import { AGENT_STATUS } from './agentStatus'
import type { AgentStatus } from './agentStatus'
import type { Agent } from './data'

interface AgentAvatarProps {
  agent: Agent
  status?: AgentStatus
  size?: number
  animated?: boolean
  /** Freeze the avatar on its current pose: no loop, no morphs. */
  paused?: boolean
  lively?: boolean
  /** Follow the pointer with the eyes; `row` activates over the whole list row. */
  followCursor?: 'self' | 'row' | 'panel'
  className?: string
}

/** Maskot avatar. Motion follows the status and runs only while the agent works. */
export function AgentAvatar({
  agent,
  status = 'idle',
  size = 36,
  animated,
  paused,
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
      paused={paused}
      lively={lively}
      followCursor={Boolean(followCursor)}
      followZone={
        followCursor === 'row'
          ? '.agent-item'
          : followCursor === 'panel'
            ? '.agent-panel'
            : undefined
      }
      decorative
      portrait
      label={`${agent.name} mascot`}
      className={className ? `agent-avatar ${className}` : 'agent-avatar'}
    />
  )
}

/** The same mascot as an inline status glyph (used next to status text). */
export function AgentStatusOrb({
  agent,
  status,
  size = 18,
  animated = true,
  paused = false,
}: {
  agent: Agent
  status: AgentStatus
  size?: number
  animated?: boolean
  paused?: boolean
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
      paused={paused}
      decorative
      portrait
      minDotRadius={isOrb ? 4.5 : 0}
      opacityScale={isOrb ? 2.2 : 1}
      label={`${agent.name} status`}
      className="agent-orb"
    />
  )
}
