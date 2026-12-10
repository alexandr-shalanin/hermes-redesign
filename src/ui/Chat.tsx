import { useState } from 'react'
import type { ReactNode } from 'react'
import { Check, CheckCircle2, ChevronRight, Copy, Wrench } from 'lucide-react'

export function AssistantMessage({
  name = 'Hermes',
  time,
  children,
}: {
  name?: string | null
  time?: string
  children: ReactNode
}) {
  return (
    <div className="msg-assistant" role={name ? undefined : 'group'} aria-label={name ? undefined : 'Assistant reply'}>
      {name || time ? (
        <div className="msg-meta">
          {name ? <span className="t-h3">{name}</span> : null}
          {time ? <span className="t-caption tnum">{time}</span> : null}
        </div>
      ) : null}
      <div className="t-body msg-blocks">{children}</div>
    </div>
  )
}

export function UserMessage({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <div className="msg-user" id={id}>
      <div className="t-body">{children}</div>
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
