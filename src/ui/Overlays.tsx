import { uiText } from '../lib/language'
import type { ReactNode } from 'react'
import {
  Bot,
  CheckCircle2,
  Cpu,
  Copy,
  Folder,
  GitBranch,
  MessageSquare,
  Pencil,
  Plus,
  Scissors,
  Search,
  Settings,
  Terminal,
  Trash2,
} from 'lucide-react'
import { Button } from './Button'

export function OverlayTile({
  label,
  wide,
  tall,
  children,
}: {
  label: string
  wide?: boolean
  tall?: boolean
  children: ReactNode
}) {
  return (
    <figure
      className="ov-tile"
      style={wide ? { gridColumn: '1 / -1' } : undefined}
    >
      <div className={`ov-canvas${tall ? ' is-tall' : ''}`}>
        <div className="ov-mock" aria-hidden="true">
          <div className="mock-line" style={{ width: '38%' }} />
          <div className="mock-line" style={{ width: '62%' }} />
          <div className="mock-block" />
          <div className="mock-line" style={{ width: '48%' }} />
        </div>
        {children}
      </div>
      <figcaption className="t-caption">{label}</figcaption>
    </figure>
  )
}

export function DropdownMenu() {
  return (
    <div className="glass menu pos-tr" role="menu" aria-label={uiText("Chat actions")}>
      <button type="button" className="menu-item" role="menuitem">
        <Plus size={15} strokeWidth={1.5} />
        {uiText("New chat")}
        <span className="kbd">⌘N</span>
      </button>
      <button type="button" className="menu-item" role="menuitem">
        <Search size={15} strokeWidth={1.5} />
        {uiText("Search")}
        <span className="kbd">⌘K</span>
      </button>
      <div className="menu-sep" />
      <button type="button" className="menu-item" role="menuitem">
        <Pencil size={15} strokeWidth={1.5} />
        {uiText("Rename")}
      </button>
      <button type="button" className="menu-item" role="menuitem">
        <GitBranch size={15} strokeWidth={1.5} />
        {uiText("Fork chat")}
      </button>
      <div className="menu-sep" />
      <button
        type="button"
        className="menu-item is-danger"
        role="menuitem"
      >
        <Trash2 size={15} strokeWidth={1.5} />
        {uiText("Delete")}
      </button>
    </div>
  )
}

export function ContextMenu() {
  return (
    <div className="glass menu pos-tl" role="menu" aria-label={uiText("Context actions")}>
      <button type="button" className="menu-item" role="menuitem">
        <Copy size={15} strokeWidth={1.5} />
        {uiText("Copy")}
        <span className="kbd">⌘C</span>
      </button>
      <button type="button" className="menu-item" role="menuitem">
        <Scissors size={15} strokeWidth={1.5} />
        {uiText("Cut")}
        <span className="kbd">⌘X</span>
      </button>
      <div className="menu-sep" />
      <button type="button" className="menu-item" role="menuitem">
        <Terminal size={15} strokeWidth={1.5} />
        {uiText("Inspect")}
        <span className="kbd">⌥⌘I</span>
      </button>
    </div>
  )
}

export function TooltipBubble() {
  return (
    <div className="glass tooltip-bubble pos-bottom-center">
      {uiText("Runs on your server")}
    </div>
  )
}

export function PopoverCard() {
  return (
    <div className="glass popover pos-br">
      <div className="t-h3">Model &amp; reasoning</div>
      <p className="t-caption" style={{ marginTop: 4 }}>
        {uiText("Scoped to this chat.")}
      </p>
      <div
        className="flex items-center justify-between"
        style={{ marginTop: 12 }}
      >
        <span className="tag-mono">
          <Cpu size={12} strokeWidth={1.5} />
          opencode-go
        </span>
        <span className="badge">high</span>
      </div>
      <Button
        size="sm"
        variant="secondary"
        style={{ marginTop: 12, width: '100%' }}
      >
        {uiText("Change model")}
      </Button>
    </div>
  )
}

export function CommandPalette() {
  return (
    <div className="glass palette pos-center">
      <div className="palette-search">
        <Search size={16} strokeWidth={1.5} />
        <input
          className="palette-input"
          placeholder={uiText("Search chats, agents, settings…")}
          aria-label={uiText("Search commands")}
        />
        <span className="kbd">Esc</span>
      </div>
      <div className="palette-body">
        <div className="palette-group">
          <div className="t-eyebrow palette-group-label">{uiText("Conversations")}</div>
          <div className="palette-item is-active">
            <MessageSquare size={15} strokeWidth={1.5} />
            Weekly review
            <span className="kbd">⌘1</span>
          </div>
          <div className="palette-item">
            <MessageSquare size={15} strokeWidth={1.5} />
            Refactor the SSE parser
            <span className="kbd">⌘2</span>
          </div>
        </div>
        <div className="palette-group">
          <div className="t-eyebrow palette-group-label">{uiText("Agents")}</div>
          <div className="palette-item">
            <Bot size={15} strokeWidth={1.5} />
            chat
            <span className="kbd">⌘3</span>
          </div>
          <div className="palette-item">
            <Bot size={15} strokeWidth={1.5} />
            research
            <span className="kbd">⌘4</span>
          </div>
        </div>
        <div className="palette-group">
          <div className="t-eyebrow palette-group-label">{uiText("Navigate")}</div>
          <div className="palette-item">
            <Folder size={15} strokeWidth={1.5} />
            {uiText("Workspace")}
            <span className="kbd">G then W</span>
          </div>
          <div className="palette-item">
            <Settings size={15} strokeWidth={1.5} />
            {uiText("Settings")}
            <span className="kbd">⌘,</span>
          </div>
        </div>
      </div>
    </div>
  )
}

export function ModalCard() {
  return (
    <div
      className="glass modal pos-center"
      role="dialog"
      aria-label={uiText("Delete this chat")}
    >
      <div className="modal-head">
        <div className="t-h3">{uiText("Delete this chat?")}</div>
      </div>
      <div className="modal-body">
        <p className="t-body-2">
          {uiText("The transcript stays on the server until purged. This cannot be\r\n          undone from the app.")}
        </p>
      </div>
      <div className="modal-foot">
        <Button size="sm" variant="ghost">
          {uiText("Cancel")}
        </Button>
        <Button size="sm" variant="danger" icon={Trash2}>
          {uiText("Delete")}
        </Button>
      </div>
    </div>
  )
}

export function ToastBar() {
  return (
    <div className="glass toast pos-bottom-center">
      <CheckCircle2
        size={16}
        strokeWidth={1.5}
        style={{ color: 'var(--success)' }}
      />
      <span>Job completed in 2m 14s</span>
      <button type="button" className="toast-action">
        {uiText("View run")}
      </button>
    </div>
  )
}
