import { useEffect, useRef } from 'react'
import { MessageSquare } from 'lucide-react'
import {
  AssistantMessage,
  CodeBlock,
  InlineCode,
  Streaming,
  ToolRow,
  UserMessage,
} from '../ui/Chat'
import { Composer } from '../ui/Composer'
import { MonoTag } from '../ui/Badge'
import { AgentAvatar, AgentStatusOrb } from './AgentAvatar'
import { AGENT_STATUS } from './agentStatus'
import type { AgentStatus } from './agentStatus'
import type { Agent, ChatMessage, ModelGroup } from './data'

function RichText({ text }: { text: string }) {
  const parts = text.split('`')

  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <InlineCode key={index}>{part}</InlineCode>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  )
}

interface ChatViewProps {
  title: string
  meta: string
  agent?: Agent
  agentStatus?: AgentStatus
  agentChat?: boolean
  tag?: string
  messages: ChatMessage[]
  pending: boolean
  model: string
  activityDetail?: string
  modelGroups?: ModelGroup[]
  liveText?: string
  liveTools?: { name: string; result?: string; duration?: string }[]
  onOpenAgent?: () => void
  onModelChange?: (model: string) => void
  onSend: (text: string) => void
}

export function ChatView({
  title,
  meta,
  agent,
  agentStatus = 'idle',
  agentChat = false,
  tag,
  messages,
  pending,
  model,
  activityDetail,
  modelGroups,
  liveText,
  liveTools,
  onOpenAgent,
  onModelChange,
  onSend,
}: ChatViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const assistantName = agent?.name ?? 'Hermes'
  const showHero =
    agentChat &&
    Boolean(agent) &&
    !messages.some((message) => message.role === 'user') &&
    !pending &&
    !liveText

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, pending, liveText, liveTools?.length])

  return (
    <>
      <header className="chat-head">
        {(() => {
          const head = (
            <>
              {agent ? (
                <span className="chat-head-avatar">
                  <AgentAvatar
                    agent={agent}
                    status={agentStatus}
                    size={34}
                    animated
                  />
                </span>
              ) : null}
              <div className="chat-head-main">
                <h1 className="t-h2">{title}</h1>
                <div className="t-caption">{meta}</div>
              </div>
            </>
          )
          return agent && onOpenAgent ? (
            <button
              type="button"
              className="chat-head-agent"
              aria-label={`Edit ${agent.name}`}
              aria-haspopup="dialog"
              onClick={onOpenAgent}
            >
              {head}
            </button>
          ) : (
            head
          )
        })()}
        {tag ? <MonoTag>{tag}</MonoTag> : null}
      </header>

      {agent &&
      (AGENT_STATUS[agentStatus].active ||
        agentStatus === 'done' ||
        agentStatus === 'error') ? (
        <div className="agent-activity" role="status" aria-live="polite">
          <span className="agent-activity-glyph">
            <AgentStatusOrb agent={agent} status={agentStatus} size={34} />
          </span>
          <span className="agent-activity-label">
            {AGENT_STATUS[agentStatus].label}
          </span>
          {activityDetail ? (
            <span className="agent-activity-detail">{activityDetail}</span>
          ) : null}
        </div>
      ) : null}

      <div className="chat-scroll" ref={scrollRef}>
        <div className="chat-thread" aria-live="polite">
          {showHero && agent ? (
            <div className="agent-hero">
              <span className="agent-hero-glyph">
                <AgentStatusOrb
                  agent={agent}
                  status={agentStatus}
                  size={88}
                />
              </span>
              <div className="agent-hero-main">
                <div className="t-h2">{agent.name}</div>
                <div className="t-caption">{agent.role}</div>
                <div className="agent-hero-status">
                  <span
                    className={`agent-activity-dot${
                      agentStatus === 'error'
                        ? ' is-error'
                        : agentStatus === 'done'
                          ? ' is-done'
                          : ''
                    }`}
                    aria-hidden="true"
                  />
                  {AGENT_STATUS[agentStatus].label}
                </div>
                <p className="t-body agent-hero-copy">{agent.greeting}</p>
              </div>
            </div>
          ) : (
            <>
              {messages.length === 0 ? (
                <div className="empty chat-empty">
                  <MessageSquare size={32} strokeWidth={1.5} />
                  <div className="t-body">No messages yet</div>
                  <div className="t-caption">Write the first one below.</div>
                </div>
              ) : null}

              {messages.map((message) =>
                message.role === 'user' ? (
                  <UserMessage key={message.id}>
                    {message.blocks
                      .map((block) =>
                        block.kind === 'text' ? block.text : '',
                      )
                      .join('\n')}
                  </UserMessage>
                ) : (
                  <AssistantMessage
                    key={message.id}
                    name={assistantName}
                    time={message.time}
                  >
                    {message.blocks.map((block, index) => {
                      if (block.kind === 'text') {
                        return (
                          <p key={index}>
                            <RichText text={block.text} />
                          </p>
                        )
                      }
                      if (block.kind === 'tool') {
                        return (
                          <ToolRow
                            key={index}
                            name={block.name}
                            result={block.result}
                            duration={block.duration}
                          />
                        )
                      }
                      return (
                        <CodeBlock
                          key={index}
                          language={block.language}
                          code={block.code}
                        />
                      )
                    })}
                  </AssistantMessage>
                ),
              )}
            </>
          )}

          {liveText || liveTools?.length ? (
            <AssistantMessage name={assistantName}>
              {liveText ? (
                <p>
                  <RichText text={liveText} />
                </p>
              ) : null}
              {liveTools?.map((tool, index) => (
                <ToolRow
                  key={index}
                  name={tool.name}
                  result={tool.result}
                  duration={tool.duration}
                />
              ))}
            </AssistantMessage>
          ) : null}

          {pending ? <Streaming /> : null}
        </div>
      </div>

      <div className="chat-foot">
        <div className="chat-compose">
          <Composer
            placeholder={`Message ${assistantName}…`}
            model={model}
            modelGroups={modelGroups}
            busy={pending}
            onModelChange={onModelChange}
            onSend={onSend}
          />
          <div className="chat-hint">
            Enter sends · Shift + Enter adds a line
          </div>
        </div>
      </div>
    </>
  )
}
