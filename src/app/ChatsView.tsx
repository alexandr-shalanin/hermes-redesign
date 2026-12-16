import { TurnProgress } from './TurnProgress'
import { uiText } from '../lib/language'
import { CommandIntro, previousRequest } from './CommandIntro'
import { CustomThemeContext } from '../lib/customThemes'
import { useContext, Fragment, lazy, memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowDown, Check, ChevronRight, CircleAlert, PanelRight, Paperclip, Pencil, Plus, ShieldAlert, Square, SquareTerminal, Workflow, X } from 'lucide-react'
import type { ContextUsage } from '../lib/hermes'
import { getUiScale } from '../lib/useAppearance'
import type { Wallpaper } from '../lib/useWallpapers'
import { appIconSrc, DEFAULT_APP_ICON } from '../lib/appIcons'
import type { AppIconId } from '../lib/appIcons'
import { AssistantMessage, ChatLoadingSkeleton, CodeBlock, CopySwapIcon, UserMessage } from '../ui/Chat'
import { AttachmentChips } from './FileAttachment'
import { CallSummary } from './CallSummary'
import { IconButton } from '../ui/IconButton'
import { ChatActions } from './ChatActions'
import { ChatComposer } from './ChatComposer'
import { ChatSearchDialog } from './ChatSearchDialog'
import { composerPayload } from './attachments'
import { mergeAssistantMessages, messageSegments } from './chatGroups'
import type { MessageSegment } from './chatGroups'
import { ToolRun, toolIcon } from './ToolRun'
import { ApprovalStack } from './ApprovalCard'
import type { ApprovalChoice, ApprovalRequest } from '../lib/approvals'
import type { Chat, ChatAttachment, ChatMessage, ChatModel, MessageQuote, ChatRun, ChatRunResult, ModelGroup } from './data'
import { collectChatPrompts, collectChatTopics, TopicRail } from './PromptNavigation'
import { WallpaperImage } from './WallpaperImage'

const ChatMarkdown = lazy(() => import('./ChatMarkdown'))
const stageIcons: Partial<Record<ChatRun['stage'], typeof Pencil>> = {
  'Uploading files': Paperclip,
  'Consulting models': Workflow,
  'Combining responses': Workflow,
  'Waiting for approval': ShieldAlert,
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
}: {
  text?: string
  time?: string
}) {
  const [copied, setCopied] = useState(false)
  const [copyHighlighted, setCopyHighlighted] = useState(false)
  const [failed, setFailed] = useState(false)
  const timer = useRef(0)
  const highlightTimer = useRef(0)

  useEffect(() => () => {
    window.clearTimeout(timer.current)
    window.clearTimeout(highlightTimer.current)
  }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setFailed(false)
      setCopied(true)
      setCopyHighlighted(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1600)
      window.clearTimeout(highlightTimer.current)
      highlightTimer.current = window.setTimeout(() => setCopyHighlighted(false), 2000)
    } catch {
      setCopied(false)
      setFailed(true)
    }
  }

  if (!text && !time) return null

  return (
    <div className="chats-reply-actions" data-copy-highlight={copyHighlighted || undefined}>
      {text ? (
        <IconButton
          small
          label={copied ? uiText('Copied') : failed ? uiText('Copy unavailable') : uiText('Copy reply')}
          title={uiText("Copy reply")}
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

function textSegmentIndexes(segments: MessageSegment[]) {
  return segments.flatMap((segment, index) =>
    segment.kind === 'text' ? [index] : [],
  )
}

/** Keep the acknowledgement, the final answer and the most substantial
 *  progress note. Everything else waits behind the "progress updates" toggle. */
function visibleTextIndexes(
  segments: MessageSegment[],
  indexes = textSegmentIndexes(segments),
) {
  const visible = new Set<number>()
  if (!indexes.length) return visible

  visible.add(indexes[0])
  visible.add(indexes[indexes.length - 1])

  const middle = indexes.slice(1, -1)
  if (middle.length) {
    let key = middle[0]
    for (const index of middle) {
      const candidate = segments[index]
      const current = segments[key]
      if (
        candidate.kind === 'text' &&
        current.kind === 'text' &&
        candidate.text.trim().length > current.text.trim().length
      ) {
        key = index
      }
    }
    visible.add(key)
  }

  return visible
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
            {run.stage === 'Using tool' && run.tool ? `${uiText('Using')} ${run.tool}` : `${uiText(run.stage)}…`}
            {run.stage === 'Consulting models' && run.references ? ` ${run.references.done}/${run.references.total}` : null}
          </span>
        </span>
      </span>
      <span className="chats-run-time" aria-label={uiText("Elapsed time")}>{formatDuration(now - run.startedAt)}</span>
    </div>
  )
}

function FinishedStatus({ run }: { run: ChatRunResult }) {
  const Icon = run.status === 'Completed' ? Check : run.status === 'Stopped' ? Square : CircleAlert
  return (
    <div className="chats-run-status">
      <Icon size={13} strokeWidth={1.6} />
      <span>{uiText(run.status)}</span>
      <span className="chats-run-time">{formatDuration(run.durationMs)}</span>
    </div>
  )
}

const ThreadMessage = memo(function ThreadMessage({
  message,
  liveSegments,
  onOpenAttachment,
}: ({ message: ChatMessage; liveSegments?: never } | { message?: never; liveSegments: MessageSegment[] }) & {
  onOpenAttachment?: (item: ChatAttachment, items?: ChatAttachment[]) => void
}) {
  const [showProgress, setShowProgress] = useState(false)
  const text = message?.blocks
    .map((block) => block.kind === 'text' ? block.text : block.kind === 'code' ? block.code : '')
    .filter(Boolean)
    .join('\n\n') ?? ''

  if (message?.call) {
    return <CallSummary durationMs={message.call.durationMs} />
  }
  if (message?.role === 'user') {
    return (
      <UserMessage
        id={`chat-prompt-${message.id}`}
        replyTo={message.replyTo}
      >
        {message.attachments?.length ? (
          <AttachmentChips items={message.attachments} onOpen={onOpenAttachment} />
        ) : null}
        {text}
      </UserMessage>
    )
  }
  if (message?.error) {
    return (
      <div>
        {message.run ? <FinishedStatus run={message.run} /> : null}
        <div className="chats-error" role="alert"><CircleAlert size={16} />{text}</div>
        <ReplyActions time={message.time} />
      </div>
    )
  }

  if (liveSegments) {
    const items: ReactNode[] = []
    let pendingSegments: MessageSegment[] = []
    let runIndex = 0
    const flushAssistant = () => {
      if (!pendingSegments.length) return
      const segments = pendingSegments
      pendingSegments = []
      items.push(
        <div className="chats-working-turn chats-assistant-in" key={`live-assistant-${runIndex++}`}>
          <AssistantMessage name={null}>
            {segments.map((segment, index) => {
              if (segment.kind === 'activity') {
                return (
                  <div className="msg-activity" key={`activity-${index}`}>
                    <ToolRun tools={segment.tools} activeTool={segment.activeTool} />
                  </div>
                )
              }
              if (segment.kind === 'text') {
                return <ReplyText key={`text-${index}`} text={segment.text} streaming />
              }
              if (segment.kind === 'code') {
                return <CodeBlock key={`code-${index}`} language={segment.language} code={segment.code} />
              }
              return null
            })}
          </AssistantMessage>
        </div>,
      )
    }
    for (const segment of liveSegments) {
      if (segment.kind === 'user') {
        flushAssistant()
        const user = segment.message
        const userText = user.blocks
          .map((block) => block.kind === 'text' ? block.text : '')
          .filter(Boolean)
          .join('\n\n')
        items.push(
          <UserMessage key={`live-user-${user.id}`} id={`chat-prompt-${user.id}`} replyTo={user.replyTo}>
            {user.attachments?.length ? (
              <AttachmentChips items={user.attachments} onOpen={onOpenAttachment} />
            ) : null}
            {userText}
          </UserMessage>,
        )
      } else {
        pendingSegments.push(segment)
      }
    }
    flushAssistant()
    return <>{items}</>
  }

  const segments = messageSegments(message?.blocks ?? [])
  const textIndexes = textSegmentIndexes(segments)
  const visibleTexts = visibleTextIndexes(segments, textIndexes)
  const hiddenUpdates = textIndexes.filter(
    (index) => !visibleTexts.has(index),
  ).length
  const showToggle = hiddenUpdates > 0
  const firstHidden = showToggle
    ? segments.findIndex(
        (segment, index) =>
          segment.kind === 'text' && !visibleTexts.has(index),
      )
    : -1
  const progressToggle = showToggle ? (
    <button
      type="button"
      className="chats-progress-toggle"
      aria-expanded={showProgress}
      onClick={() => setShowProgress((current) => !current)}
    >
      <ChevronRight
        className={showProgress ? 'is-open' : undefined}
        size={13}
        strokeWidth={1.6}
        aria-hidden="true"
      />
      <span>
        {showProgress
          ? 'Hide progress updates'
          : `Show ${hiddenUpdates} progress update${hiddenUpdates === 1 ? '' : 's'}`}
      </span>
    </button>
  ) : null

  return (
    <div>
      <AssistantMessage name={null}>
        {message?.run ? <FinishedStatus run={message.run} /> : null}
        {segments.map((segment, index) => {
          const toggleHere = index === firstHidden ? progressToggle : null
          let content: ReactNode = null
          if (
            segment.kind === 'text' &&
            !visibleTexts.has(index) &&
            !showProgress
          ) {
            // Hidden progress note: only the disclosure shows here.
          } else if (segment.kind === 'activity') {
            content = (
              <div className="msg-activity" key={`activity-${index}`}>
                <ToolRun tools={segment.tools} />
              </div>
            )
          } else if (segment.kind === 'text') {
            content = (
              <ReplyText
                key={`text-${index}`}
                text={segment.text}
              />
            )
          } else if (segment.kind === 'code') {
            content = (
              <CodeBlock
                key={`code-${index}`}
                language={segment.language}
                code={segment.code}
              />
            )
          }
          if (!toggleHere && !content) return null
          return (
            <Fragment key={`segment-${index}`}>
              {toggleHere}
              {content}
            </Fragment>
          )
        })}
        {message ? <ReplyActions text={text} time={message.time} /> : null}
      </AssistantMessage>
    </div>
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
  run?: ChatRun & { replyId: string; segments: MessageSegment[] }
  approvals?: ApprovalRequest[]
  onApprovalRespond?: (request: ApprovalRequest, choice: ApprovalChoice, reason?: string) => Promise<void>
  busyElsewhere: boolean
  loadingHistory: boolean
  historyError?: string
  actionError: string
  model: ChatModel
  modelGroups: ModelGroup[]
  changingModel: boolean
  refreshingModels: boolean
  draft: string
  attachments: File[]
  appIcon?: AppIconId
  onDraftChange: (value: string) => void
  onFilesChange: (files: File[]) => void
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
  onSend: (text: string, replyTo?: MessageQuote, files?: File[]) => void
  onStop?: () => void
  chatMode?: 'text' | 'tools'
  onToggleMode?: () => void
  onSteer?: (text: string, replyTo?: MessageQuote) => Promise<boolean>
  onStartCall?: () => void
  onOpenAttachment?: (item: ChatAttachment, items?: ChatAttachment[]) => void
}

export function ChatsView({
  wallpaper,
  title,
  project,
  isNew,
  sidebarOpen,
  workspaceOpen,
  searchOpen,
  chats,
  messages,
  run,
  approvals = [],
  onApprovalRespond,
  busyElsewhere,
  loadingHistory,
  historyError,
  actionError,
  model,
  modelGroups,
  changingModel,
  refreshingModels,
  draft,
  attachments,
  appIcon = DEFAULT_APP_ICON,
  onDraftChange,
  onFilesChange,
  onCloseSearch,
  onToggleWorkspace,
  onSelectChat,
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
  chatMode,
  onToggleMode,
  onSteer,
  onStartCall,
  onOpenAttachment,
}: ChatsViewProps) {
  const commandMode = useContext(CustomThemeContext) === 'command-98'
  const scrollRef = useRef<HTMLDivElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)
  const followLatest = useRef(true)
  const [awayFromLatest, setAwayFromLatest] = useState(false)
  const [hasOverflow, setHasOverflow] = useState(false)
  const [selectedPromptId, setSelectedPromptId] = useState<string>()
  const [replyTo, setReplyTo] = useState<MessageQuote>()
  const prompts = useMemo(() => collectChatPrompts(messages), [messages])
  const topics = useMemo(() => collectChatTopics(prompts), [prompts])
  const shownMessages = useMemo(() => mergeAssistantMessages(messages), [messages])
  const activeTopicId = topics.find((topic) => selectedPromptId && topic.promptIds.includes(selectedPromptId))?.id ?? topics.at(-1)?.id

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
  }, [messages, run?.startedAt, approvals.length])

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
    const top = Math.max(0, viewport.scrollTop + distance / getUiScale() - 16)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    viewport.scrollTo({ top, behavior: reduced || commandMode ? 'auto' : 'smooth' })
    setSelectedPromptId(id)
  }

  const pending = Boolean(run)
  const hasMessages = messages.length > 0 || pending
  const threadMessages = shownMessages.map((message) => (
    <ThreadMessage key={message.id} message={message} onOpenAttachment={onOpenAttachment} />
  ))
  if (run?.segments.length) {
    // Keep the reply card mounted when the streamed segments become a stored message.
    threadMessages.push(<ThreadMessage key={run.replyId} liveSegments={run.segments} />)
  }

  return (
    <>
      <header className="chat-head chats-head">
        <div className="chat-head-main">
          <h1 title={title}>{title}</h1>
          {project ? <p className="chat-head-project" title={project}>{project}</p> : null}
        </div>
        {!sidebarOpen && !isNew ? (
          <IconButton small className="chats-header-new" label={uiText("New chat")} title={uiText("New chat")} onClick={onNewChat}>
            <Plus size={18} strokeWidth={1.6} />
          </IconButton>
        ) : null}
        {!isNew ? (
          <ChatActions disabled={pending} onRename={onRename} onFork={onFork} onDelete={onDelete} />
        ) : null}
        <IconButton
          small
          id="chat-workspace-toggle"
          label={workspaceOpen ? uiText('Hide workspace') : uiText('Show workspace')}
          title={workspaceOpen ? uiText('Hide workspace') : uiText('Show workspace')}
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
          aria-label={uiText("Conversation")}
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
                <h2>{uiText("Couldn’t load chat")}</h2>
                <p role="alert">{historyError}</p>
                <button type="button" className="chats-retry" onClick={onRetryHistory}>{uiText("Try again")}</button>
              </div>
            ) : loadingHistory ? (
              <ChatLoadingSkeleton />
            ) : !hasMessages && commandMode ? (
              <CommandIntro />
            ) : !hasMessages ? (
              <div className="chats-empty">
                <span className="chats-empty-mark">
                  <img src={appIconSrc(appIcon)} alt="" draggable={false} />
                </span>
                <h2>{isNew ? uiText('Start a conversation') : uiText('No messages yet')}</h2>
              </div>
            ) : null}

            {threadMessages}

            {run ? (
              <div className="chats-working-turn">
                {run.steps?.length ? <TurnProgress run={run} /> : <WorkingStatus run={run} />}
              </div>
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
        {hasOverflow && topics.length >= 2 ? (
          <TopicRail topics={topics} activeId={activeTopicId} onSelect={jumpToPrompt} />
        ) : null}
        {awayFromLatest && hasMessages ? (
          <button type="button" className="chats-jump" onClick={jumpToLatest}>
            <ArrowDown size={15} strokeWidth={1.6} />
            {uiText("Jump to latest")}
          </button>
        ) : null}
      </div>

      <div className="chat-foot">
        <div className="chat-compose">
          {actionError ? (
            <div className="chats-error chats-action-error" role="alert">
              <CircleAlert size={16} />
              <p>{actionError}</p>
              <IconButton small label={uiText("Dismiss error")} onClick={onDismissError}><X size={15} /></IconButton>
            </div>
          ) : null}
          <ChatComposer
            previous={commandMode ? previousRequest(messages) : undefined}
            autoFocus={commandMode || (isNew && !hasMessages)}
            value={draft}
            onChange={onDraftChange}
            attachments={attachments}
            onFilesChange={onFilesChange}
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
            onSend={(text) => {
              const payload = composerPayload(text, attachments)
              if (!payload) return
              jumpToLatest()
              onSend(payload.text, replyTo, payload.files)
              setReplyTo(undefined)
            }}
            onStop={onStop}
            chatMode={chatMode}
            onToggleMode={onToggleMode}
            onSteer={onSteer
              ? async (text) => {
                  const accepted = await onSteer(text, replyTo)
                  if (accepted) {
                    jumpToLatest()
                    if (!onStop) onDraftChange('')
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
    </>
  )
}
