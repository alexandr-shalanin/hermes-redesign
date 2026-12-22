import { VaultCard } from './VaultCard'
import type { VaultPrompt } from '../lib/serverVault'
import { lazy, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { UsersRound, Settings2, ChevronLeft, Ellipsis, PanelRight, CircleAlert, X } from 'lucide-react'
import { IconButton } from '../ui/IconButton'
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
import { AgentFileCard, ArtifactCard } from './ArtifactViewer'
import { IncomingReceipt, MessageReceipt } from './AgentMessages'
import { MESSAGE_FENCE } from '../lib/agentMessages'
import { PRODUCT_FENCE } from '../lib/products'
import { ProductCarousel } from './ProductCarousel'
import type { HtmlArtifact } from '../lib/artifacts'
import { isShortImageCaption } from '../lib/agentMedia'
import { AgentImageGallery } from './AgentImages'
import type { HermesEndpoint } from '../lib/hermes'
import type { MessageSegment } from './chatGroups'
import { CustomThemeContext } from '../lib/customThemes'
import { formatClock, formatSessionTime } from '../lib/hermes'
import { displayModelName } from '../lib/models'
import { MessageMenu, useMessageMenu, quoteFromMessage } from './MessageMenu'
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
  group?: { members: Agent[]; lead: string; mode: 'normal' | 'discussion'; progress?: string; notice?: string; onStop: () => void }
  title: string
  agent?: Agent
  agentActivity?: AgentActivity
  agentChat?: boolean
  onBack?: () => void
  unreadCount?: number
  detailsOpen?: boolean
  onConnect?: () => void
  messages: ChatMessage[]
  draft: string
  onDraftChange: (value: string) => void
  pending: boolean
  liveSegments?: MessageSegment[]
  liveMessageId?: string
  vaultPrompt?: VaultPrompt
  approvals?: ApprovalRequest[]
  onApprovalRespond?: (request: ApprovalRequest, choice: ApprovalChoice, reason?: string) => Promise<void>
  loadingHistory?: boolean
  busyElsewhere?: boolean
  model: string
  modelGroups?: ModelGroup[]
  actionError?: string
  onDismissError?: () => void
  reactions?: Record<string, MessageReaction>
  onReactMessage?: (id: string, emoji: string) => void
  onOpenAgent?: () => void
  onModelChange?: (model: string) => void
  onSend: (text: string, replyTo?: MessageQuote, files?: File[]) => void
  onSteer?: (text: string, replyTo?: MessageQuote) => Promise<boolean>
  onStartCall?: () => void
  onOpenAttachment?: (item: ChatAttachment, items?: ChatAttachment[]) => void
  imageSessionId?: string
  onOpenArtifact?: (artifact: HtmlArtifact) => void
  imageEndpoint?: HermesEndpoint | null
  imageProfile?: string
}

export function ChatView({
  group,
  title,
  agent,
  agentActivity,
  agentChat = false,
  onBack, unreadCount,
  detailsOpen,
  onConnect,
  messages,
  draft,
  onDraftChange,
  pending,
  liveSegments,
  liveMessageId,
  vaultPrompt,
  approvals = [],
  onApprovalRespond,
  loadingHistory = false,
  busyElsewhere = false,
  model,
  modelGroups,
  actionError,
  onDismissError,
  reactions,
  onReactMessage,
  onOpenAgent,
  onModelChange,
  onSend,
  onSteer,
  onStartCall,
  onOpenAttachment,
  onOpenArtifact, imageSessionId,
  imageEndpoint,
  imageProfile,
}: ChatViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [openedAt] = useState(() => performance.now())
  const threadRef = useRef<HTMLDivElement>(null)
  const followLatest = useRef(true)
  const assistantName = agent?.name ?? 'Hermes'
  const [attachments, setAttachments] = useState<File[]>([])
  const [replyTo, setReplyTo] = useState<MessageQuote>()
  const messageMenu = useMessageMenu()
  function reply(quote:MessageQuote){
    setReplyTo(quote)
    scrollRef.current?.parentElement?.querySelector('textarea')?.focus({preventScroll:true})
  }
  function gestures(message:ChatMessage){
    if(!onBack) return {}
    return {
      onQuickReply:()=>reply(quoteFromMessage(message,assistantName)),
      onHold:(x:number,y:number)=>messageMenu.openAt(message,x-112,y>200?y-172:y+14),
    }
  }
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
          : segment.kind === 'artifact'
            ? segment.artifact.html.length
            : 0),
    0,
  ) ?? 0
  const chatModel: ChatModel = {
    id: model,
    label: model === 'hermes-agent' ? 'Default model' : displayModelName(model),
  }

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, pending, liveProgress, liveSegments?.length, approvals.length, vaultPrompt?.id])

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
        return blocks.length || message.handoff || message.attachments?.length || message.images?.length
          ? [{ ...message, blocks }]
          : []
      }),
    [messages],
  )

  const threadItems: ReactNode[] = []
  shownMessages.forEach((message, index) => {
    const timestamp = message.timestamp
    const previous = shownMessages[index - 1]?.timestamp
    if (timestamp && (!previous || timestamp - previous >= 1800 ||
        new Date(timestamp * 1000).toDateString() !== new Date(previous * 1000).toDateString())) {
      const day = formatSessionTime(timestamp)
      const clock = formatClock(timestamp)
      threadItems.push(
        <time key={`time-${message.id}`} className="conversation-time" dateTime={new Date(timestamp * 1000).toISOString()}>
          {day === clock ? clock : `${day} · ${clock}`}
        </time>,
      )
    }
    if (message.call) {
      threadItems.push(<CallSummary key={message.id} durationMs={message.call.durationMs} />)
      return
    }
    const reaction = reactions?.[message.id]
    const removeReaction = reaction
      ? () => onReactMessage?.(message.id, reaction.emoji)
      : undefined
    if (message.role === 'user' && message.fromAgent) {
      threadItems.push(<IncomingReceipt key={message.id} sender={message.fromAgent} />)
      return
    }
    if (message.role === 'user') {
      threadItems.push(
        <UserMessage
          key={message.id}
          id={`chat-prompt-${message.id}`}
          replyTo={message.replyTo}
          reaction={reaction}
          onReactionClick={removeReaction}
          {...gestures(message)} onContextMenu={(event) => onBack && matchMedia("(pointer:coarse)").matches ? event.preventDefault() : messageMenu.open(event, message)}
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

    const content = message.blocks.filter((block) => block.kind === 'text' || block.kind === 'code')
    const products = message.blocks.flatMap(block => block.kind === 'products' ? [block.items] : [])
    const artifacts = message.blocks.flatMap((block) => block.kind === 'artifact' ? [block.artifact] : [])
    const images = message.images ?? []
    const arriving = (message.receivedAt ?? 0) > openedAt
    const files = message.attachments?.length || artifacts.length ? (
      <>
        {message.attachments?.map((item, index) => (
          <AgentFileCard
            key={`${item.name}:${item.size}:${index}`}
            item={item}
            onOpen={onOpenAttachment ? (file) => onOpenAttachment(file) : undefined}
          />
        ))}
        {artifacts.map((artifact, index) => (
          <ArtifactCard key={`${artifact.name}:${index}`} artifact={artifact.path ? {
            ...artifact, profile: message.authorProfile ?? imageProfile, sessionId: artifact.sessionId ?? imageSessionId,
          } : artifact} onOpen={onOpenArtifact} />
        ))}
      </>
    ) : undefined
    const gallery = images.length ? (
      <AgentImageGallery images={images} endpoint={imageEndpoint} profile={message.authorProfile ?? imageProfile} />
    ) : undefined
    const replyText = content
      .map((block) => block.kind === 'text' ? block.text : '')
      .filter(Boolean)
      .join('\n\n')
    const captionImages = Boolean(gallery) && isShortImageCaption(replyText)
    if (content.length || files || gallery) threadItems.push(
      <AssistantMessage
        key={message.id}
        name={message.author ?? assistantName}
        time={message.time}
        reaction={reaction}
        onReactionClick={removeReaction}
        {...gestures(message)} onContextMenu={(event) => onBack && matchMedia("(pointer:coarse)").matches ? event.preventDefault() : messageMenu.open(event, message)}
        above={captionImages ? gallery : undefined}
        below={gallery && !captionImages ? gallery : undefined}
        footer={files}
      >
        {message.author && <strong className="group-author">{message.author}</strong>}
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
    if (message.handoff) threadItems.push(
      <MessageReceipt key={message.id + '-receipt'} id={message.id} message={message.handoff} />,
    )
    products.forEach((items, index) => {
      threadItems.push(
        <ProductCarousel key={message.id + '-products-' + index} items={items} />,
      )
    })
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
      const visibleText = segment.kind === 'text'
        ? segment.text.split(PRODUCT_FENCE, 1)[0].split(MESSAGE_FENCE, 1)[0].replace(/^\s*(?:MEDIA:|::preview\{).*$/gim, '')
        : ''
      if (segment.kind === 'text' && !visibleText.trim()) return
      // Keep the live bubble key aligned with the stored split reply id so the
      // markdown/reveal component stays mounted when a turn finishes.
      const key = liveMessageId
        ? `${liveMessageId}-reply-${itemNumber}`
        : `live-${index}`
      threadItems.push(
        <AssistantMessage
          key={key}
          name={assistantName}
          footer={segment.kind === 'artifact'
            ? <ArtifactCard artifact={segment.artifact} onOpen={onOpenArtifact} />
            : undefined}
        >
          {group && agent && <strong className="group-author">{agent.name}</strong>}
          {segment.kind === 'text'
            ? [
                <ReplyText
                  key={0}
                  text={visibleText}
                  streaming={index === liveSegments.length-1}
                  arriving={!customTheme}
                />,
              ]
            : segment.kind === 'artifact'
              ? null
              : [<CodeBlock key={0} language={segment.language} code={segment.code} />]}
        </AssistantMessage>,
      )
    })
  }

  return (
    <>
      {group ? (
        <header className="conversation-head group-head">
          {onBack && <button className="float-control roster-back" aria-label="Show groups" onClick={onBack}><ChevronLeft size={25}/></button>}
          <button type="button" className="chat-head-agent" disabled={pending} onClick={onOpenAgent}>
            <UsersRound size={20} /><span className="chat-pill-name">{title}</span>
            <small className="group-mode-label">{group.mode === 'discussion' ? 'Discussion' : 'Lead · ' + (group.members.find(m => m.id === group.lead)?.name ?? '—')}</small>
          </button>
          {pending ? <button className="group-stop" onClick={group.onStop}>Stop</button> :
            <IconButton small label="Edit group" title="Edit group" onClick={onOpenAgent}><Settings2 size={18}/></IconButton>}
        </header>
      ) : agentChat && agent && onOpenAgent ? (
        <header className="conversation-head" data-tauri-drag-region>
          {onBack && <button className="float-control roster-back" aria-label="Show agents" onClick={onBack}>
            <ChevronLeft size={25}/>{!!unreadCount && <span>{unreadCount}</span>}
          </button>}
          <button type="button" className="chat-head-agent" aria-expanded={detailsOpen} onClick={onOpenAgent}>
            <AgentAvatar agent={agent} size={26} />
            <span className="chat-pill-name">{title}</span>
            <ModelMark model={agent.currentModel} />
          </button>
          <IconButton
            small
            label={detailsOpen ? 'Hide agent details' : 'Show agent details'}
            active={detailsOpen}
            onClick={onOpenAgent}
          >
            {onBack ? <Ellipsis size={23}/> : <PanelRight size={17} strokeWidth={1.6} />}
          </IconButton>
        </header>
      ) : (
        <header className="chat-head">
          <h1 className="t-h2">{title}</h1>
        </header>
      )}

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
              {group && !messages.length ? (
                <div className="chats-empty group-empty">
                  <div>{group.members.map(member => <AgentAvatar key={member.id} agent={member} size={56} />)}</div>
                  <h2>{title}</h2>
                  <p>{group.members.map(member => member.name).join(' → ')}</p>
                  <p>{group.mode === 'discussion' ? 'Agents discuss the task in two rounds.' : 'Only the lead reports back.'} Mention @name for a direct reply.</p>
                </div>
              ) : !loadingHistory && messages.length === 0 && customTheme === 'command-98' ? (
                <CommandIntro agent={title} />
              ) : !loadingHistory && messages.length === 0 ? (
                <div className="chats-empty">
                  <span className="chats-empty-mark">
                    {agent ? (
                      <AgentAvatar agent={agent} size={76} />
                    ) : null}
                  </span>
                  <h2>{title}</h2>
                  {agent?.role && <p>{agent.role}</p>}
                  {onConnect && <button className="chats-retry" type="button" onClick={onConnect}>Connect to Hermes</button>}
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
                <span className="agent-task-label">{group?.progress ?? AGENT_STATUS[liveActivity.status].label}</span>
              </div>
            ) : (
              <Streaming />
            )
          ) : null}

          {vaultPrompt && <VaultCard key={vaultPrompt.id} prompt={vaultPrompt} />}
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
          {group?.notice && <p className="group-progress" role="status">{group.notice}</p>}
          {actionError ? (
            <div className="chats-error chats-action-error" role="alert">
              <CircleAlert size={16} />
              <p>{actionError}</p>
              <IconButton small label="Dismiss error" onClick={onDismissError}><X size={15} /></IconButton>
            </div>
          ) : null}
          {vaultPrompt && <small className="vault-compose-note">
            {navigator.language.startsWith('ru')
              ? 'Чтобы отправить сообщение, завершите или отмените запрос выше.'
              : 'Complete or cancel the request above to send a message.'}
          </small>}
          <ChatComposer
            mobile={Boolean(onBack)}
            members={group?.members}
            recipient={title}
            previous={customTheme === 'command-98' ? previousRequest(messages) : undefined}
            value={draft}
            onChange={onDraftChange}
            attachments={attachments}
            onFilesChange={setAttachments}
            model={chatModel}
            modelGroups={modelGroups ?? []}
            showOrchestrator={false}
            showModel={false}
            changingModel={false}
            refreshingModels={false}
            blocked={busyElsewhere || Boolean(vaultPrompt)}
            autoFocus={customTheme === 'command-98'}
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
              onDraftChange('')
              setAttachments([])
              setReplyTo(undefined)
            }}
            onSteer={onSteer
              ? async (text) => {
                  const accepted = await onSteer(text, replyTo)
                  if (accepted) {
                    onDraftChange('')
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
        assistantName={messageMenu.state?.message.author ?? assistantName}
        reaction={messageMenu.state ? reactions?.[messageMenu.state.message.id] : undefined}
        onReact={(message, emoji) => onReactMessage?.(message.id, emoji)}
        onReply={reply}
        onClose={messageMenu.close}
      />
    </>
  )
}
