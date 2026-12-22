import { isValidElement, useContext, useEffect, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import Markdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CodeBlock } from '../ui/Chat'
import { responseReveal, waveReveal } from './responseReveal'
import { CustomThemeContext } from '../lib/customThemes'
import { PearlWord } from './PearlWord'
import { AgentMention } from './AgentMessages'
import { openExternalLink } from '../lib/links'

function renderCode(children: ReactNode, streaming: boolean) {
  if (!isValidElement<{ className?: string; children?: ReactNode }>(children)) {
    return <pre>{children}</pre>
  }
  const { className, children: code } = children.props
  if (typeof code !== 'string') return <pre>{children}</pre>
  return (
    <CodeBlock
      language={className?.slice('language-'.length) || 'Code'}
      code={code.replace(/\n$/, '')}
      reveal={streaming}
    />
  )
}

function followMessageLink(
  event: ReactMouseEvent<HTMLAnchorElement>,
  href: string,
) {
  const id = decodeURIComponent(href.slice(1))
  const target = document.getElementById(id)
  if (!target) return
  event.preventDefault()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({
    behavior: reduced || document.documentElement.dataset.customTheme === 'command-98' ? 'auto' : 'smooth',
    block: 'center',
  })
  target.classList.remove('is-link-target')
  // Restart the highlight when the same link is followed twice.
  void target.offsetWidth
  target.classList.add('is-link-target')
  window.setTimeout(() => target.classList.remove('is-link-target'), 1000)
}

const components: Components = {
  ol: ({ start, children }) => (
    <ol start={start} style={{ paddingInlineStart: Math.max(2, String((start ?? 1) + (Array.isArray(children) ? children.length : 1)).length + 2) + 'ch' }}>
      {children}
    </ol>
  ),
  a: ({ href, children }) => href?.startsWith('#agent:')
    ? <AgentMention id={href.slice(7)} fallback={String(children)} inline />
    : (
    <a
      href={href}
      target={href?.startsWith('#') ? undefined : '_blank'}
      rel={href?.startsWith('#') ? undefined : 'noreferrer'}
      onClick={(event) => {
        if (href?.startsWith('#')) followMessageLink(event, href)
        else openExternalLink(event, href)
      }}
    >
      {children}
    </a>
  ),
  img: ({ src, alt }) => (
    <a
      href={src}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => openExternalLink(event, src)}
    >
      {alt || 'Open image'}
    </a>
  ),
  pre: ({ children }) => renderCode(children, false),
  table: ({ children }) => (
    <div className="chats-table-scroll"><table>{children}</table></div>
  ),
}

const streamingComponents: Components = {
  ...components,
  pre: ({ children }) => renderCode(children, true),
}

const pearlComponents: Components = {
  ...components,
  span: ({ className, children, style }) => className === 'reveal-word' && typeof children === 'string'
    ? <PearlWord text={children} style={style} />
    : <span className={className} style={style}>{children}</span>,
}

interface ChatMarkdownProps {
  text: string
  streaming?: boolean
  arriving?: boolean
}

export default function ChatMarkdown({ text, streaming = false, arriving = false }: ChatMarkdownProps) {
  const theme = useContext(CustomThemeContext)
  const reveal = streaming && theme !== 'command-98'
  const [effect, setEffect] = useState(() =>
    (streaming || arriving) && (theme === 'north-atlantic' || theme === 'nacre' || theme === 'mist')
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? theme : null,
  )
  // Keep the last letters mounted as the live reply becomes a saved message.
  useEffect(() => {
    if (!effect || streaming) return
    const timer = window.setTimeout(() => setEffect(null), 1300)
    return () => window.clearTimeout(timer)
  }, [streaming, effect])
  const pearl = effect === 'nacre' && theme === effect
  const wave = effect === 'north-atlantic' && theme === effect
  const mist = effect === 'mist' && theme === effect
  return (
    <div className="chats-markdown" data-reveal={reveal || undefined}>
      <Markdown
        skipHtml
        components={pearl ? pearlComponents : reveal ? streamingComponents : components}
        remarkPlugins={[remarkGfm]}
        rehypePlugins={wave ? [waveReveal] : reveal || pearl || mist ? [responseReveal] : undefined}
      >
        {/^[ \t]*\d+[.)]\s*$/.test(text) ? text.replace(/([.)])(?=\s*$)/, '\\$1') : text}
      </Markdown>
    </div>
  )
}
