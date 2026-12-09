import { useEffect, useRef } from 'react'
import { MessageSquare, PanelLeft } from 'lucide-react'
import {
  AssistantMessage,
  CodeBlock,
  InlineCode,
  Streaming,
  ToolRow,
  UserMessage,
} from '../ui/Chat'
import { Composer } from '../ui/Composer'
import { IconButton } from '../ui/IconButton'
import { MonoTag } from '../ui/Badge'
import { AgentAvatar } from './AgentsSidebar'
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
  tag?: string
  messages: ChatMessage[]
  pending: boolean
  model: string
  modelGroups?: ModelGroup[]
  liveText?: string
  liveTools?: { name: string; result?: string; duration?: string }[]
  sidebarOpen: boolean
  onToggleSidebar: () => void
  onModelChange?: (model: string) => void
  onSend: (text: string) => void
}

export function ChatView({
  title,
  meta,
  agent,
  tag,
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

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, pending, liveText, liveTools?.length])

  return (
    <>
      <header className="chat-head">
        <IconButton
          small
          label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          onClick={onToggleSidebar}
        >
          <PanelLeft size={18} strokeWidth={1.5} />
        </IconButton>
        {agent ? (
          <span className="chat-head-avatar">
            <AgentAvatar agent={agent} />
          </span>
        ) : null}
        <div className="chat-head-main">
          <h1 className="t-h2">{title}</h1>
          <div className="t-caption">{meta}</div>
        </div>
        {tag ? <MonoTag>{tag}</MonoTag> : null}
      </header>

      <div className="chat-scroll" ref={scrollRef}>
        <div className="chat-thread" aria-live="polite">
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
