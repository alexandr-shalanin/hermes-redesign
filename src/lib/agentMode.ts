export type AgentWorkMode = 'fast' | 'auto' | 'deep'
export type AgentReasoning = 'low' | 'medium' | 'high'

export const AGENT_WORK_MODES = [
  { value: 'fast', label: 'Fast' },
  { value: 'auto', label: 'Auto' },
  { value: 'deep', label: 'Deep' },
] as const

export const AGENT_MODE_DESCRIPTIONS: Record<AgentWorkMode, string> = {
  fast: 'Quick replies and routine tasks.',
  auto: 'Fast for casual conversation, medium reasoning for tasks.',
  deep: 'High reasoning for detailed analysis and complex work.',
}

export function isAgentWorkMode(value: unknown): value is AgentWorkMode {
  return value === 'fast' || value === 'auto' || value === 'deep'
}

export function defaultAgentReasoning(mode: AgentWorkMode = 'auto'): AgentReasoning {
  if (mode === 'fast') return 'low'
  if (mode === 'deep') return 'high'
  return 'medium'
}

function normalize(text: string) {
  return text.toLocaleLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
}

const GREETINGS = /^(?:(?:привет|приветик|здравствуй(?:те)?|доброе утро|добрый день|добрый вечер|hello|hi|hey)(?: (?:как дела|как ты|как поживаешь|скажи (?:мне )?привет|how are you|how s it going|what s up))?|как дела|как ты|как поживаешь|how are you|what s up|спасибо(?: тебе)?|большое спасибо|thanks|thank you|ок|хорошо|okay|ok|пока|bye)$/u

export function agentReasoning(
  mode: AgentWorkMode | undefined,
  text: string,
  agentName: string,
  hasAdditionalContext: boolean,
): AgentReasoning {
  if (mode !== undefined && mode !== 'auto') return defaultAgentReasoning(mode)
  if (hasAdditionalContext || text.length > 120) return 'medium'

  let value = normalize(text)
  const name = normalize(agentName)
  // Remove at most one explicit address (e.g. "привет мия как дела").
  if (name) value = ` ${value} `.replace(` ${name} `, ' ').trim()
  return GREETINGS.test(value) ? 'low' : 'medium'
}
