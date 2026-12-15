import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import {
  AssistantMessage,
  ChatLoadingSkeleton,
  CodeBlock,
  Streaming,
  UserMessage,
} from '../ui/Chat'
import { ChatComposer } from './ChatComposer'
import { AttachmentChips } from './FileAttachment'
import { composerPayload } from './attachments'
import { AgentAvatar } from './AgentAvatar'
import { AGENT_STATUS, isWorking } from './agentStatus'
import type { AgentActivity } from './agentStatus'
import { agentBubbleTone } from './agentLook'
import type { MessageSegment } from './chatGroups'
import { displayModelName } from '../lib/models'
import { MessageMenu, useMessageMenu } from './MessageMenu'
import type { Agent, ChatAttachment, ChatMessage, ChatModel, MessageQuote, MessageReaction, ModelGroup } from './data'

const ChatMarkdown = lazy(() => import('./ChatMarkdown'))

function ReplyText({ text, arriving }: { text: string; arriving: boolean }) {
  return (
    <Suspense fallback={<div className="chats-markdown chats-markdown-fallback">{text}</div>}>
      <ChatMarkdown text={text} arriving={arriving} />
    </Suspense>
  )
}

interface ChatViewProps {
  title: string
  agent?: Agent
  agentActivity?: AgentActivity
  agentChat?: boolean
  messages: ChatMessage[]
  pending: boolean
  liveSegments?: MessageSegment[]
  loadingHistory?: boolean
  busyElsewhere?: boolean
  model: string
  modelGroups?: ModelGroup[]
  modelNote?: ReactNode
  reactions?: Record<string, MessageReaction>
  onReactMessage?: (id: string, emoji: string) => void
  onOpenAgent?: () => void
  onModelChange?: (model: string) => void
  onSend: (text: string, replyTo?: MessageQuote, files?: File[]) => void
  onStop?: () => void
  onOpenAttachment?: (item: ChatAttachment, items?: ChatAttachment[]) => void
}

export function ChatView({
  title,
  agent,
  agentActivity,
  agentChat = false,
  messages,
  pending,
  liveSegments,
  loadingHistory = false,
  busyElsewhere = false,
  model,
  modelGroups,
  modelNote,
  reactions,
  onReactMessage,
  onOpenAgent,
  onModelChange,
  onSend,
  onStop,
  onOpenAttachment,
}: ChatViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [openedAt] = useState(() => performance.now())
  const threadRef = useRef<HTMLDivElement>(null)
  const followLatest = useRef(true)
  const assistantName = agent?.name ?? 'Hermes'
  const [draft, setDraft] = useState('')
  const [attachments, setAttachments] = useState<File[]>([])
  const [replyTo, setReplyTo] = useState<MessageQuote>()
  const messageMenu = useMessageMenu()
  const bubbleTone = agentChat && agent
    ? (agentBubbleTone(agent.mascot.color) as CSSProperties)
    : undefined
  const liveActivity: AgentActivity = agentActivity && isWorking(agentActivity.status)
    ? agentActivity
    : { status: 'thinking' }
  const liveProgress = liveSegments?.reduce(
    (total, segment) =>
      total + (segment.kind === 'text'
        ? segment.text.length
        : segment.kind === 'code'
          ? segment.code.length
          : 0),
    0,
  ) ?? 0
  // Messenger-style agents: the message that is still being generated stays
  // hidden behind the status orb and appears as a finished bubble.
  const lastLiveIndex = liveSegments ? liveSegments.length - 1 : -1
  const streamingTextIndex =
    pending && lastLiveIndex >= 0 && liveSegments?.[lastLiveIndex]?.kind === 'text'
      ? lastLiveIndex
      : -1
  const chatModel: ChatModel = {
    id: model,
    label: model === 'hermes-agent' ? 'Default model' : displayModelName(model),
  }

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, pending, liveProgress, liveSegments?.length])

  // Opening the agent inspector narrows the chat and reflows the text. Keep
  // the viewport anchored to the bottom while the reader is already there.
  useLayoutEffect(() => {
    const viewport = scrollRef.current
    if (!viewport) return
    const keepAtBottom = () => {
      if (followLatest.current) viewport.scrollTop = viewport.scrollHeight
    }
    const observer = new ResizeObserver(keepAtBottom)
    observer.observe(viewport)
    if (threadRef.current) observer.observe(threadRef.current)
    return () => observer.disconnect()
  }, [])

  const shownMessages = useMemo(
    () =>
      messages.flatMap((message) => {
        if (message.role !== 'assistant') return [message]
        const blocks = message.blocks.filter((block) => block.kind !== 'tool')
        return blocks.length ? [{ ...message, blocks }] : []
      }),
    [messages],
  )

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
          <AgentAvatar agent={agent} size={20} />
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

      <div
        className="chat-scroll"
        ref={scrollRef}
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget
          followLatest.current =
            scrollHeight - scrollTop - clientHeight < 48
        }}
      >
        <div
          className={`chat-thread${messages.length === 0 ? ' is-empty' : ''}`}
          ref={threadRef}
          style={bubbleTone}
          aria-live="polite"
        >
              {loadingHistory && messages.length === 0 ? (
                <ChatLoadingSkeleton />
              ) : null}
              {!loadingHistory && messages.length === 0 ? (
                <div className="chats-empty">
                  <span className="chats-empty-mark">
                    {agent ? (
                      <AgentAvatar agent={agent} size={132} />
                    ) : null}
                  </span>
                  <h2>No messages yet</h2>
                </div>
              ) : null}

              {shownMessages.map((message) => {
                const reaction = reactions?.[message.id]
                const removeReaction = reaction
                  ? () => onReactMessage?.(message.id, reaction.emoji)
                  : undefined
                if (message.role === 'user') {
                  return (
                    <UserMessage
                      key={message.id}
                      replyTo={message.replyTo}
                      reaction={reaction}
                      onReactionClick={removeReaction}
                      onContextMenu={(event) => messageMenu.open(event, message)}
                    >
                      {message.attachments?.length ? (
                        <AttachmentChips
                          items={message.attachments}
                          onOpen={onOpenAttachment}
                        />
                      ) : null}
                      {message.blocks
                        .map((block) =>
                          block.kind === 'text' ? block.text : '',
                        )
                        .join('\n')}
                    </UserMessage>
                  )
                }

                const content = message.blocks.filter(
                  (block) => block.kind !== 'tool',
                )
                if (!content.length) return null

                return (
                  <AssistantMessage
                    key={message.id}
                    name={assistantName}
                    time={message.time}
                    reaction={reaction}
                    onReactionClick={removeReaction}
                    onContextMenu={(event) => messageMenu.open(event, message)}
                  >
                    {content.map((block, index) => {
                      if (block.kind === 'text') {
                        return <ReplyText key={index} text={block.text} arriving={(message.receivedAt ?? 0) > openedAt} />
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
                )
              })}

              {agentChat
                ? liveSegments?.map((segment, index) => {
                    if (segment.kind === 'activity') return null
                    if (segment.kind === 'text') {
                      if (!segment.text.trim() || index === streamingTextIndex) {
                        return null
                      }
                      return (
                        <AssistantMessage
                          key={`live-${index}`}
                          name={assistantName}
                        >
                          <ReplyText text={segment.text} arriving />
                        </AssistantMessage>
                      )
                    }
                    return (
                      <AssistantMessage
                        key={`live-${index}`}
                        name={assistantName}
                      >
                        <CodeBlock
                          language={segment.language}
                          code={segment.code}
                        />
                      </AssistantMessage>
                    )
                  })
                : null}

          {pending ? (
            agentChat && agent ? (
              <div
                className="agent-status-line"
                role="status"
              >
                <AgentAvatar agent={agent} activity={liveActivity} size={32} />
                <span className="agent-task-label">{AGENT_STATUS[liveActivity.status].label}</span>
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
            showModel={false}
            changingModel={false}
            refreshingModels={false}
            blocked={pending || busyElsewhere}
            autoFocus={false}
            pending={pending}
            stopping={false}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(undefined)}
            onModelChange={(choice) => onModelChange?.(choice.id)}
            onSend={(text) => {
              if (pending || busyElsewhere) return
              const payload = composerPayload(text, attachments)
              if (!payload) return
              onSend(payload.text, replyTo, payload.files)
              setDraft('')
              setAttachments([])
              setReplyTo(undefined)
            }}
            onStop={() => onStop?.()}
            onOpenAttachment={onOpenAttachment}
          />
        </div>
      </div>

      <MessageMenu
        state={messageMenu.state}
        assistantName={assistantName}
        reaction={messageMenu.state ? reactions?.[messageMenu.state.message.id] : undefined}
        onReact={(message, emoji) => onReactMessage?.(message.id, emoji)}
        onReply={setReplyTo}
        onClose={messageMenu.close}
      />
    </>
  )
}
