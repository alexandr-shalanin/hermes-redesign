import type { ExpressionId } from '../mascot/engine/bot-types'
import type { MotionId } from '../mascot/motion-types'

export type AgentStatus =
  | 'idle'
  | 'thinking'
  | 'searching'
  | 'reading'
  | 'working'
  | 'writing'
  | 'running'
  | 'solving'
  | 'listening'
  | 'connecting'
  | 'weaving'
  | 'composing'
  | 'approval'
  | 'shaping'
  | 'done'
  | 'error'
  | 'offline'

/** One clock per request, shared by every portrait of this agent. */
export interface AgentActivity {
  status: AgentStatus
  startedAt?: number
}

export interface AgentStatusInfo {
  label: string
  /** Body motion. Particle orbs are not used on avatars. */
  motion: MotionId
  expression?: ExpressionId
  /** Working states animate the mascot and show their label. */
  active: boolean
}

export const AGENT_STATUS: Record<AgentStatus, AgentStatusInfo> = {
  idle: { label: 'Idle', motion: 'idle', active: false },
  thinking: {
    label: 'Thinking',
    motion: 'thinking',
    expression: 'concentre',
    active: true,
  },
  searching: {
    label: 'Searching the web',
    motion: 'swirl',
    expression: 'curieux',
    active: true,
  },
  reading: {
    label: 'Reading files',
    motion: 'idle',
    expression: 'curieux',
    active: true,
  },
  working: {
    label: 'Working',
    motion: 'idle',
    expression: 'attentif',
    active: true,
  },
  writing: {
    label: 'Writing',
    motion: 'alert',
    expression: 'determine',
    active: true,
  },
  running: {
    label: 'Running a command',
    motion: 'symbol-loading',
    expression: 'concentre',
    active: true,
  },
  solving: {
    label: 'Solving',
    motion: 'symbol-atom',
    expression: 'concentre',
    active: true,
  },
  listening: {
    label: 'Listening',
    motion: 'symbol-wave',
    expression: 'attentif',
    active: true,
  },
  connecting: {
    label: 'Connecting',
    motion: 'comet',
    expression: 'attentif',
    active: true,
  },
  weaving: {
    label: 'Weaving results',
    motion: 'symbol-dots',
    expression: 'concentre',
    active: true,
  },
  composing: {
    label: 'Composing the answer',
    motion: 'idle',
    expression: 'determine',
    active: true,
  },
  approval: {
    label: 'Waiting for approval',
    motion: 'thinking',
    expression: 'attentif',
    active: true,
  },
  shaping: {
    label: 'Shaping',
    motion: 'hexagon',
    expression: 'curieux',
    active: true,
  },
  done: {
    label: 'Done',
    motion: 'wink',
    expression: 'heureux',
    active: false,
  },
  error: {
    label: 'Needs attention',
    motion: 'exclaim',
    expression: 'inquiet',
    active: false,
  },
  offline: {
    label: 'Offline',
    motion: 'sleep',
    expression: 'somnolent',
    active: false,
  },
}

export function isWorking(status: AgentStatus): boolean {
  return AGENT_STATUS[status].active
}

/** Tool name → status. File tools are checked before web tools so `search_files` reads as files. */
export function statusForTool(name: string): AgentStatus {
  const tool = name.toLowerCase()
  if (/write|edit|patch|apply|create|mkdir|save|append/.test(tool)) {
    return 'writing'
  }
  if (/file|grep|glob|dir|read|list|cat|diff|view|find/.test(tool) && !/web/.test(tool)) {
    return 'reading'
  }
  if (/search|web|browse|fetch|http|url|scrape|extract/.test(tool)) {
    return 'searching'
  }
  if (/bash|shell|terminal|exec|command|python|node|run/.test(tool)) {
    return 'running'
  }
  if (/image|video|paint|draw|generate/.test(tool)) {
    return 'weaving'
  }
  if (/mcp|connect|socket/.test(tool)) {
    return 'connecting'
  }
  return 'working'
}
