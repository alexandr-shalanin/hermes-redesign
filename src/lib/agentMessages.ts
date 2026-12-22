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
  const start = 'When starting a task that requires work or tools, first write one brief chat update in your own words in the user’s language. Say what concrete action you are starting and what you are working on. Avoid generic acknowledgements and canned phrases. Put this text alongside the first tool call before executing it. Continue without waiting for a reply. Do not send an external notification. Answer simple questions directly and respect strict output formats.'
  if (sender) return [
    '[HERMES_AGENT_FROM] ' + JSON.stringify({ id: sender.id, name: sender.name }),
    'This turn is an incoming message from the agent above.',
    instructions, start,
  ].join('\n')
  const peers = roster.filter(agent => agent.id !== self).map(({ id, name }) => ({ id, name }))
  return [peers.length ? instructions + '\nTeammates (JSON) ' + JSON.stringify(peers) : '', start].filter(Boolean).join('\n')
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
  const aliases: Record<string,string[]> = {
    dave:['дейв','дэйв','дев'], ave:['эйв','ейв','аве'], markus:['маркус'],
    maxwell:['максвелл','максвел'], jacob:['джейкоб','якоб'],
    kip:['кип'], nora:['нора','норе','нору'], haru:['хару'],
  }
  const matches = roster.flatMap(target => {
    const name = target.name.trim().toLowerCase()
    const variants = [name, ...(aliases[name] ?? [])].flatMap(n =>
      /[бвгджзклмнпрстфхцчшщ]$/i.test(n) ? [n,n+'у',n+'а'] : [n])
    const prefix = variants.find(n => n && rest.toLowerCase().startsWith(n) && /^[\s,:—-]/.test(rest.slice(n.length)))
    return prefix ? [{target,prefix}] : []
  })
  if (matches.length !== 1) return
  const {target,prefix} = matches[0]
  const text = rest.slice(prefix.length).replace(/^[\s,:—-]+/, '').replace(/^агенту\s+/i,'')
  if (text && text.length <= 4000) return { target, text }
}

export function deliveryState(message: AgentMessage, sender: string, roster: Teammate[], request: string): Delivery {
  if (message.to === sender || !roster.some(agent => agent.id === message.to)) return 'unavailable'
  const task = addressedTask(request, roster)
  return task?.target.id === message.to && task.text === message.text ? 'sending' : 'review'
}
