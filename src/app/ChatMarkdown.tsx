import { isValidElement } from 'react'
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import Markdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CodeBlock } from '../ui/Chat'
import { openExternalLink } from '../lib/links'
import { responseReveal } from './responseReveal'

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
    behavior: reduced ? 'auto' : 'smooth',
    block: 'center',
  })
  target.classList.remove('is-link-target')
  // Restart the highlight when the same link is followed twice.
  void target.offsetWidth
  target.classList.add('is-link-target')
  window.setTimeout(() => target.classList.remove('is-link-target'), 1000)
}

const components: Components = {
  a: ({ href, children }) => (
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

export default function ChatMarkdown({ text, streaming = false }: { text: string; streaming?: boolean }) {
  return (
    <div className="chats-markdown" data-reveal={streaming || undefined}>
      <Markdown
        skipHtml
        components={streaming ? streamingComponents : components}
        remarkPlugins={[remarkGfm]}
        rehypePlugins={streaming ? [responseReveal] : undefined}
      >
        {text}
      </Markdown>
    </div>
  )
}
