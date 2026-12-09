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
  | 'shaping'
  | 'done'
  | 'error'
  | 'offline'

export interface AgentStatusInfo {
  label: string
  motion: MotionId
  /** Expression override; idle falls back to the agent's own face. */
  expression?: ExpressionId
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
    motion: 'orb-searching',
    expression: 'curieux',
    active: true,
  },
  reading: {
    label: 'Reading files',
    motion: 'orb-solving',
    expression: 'concentre',
    active: true,
  },
  working: {
    label: 'Working',
    motion: 'orb-working',
    expression: 'determine',
    active: true,
  },
  writing: {
    label: 'Writing',
    motion: 'orb-composing',
    expression: 'determine',
    active: true,
  },
  running: {
    label: 'Running a command',
    motion: 'orb-working',
    expression: 'concentre',
    active: true,
  },
  solving: {
    label: 'Solving',
    motion: 'orb-solving',
    expression: 'concentre',
    active: true,
  },
  listening: {
    label: 'Listening',
    motion: 'orb-listening',
    expression: 'attentif',
    active: true,
  },
  connecting: {
    label: 'Connecting',
    motion: 'orb-connecting',
    expression: 'attentif',
    active: true,
  },
  weaving: {
    label: 'Weaving results',
    motion: 'orb-weaving',
    expression: 'concentre',
    active: true,
  },
  composing: {
    label: 'Composing the answer',
    motion: 'orb-composing',
    expression: 'determine',
    active: true,
  },
  shaping: {
    label: 'Shaping',
    motion: 'orb-shaping',
    expression: 'curieux',
    active: true,
  },
  done: {
    label: 'Done',
    motion: 'idle',
    expression: 'heureux',
    active: false,
  },
  error: {
    label: 'Needs attention',
    motion: 'alert',
    expression: 'inquiet',
    active: false,
  },
  offline: {
    label: 'Offline',
    motion: 'idle',
    expression: 'somnolent',
    active: false,
  },
}

export function statusForTool(name: string): AgentStatus {
  const tool = name.toLowerCase()
  if (/search|web|browse|fetch|http|url|scrape|extract/.test(tool)) {
    return 'searching'
  }
  if (/write|edit|patch|apply|create|mkdir|save|append/.test(tool)) {
    return 'writing'
  }
  if (/read|grep|glob|list|find|cat|diff|view|open/.test(tool)) {
    return 'reading'
  }
  if (/bash|shell|terminal|exec|command|python|node|run/.test(tool)) {
    return 'running'
  }
  if (/image|video|paint|draw|generate/.test(tool)) {
    return 'weaving'
  }
  if (/mcp|connect|browser|socket/.test(tool)) {
    return 'connecting'
  }
  return 'working'
}
