import { createContext, useContext } from 'react'
import type { AgentMessage, Delivery, Teammate } from '../lib/agentMessages'
import type { Agent } from './data'
import { AgentAvatar } from './AgentAvatar'
import '../styles/agent-messages.css'

interface Team {
  agents: Agent[]
  open: (id: string) => void
  send: (id: string, message: AgentMessage) => void
}

export const AgentTeam = createContext<Team | null>(null)

export function AgentMention({ id, fallback, inline = false }: { id: string; fallback: string; inline?: boolean }) {
  const team = useContext(AgentTeam)
  const agent = team?.agents.find(item => item.id === id)
  if (!agent || !team) return <span>{fallback}</span>
  return (
    <button className={inline ? 'agent-mention inline' : 'agent-mention'} type="button"
      title={'Открыть чат · ' + agent.name}
      style={inline ? { color: agent.mascot.color } : undefined}
      onClick={() => team.open(id)}>
      <AgentAvatar agent={agent} size={inline ? 19 : 18} />{agent.name}
    </button>
  )
}

const labels: Record<Delivery, string> = {
  review: 'Ожидает подтверждения отправки',
  sending: 'Отправка',
  delivered: 'Доставлено',
  answered: 'Есть ответ',
  busy: 'Агент занят. Повторите после завершения ответа.',
  failed: 'Не отправлено',
  unknown: 'Доставка не подтверждена. Проверьте чат получателя.',
  archived: 'Из истории · статус доставки неизвестен',
  unavailable: 'Получатель недоступен',
  interrupted: 'Агент не завершил ответ',
}

export function IncomingReceipt({ sender }: { sender: Teammate }) {
  return (
    <div className="agent-receipt">
      Получено сообщение от <AgentMention id={sender.id} fallback={sender.name} />
    </div>
  )
}

export function MessageReceipt({ id, message }: { id: string; message: AgentMessage }) {
  const team = useContext(AgentTeam)
  const { state, to } = message
  const canSend = state === 'review' || state === 'busy' || state === 'failed'
  const problem = ['busy', 'failed', 'unknown', 'unavailable', 'interrupted'].includes(state)
  return (
    <div className="agent-receipt" title={labels[state]}>
      Сообщение для <AgentMention id={to} fallback={to} />
      {problem && <span role="status">{labels[state]}</span>}
      {canSend && <button className="agent-send" type="button" onClick={() => team?.send(id, message)}>
        {state === 'review' ? 'Отправить' : 'Повторить'}
      </button>}
    </div>
  )
}
