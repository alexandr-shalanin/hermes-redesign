import { StepHistory, TurnProgress } from './TurnProgress'
import { windowsDesktop } from '../lib/windowsChat'
import type { ChatRun } from './data'
import { uiText } from '../lib/language'
import { lazy, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import {
  AssistantMessage,
  ChatLoadingSkeleton,
  CodeBlock,
  Streaming,
  UserMessage,
} from '../ui/Chat'
import { ApprovalStack } from './ApprovalCard'
import type { ApprovalChoice, ApprovalRequest } from '../lib/approvals'
import { CommandIntro, previousRequest } from './CommandIntro'
import { ChatComposer } from './ChatComposer'
import { AttachmentChips } from './FileAttachment'
import { composerPayload } from './attachments'
import { ModelMark } from './ModelMark'
import { AgentAvatar } from './AgentAvatar'
import { CallSummary } from './CallSummary'
import { AGENT_STATUS, isWorking } from './agentStatus'
import type { AgentActivity } from './agentStatus'
import { agentBubbleTone } from './agentLook'
import type { MessageSegment } from './chatGroups'
import { CustomThemeContext } from '../lib/customThemes'
import { displayModelName } from '../lib/models'
import { MessageMenu, useMessageMenu } from './MessageMenu'
import type { Agent, ChatAttachment, ChatMessage, ChatModel, MessageQuote, MessageReaction, ModelGroup } from './data'

const ChatMarkdown = lazy(() => import('./ChatMarkdown'))

function ReplyText({
  text,
  arriving,
  streaming,
}: {
  text: string
  arriving?: boolean
  streaming?: boolean
}) {
  return (
    <Suspense fallback={<div className="chats-markdown chats-markdown-fallback">{text}</div>}>
      <ChatMarkdown text={text} arriving={arriving} streaming={streaming} />
    </Suspense>
  )
}

interface ChatViewProps {
  title: string
  agent?: Agent
  agentActivity?: AgentActivity
  agentChat?: boolean
  messages: ChatMessage[]
  draft: string
  onDraftChange: (value: string) => void
  pending: boolean
  run?: ChatRun
  quick?: boolean
  onToggleQuick?: () => void
  liveSegments?: MessageSegment[]
  liveMessageId?: string
  approvals?: ApprovalRequest[]
  onApprovalRespond?: (request: ApprovalRequest, choice: ApprovalChoice, reason?: string) => Promise<void>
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
  stopping?: boolean
  onSteer?: (text: string, replyTo?: MessageQuote) => Promise<boolean>
  onStartCall?: () => void
  onOpenAttachment?: (item: ChatAttachment, items?: ChatAttachment[]) => void
}

export function ChatView({
  title,
  agent,
  agentActivity,
  agentChat = false,
  messages,
  draft,
  onDraftChange,
  pending,
  liveSegments,
  run,
  quick,
  onToggleQuick,
  liveMessageId,
  approvals = [],
  onApprovalRespond,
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
  stopping,
  onSteer,
  onStartCall,
  onOpenAttachment,
}: ChatViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [openedAt] = useState(() => performance.now())
  const threadRef = useRef<HTMLDivElement>(null)
  const followLatest = useRef(true)
  const assistantName = agent?.name ?? 'Hermes'
  const [attachments, setAttachments] = useState<File[]>([])
  const [replyTo, setReplyTo] = useState<MessageQuote>()
  const messageMenu = useMessageMenu()
  const customTheme = useContext(CustomThemeContext)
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
  // Messenger-style agents keep the live text behind the status orb and finish
  // as one bubble. Custom themes stream the answer with their chat reveal.
  const lastLiveIndex = liveSegments ? liveSegments.length - 1 : -1
  const streamingTextIndex =
    pending && !windowsDesktop && !customTheme && lastLiveIndex >= 0 && liveSegments?.[lastLiveIndex]?.kind === 'text'
      ? lastLiveIndex
      : -1
  const chatModel: ChatModel = {
    id: model,
    label: model === 'hermes-agent' ? 'Default model' : displayModelName(model),
  }

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, pending, liveProgress, liveSegments?.length, approvals.length])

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
        if (message.call) return [message]
        if (message.role !== 'assistant') return [message]
        const blocks = message.blocks.filter((block) => block.kind !== 'tool')
        return blocks.length || message.run?.steps?.length ? [{ ...message, blocks }] : []
      }),
    [messages],
  )

  const threadItems: ReactNode[] = []
  shownMessages.forEach((message) => {
    if (message.call) {
      threadItems.push(<CallSummary key={message.id} durationMs={message.call.durationMs} />)
      return
    }
    const reaction = reactions?.[message.id]
    const removeReaction = reaction
      ? () => onReactMessage?.(message.id, reaction.emoji)
      : undefined
    if (message.role === 'user') {
      threadItems.push(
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
            .map((block) => (block.kind === 'text' ? block.text : ''))
            .join('\n')}
        </UserMessage>,
      )
      return
    }

    const content = message.blocks.filter((block) => block.kind !== 'tool')
    if (!content.length && !message.run?.steps?.length) return
    const arriving = (message.receivedAt ?? 0) > openedAt
    threadItems.push(
      <AssistantMessage
        key={message.id}
        name={assistantName}
        time={message.time}
        reaction={reaction}
        onReactionClick={removeReaction}
        onContextMenu={(event) => messageMenu.open(event, message)}
      >
        {message.quick && <small className="win-quick-note">{uiText('Quick reply')} · {uiText('This PC')}</small>}
        <StepHistory steps={message.run?.steps} />
        {content.map((block, index) => {
          if (block.kind === 'text') {
            return <ReplyText key={index} text={block.text} arriving={arriving} />
          }
          return (
            <CodeBlock
              key={index}
              language={block.language}
              code={block.code}
            />
          )
        })}
      </AssistantMessage>,
    )
  })

  if (agentChat && liveSegments) {
    let segmentNumber = 0
    liveSegments.forEach((segment, index) => {
      if (segment.kind === 'user') {
        const user = segment.message
        const userText = user.blocks
          .map((block) => block.kind === 'text' ? block.text : '')
          .filter(Boolean)
          .join('\n\n')
        threadItems.push(
          <UserMessage
            key={`live-user-${user.id}`}
            id={`chat-prompt-${user.id}`}
            replyTo={user.replyTo}
          >
            {user.attachments?.length ? (
              <AttachmentChips items={user.attachments} onOpen={onOpenAttachment} />
            ) : null}
            {userText}
          </UserMessage>,
        )
        return
      }
      if (segment.kind === 'activity') return
      if (segment.kind === 'text' && !segment.text.trim()) return
      const itemNumber = segmentNumber
      segmentNumber += 1
      if (segment.kind === 'text' && index === streamingTextIndex) return
      // Keep the live bubble key aligned with the stored split reply id so the
      // markdown/reveal component stays mounted when a turn finishes.
      const key = liveMessageId
        ? `${liveMessageId}-reply-${itemNumber}`
        : `live-${index}`
      threadItems.push(
        <AssistantMessage key={key} name={assistantName}>
          {segment.kind === 'text'
            ? [
                <ReplyText
                  key={0}
                  text={segment.text}
                  streaming={windowsDesktop || Boolean(customTheme)}
                  arriving={!customTheme}
                />,
              ]
            : [<CodeBlock key={0} language={segment.language} code={segment.code} />]}
        </AssistantMessage>,
      )
    })
  }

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
          <ModelMark model={agent.currentModel} />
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
              {!loadingHistory && messages.length === 0 && customTheme === 'command-98' ? (
                <CommandIntro agent={title} />
              ) : !loadingHistory && messages.length === 0 ? (
                <div className="chats-empty">
                  <span className="chats-empty-mark">
                    {agent ? (
                      <AgentAvatar agent={agent} size={132} />
                    ) : null}
                  </span>
                  <h2>{uiText("No messages yet")}</h2>
                </div>
              ) : null}

              {threadItems}

          {pending ? (
            agentChat && agent ? (
              <div
                className="agent-status-line"
                role="status"
              >
                <AgentAvatar agent={agent} activity={liveActivity} size={32} />
                {run ? <TurnProgress run={run} /> :
                  <span className="agent-task-label">{uiText(AGENT_STATUS[liveActivity.status].label)}</span>}
              </div>
            ) : (
              <Streaming />
            )
          ) : null}

          <ApprovalStack
            requests={approvals}
            onRespond={(request, choice, reason) =>
              onApprovalRespond
                ? onApprovalRespond(request, choice, reason)
                : Promise.reject(new Error('Approvals are unavailable in this view.'))
            }
          />
        </div>
      </div>

      <div className="chat-foot" style={bubbleTone}>
        <div className="chat-compose">
          {modelNote ? <p className="chat-model-note">{modelNote}</p> : null}
          <ChatComposer
            previous={customTheme === 'command-98' ? previousRequest(messages) : undefined}
            value={draft}
            onChange={onDraftChange}
            attachments={attachments}
            onFilesChange={setAttachments}
            model={chatModel}
            modelGroups={modelGroups ?? []}
            showOrchestrator={false}
            showModel={false}
            quick={quick}
            onToggleQuick={onToggleQuick}
            changingModel={false}
            refreshingModels={false}
            blocked={busyElsewhere}
            autoFocus={customTheme === 'command-98'}
            pending={pending}
            stopping={Boolean(stopping)}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(undefined)}
            onModelChange={(choice) => onModelChange?.(choice.id)}
            onSend={(text) => {
              if (pending || busyElsewhere) return
              const payload = composerPayload(text, attachments)
              if (!payload) return
              onSend(payload.text, replyTo, payload.files)
              onDraftChange('')
              setAttachments([])
              setReplyTo(undefined)
            }}
            onStop={onStop}
            onSteer={onSteer
              ? async (text) => {
                  const accepted = await onSteer(text, replyTo)
                  if (accepted) {
                    if (!windowsDesktop) onDraftChange('')
                    setAttachments([])
                    setReplyTo(undefined)
                  }
                  return accepted
                }
              : undefined}
            onStartCall={onStartCall}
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
