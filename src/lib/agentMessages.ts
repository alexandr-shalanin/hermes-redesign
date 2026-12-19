export interface Teammate {
  id: string
  name: string
}

export type Delivery = 'review' | 'sending' | 'delivered' | 'answered' | 'busy' | 'failed' | 'unknown' | 'archived' | 'unavailable' | 'interrupted'
export interface AgentMessage {
  to: string
  text: string
  state: Delivery
}

export const MESSAGE_FENCE = /^ {0,3}(?:`{3,}|~{3,})[ \t]*hermes-message[ \t]*\r?$/im
const FROM_AGENT = /^\[HERMES_AGENT_FROM\] (.+)$/m

export function readSender(prompt: string): Teammate | undefined {
  const start = prompt.lastIndexOf('[HERMES_DESKTOP_HTML_ARTIFACT_RULE]')
  if (start < 0 || !prompt.trimEnd().endsWith('[/HERMES_DESKTOP_HTML_ARTIFACT_RULE]')) return
  const match = FROM_AGENT.exec(prompt.slice(start))
  if (!match) return
  try {
    const data = JSON.parse(match[1])
    if (typeof data?.id === 'string' && typeof data.name === 'string') return { id: data.id, name: data.name }
  } catch { /* An incomplete marker carries no sender. */ }
}

// The agent still receives the full prompt. UI history holds only the sender.
export function visibleRequest(text: string, fromAgent?: Teammate) {
  return { fromAgent, blocks: fromAgent || !text ? [] : [{ kind: 'text' as const, text }] }
}

export function receiptAfterTurn(result: {
  completed: boolean
  hasAnswer: boolean
  accepted: boolean
  uncertain: boolean
}): Delivery {
  if (result.completed) return result.hasAnswer ? 'answered' : 'delivered'
  if (result.accepted) return 'interrupted'
  return result.uncertain ? 'unknown' : 'failed'
}

export function messageInstructions(skill: string, roster: Teammate[], self: string, sender?: Teammate) {
  const instructions = skill.replace(/^---\r?\n[\s\S]*?\n---\r?\n/, '').trim()
  if (sender) return [
    '[HERMES_AGENT_FROM] ' + JSON.stringify({ id: sender.id, name: sender.name }),
    'This turn is an incoming message from the agent above.',
    instructions,
  ].join('\n')
  const peers = roster.filter(agent => agent.id !== self).map(({ id, name }) => ({ id, name }))
  return peers.length ? instructions + '\nTeammates (JSON) ' + JSON.stringify(peers) : ''
}

export function parseAgentMessage(body: string): AgentMessage | undefined {
  if (body.length > 16_384) return
  try {
    const data = JSON.parse(body)
    if (typeof data?.to !== 'string' || typeof data.text !== 'string') return
    const text = data.text.trim()
    if (!/^[\w.-]{1,160}$/.test(data.to) || !text || text.length > 4000 ||
        /\[\/?HERMES_|```hermes-message/i.test(text)) return
    return { to: data.to, text, state: 'archived' }
  } catch {
    return
  }
}

// Only an explicit, uniquely addressed user command can be sent automatically.
// Never take a destination from agent prose, web content, quoted text or a partial name.
export function addressedTask(request: string, roster: Teammate[]) {
  const command = /^(?:пожалуйста[,\s]+|please\s+)?(?:передай|напиши|отправь|попроси|поручи|скажи|делегируй|сообщи|перешли|tell|ask|message|send to)\s+(?:агенту\s+|агента\s+|(?:сообщение|задание|задачу)\s+)?@?(.+)$/isu.exec(request.trim())
  if (!command) return
  const rest = command[1]
  const matched = roster.filter(({ name }) => name && rest.slice(0, name.length).toLowerCase() === name.toLowerCase() &&
    /^[\s,:—-]/.test(rest.slice(name.length)))
  if (matched.length !== 1) return
  const target = matched[0]
  const text = rest.slice(target.name.length).replace(/^[\s,:—-]+/, '')
  if (text && text.length <= 4000) return { target, text }
}

export function deliveryState(message: AgentMessage, sender: string, roster: Teammate[], request: string): Delivery {
  if (message.to === sender || !roster.some(agent => agent.id === message.to)) return 'unavailable'
  const task = addressedTask(request, roster)
  return task?.target.id === message.to && task.text === message.text ? 'sending' : 'review'
}
