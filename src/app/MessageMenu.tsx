import { productLinks } from '../lib/products'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Copy, Reply as ReplyIcon } from 'lucide-react'
import { getUiScale } from '../lib/useAppearance'
import type { ChatMessage, MessageQuote, MessageReaction } from './data'

export const MESSAGE_REACTIONS = ['❤️', '👍', '🔥', '😂', '🎉'] as const

export interface MessageMenuState {
  message: ChatMessage
  x: number
  y: number
}

/** Copy-friendly plain text for a message, including code blocks. */
export function messageText(message: ChatMessage) {
  if (message.fromAgent) return ''
  return message.blocks
    .map((block) => block.kind === 'text' ? block.text : block.kind === 'code' ? block.code : block.kind === 'products' ? productLinks(block.items) : block.kind==='artifact' ? block.artifact.name : '')
    .filter(Boolean)
    .join('\n\n')
}

export function quoteFromMessage(message: ChatMessage, assistantName: string): MessageQuote {
  const text = messageText(message).replace(/\s+/g, ' ').trim()
  const files = message.attachments?.length
    ? `${message.attachments.length} ${message.attachments.length === 1 ? 'attachment' : 'attachments'}`
    : ''
  return {
    id: message.id,
    role: message.role,
    author: message.fromAgent?.name ?? (message.role === 'assistant' ? assistantName : 'You'),
    excerpt: (text || files || 'Message').slice(0, 160),
  }
}

/** Right-click state shared by the chat surfaces. */
export function useMessageMenu() {
  const [state, setState] = useState<MessageMenuState | null>(null)

  const open = useCallback((event: ReactMouseEvent<HTMLElement>, message: ChatMessage) => {
    // Open on contextmenu itself; the menu is a plain fixed layer, so the
    // right-button release cannot dismiss it before it is visible.
    event.preventDefault()
    event.stopPropagation()
    setState({ message, x: event.clientX, y: event.clientY })
  }, [])

  const close = useCallback(() => setState(null), [])

  return { state, open, close, openAt:(message:ChatMessage,x:number,y:number)=>setState({message,x,y}) }
}

export function MessageMenu({
  state,
  assistantName,
  reaction,
  onReact,
  onReply,
  onClose,
}: {
  state: MessageMenuState | null
  assistantName: string
  reaction?: MessageReaction
  onReact?: (message: ChatMessage, emoji: string) => void
  onReply: (quote: MessageQuote) => void
  onClose: () => void
}) {
  const menuRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu || !state) return
    const scale = getUiScale()
    const width = menu.offsetWidth || 232
    const height = menu.offsetHeight || 176
    const left = Math.max(8, Math.min(state.x / scale, window.innerWidth / scale - width - 8))
    const top = Math.max(8, Math.min(state.y / scale, (window.visualViewport?.height ?? window.innerHeight) / scale - height - 8))
    menu.style.left = `${left}px`
    menu.style.top = `${top}px`
    if(!matchMedia('(pointer:coarse)').matches) menu.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
  }, [state])

  useEffect(() => {
    const menu = menuRef.current
    if (!state || !menu) return

    function dismiss(event: Event) {
      if (event.type === 'keydown' && (event as KeyboardEvent).key !== 'Escape') return
      if (
        event.type === 'pointerdown' &&
        event.target instanceof Node &&
        menu?.contains(event.target)
      ) {
        return
      }
      onClose()
    }

    document.addEventListener('pointerdown', dismiss, true)
    document.addEventListener('keydown', dismiss)
    window.addEventListener('resize', dismiss)
    window.addEventListener('scroll', dismiss, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('keydown', dismiss)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('scroll', dismiss, true)
    }
  }, [state, onClose])

  function run(action: () => void) {
    onClose()
    action()
  }

  async function copy() {
    if (!state) return
    const text = messageText(state.message)
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text)
        return
      } catch { /* try selection on browsers without clipboard permission */ }
    }
    const field = document.createElement('textarea')
    field.value = text
    field.readOnly = true
    field.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.appendChild(field)
    try {
      field.select()
      document.execCommand('copy')
    } finally {
      field.remove()
    }
  }

  if (!state) return null
  const message = state.message

  return createPortal(
    <div
      ref={menuRef}
      className="glass menu msg-menu"
      role="menu"
      aria-label="Message actions"
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation()
      }}
    >
      {onReact ? (
        <>
          <div className="msg-menu-reactions" role="group" aria-label="React to message">
            {MESSAGE_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="msg-menu-reaction"
                aria-label={`React with ${emoji}`}
                aria-pressed={reaction?.emoji === emoji}
                onClick={() => run(() => onReact(message, emoji))}
              >
                {emoji}
              </button>
            ))}
          </div>
          <div className="menu-sep" />
        </>
      ) : null}
      {message ? (
        <>
          <button
            type="button"
            className="menu-item"
            onClick={() => run(() => onReply(quoteFromMessage(message, assistantName)))}
          >
            <ReplyIcon size={15} strokeWidth={1.5} />
            Reply
          </button>
          <button type="button" className="menu-item" onClick={() => run(() => void copy())}>
            <Copy size={15} strokeWidth={1.5} />
            Copy
          </button>
        </>
      ) : null}
    </div>,
    document.body,
  )
}
