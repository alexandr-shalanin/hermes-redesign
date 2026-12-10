import { isValidElement } from 'react'
import type { ReactNode } from 'react'
import Markdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CodeBlock } from '../ui/Chat'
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

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">{children}</a>
  ),
  img: ({ src, alt }) => (
    <a href={src} target="_blank" rel="noreferrer">{alt || 'Open image'}</a>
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
