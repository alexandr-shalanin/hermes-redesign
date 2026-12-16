import { uiText } from '../lib/language'
import { useState } from 'react'
import { FolderOpen, Globe, Loader2, ShieldAlert } from 'lucide-react'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/Dialog'
import type { ApprovalChoice, ApprovalRequest } from '../lib/approvals'

interface ApprovalCardProps {
  request: ApprovalRequest
  onRespond: (request: ApprovalRequest, choice: ApprovalChoice, reason?: string) => Promise<void>
}

function Spinner() {
  return <Loader2 size={14} strokeWidth={1.8} className="spin" aria-hidden="true" />
}

export function ApprovalStack({
  requests,
  onRespond,
}: {
  requests: ApprovalRequest[]
  onRespond: ApprovalCardProps['onRespond']
}) {
  if (!requests.length) return null
  return (
    <div className="approvals-stack">
      {requests.map((request) => (
        <ApprovalCard key={request.key} request={request} onRespond={onRespond} />
      ))}
    </div>
  )
}

/** Inline card for a command, folder or site approval parked by Hermes. */
export function ApprovalCard({ request, onRespond }: ApprovalCardProps) {
  const [submitting, setSubmitting] = useState<ApprovalChoice | null>(null)
  const [error, setError] = useState('')
  const [confirmAlways, setConfirmAlways] = useState(false)
  const [denying, setDenying] = useState(false)
  const [denyReason, setDenyReason] = useState('')

  const isCommand = request.kind === 'command'
  const allowOnce = request.choices.includes('once')
  const allowSession = request.choices.includes('session')
  const allowAlways = request.choices.includes('always')
  const busy = submitting !== null

  const command = request.command.trim()
  const description = request.description.trim()
  const showDescription = Boolean(
    description &&
      description !== command &&
      (description.toLowerCase() !== 'dangerous command' || !command),
  )
  const title =
    request.kind === 'access'
      ? 'Allow folder access?'
      : request.kind === 'network'
        ? 'Allow website access?'
        : 'Approval required'
  const Icon =
    request.kind === 'access' ? FolderOpen : request.kind === 'network' ? Globe : ShieldAlert
  const alwaysTitle =
    request.kind === 'access'
      ? 'Always allow this folder?'
      : request.kind === 'network'
        ? 'Always allow this site?'
        : 'Always allow this command?'
  const alwaysDescription =
    request.kind === 'access'
      ? 'This folder is added to the sandbox allowlist. Hermes won’t ask again for it in any chat.'
      : request.kind === 'network'
        ? 'This site is added to the allowed sites list. Hermes won’t ask again for it in any chat.'
        : 'This command pattern is added to the permanent allowlist. Hermes won’t ask again for commands like this, in this session or any future one.'

  async function respond(choice: ApprovalChoice, reason?: string) {
    if (busy) return
    setSubmitting(choice)
    setError('')
    try {
      await onRespond(request, choice, reason)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not send your answer.')
      setSubmitting(null)
    }
  }

  const allowLabel = isCommand ? uiText('Allow once') : uiText('Allow')

  return (
    <>
      <section
        className="approval-card"
        data-approval-kind={request.kind}
        data-request-id={request.requestId ?? request.serverRequestId}
        aria-label={uiText("Approval request")}
      >
        <header className="approval-card-head">
          <span className="approval-card-icon" aria-hidden="true">
            <Icon size={17} strokeWidth={1.6} />
          </span>
          <div className="approval-card-heading">
            <span className="approval-card-kicker">{uiText("Permission needed")}</span>
            <h2 className="approval-card-title">{title}</h2>
          </div>
          {request.toolName ? (
            <span className="approval-card-tool" title={request.toolName}>
              {request.toolName}
            </span>
          ) : null}
        </header>

        {request.kind === 'access' && request.path ? (
          <div className="approval-target">
            <code className="approval-target-value">{request.path}</code>
            {request.access ? (
              <span className="approval-target-meta">
                {request.access === 'read_write' ? uiText('Read and write') : uiText('Read only')}
              </span>
            ) : null}
          </div>
        ) : request.kind === 'network' && request.host ? (
          <div className="approval-target">
            <code className="approval-target-value">{request.label || request.host}</code>
            {request.label && request.label !== request.host ? (
              <span className="approval-target-meta">{request.host}</span>
            ) : null}
          </div>
        ) : null}

        {isCommand && command ? (
          <pre className="approval-command">{command}</pre>
        ) : null}

        {showDescription ? <p className="approval-description">{description}</p> : null}

        {request.risk ? <p className="approval-risk">{request.risk}</p> : null}

        {denying ? (
          <form
            className="approval-deny-form"
            onSubmit={(event) => {
              event.preventDefault()
              void respond('deny', denyReason)
            }}
          >
            <input
              className="field field-sm approval-deny-input"
              aria-label={uiText("Reason for denying")}
              placeholder={uiText("Tell Hermes why (optional)")}
              maxLength={500}
              value={denyReason}
              disabled={busy}
              autoFocus
              onChange={(event) => setDenyReason(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !busy) {
                  event.preventDefault()
                  event.stopPropagation()
                  setDenying(false)
                }
              }}
            />
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setDenying(false)}
            >
              {uiText("Cancel")}
            </Button>
            <Button size="sm" variant="danger" type="submit" disabled={busy}>
              {submitting === 'deny' ? <Spinner /> : null}
              {uiText("Deny")}
            </Button>
          </form>
        ) : (
          <div className="approval-actions">
            <Button
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() => {
                if (isCommand) void respond('deny')
                else setDenying(true)
              }}
            >
              {submitting === 'deny' && isCommand ? <Spinner /> : null}
              {uiText("Deny")}
            </Button>
            {allowSession ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void respond('session')}
              >
                {submitting === 'session' ? <Spinner /> : null}
                {uiText("Allow for session")}
              </Button>
            ) : null}
            {allowAlways ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => setConfirmAlways(true)}
              >
                {uiText("Always allow")}
              </Button>
            ) : null}
            {allowOnce ? (
              <Button
                size="sm"
                variant="primary"
                disabled={busy}
                title={isCommand ? undefined : 'Until the sandbox is switched off'}
                onClick={() => void respond('once')}
              >
                {submitting === 'once' ? <Spinner /> : null}
                {allowLabel}
              </Button>
            ) : null}
          </div>
        )}

        {error ? (
          <p className="approval-error" role="alert">
            {error}
          </p>
        ) : null}
      </section>

      {confirmAlways ? (
        <ConfirmDialog
          title={alwaysTitle}
          confirmLabel={uiText("Always allow")}
          confirmVariant="danger"
          onCancel={() => setConfirmAlways(false)}
          onConfirm={() => {
            setConfirmAlways(false)
            void respond('always')
          }}
        >
          {alwaysDescription}
        </ConfirmDialog>
      ) : null}
    </>
  )
}
