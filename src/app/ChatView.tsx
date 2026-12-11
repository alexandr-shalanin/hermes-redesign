import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import {
  AssistantMessage,
  CodeBlock,
  MemoryLine,
  Streaming,
  ToolRow,
  UserMessage,
} from '../ui/Chat'
import { ChatComposer } from './ChatComposer'
import { HermesMark } from '../ui/HermesMark'
import { AgentAvatar, AgentStatusOrb } from './AgentAvatar'
import { AGENT_STATUS } from './agentStatus'
import type { AgentStatus } from './agentStatus'
import { agentBubbleTone } from './agentLook'
import { groupMessageBlocks, groupToolCalls, mergeToolOnlyMessages } from './chatGroups'
import type { Agent, ChatMessage, ChatModel, ModelGroup } from './data'

const ChatMarkdown = lazy(() => import('./ChatMarkdown'))

function ReplyText({ text, streaming }: { text: string; streaming?: boolean }) {
  return (
    <Suspense fallback={<div className="chats-markdown chats-markdown-fallback">{text}</div>}>
      <ChatMarkdown text={text} streaming={streaming} />
    </Suspense>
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
  modelGroups?: ModelGroup[]
  modelNote?: ReactNode
  liveText?: string
  liveTools?: { name: string; result?: string; duration?: string }[]
  onOpenAgent?: () => void
  onModelChange?: (model: string) => void
  onSend: (text: string) => void
  onStop?: () => void
}

export function ChatView({
  title,
  agent,
  agentStatus = 'idle',
  agentChat = false,
  messages,
  pending,
  model,
  modelGroups,
  modelNote,
  liveText,
  liveTools,
  onOpenAgent,
  onModelChange,
  onSend,
  onStop,
}: ChatViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const assistantName = agent?.name ?? 'Hermes'
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<File[]>([])
  const bubbleTone = agentChat && agent
    ? (agentBubbleTone(agent.mascot.color) as CSSProperties)
    : undefined
  const liveStatus = agentStatus === 'idle' ? 'thinking' : agentStatus
  const liveStatusInfo = AGENT_STATUS[liveStatus]
  const chatModel: ChatModel = {
    id: model,
    label: model === 'hermes-agent' ? 'Default model' : model,
  }

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, pending, liveText, liveTools?.length])

  const shownMessages = useMemo(() => mergeToolOnlyMessages(messages), [messages])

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
            paused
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

      <div className="chat-scroll" ref={scrollRef}>
        <div
          className={`chat-thread${messages.length === 0 ? ' is-empty' : ''}`}
          style={bubbleTone}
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

              {shownMessages.map((message) =>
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
                    className={message.blocks.every((block) => block.kind === 'tool') ? 'is-tool-only' : undefined}
                  >
                    {groupMessageBlocks(message.blocks).map((group, index) => {
                      if (group.kind === 'memory') {
                        return <MemoryLine key={index} tools={group.tools} />
                      }
                      const block = group.block
                      if (block.kind === 'text') {
                        return <ReplyText key={index} text={block.text} />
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
            <AssistantMessage
              name={assistantName}
              className={!liveText && liveTools?.length ? 'is-tool-only' : undefined}
            >
              {liveText ? (
                <ReplyText text={liveText} streaming />
              ) : null}
              {liveTools
                ? groupToolCalls(liveTools).map((group, index) =>
                    group.kind === 'memory' ? (
                      <MemoryLine key={index} tools={group.tools} />
                    ) : (
                      <ToolRow
                        key={index}
                        name={group.tool.name}
                        result={group.tool.result}
                        duration={group.tool.duration}
                      />
                    ),
                  )
                : null}
            </AssistantMessage>
          ) : null}

          {pending ? (
            agentChat && agent ? (
              <div className="agent-status-line">
                <AgentStatusOrb
                  agent={agent}
                  status={liveStatus}
                  size={32}
                />
                <span className="agent-status-text" role="status">
                  {liveStatusInfo.label}
                </span>
              </div>
            ) : (
              <Streaming />
            )
          ) : null}
        </div>
      </div>

      <div className="chat-foot" style={bubbleTone}>
        <div className="chat-compose">
          {modelNote ? <p className="chat-model-note">{modelNote}</p> : null}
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
            pending={pending}
            stopping={false}
            onModelChange={(choice) => onModelChange?.(choice.id)}
            onSend={(text) => {
              const next = text.trim()
              if (!next) return
              onSend(next)
              setDraft('')
              setAttachments([])
            }}
            onStop={() => onStop?.()}
          />
          <div className="chat-hint">
            Enter sends · Shift + Enter adds a line
          </div>
        </div>
      </div>
    </>
  )
}
