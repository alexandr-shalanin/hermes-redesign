import { useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import {
  ChevronDown,
  Folder,
  GitBranch,
  MessageSquare,
  MoreHorizontal,
  Palette,
  Pencil,
  PanelLeftClose,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { IconButton } from '../ui/IconButton'
import type { Chat, Project } from './data'

export function SidebarFooter() {
  return (
    <div className="side-foot">
      <a className="side-link" href="/styleguide">
        <Palette size={14} strokeWidth={1.5} />
        Design system
      </a>
    </div>
  )
}

interface ChatsSidebarProps {
  open: boolean
  projects: Project[]
  looseChats: Chat[]
  selectedChatId: string
  expanded: Record<string, boolean>
  query: string
  onQueryChange: (value: string) => void
  onToggleProject: (id: string) => void
  onSelectChat: (id: string) => void
  onNewChat: () => void
  onRenameChat: (id: string, title: string) => void
  onForkChat: (id: string) => void
  onRequestDelete: (id: string) => void
  onHide: () => void
}

interface MenuState {
  chat: Chat
  top: number
  left: number
}

export function ChatsSidebar({
  open,
  projects,
  looseChats,
  selectedChatId,
  expanded,
  query,
  onQueryChange,
  onToggleProject,
  onSelectChat,
  onNewChat,
  onRenameChat,
  onForkChat,
  onRequestDelete,
  onHide,
}: ChatsSidebarProps) {
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const cancelled = useRef(false)

  useEffect(() => {
    if (!menu) return

    function onPointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement
      if (!target.closest('.chat-menu') && !target.closest('.row-menu-btn')) {
        setMenu(null)
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenu(null)
    }

    function onMove() {
      setMenu(null)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
    }
  }, [menu])

  const q = query.trim().toLowerCase()
  const matchedProjects = projects
    .map((project) => {
      const nameMatch = project.name.toLowerCase().includes(q)
      const chats = q
        ? project.chats.filter((chat) =>
            chat.title.toLowerCase().includes(q),
          )
        : project.chats
      return { project, chats: nameMatch ? project.chats : chats }
    })
    .filter((entry) => !q || entry.chats.length > 0)
  const matchedLoose = q
    ? looseChats.filter((chat) => chat.title.toLowerCase().includes(q))
    : looseChats
  const empty = matchedProjects.length === 0 && matchedLoose.length === 0

  function openMenu(
    event: ReactMouseEvent<HTMLButtonElement>,
    chat: Chat,
  ) {
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    const width = 216
    const left = Math.max(
      8,
      Math.min(rect.right - width, window.innerWidth - width - 8),
    )
    const top = Math.max(
      8,
      Math.min(rect.bottom + 4, window.innerHeight - 196),
    )
    setMenu((current) =>
      current?.chat.id === chat.id ? null : { chat, top, left },
    )
  }

  function startRename(chat: Chat) {
    setMenu(null)
    setDraft(chat.title)
    setRenamingId(chat.id)
  }

  function finishRename(id: string) {
    const title = draft.trim()
    if (title) onRenameChat(id, title)
    setRenamingId(null)
  }

  function renderChat(chat: Chat) {
    const selected = selectedChatId === chat.id
    if (renamingId === chat.id) {
      return (
        <div className="chat-row">
          <input
            className="tree-rename"
            value={draft}
            aria-label={`Rename ${chat.title}`}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={() => {
              if (cancelled.current) {
                cancelled.current = false
                return
              }
              finishRename(chat.id)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                finishRename(chat.id)
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                cancelled.current = true
                setRenamingId(null)
              }
            }}
          />
        </div>
      )
    }

    return (
      <div className="chat-row">
        <button
          type="button"
          className={`tree-item chat-item${selected ? ' is-selected' : ''}`}
          aria-current={selected ? 'page' : undefined}
          onClick={() => {
            setMenu(null)
            onSelectChat(chat.id)
          }}
        >
          <MessageSquare size={15} strokeWidth={1.5} />
          <span className="tree-label">{chat.title}</span>
          <span className="tree-time tnum">{chat.time}</span>
        </button>
        <button
          type="button"
          className="row-menu-btn"
          aria-label={`Actions for ${chat.title}`}
          aria-haspopup="menu"
          aria-expanded={menu?.chat.id === chat.id}
          onClick={(event) => openMenu(event, chat)}
        >
          <MoreHorizontal size={15} strokeWidth={1.5} />
        </button>
      </div>
    )
  }

  return (
    <aside
      className={`sidebar app-sidebar${open ? ' is-open' : ' is-collapsed'}`}
      aria-label="Chats"
    >
      <div className="sidebar-head">
        <span className="t-h3">Chats</span>
        <div className="sidebar-actions">
          <IconButton small label="New chat" onClick={onNewChat}>
            <Plus size={16} strokeWidth={1.5} />
          </IconButton>
          <IconButton small label="Hide sidebar" onClick={onHide}>
            <PanelLeftClose size={16} strokeWidth={1.5} />
          </IconButton>
        </div>
      </div>
      <div className="sidebar-body">
        <div className="field-wrap side-search">
          <Search size={15} strokeWidth={1.5} />
          <input
            className="field field-sm"
            placeholder="Search chats"
            aria-label="Search chats"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </div>

        {matchedProjects.length > 0 ? (
          <div className="side-section">
            <div className="t-eyebrow side-label">Projects</div>
            <ul className="tree">
              {matchedProjects.map(({ project, chats }) => {
                const isOpen = q ? true : Boolean(expanded[project.id])
                return (
                  <li key={project.id}>
                    <button
                      type="button"
                      className="tree-item"
                      aria-expanded={isOpen}
                      onClick={() => onToggleProject(project.id)}
                    >
                      <ChevronDown
                        size={14}
                        strokeWidth={1.75}
                        className={`tree-chevron${isOpen ? '' : ' is-closed'}`}
                      />
                      <Folder size={15} strokeWidth={1.5} />
                      <span className="tree-label">{project.name}</span>
                      <span className="tree-count tnum">
                        {project.chats.length}
                      </span>
                    </button>
                    {isOpen ? (
                      <ul className="tree-children">
                        {chats.map((chat) => (
                          <li key={chat.id}>{renderChat(chat)}</li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}

        {matchedLoose.length > 0 ? (
          <div className="side-section">
            <div className="t-eyebrow side-label">Chats</div>
            <ul className="tree">
              {matchedLoose.map((chat) => (
                <li key={chat.id}>{renderChat(chat)}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {empty ? (
          <p className="t-caption side-empty">
            Nothing matches “{query.trim()}”.
          </p>
        ) : null}
      </div>
      <SidebarFooter />

      {menu ? (
        <div
          className="glass menu chat-menu"
          role="menu"
          aria-label="Chat actions"
          style={{ left: menu.left, top: menu.top }}
        >
          <div className="t-eyebrow menu-label chat-menu-title">
            {menu.chat.title}
          </div>
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            onClick={() => startRename(menu.chat)}
          >
            <Pencil size={15} strokeWidth={1.5} />
            Rename
          </button>
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            onClick={() => {
              onForkChat(menu.chat.id)
              setMenu(null)
            }}
          >
            <GitBranch size={15} strokeWidth={1.5} />
            Fork chat
          </button>
          <div className="menu-sep" />
          <button
            type="button"
            className="menu-item is-danger"
            role="menuitem"
            onClick={() => {
              onRequestDelete(menu.chat.id)
              setMenu(null)
            }}
          >
            <Trash2 size={15} strokeWidth={1.5} />
            Delete
          </button>
        </div>
      ) : null}
    </aside>
  )
}
