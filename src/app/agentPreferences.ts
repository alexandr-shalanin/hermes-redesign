import type { ChatModel } from './data'

export interface AgentPreferences {
  instructions?: string
  choice?: ChatModel
}

export function readPreferences(key: string): AgentPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}')
    return {
      instructions: typeof saved?.instructions === 'string' ? saved.instructions : '',
      choice: typeof saved?.choice?.id === 'string' && typeof saved.choice.provider === 'string'
        ? saved.choice : undefined,
    }
  } catch { return {} }
}

// Local agents can share a profile. Never rewrite its SOUL or model for one of them.
export function agentPrompt(id: string, instructions: string | undefined, text: string) {
  const rules = [
    instructions?.trim(),
    'If this request calls for a recurring task, use the Hermes scheduler and prefix its job name with [desktop:' +
      encodeURIComponent(id) + ']. Do not claim a task is scheduled without confirmation from the scheduler.',
  ].filter(Boolean).join('\n')
  return '[Hermes Desktop preferences] ' + JSON.stringify(rules) + '\n\n' + text
}

export function visiblePrompt(text: string) {
  return text.replace(/^\[Hermes Desktop preferences\] "[^\r\n]*"\r?\n\r?\n/, '')
}
