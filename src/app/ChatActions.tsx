import { uiText } from '../lib/language'
import { useEffect, useId, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { GitBranch, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { Button } from '../ui/Button'
import { getUiScale } from '../lib/useAppearance'

interface ChatActionsProps {
  disabled?: boolean
  onRename: () => void
  onFork: () => void
  onDelete: () => void
}

export function ChatActionsMenu({
  id,
  menuRef,
  onRename,
  onFork,
  onDelete,
}: ChatActionsProps & { id?: string; menuRef: RefObject<HTMLDivElement | null> }) {
  function run(action: () => void) {
    menuRef.current?.hidePopover()
    action()
  }

  return (
    <div
      id={id}
      ref={menuRef}
      popover="auto"
      className="glass menu chats-actions-menu"
      role="group"
      aria-label={uiText("Chat actions")}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation()
      }}
    >
      <button type="button" className="menu-item" onClick={() => run(onRename)} autoFocus>
        <Pencil size={15} strokeWidth={1.5} />
        {uiText("Rename")}
      </button>
      <button type="button" className="menu-item" onClick={() => run(onFork)}>
        <GitBranch size={15} strokeWidth={1.5} />
        {uiText("Fork chat")}
      </button>
      <div className="menu-sep" />
      <button type="button" className="menu-item is-danger" onClick={() => run(onDelete)}>
        <Trash2 size={15} strokeWidth={1.5} />
        {uiText("Delete")}
      </button>
    </div>
  )
}

export function ChatActions({ disabled, ...actions }: ChatActionsProps) {
  const id = useId()
  const menuRef = useRef<HTMLDivElement>(null)

  return (
    <>
      <button
        type="button"
        className="icon-btn icon-btn-sm"
        aria-label={uiText("Chat actions")}
        title={uiText("Chat actions")}
        popoverTarget={id}
        disabled={disabled}
        onClick={(event) => {
          const menu = menuRef.current
          if (!menu) return
          const trigger = event.currentTarget.getBoundingClientRect()
          const scale = getUiScale()
          const viewportWidth = window.innerWidth / scale
          const width = Math.min(viewportWidth - 16, 184)
          const left = Math.max(8, Math.min(trigger.right / scale - width, viewportWidth - width - 8))
          menu.style.left = `${left}px`
          menu.style.top = `${Math.min(trigger.bottom / scale + 5, window.innerHeight / scale - 132)}px`
        }}
      >
        <MoreHorizontal size={17} strokeWidth={1.6} />
      </button>
      <ChatActionsMenu id={id} menuRef={menuRef} {...actions} />
    </>
  )
}

export function RenameChatDialog({
  title,
  onCancel,
  onRename,
}: {
  title: string
  onCancel: () => void
  onRename: (title: string) => void
}) {
  const [draft, setDraft] = useState(title)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const labelId = useId()

  useEffect(() => {
    dialogRef.current?.showModal()
  }, [])

  const next = draft.trim()
  return (
    <dialog
      className="glass modal chats-rename-dialog"
      ref={dialogRef}
      aria-labelledby={labelId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation()
      }}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
    >
      <form onSubmit={(event) => {
        event.preventDefault()
        if (next && next !== title) onRename(next)
      }}>
        <div className="modal-head">
          <h2 className="t-h3" id={labelId}>{uiText("Rename chat")}</h2>
        </div>
        <div className="modal-body">
          <input
            className="field"
            aria-label={uiText("Chat title")}
            value={draft}
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setDraft(event.target.value)}
          />
        </div>
        <div className="modal-foot">
          <Button size="sm" variant="ghost" onClick={onCancel}>{uiText("Cancel")}</Button>
          <Button size="sm" type="submit" disabled={!next || next === title}>{uiText("Save")}</Button>
        </div>
      </form>
    </dialog>
  )
}
