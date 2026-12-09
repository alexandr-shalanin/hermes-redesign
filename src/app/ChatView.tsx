import { useEffect, useRef } from 'react'
import { PanelLeft } from 'lucide-react'
import {
  AssistantMessage,
  CodeBlock,
  InlineCode,
  ToolRow,
  UserMessage,
} from '../ui/Chat'
import { Composer } from '../ui/Composer'
import { IconButton } from '../ui/IconButton'
import { AgentAvatar } from './AgentAvatar'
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

export function FloatingToggle({ onClick }: { onClick: () => void }) {
  return (
    <IconButton label="Show sidebar" className="float-toggle" onClick={onClick}>
      <PanelLeft size={18} strokeWidth={1.5} />
    </IconButton>
  )
}

export function ChatEmpty({
  agent,
  status = 'idle',
  title,
  line,
  children,
}: {
  agent?: Agent
  status?: AgentStatus
  title: string
  line: string
  children?: React.ReactNode
}) {
  return (
    <div className="chat-empty-hero">
      {agent ? (
        <AgentAvatar
          agent={agent}
          status={status}
          size={72}
          lively={status === 'idle'}
        />
      ) : null}
      <div className="chat-empty-name">{title}</div>
      <p className="chat-empty-line">{line}</p>
      {children}
    </div>
  )
}

/** One line under the last message: a 20 px mascot and what the agent is doing. */
function StatusLine({ agent, status }: { agent?: Agent; status: AgentStatus }) {
  return (
    <div className="agent-status-line" role="status">
      {agent ? (
        <AgentAvatar agent={agent} status={status} size={20} animated />
      ) : null}
      <span className="agent-status-text">{AGENT_STATUS[status].label}</span>
    </div>
  )
}

interface LiveTool {
  name: string
  result?: string
  duration?: string
}

interface ChatViewProps {
  title: string
  agent?: Agent
  agentStatus?: AgentStatus
  /** Status line under the thread; null hides it. */
  activity?: AgentStatus | null
  /** True on the Agents tab: the empty state shows the agent's tagline. */
  agentChat?: boolean
  messages: ChatMessage[]
  pending: boolean
  model: string
  modelGroups?: ModelGroup[]
  liveText?: string
  liveTools?: LiveTool[]
  sidebarOpen: boolean
  onToggleSidebar: () => void
  onModelChange?: (model: string) => void
  onSend: (text: string) => void
}

export function ChatView({
  title,
  agent,
  agentStatus = 'idle',
  activity = null,
  agentChat = false,
  messages,
  pending,
  model,
  modelGroups,
  liveText,
  liveTools,
  sidebarOpen,
  onToggleSidebar,
  onModelChange,
  onSend,
}: ChatViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const assistantName = agent?.name ?? 'Hermes'
  const empty =
    messages.length === 0 && !pending && !liveText && !liveTools?.length

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, activity, liveText, liveTools?.length])

  return (
    <section className="chat-view">
      <div className="chat-pill">
        {agent ? (
          <AgentAvatar
            agent={agent}
            status={agentStatus}
            size={20}
            lively={agentStatus === 'idle'}
          />
        ) : null}
        <span className="chat-pill-name">{title}</span>
      </div>
      {sidebarOpen ? null : <FloatingToggle onClick={onToggleSidebar} />}

      <div className="chat-scroll" ref={scrollRef}>
        {empty ? (
          <ChatEmpty
            agent={agent}
            status={agentStatus}
            title={title}
            line={
              agentChat && agent ? agent.tagline : 'Write the first one below.'
            }
          />
        ) : (
          <div className="chat-thread">
            {messages.map((message) =>
              message.role === 'user' ? (
                <UserMessage key={message.id}>
                  {message.blocks
                    .map((block) => (block.kind === 'text' ? block.text : ''))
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

            {activity ? (
              <StatusLine agent={agent} status={activity} />
            ) : null}
          </div>
        )}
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
        </div>
      </div>
    </section>
  )
}
