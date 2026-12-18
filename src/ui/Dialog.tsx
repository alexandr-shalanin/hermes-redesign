import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { Button } from './Button'

interface ConfirmDialogProps {
  title: string
  children: ReactNode
          confirmLabel: string
          confirmVariant?: 'danger' | 'primary'
          cancelLabel?: string
          confirmLoading?: boolean
          confirmDisabled?: boolean
          onConfirm: () => void
          onCancel: () => void
}

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  confirmVariant = 'danger',
  cancelLabel = 'Cancel',
  confirmLoading = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !confirmLoading) onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [confirmLoading, onCancel])

  return (
    <div
      className="modal-scrim"
      onMouseDown={(event) => {
        if (!confirmLoading && event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        className="glass modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
      >
        <div className="modal-head">
          <div className="t-h3" id="confirm-title">
            {title}
          </div>
        </div>
        <div className="modal-body">
          <p className="t-body-2">{children}</p>
        </div>
        <div className="modal-foot">
          <Button size="sm" variant="ghost" autoFocus disabled={confirmLoading} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            size="sm"
            variant={confirmVariant}
            loading={confirmLoading}
            disabled={confirmDisabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
