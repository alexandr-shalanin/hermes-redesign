import { lazy, memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { ArrowDown, Check, CircleAlert, PanelRight, Paperclip, Pencil, Plus, Square, SquareTerminal, Workflow, X } from 'lucide-react'
import type { ContextUsage } from '../lib/hermes'
import { getUiScale } from '../lib/useAppearance'
import type { Wallpaper } from '../lib/useWallpapers'
import { HermesMark } from '../ui/HermesMark'
import { AssistantMessage, CodeBlock, CopySwapIcon, Streaming, UserMessage } from '../ui/Chat'
import { AttachmentChips } from './FileAttachment'
import { IconButton } from '../ui/IconButton'
import { ChatActions } from './ChatActions'
import { ChatComposer } from './ChatComposer'
import { ChatSearchDialog } from './ChatSearchDialog'
import { mergeToolOnlyMessages, splitMessageParts } from './chatGroups'
import { MessageMenu, useMessageMenu } from './MessageMenu'
import { ToolRun, toolIcon } from './ToolRun'
import { ContextMeter } from './ContextMeter'
import { demoContext } from './chatDemo'
import type { Chat, ChatAttachment, ChatMessage, ChatModel, MessageQuote, MessageReaction, ChatRun, ChatRunResult, ModelGroup } from './data'
import { collectChatPrompts, collectChatTopics, TopicRail } from './PromptNavigation'
import { WallpaperImage } from './WallpaperImage'

const ChatMarkdown = lazy(() => import('./ChatMarkdown'))
const stageIcons: Partial<Record<ChatRun['stage'], typeof Pencil>> = {
  'Uploading files': Paperclip,
  'Consulting models': Workflow,
  'Combining responses': Workflow,
  Writing: Pencil,
  Stopping: Square,
}

function ReplyText({ text, streaming }: { text: string; streaming?: boolean }) {
  return (
    <Suspense fallback={<div className="chats-markdown chats-markdown-fallback">{text}</div>}>
      <ChatMarkdown text={text} streaming={streaming} />
    </Suspense>
  )
}

function ReplyActions({
  text = '',
  time,
  reaction,
  onRemoveReaction,
}: {
  text?: string
  time?: string
  reaction?: MessageReaction
  onRemoveReaction?: () => void
}) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const timer = useRef(0)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setFailed(false)
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopied(false)
      setFailed(true)
    }
  }

  if (!text && !time && !reaction) return null

  return (
    <div className="chats-reply-actions">
      {reaction ? (
        onRemoveReaction ? (
          <button
            type="button"
            key={reaction.emoji}
            className="msg-reaction is-inline is-removable"
            aria-label={`${reaction.by === 'assistant' ? 'Agent' : 'You'} reacted with ${reaction.emoji}. Remove reaction.`}
            title="Remove reaction"
            onClick={(event) => {
              event.stopPropagation()
              onRemoveReaction()
            }}
          >
            <span className="msg-reaction-emoji">{reaction.emoji}</span>
          </button>
        ) : (
          <span
            className="msg-reaction is-inline"
            key={reaction.emoji}
            role="img"
            aria-label={`${reaction.by === 'assistant' ? 'Agent' : 'You'} reacted with ${reaction.emoji}`}
          >
            <span className="msg-reaction-emoji">{reaction.emoji}</span>
          </span>
        )
      ) : null}
      {text ? (
        <IconButton
          small
          label={copied ? 'Copied' : failed ? 'Copy unavailable' : 'Copy reply'}
          title="Copy reply"
          onClick={() => void copy()}
        >
          <CopySwapIcon copied={copied} />
        </IconButton>
      ) : null}
      {time ? <span className="chats-reply-time tnum" tabIndex={text ? undefined : 0}>{time}</span> : null}
    </div>
  )
}

function formatDuration(ms: number) {
  const seconds = Math.max(0, ms / 1_000)
  if (seconds < 10) return `${seconds.toFixed(1)}s`
  if (seconds < 60) return `${Math.floor(seconds)}s`
  return `${Math.floor(seconds / 60)}m ${Math.floor(seconds % 60)}s`
}

function WorkingStatus({ run }: { run: ChatRun }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 250)
    return () => window.clearInterval(timer)
  }, [])
  const Icon = run.stage === 'Using tool' && run.tool ? toolIcon(run.tool) : stageIcons[run.stage] ?? SquareTerminal

  return (
    <div className="chats-run-status is-working">
      <Icon size={15} strokeWidth={1.55} aria-hidden="true" />
      <span className="chats-live-label" role="status">
        <span key={run.stage === 'Using tool' ? run.tool : run.stage} className="chats-live-reveal">
          <span className="chats-live-text">
            {run.stage === 'Using tool' && run.tool ? `Using ${run.tool}` : `${run.stage}…`}
            {run.stage === 'Consulting models' && run.references ? ` ${run.references.done}/${run.references.total}` : null}
          </span>
        </span>
      </span>
      <span className="chats-run-time" aria-label="Elapsed time">{formatDuration(now - run.startedAt)}</span>
    </div>
  )
}

function FinishedStatus({ run }: { run: ChatRunResult }) {
  const Icon = run.status === 'Completed' ? Check : run.status === 'Stopped' ? Square : CircleAlert
  return (
    <div className="chats-run-status">
      <Icon size={13} strokeWidth={1.6} />
      <span>{run.status}</span>
      <span className="chats-run-time">{formatDuration(run.durationMs)}</span>
    </div>
  )
}

const ThreadMessage = memo(function ThreadMessage({
  message,
  reaction,
  onReactMessage,
  onOpenAttachment,
  onOpenMenu,
}: {
  message: ChatMessage
  reaction?: MessageReaction
  onReactMessage?: (id: string, emoji: string) => void
  onOpenAttachment?: (item: ChatAttachment, items?: ChatAttachment[]) => void
  onOpenMenu?: (event: ReactMouseEvent<HTMLDivElement>, message: ChatMessage) => void
}) {
  const text = message.blocks
    .map((block) => block.kind === 'text' ? block.text : block.kind === 'code' ? block.code : '')
    .filter(Boolean)
    .join('\n\n')

  if (message.role === 'user') {
    return (
      <UserMessage
        id={`chat-prompt-${message.id}`}
        replyTo={message.replyTo}
        reaction={reaction}
        onReactionClick={
          reaction
            ? () => onReactMessage?.(message.id, reaction.emoji)
            : undefined
        }
        onContextMenu={onOpenMenu ? (event) => onOpenMenu(event, message) : undefined}
      >
        {message.attachments?.length ? (
          <AttachmentChips items={message.attachments} onOpen={onOpenAttachment} />
        ) : null}
        {text}
      </UserMessage>
    )
  }
  if (message.error) {
    return (
      <div onContextMenu={onOpenMenu ? (event) => onOpenMenu(event, message) : undefined}>
        {message.run ? <FinishedStatus run={message.run} /> : null}
        <div className="chats-error" role="alert"><CircleAlert size={16} />{text}</div>
        <ReplyActions
          time={message.time}
          reaction={reaction}
          onRemoveReaction={
            reaction
              ? () => onReactMessage?.(message.id, reaction.emoji)
              : undefined
          }
        />
      </div>
    )
  }

  const { tools, content } = splitMessageParts(message.blocks)

  return (
    <AssistantMessage
      name={null}
      activity={tools.length ? <ToolRun tools={tools} /> : undefined}
      onContextMenu={onOpenMenu ? (event) => onOpenMenu(event, message) : undefined}
    >
      {message.run ? <FinishedStatus run={message.run} /> : null}
      {content.map((block, index) => {
        if (block.kind === 'text') return <ReplyText key={index} text={block.text} />
        return <CodeBlock key={index} language={block.language} code={block.code} />
      })}
      <ReplyActions
        text={text}
        time={message.time}
        reaction={reaction}
        onRemoveReaction={
          reaction
            ? () => onReactMessage?.(message.id, reaction.emoji)
            : undefined
        }
      />
    </AssistantMessage>
  )
})

interface ChatsViewProps {
  wallpaper?: Wallpaper
  title: string
  project?: string
  isNew: boolean
  preview: boolean
  sidebarOpen: boolean
  workspaceOpen: boolean
  searchOpen: boolean
  chats: (Chat & { project?: string })[]
  context?: ContextUsage
  messages: ChatMessage[]
  run?: ChatRun
  busyElsewhere: boolean
  loadingHistory: boolean
  historyError?: string
  actionError: string
  model: ChatModel
  modelGroups: ModelGroup[]
  changingModel: boolean
  refreshingModels: boolean
  liveText?: string
  liveTools?: { name: string; result?: string; duration?: string }[]
  reactions?: Record<string, MessageReaction>
  onReactMessage?: (id: string, emoji: string) => void
  draft: string
  attachments: File[]
  onDraftChange: (value: string) => void
  onFilesChange: (files: File[]) => void
  onDictation: (text: string) => void
  transcribe?: (recording: Blob, signal: AbortSignal) => Promise<string>
  onCloseSearch: () => void
  onToggleWorkspace: () => void
  onSelectChat: (id: string) => void
  onInspectContext?: () => Promise<void>
  onNewChat: () => void
  onRename: () => void
  onFork: () => void
  onDelete: () => void
  onDismissError: () => void
  onRetryHistory: () => void
  onModelChange: (model: ChatModel) => void
  onRefreshModels?: () => void
  onSend: (text: string, replyTo?: MessageQuote) => void
  onStop: () => void
  onOpenAttachment?: (item: ChatAttachment, items?: ChatAttachment[]) => void
}

export function ChatsView({
  wallpaper,
  title,
  project,
  isNew,
  preview,
  sidebarOpen,
  workspaceOpen,
  searchOpen,
  chats,
  context,
  messages,
  run,
  busyElsewhere,
  loadingHistory,
  historyError,
  actionError,
  model,
  modelGroups,
  changingModel,
  refreshingModels,
  liveText,
  liveTools,
  reactions,
  onReactMessage,
  draft,
  attachments,
  onDraftChange,
  onFilesChange,
  onDictation,
  transcribe,
  onCloseSearch,
  onToggleWorkspace,
  onSelectChat,
  onInspectContext,
  onNewChat,
  onRename,
  onFork,
  onDelete,
  onDismissError,
  onRetryHistory,
  onModelChange,
  onRefreshModels,
  onSend,
  onStop,
  onOpenAttachment,
}: ChatsViewProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)
  const followLatest = useRef(true)
  const [awayFromLatest, setAwayFromLatest] = useState(false)
  const [hasOverflow, setHasOverflow] = useState(false)
  const [selectedPromptId, setSelectedPromptId] = useState<string>()
  const [replyTo, setReplyTo] = useState<MessageQuote>()
  const messageMenu = useMessageMenu()
  const prompts = useMemo(() => collectChatPrompts(messages), [messages])
  const topics = useMemo(() => collectChatTopics(prompts), [prompts])
  const shownMessages = useMemo(() => mergeToolOnlyMessages(messages), [messages])
  const activeTool = run?.stage === 'Using tool' ? run.tool : undefined
  const activeTopicId = topics.find((topic) => selectedPromptId && topic.promptIds.includes(selectedPromptId))?.id ?? topics.at(-1)?.id
  const usage = useMemo(() => preview ? demoContext(messages, liveText) : context, [preview, context, messages, liveText])

  useLayoutEffect(() => {
    const viewport = scrollRef.current
    const thread = threadRef.current
    if (!viewport || !thread) return
    const measureOverflow = () => {
      const styles = getComputedStyle(thread)
      const padding = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom)
      const contentHeight = thread.scrollHeight - padding
      setHasOverflow(contentHeight > viewport.clientHeight + 2)
    }
    const observer = new ResizeObserver(() => {
      if (followLatest.current) viewport.scrollTop = viewport.scrollHeight
      measureOverflow()
    })
    observer.observe(viewport)
    observer.observe(thread)
    measureOverflow()
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const viewport = scrollRef.current
    if (viewport && followLatest.current) viewport.scrollTop = viewport.scrollHeight
  }, [messages, run?.startedAt])

  function jumpToLatest() {
    followLatest.current = true
    setAwayFromLatest(false)
    setSelectedPromptId(undefined)
    const viewport = scrollRef.current
    if (viewport) viewport.scrollTop = viewport.scrollHeight
  }

  function jumpToPrompt(id: string) {
    const viewport = scrollRef.current
    const prompt = document.getElementById(`chat-prompt-${id}`)
    if (!viewport || !prompt) return
    followLatest.current = false
    const distance = prompt.getBoundingClientRect().top - viewport.getBoundingClientRect().top
    viewport.scrollTop += distance / getUiScale() - 16
    setSelectedPromptId(id)
  }

  const pending = Boolean(run)
  const hasMessages = messages.length > 0 || pending

  return (
    <>
      <header className="chat-head chats-head">
        <div className="chat-head-main">
          <h1 title={title}>{title}</h1>
          {project ? <p className="chat-head-project" title={project}>{project}</p> : null}
        </div>
        {!sidebarOpen && !isNew ? (
          <IconButton small className="chats-header-new" label="New chat" title="New chat" onClick={onNewChat}>
            <Plus size={18} strokeWidth={1.6} />
          </IconButton>
        ) : null}
        {!isNew ? (
          <ChatActions disabled={pending} onRename={onRename} onFork={onFork} onDelete={onDelete} />
        ) : null}
        <IconButton
          small
          id="chat-workspace-toggle"
          label={workspaceOpen ? 'Hide workspace' : 'Show workspace'}
          title={workspaceOpen ? 'Hide workspace' : 'Show workspace'}
          aria-expanded={workspaceOpen}
          aria-controls="chat-workspace"
          onClick={onToggleWorkspace}
        >
          <PanelRight size={18} strokeWidth={1.5} />
        </IconButton>
      </header>

      <div className={`chats-content${wallpaper ? ' has-wallpaper' : ''}`}>
        {wallpaper ? <WallpaperImage wallpaper={wallpaper} className="wallpaper-chat-layer" /> : null}
        <div
          className="chat-scroll"
          ref={scrollRef}
          aria-label="Conversation"
          aria-busy={loadingHistory}
          onScroll={(event) => {
            const { scrollHeight, scrollTop, clientHeight } = event.currentTarget
            followLatest.current = scrollHeight - scrollTop - clientHeight < 48
            setAwayFromLatest(!followLatest.current)
          }}
        >
          <div className={`chat-thread chats-thread${hasMessages ? '' : ' is-empty'}`} ref={threadRef}>
            {historyError ? (
              <div className="chats-empty">
                <CircleAlert size={23} strokeWidth={1.5} />
                <h2>Couldn’t load chat</h2>
                <p role="alert">{historyError}</p>
                <button type="button" className="chats-retry" onClick={onRetryHistory}>Try again</button>
              </div>
            ) : loadingHistory ? (
              <div className="chats-empty" role="status"><Streaming>Loading chat…</Streaming></div>
            ) : !hasMessages ? (
              <div className="chats-empty">
                <span className="chats-empty-mark"><HermesMark size={132} /></span>
                <h2>{isNew ? 'Start a conversation' : 'No messages yet'}</h2>
              </div>
            ) : null}

            {shownMessages.map((message) => (
              <ThreadMessage
                key={message.id}
                message={message}
                reaction={reactions?.[message.id]}
                onReactMessage={onReactMessage}
                onOpenAttachment={onOpenAttachment}
                onOpenMenu={messageMenu.open}
              />
            ))}

            {run ? (
              <div className="chats-working-turn">
                <WorkingStatus run={run} />
                {liveText || liveTools?.length || activeTool ? (
                  <div className="chats-assistant-in">
                    <AssistantMessage
                      name={null}
                      activity={liveTools?.length || activeTool ? (
                        <ToolRun tools={liveTools ?? []} activeTool={activeTool} />
                      ) : undefined}
                    >
                      {liveText ? <ReplyText text={liveText} streaming /> : null}
                    </AssistantMessage>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        {hasOverflow && topics.length >= 2 ? (
          <TopicRail topics={topics} activeId={activeTopicId} onSelect={jumpToPrompt} />
        ) : null}
        {awayFromLatest && hasMessages ? (
          <button type="button" className="chats-jump" onClick={jumpToLatest}>
            <ArrowDown size={15} strokeWidth={1.6} />
            Jump to latest
          </button>
        ) : null}
      </div>

      <div className="chat-foot">
        <div className="chat-compose">
          {actionError ? (
            <div className="chats-error chats-action-error" role="alert">
              <CircleAlert size={16} />
              <p>{actionError}</p>
              <IconButton small label="Dismiss error" onClick={onDismissError}><X size={15} /></IconButton>
            </div>
          ) : null}
          <ChatComposer
            autoFocus={isNew && !hasMessages}
            value={draft}
            onChange={onDraftChange}
            attachments={attachments}
            onFilesChange={onFilesChange}
            onDictation={onDictation}
            transcribe={transcribe}
            model={model}
            modelGroups={modelGroups}
            changingModel={changingModel}
            refreshingModels={refreshingModels}
            pending={pending}
            stopping={run?.stage === 'Stopping'}
            blocked={busyElsewhere || loadingHistory || Boolean(historyError)}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(undefined)}
            onModelChange={onModelChange}
            onRefreshModels={onRefreshModels}
            onStop={onStop}
            onSend={(text) => {
              jumpToLatest()
              onSend(text, replyTo)
              setReplyTo(undefined)
            }}
            onOpenAttachment={onOpenAttachment}
          />
          <div className="chats-compose-foot">
            <div className="chat-hint" role={busyElsewhere ? 'status' : undefined}>
              {busyElsewhere ? 'A reply is running in another chat.' : 'Enter to send · Shift + Enter for a new line'}
            </div>
            <ContextMeter usage={usage} preview={preview} onInspect={onInspectContext} />
          </div>
        </div>
      </div>
      {searchOpen ? (
        <ChatSearchDialog
          chats={chats}
          prompts={prompts}
          onClose={onCloseSearch}
          onSelectChat={onSelectChat}
          onSelectPrompt={jumpToPrompt}
          onNewChat={onNewChat}
        />
      ) : null}

      <MessageMenu
        state={messageMenu.state}
        assistantName="Hermes"
        reaction={messageMenu.state ? reactions?.[messageMenu.state.message.id] : undefined}
        onReact={(message, emoji) => onReactMessage?.(message.id, emoji)}
        onReply={setReplyTo}
        onClose={messageMenu.close}
      />
    </>
  )
}
