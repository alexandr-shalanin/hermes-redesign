import { useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { Brain, Check, CheckCircle2, ChevronRight, Copy, TriangleAlert, Wrench } from 'lucide-react'
import type { MessageQuote, MessageReaction } from '../app/data'

type GestureProps = {
  onQuickReply?: () => void
  onHold?: (x:number,y:number) => void
}

function useBubbleGesture({onQuickReply,onHold}:GestureProps) {
  const active = useRef<{id:number;x:number;y:number;timer:number;drag:boolean;held:boolean;dx:number}|undefined>(undefined)
  useEffect(()=>()=>window.clearTimeout(active.current?.timer),[])
  if(!onQuickReply || !onHold) return {}
  function reset(node:HTMLElement){
    window.clearTimeout(active.current?.timer)
    active.current=undefined
    node.style.removeProperty('translate')
    delete node.dataset.drag
    delete node.dataset.reply
  }
  return {
    onPointerDown(e:React.PointerEvent<HTMLDivElement>){
      const node=e.currentTarget
      reset(node)
      if(!e.isPrimary || e.pointerType==='mouse' ||
        (e.target as Element).closest('button,a,input,video,audio,pre,table,[role=button]')) return
      const {clientX:x,clientY:y,pointerId:id}=e
      const timer=window.setTimeout(()=>{
        const g=active.current
        if(!g || g.drag) return
        g.held=true
        onHold?.(x,y)
      },420)
      active.current={id,x,y,timer,drag:false,held:false,dx:0}
    },
    onPointerMove(e:React.PointerEvent<HTMLDivElement>){
      const g=active.current
      if(!g || g.id!==e.pointerId || g.held) return
      const dx=e.clientX-g.x, dy=e.clientY-g.y
      if(!g.drag && Math.hypot(dx,dy)<9) return
      window.clearTimeout(g.timer)
      const node=e.currentTarget
      if(!g.drag && Math.abs(dx)<Math.abs(dy)*1.4) return reset(node)
      g.drag=true
      g.dx=dx
      node.dataset.drag='true'
      node.dataset.reply=Math.abs(dx)>=54 ? (dx>0?'right':'left') : ''
      node.style.translate=Math.max(-74,Math.min(74,dx*.85))+'px 0'
    },
    onPointerCancel(e:React.PointerEvent<HTMLDivElement>){reset(e.currentTarget)},
    onPointerUp(e:React.PointerEvent<HTMLDivElement>){
      const g=active.current
      reset(e.currentTarget)
      if(g?.drag && g.id===e.pointerId && Math.abs(g.dx)>=54) onQuickReply?.()
    },
  }
}

function ReactionChip({
  reaction,
  onRemove,
}: {
  reaction: MessageReaction
  onRemove?: () => void
}) {
  const author = reaction.by === 'assistant' ? 'Agent' : 'You'
  const [leaving, setLeaving] = useState(false)
  const timer = useRef(0)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  if (onRemove) {
    return (
      <button
        type="button"
        className={`msg-reaction is-removable${leaving ? ' is-leaving' : ''}`}
        aria-label={`${author} reacted with ${reaction.emoji}. Remove reaction.`}
        aria-disabled={leaving || undefined}
        title="Remove reaction"
        onClick={(event) => {
          event.stopPropagation()
          if (leaving) return
          setLeaving(true)
          timer.current = window.setTimeout(onRemove, 170)
        }}
      >
        <span className="msg-reaction-emoji">{reaction.emoji}</span>
      </button>
    )
  }
  return (
    <span
      className="msg-reaction"
      role="img"
      aria-label={`${author} reacted with ${reaction.emoji}`}
    >
      <span className="msg-reaction-emoji">{reaction.emoji}</span>
    </span>
  )
}

function ReplyQuote({ quote }: { quote: MessageQuote }) {
  return (
    <div className="msg-reply-quote">
      <span className="msg-reply-quote-role">{quote.author}</span>
      <span className="msg-reply-quote-text" title={quote.excerpt}>{quote.excerpt}</span>
    </div>
  )
}

export function AssistantMessage({
  name = 'Hermes',
  time,
  className,
  activity,
  reaction,
  onReactionClick,
  onContextMenu, onQuickReply, onHold,
  above,
  below,
  footer,
  children,
}: {
  name?: string | null
  time?: string
  className?: string
  activity?: ReactNode
  reaction?: MessageReaction
  onReactionClick?: () => void
  onQuickReply?: GestureProps["onQuickReply"]
  onHold?: GestureProps["onHold"]
  onContextMenu?: (event: ReactMouseEvent<HTMLDivElement>) => void
  above?: ReactNode
  below?: ReactNode
  footer?: ReactNode
  children?: ReactNode
}) {
  const gesture=useBubbleGesture({onQuickReply,onHold})
  const hasContent = Boolean(children) || Boolean(reaction)

  return (
    <div
      className={`msg-assistant${className ? ` ${className}` : ''}`}
      role={name ? undefined : 'group'}
      aria-label={name ? undefined : 'Assistant reply'}
      onContextMenu={onContextMenu} {...gesture}
    >
      {name || time ? (
        <div className="msg-meta">
          {name ? <span className="t-h3">{name}</span> : null}
          {time ? <span className="t-caption tnum">{time}</span> : null}
        </div>
      ) : null}
      {activity ? <div className="msg-activity">{activity}</div> : null}
      {above ? <div className="msg-media is-above">{above}</div> : null}
      {hasContent ? (
        <div className="t-body msg-blocks">
          {children}
          {reaction ? (
            <ReactionChip
              key={reaction.emoji}
              reaction={reaction}
              onRemove={onReactionClick}
            />
          ) : null}
        </div>
      ) : null}
      {below ? <div className="msg-media is-below">{below}</div> : null}
      {footer ? <div className="msg-files">{footer}</div> : null}
    </div>
  )
}

export function UserMessage({
  children,
  id,
  replyTo,
  reaction,
  onReactionClick,
  onContextMenu, onQuickReply, onHold,
}: {
  children: ReactNode
  id?: string
  replyTo?: MessageQuote
  reaction?: MessageReaction
  onReactionClick?: () => void
  onQuickReply?: GestureProps["onQuickReply"]
  onHold?: GestureProps["onHold"]
  onContextMenu?: (event: ReactMouseEvent<HTMLDivElement>) => void
}) {
  const gesture=useBubbleGesture({onQuickReply,onHold})
  return (
    <div className="msg-user" id={id} onContextMenu={onContextMenu} {...gesture}>
      {replyTo ? <ReplyQuote quote={replyTo} /> : null}
      <div className="t-body">{children}</div>
      {reaction ? (
        <ReactionChip
          key={reaction.emoji}
          reaction={reaction}
          onRemove={onReactionClick}
        />
      ) : null}
    </div>
  )
}

export function ToolRow({
  name,
  result,
  duration,
}: {
  name: string
  result?: string
  duration?: string
}) {
  return (
    <div className="tool-row">
      <ChevronRight size={14} strokeWidth={1.5} />
      <Wrench size={14} strokeWidth={1.5} />
      <span className="tool-name">{name}</span>
      {result ? <span className="tool-result">{result}</span> : null}
      {duration ? <span className="tool-duration tnum">{duration}</span> : null}
      <CheckCircle2 size={14} strokeWidth={1.5} className="tool-status" />
    </div>
  )
}

export interface ToolCallSummary {
  name: string
  result?: string
  duration?: string
}

const MEMORY_TOOL = /(?:^|[._\-\s])(?:mem|memory|memories)(?:$|[._\-\s])/i
const MEMORY_READ = /(?:read|recall|search|get|load|lookup|find|list)/i
const MEMORY_WRITE = /(?:write|save|store|add|append|update|set|remember|apply|create)/i
const MEMORY_WRITE_RESULT = /applied|saved|written|stored|updated|remembered|added|appended/i

/** Memory tools get their own quiet one-line treatment instead of a raw JSON row. */
export function isMemoryTool(name: string) {
  return MEMORY_TOOL.test(name)
}

function memoryFailed(result: string | undefined) {
  return Boolean(result && /"(?:success|ok)"\s*:\s*false|"(?:error|failure|detail)"\s*:/i.test(result))
}

function memoryAction(tool: ToolCallSummary): 'read' | 'write' {
  if (MEMORY_WRITE.test(tool.name)) return 'write'
  if (MEMORY_READ.test(tool.name)) return 'read'
  return tool.result && MEMORY_WRITE_RESULT.test(tool.result) ? 'write' : 'read'
}

export function MemoryLine({ tools }: { tools: ToolCallSummary[] }) {
  const failed = tools.some((tool) => memoryFailed(tool.result))
  const writes = tools.filter((tool) => memoryAction(tool) === 'write').length
  const reads = tools.length - writes
  let label = 'Memory'
  if (failed) {
    label = tools.length > 1 ? `Memory · ${tools.length} operations failed` : 'Memory failed'
  } else if (writes === tools.length) {
    label = tools.length > 1 ? `Memory · ${tools.length} updates` : 'Memory updated'
  } else if (reads === tools.length) {
    label = tools.length > 1 ? `Memory · ${tools.length} reads` : 'Memory read'
  } else {
    label = `Memory · ${tools.length} operations`
  }
  const Icon = failed ? TriangleAlert : Brain
  const detail = tools
    .map((tool) => (tool.result ? `${tool.name}: ${tool.result}` : tool.name))
    .join('\n')

  return (
    <span
      className={`memory-line${failed ? ' is-error' : ''}`}
      title={detail}
    >
      <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
      <span className="memory-line-label">{label}</span>
    </span>
  )
}

/** Shown while the agent is still inside a memory tool call. */
export function MemoryActivity({ name }: { name: string }) {
  const label = MEMORY_WRITE.test(name)
    ? 'Memory · updating…'
    : MEMORY_READ.test(name)
      ? 'Memory · reading…'
      : 'Memory · working…'

  return (
    <span className="memory-line is-pending" role="status">
      <Brain size={14} strokeWidth={1.75} aria-hidden="true" />
      <span className="memory-line-label">{label}</span>
    </span>
  )
}

export function Streaming({ children = 'Generating…' }: { children?: ReactNode }) {
  return (
    <div className="stream">
      <span className="stream-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {children}
    </div>
  )
}

export function InlineCode({ children }: { children: ReactNode }) {
  return <code className="inline-code">{children}</code>
}

export function CopySwapIcon({ copied, size = 15 }: { copied: boolean; size?: number }) {
  return (
    <span className={`copy-swap${copied ? ' is-copied' : ''}`}>
      <Copy size={size} strokeWidth={1.5} />
      <Check size={size} strokeWidth={1.8} />
    </span>
  )
}

export function CodeBlock({
  language,
  code,
  reveal = false,
}: {
  language: string
  code: string
  reveal?: boolean
}) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard unavailable */
    }
  }

  const lines = code.split('\n')

  return (
    <div className="code-block">
      <div className="code-head">
        <span className="code-lang">{language}</span>
        <button
          type="button"
          className="code-copy"
          aria-label={copied ? 'Copied' : 'Copy code'}
          onClick={() => void copy()}
        >
          <CopySwapIcon copied={copied} size={14} />
        </button>
      </div>
      <pre className="code-body">
        <code>
          {lines.map((line, index) => (
            <span
              key={index}
              className={[
                reveal ? 'reveal-line' : '',
                line.trimStart().startsWith('//') ? 'c-dim' : '',
              ].filter(Boolean).join(' ') || undefined}
              style={reveal ? { animationDelay: `${Math.min(index, 6) * 10}ms` } : undefined}
            >
              {line}
              {index < lines.length - 1 ? '\n' : ''}
            </span>
          ))}
        </code>
      </pre>
    </div>
  )
}

/** Shimmering placeholder shown while a conversation loads from the server. */
export function ChatLoadingSkeleton() {
  return (
    <div className="chat-loading" role="status" aria-label="Loading messages">
      <span className="chat-loading-avatar" aria-hidden="true" />
      <div className="chat-loading-copy" aria-hidden="true">
        <span className="chat-loading-line is-wide" />
        <span className="chat-loading-line" />
        <span className="chat-loading-line is-short" />
      </div>
    </div>
  )
}
