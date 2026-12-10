import { useEffect, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import {
  AssistantMessage,
  CodeBlock,
  InlineCode,
  Streaming,
  ToolRow,
  UserMessage,
} from '../ui/Chat'
import { ChatComposer } from './ChatComposer'
import { HermesMark } from '../ui/HermesMark'
import { AgentAvatar, AgentStatusOrb } from './AgentAvatar'
import { AGENT_STATUS } from './agentStatus'
import type { AgentStatus } from './agentStatus'
import type { Agent, ChatMessage, ChatModel, ModelGroup } from './data'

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
  agent?: Agent
  agentStatus?: AgentStatus
  agentChat?: boolean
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
  agent,
  agentStatus = 'idle',
  agentChat = false,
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
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<File[]>([])
  const chatModel: ChatModel = {
    id: model,
    label: model === 'hermes-agent' ? 'Default model' : model,
  }

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, pending, liveText, liveTools?.length])

  return (
    <>
      {agentChat && agent && onOpenAgent ? (
        <button
          type="button"
          className="chat-pill chat-pill-button"
          aria-label={`Edit ${agent.name}`}
          aria-haspopup="dialog"
          onClick={onOpenAgent}
        >
          <AgentAvatar
            agent={agent}
            status={agentStatus}
            size={20}
            animated={false}
          />
          <span className="chat-pill-name">{title}</span>
          <ChevronRight
            className="chat-pill-chevron"
            size={16}
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </button>
      ) : (
        <header className="chat-head">
          <h1 className="t-h2">{title}</h1>
        </header>
      )}
      {agentChat && agent && onOpenAgent ? (
        <div className="chat-pill-spacer" aria-hidden="true" />
      ) : null}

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
        <div
          className={`chat-thread${messages.length === 0 ? ' is-empty' : ''}`}
          aria-live="polite"
        >
              {messages.length === 0 ? (
                <div className="chats-empty">
                  <span className="chats-empty-mark">
                    <HermesMark size={132} />
                  </span>
                  <h2>No messages yet</h2>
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
          <ChatComposer
            value={draft}
            onChange={setDraft}
            attachments={attachments}
            onFilesChange={setAttachments}
            onDictation={(text) =>
              setDraft((current) => (current ? `${current} ${text}` : text))
            }
            model={chatModel}
            modelGroups={modelGroups ?? []}
            showOrchestrator={false}
            changingModel={false}
            refreshingModels={false}
            blocked={pending}
            autoFocus={false}
            pending={false}
            stopping={false}
            onModelChange={(choice) => onModelChange?.(choice.id)}
            onSend={(text) => {
              const next = text.trim()
              if (!next) return
              onSend(next)
              setDraft('')
              setAttachments([])
            }}
            onStop={() => {}}
          />
          <div className="chat-hint">
            Enter sends · Shift + Enter adds a line
          </div>
        </div>
      </div>
    </>
  )
}
