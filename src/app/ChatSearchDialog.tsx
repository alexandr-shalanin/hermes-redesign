import { uiText } from '../lib/language'
import { useLayoutEffect, useRef, useState } from 'react'
import { MessageSquare, Search, SquarePen, TextQuote, X } from 'lucide-react'
import { IconButton } from '../ui/IconButton'
import type { Chat } from './data'
import type { ChatPrompt } from './PromptNavigation'

const scopes = ['All', 'Chats', 'Prompts'] as const
type SearchScope = typeof scopes[number]

interface SearchResult {
  id: string
  title: string
  detail?: string
  run: () => void
}

interface ChatSearchDialogProps {
  chats: (Chat & { project?: string })[]
  prompts: ChatPrompt[]
  onSelectChat: (id: string) => void
  onSelectPrompt: (id: string) => void
  onNewChat: () => void
  onClose: () => void
}

export function ChatSearchDialog({ chats, prompts, onSelectChat, onSelectPrompt, onNewChat, onClose }: ChatSearchDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<SearchScope>('All')
  const [selection, setSelection] = useState(0)
  const words = query.toLocaleLowerCase().trim().split(/\s+/u).filter(Boolean)
  const matches = (text: string) => {
    const normalized = text.toLocaleLowerCase()
    return words.every((word) => normalized.includes(word))
  }

  const groups: { label: string; icon: typeof Search; items: SearchResult[] }[] = [
    {
      label: 'Quick actions', icon: SquarePen,
      items: scope === 'All' && matches(uiText('New chat')) ? [{ id: 'new', title: uiText('New chat'), run: onNewChat }] : [],
    },
    {
      label: 'Chats', icon: MessageSquare,
      items: scope === 'Prompts' ? [] : chats
        .filter((chat) => matches([chat.title, chat.project].join(' ')))
        .map((chat) => ({ id: `chat-${chat.id}`, title: chat.title, detail: chat.project, run: () => onSelectChat(chat.id) })),
    },
    {
      label: 'Prompts in this chat', icon: TextQuote,
      items: scope === 'Prompts' || (scope === 'All' && words.length) ? prompts
        .filter((prompt) => matches(prompt.text))
        .map((prompt) => ({ id: `prompt-${prompt.id}`, title: prompt.text, run: () => onSelectPrompt(prompt.id) })) : [],
    },
  ]
  const results = groups.flatMap(({ items }) => items)
  const active = results[Math.min(selection, results.length - 1)]

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    inputRef.current?.focus()
    return () => dialog?.close()
  }, [])

  function choose(result: SearchResult) {
    dialogRef.current?.close()
    onClose()
    result.run()
  }

  return (
    <dialog
      id="chat-search-dialog"
      ref={dialogRef}
      className="chats-search-dialog"
      aria-label={uiText("Search chats and prompts")}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="glass chats-search-surface">
        <div className="chats-search-input">
          <Search size={20} strokeWidth={1.6} aria-hidden="true" />
          <input
            id="chat-search-input"
            ref={inputRef}
            role="combobox"
            aria-label={uiText("Search chats and prompts")}
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls="chat-search-results"
            aria-activedescendant={active ? `search-result-${active.id}` : undefined}
            autoComplete="off"
            placeholder={scope === 'Prompts' ? uiText('Search prompts in this chat') : uiText('Search chats…')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setSelection(0)
              document.getElementById('chat-search-results')?.scrollTo(0, 0)
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || !active) return
              if (event.key === 'Enter') {
                event.preventDefault()
                choose(active)
              } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                const index = results.indexOf(active)
                const next = Math.max(0, Math.min(results.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))
                setSelection(next)
                document.getElementById(`search-result-${results[next].id}`)?.scrollIntoView({ block: 'nearest' })
              }
            }}
          />
          <IconButton small label={uiText("Close search")} title={uiText("Close search")} onClick={onClose}><X size={17} strokeWidth={1.6} /></IconButton>
        </div>
        <div id="chat-search-results" className="chats-search-results" role="listbox" aria-label={uiText("Search results")}>
          {groups.map(({ label, icon: Icon, items }) => items.length ? (
            <div className="chats-search-group" role="group" aria-label={uiText(label)} key={label}>
              <div className="chats-search-group-label" aria-hidden="true">{uiText(label)}</div>
              {items.map((result) => (
                <div
                  key={result.id}
                  id={`search-result-${result.id}`}
                  className="chats-search-result"
                  role="option"
                  aria-selected={result.id === active?.id}
                  onClick={() => choose(result)}
                >
                  <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                  <span className="chats-search-result-title" title={result.title}>{result.title}</span>
                  {result.detail ? <span className="chats-search-result-detail">{result.detail}</span> : null}
                </div>
              ))}
            </div>
          ) : null)}
          {!results.length ? <p className="chats-search-empty" role="status">{uiText("No matching")} {uiText(scope === 'All' ? 'results' : scope.toLowerCase())}.</p> : null}
        </div>
        <div className="chats-search-scopes" role="group" aria-label={uiText("Search in")}>
          {scopes.map((item) => (
            <button type="button" key={item} aria-pressed={scope === item} onClick={() => {
              setScope(item)
              setSelection(0)
              document.getElementById('chat-search-results')?.scrollTo(0, 0)
              inputRef.current?.focus()
            }}>
              {uiText(item)}
            </button>
          ))}
        </div>
      </div>
    </dialog>
  )
}
