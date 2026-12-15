import { Mascot } from '../mascot/Mascot'
import { AgentPortrait } from './AgentPortrait'
import { AGENT_STATUS } from './agentStatus'
import type { AgentActivity, AgentStatus } from './agentStatus'
import type { Agent } from './data'

interface AgentAvatarProps {
  agent: Agent
  activity?: AgentActivity
  size?: number
  followCursor?: 'row' | 'panel'
}

export function AgentAvatar({
  agent,
  activity,
  size = 36,
  followCursor,
}: AgentAvatarProps) {
  const status = activity?.status ?? 'idle'
  const motion = status === 'idle' || status === 'done' || status === 'offline' || status === 'error'
    ? status
    : 'work'
  if (agent.avatar && motion !== 'work') {
    return (
      <span
        className="agent-avatar agent-avatar-photo"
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

  return (
    <AgentPortrait
      look={agent.mascot}
      motion={motion}
      startedAt={activity?.startedAt}
      size={size}
      followZone={
        followCursor === 'row'
          ? '.agent-item'
          : followCursor === 'panel'
            ? '.agent-panel'
            : undefined
      }
      className="agent-avatar"
    />
  )
}

/** Original status glyphs for the standalone status preview. */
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
