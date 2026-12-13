import { Fragment, lazy, memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowDown, Check, ChevronRight, CircleAlert, PanelRight, Paperclip, Pencil, Plus, Square, SquareTerminal, Workflow, X } from 'lucide-react'
import type { ContextUsage } from '../lib/hermes'
import { getUiScale } from '../lib/useAppearance'
import type { Wallpaper } from '../lib/useWallpapers'
import { HermesMark } from '../ui/HermesMark'
import { AssistantMessage, ChatLoadingSkeleton, CodeBlock, CopySwapIcon, UserMessage } from '../ui/Chat'
import { AttachmentChips } from './FileAttachment'
import { IconButton } from '../ui/IconButton'
import { ChatActions } from './ChatActions'
import { ChatComposer } from './ChatComposer'
import { ChatSearchDialog } from './ChatSearchDialog'
import { mergeAssistantMessages, messageSegments } from './chatGroups'
import type { MessageSegment } from './chatGroups'
import { ToolRun, toolIcon } from './ToolRun'
import type { Chat, ChatAttachment, ChatMessage, ChatModel, MessageQuote, ChatRun, ChatRunResult, ModelGroup } from './data'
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
}: {
  text?: string
  time?: string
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

  if (!text && !time) return null

  return (
    <div className="chats-reply-actions">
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

/** While a turn is live only the acknowledgement and the latest note stay
 *  visible, so progress narration does not pile up in the transcript. */
function liveTextIndexes(segments: MessageSegment[]) {
  const indexes = textSegmentIndexes(segments)
  const visible = new Set<number>()
  if (indexes.length <= 2) {
    for (const index of indexes) visible.add(index)
    return visible
  }
  visible.add(indexes[0])
  visible.add(indexes[indexes.length - 1])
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
  onOpenAttachment,
}: {
  message: ChatMessage
  onOpenAttachment?: (item: ChatAttachment, items?: ChatAttachment[]) => void
}) {
  const [showProgress, setShowProgress] = useState(false)
  const text = message.blocks
    .map((block) => block.kind === 'text' ? block.text : block.kind === 'code' ? block.code : '')
    .filter(Boolean)
    .join('\n\n')

  if (message.role === 'user') {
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
  if (message.error) {
    return (
      <div>
        {message.run ? <FinishedStatus run={message.run} /> : null}
        <div className="chats-error" role="alert"><CircleAlert size={16} />{text}</div>
        <ReplyActions time={message.time} />
      </div>
    )
  }

  const segments = messageSegments(message.blocks)
  const textIndexes = textSegmentIndexes(segments)
  const visibleTexts = visibleTextIndexes(segments, textIndexes)
  const hasAnswer = textIndexes.length >= 2
  const hiddenUpdates = textIndexes.filter(
    (index) => !visibleTexts.has(index),
  ).length
  const hiddenActivities = hasAnswer
    ? segments.filter((segment) => segment.kind === 'activity').length
    : 0
  const collapsed = hasAnswer && !showProgress
  const showToggle = hiddenUpdates > 0 || hiddenActivities > 0
  const firstHidden = hasAnswer
    ? segments.findIndex((segment, index) =>
        segment.kind === 'activity' ||
        (segment.kind === 'text' && !visibleTexts.has(index)),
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
          : hiddenUpdates > 0
            ? `Show ${hiddenUpdates} progress update${hiddenUpdates === 1 ? '' : 's'}`
            : 'Show progress'}
      </span>
    </button>
  ) : null

  return (
    <AssistantMessage name={null}>
      {message.run ? <FinishedStatus run={message.run} /> : null}
      {segments.map((segment, index) => {
        const toggleHere = index === firstHidden ? progressToggle : null
        let content: ReactNode = null
        if (
          !(collapsed && segment.kind === 'activity') &&
          !(
            segment.kind === 'text' &&
            !visibleTexts.has(index) &&
            !showProgress
          )
        ) {
          if (segment.kind === 'activity') {
            content = (
              <div className="msg-activity" key={`activity-${index}`}>
                <ToolRun tools={segment.tools} />
              </div>
            )
          } else if (segment.kind === 'text') {
            content = <ReplyText key={`text-${index}`} text={segment.text} />
          } else {
            content = (
              <CodeBlock
                key={`code-${index}`}
                language={segment.language}
                code={segment.code}
              />
            )
          }
        }
        if (!toggleHere && !content) return null
        return (
          <Fragment key={`segment-${index}`}>
            {toggleHere}
            {content}
          </Fragment>
        )
      })}
      <ReplyActions text={text} time={message.time} />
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
  liveSegments?: MessageSegment[]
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
  sidebarOpen,
  workspaceOpen,
  searchOpen,
  chats,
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
  liveSegments,
  draft,
  attachments,
  onDraftChange,
  onFilesChange,
  onDictation,
  transcribe,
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
  onOpenAttachment,
}: ChatsViewProps) {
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
  const liveTexts = useMemo(
    () => liveTextIndexes(liveSegments ?? []),
    [liveSegments],
  )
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
    const top = Math.max(0, viewport.scrollTop + distance / getUiScale() - 16)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    viewport.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' })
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
              <ChatLoadingSkeleton />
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
                onOpenAttachment={onOpenAttachment}
              />
            ))}

            {run ? (
              <div className="chats-working-turn">
                {liveSegments?.length ? null : <WorkingStatus run={run} />}
                {liveSegments?.length ? (
                  <div className="chats-assistant-in">
                    <AssistantMessage name={null}>
                      {liveSegments.map((segment, index) => {
                        if (
                          segment.kind === 'text' &&
                          !liveTexts.has(index)
                        ) {
                          return null
                        }
                        if (segment.kind === 'activity') {
                          return (
                            <div
                              className="msg-activity"
                              key={`activity-${index}`}
                            >
                              <ToolRun
                                tools={segment.tools}
                                activeTool={segment.activeTool}
                              />
                            </div>
                          )
                        }
                        if (segment.kind === 'text') {
                          return (
                            <ReplyText
                              key={`text-${index}`}
                              text={segment.text}
                              streaming
                            />
                          )
                        }
                        return (
                          <CodeBlock
                            key={`code-${index}`}
                            language={segment.language}
                            code={segment.code}
                          />
                        )
                      })}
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
