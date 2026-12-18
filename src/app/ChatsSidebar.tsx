import { useEffect, useId, useRef } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'
import { getUiScale } from '../lib/useAppearance'
import {
  ChevronDown,
  Cloud,
  Folder,
  FolderPlus,
  Laptop,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react'
import { ChatActionsMenu } from './ChatActions'
import type { Chat, Project } from './data'


interface ChatsSidebarProps {
  open: boolean
  newChatActive: boolean
  projects: Project[]
  looseChats: Chat[]
  selectedChatId: string
  busyChatIds?: string[]
  readOnly?: boolean
  projectActionLabel?: string
  expanded: Record<string, boolean>
  onToggleProject: (id: string) => void
  onSelectChat: (id: string) => void
  onNewChat: () => void
  onNewChatInProject: (project: Project) => void
  onNewProject: () => void
  onRequestDeleteProject: (project: Project) => void
  onRequestRename: (id: string) => void
  onForkChat: (id: string) => void
  onRequestDelete: (id: string) => void
}

export function ChatsSidebar({
  open,
  newChatActive,
  projects,
  looseChats,
  selectedChatId,
  busyChatIds = [],
  readOnly = false,
  projectActionLabel = 'Delete project',
  expanded,
  onToggleProject,
  onSelectChat,
  onNewChat,
  onNewChatInProject,
  onNewProject,
  onRequestDeleteProject,
  onRequestRename,
  onForkChat,
  onRequestDelete,
}: ChatsSidebarProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const menuChatId = useRef<string | null>(null)
  const projectMenuRef = useRef<HTMLDivElement>(null)
  const projectTarget = useRef<Project | null>(null)
  const projectMenuId = useId()

  useEffect(() => {
    if (!open) {
      menuRef.current?.hidePopover()
      projectMenuRef.current?.hidePopover()
    }
  }, [open])

  function showProjectMenu(project: Project, trigger: HTMLElement, x?: number, y?: number) {
    const menu = projectMenuRef.current
    if (!menu) return
    if (menu.matches(':popover-open')) menu.hidePopover()
    projectTarget.current = project
    menu.showPopover()
    const scale = getUiScale()
    const rect = trigger.getBoundingClientRect()
    const width = menu.offsetWidth || 184
    const left = Math.max(8, Math.min((x ?? rect.right) / scale - width, window.innerWidth / scale - width - 8))
    const top = Math.max(8, Math.min((y ?? rect.bottom + 5) / scale, window.innerHeight / scale - 96))
    menu.style.left = `${left}px`
    menu.style.top = `${top}px`
    menu.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
  }

  function openProjectMenu(event: ReactMouseEvent<HTMLElement>, project: Project) {
    event.preventDefault()
    event.stopPropagation()
    showProjectMenu(project, event.currentTarget, event.clientX, event.clientY)
  }

  function runProjectAction(action: (project: Project) => void) {
    const project = projectTarget.current
    projectMenuRef.current?.hidePopover()
    if (project) action(project)
  }

  function showChatMenu(id: string, trigger: HTMLButtonElement, x: number, y: number) {
    const menu = menuRef.current
    if (!menu) return
    if (menu.matches(':popover-open')) menu.hidePopover()
    if (busyChatIds.includes(id)) return

    trigger.focus({ preventScroll: true })
    menuChatId.current = id
    menu.showPopover()
    const { width, height } = menu.getBoundingClientRect()
    const scale = getUiScale()
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8 * scale) / scale)}px`
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8 * scale) / scale)}px`
    menu.querySelector('button')?.focus({ preventScroll: true })
  }

  function runChatAction(action: (id: string) => void) {
    const id = menuChatId.current
    if (id && !busyChatIds.includes(id)) action(id)
  }

  function openChatMenu(event: ReactMouseEvent<HTMLButtonElement>, id: string) {
    event.preventDefault()
    const trigger = event.currentTarget
    const x = event.clientX
    const y = event.clientY
    const open = () => showChatMenu(id, trigger, x, y)
    // contextmenu fires before pointerup, and a popover opened in between
    // is light-dismissed as soon as the right button is released.
    if ((event.buttons & 2) === 2) {
      window.addEventListener('pointerup', () => {
        window.requestAnimationFrame(open)
      }, { capture: true, once: true })
      return
    }
    window.requestAnimationFrame(open)
  }

  function renderChat(chat: Chat) {
    const selected = selectedChatId === chat.id
    const busy = busyChatIds.includes(chat.id)
    return (
      <li key={chat.id}>
        <button
          type="button"
          className={`tree-item chat-item${selected ? ' is-selected' : ''}${busy ? ' is-busy' : ''}`}
          aria-current={selected ? 'page' : undefined}
          aria-busy={busy || undefined}
          aria-keyshortcuts={readOnly ? undefined : 'Shift+F10 ContextMenu'}
          title={chat.title}
          onClick={() => onSelectChat(chat.id)}
          onContextMenu={readOnly ? undefined : (event) => openChatMenu(event, chat.id)}
          onKeyDown={(event) => {
            if (!readOnly && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
              event.preventDefault()
              const { left, bottom } = event.currentTarget.getBoundingClientRect()
              showChatMenu(chat.id, event.currentTarget, left, bottom)
            }
          }}
        >
          <span className="tree-label">{chat.title}</span>
          {busy ? (
            <span className="chats-item-busy" role="status" aria-label="Agent working">
              <Loader2 size={13} strokeWidth={1.8} className="spin" aria-hidden="true" />
            </span>
          ) : (
            <span className="tree-time tnum">{chat.time}</span>
          )}
        </button>
      </li>
    )
  }

  return (
    <aside
      id="chats-sidebar"
      className={`sidebar app-sidebar chats-sidebar${open ? ' is-open' : ' is-collapsed'}`}
      aria-label="Chats"
      inert={!open}
    >
      <div className="sidebar-head" aria-hidden="true" />
      {readOnly ? <h3 className="t-eyebrow side-label">Hermes archive</h3> : <div className="chats-sidebar-controls">
        <button
          type="button"
          className={`chats-new${newChatActive ? ' is-active' : ''}`}
          onClick={onNewChat}
        >
          <Plus size={17} strokeWidth={1.6} />
          New chat
        </button>
        <button type="button" className="chats-new chats-new-project" onClick={onNewProject}>
          <FolderPlus size={17} strokeWidth={1.6} />
          New project
        </button>
      </div>}

      <div className="sidebar-body">
        {projects.length > 0 ? (
          <section className="side-section" aria-label="Projects">
            <h3 className="t-eyebrow side-label">Projects</h3>
            <ul className="tree">
              {projects.map((project) => {
                const isOpen = Boolean(expanded[project.id])
                return (
                  <li key={project.id} className="chats-project-group">
                    <div
                      className="chats-project-row"
                      onContextMenu={readOnly ? undefined : (event) => openProjectMenu(event, project)}
                    >
                      <button
                        type="button"
                        className="tree-item chats-project"
                        aria-expanded={isOpen}
                        aria-haspopup={readOnly ? undefined : 'menu'}
                        aria-controls={readOnly ? undefined : projectMenuId}
                        title={project.name}
                        onClick={() => onToggleProject(project.id)}
                        onKeyDown={(event) => {
                          if (!readOnly && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
                            event.preventDefault()
                            const { left, bottom } = event.currentTarget.getBoundingClientRect()
                            showProjectMenu(project, event.currentTarget, left, bottom)
                          }
                        }}
                      >
                        {project.location === 'cloud' ? (
                          <Cloud size={15} strokeWidth={2} />
                        ) : project.profile === 'mac' ? (
                          <Laptop size={15} strokeWidth={2} />
                        ) : (
                          <Folder size={15} strokeWidth={2} />
                        )}
                        <span className="tree-label">{project.name}</span>
                        <ChevronDown
                          size={14}
                          strokeWidth={1.75}
                          className={`tree-chevron${isOpen ? '' : ' is-closed'}`}
                        />
                      </button>
                      {!readOnly ? <button
                        type="button"
                        className="chats-project-add"
                        aria-label={`New chat in ${project.name}`}
                        title="New chat"
                        onClick={() => onNewChatInProject(project)}
                      >
                        <Plus size={14} strokeWidth={2} />
                      </button> : null}
                    </div>
                    <div
                      className={`chats-project-body${isOpen ? ' is-open' : ''}`}
                      aria-hidden={!isOpen}
                      inert={!isOpen}
                    >
                      <ul className="chats-project-chats">
                        {project.chats.length ? project.chats.map(renderChat) : (
                          <li className="chats-project-empty">No chats yet</li>
                        )}
                      </ul>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        ) : null}

        {looseChats.length > 0 ? (
          <section className="side-section" aria-label="Recent chats">
            <h3 className="t-eyebrow side-label">Recent</h3>
            <ul className="tree">{looseChats.map(renderChat)}</ul>
          </section>
        ) : null}

        {!projects.length && !looseChats.length ? (
          <p className="side-empty" role="status">
            No chats yet.
          </p>
        ) : null}
      </div>
      <ChatActionsMenu
        menuRef={menuRef}
        onRename={() => runChatAction(onRequestRename)}
        onFork={() => runChatAction(onForkChat)}
        onDelete={() => runChatAction(onRequestDelete)}
      />
      <div
        id={projectMenuId}
        ref={projectMenuRef}
        popover="auto"
        className="glass menu chats-actions-menu"
        role="menu"
        aria-label="Project actions"
        onKeyDown={(event) => {
          if (event.key === 'Escape') event.stopPropagation()
        }}
      >
        <button
          type="button"
          className="menu-item is-danger"
          onClick={() => runProjectAction(onRequestDeleteProject)}
        >
          <Trash2 size={15} strokeWidth={1.5} />
          {projectActionLabel}
        </button>
      </div>
    </aside>
  )
}
