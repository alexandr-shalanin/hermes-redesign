/**
 * Approval requests raised by Hermes over the gateway socket.
 *
 * The gateway sends a JSON-RPC request with `method: "approval"` and blocks
 * the tool until the matching response frame carries the user's choice.
 */

export type ApprovalChoice = 'once' | 'session' | 'always' | 'deny'
export type ApprovalKind = 'command' | 'access' | 'network'
export type ApprovalAccessLevel = 'read' | 'read_write'

export interface ApprovalPayload {
  requestId?: string
  command: string
  description: string
  choices: ApprovalChoice[]
  allowPermanent: boolean
  allowSession: boolean
  smartDenied: boolean
  kind: ApprovalKind
  toolName?: string
  path?: string
  access?: ApprovalAccessLevel
  host?: string
  label?: string
  risk?: string
}

export interface ApprovalRequest extends ApprovalPayload {
  /** Stable key for rendering and removal. */
  key: string
  /** JSON-RPC request id used to answer over the socket. */
  serverRequestId?: string
  /** Runtime session id Hermes uses for the `approval.respond` RPC fallback. */
  runtime: string
  threadKey: string
  chatId: string
}

const VALID_CHOICES: ApprovalChoice[] = ['once', 'session', 'always', 'deny']

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** Parse an `approval` server-request payload or `pending_approval` snapshot. */
export function parseApprovalPayload(
  raw: Record<string, unknown> | null | undefined,
): ApprovalPayload | null {
  if (!raw || typeof raw !== 'object') return null

  const kind: ApprovalKind =
    raw.kind === 'access' || raw.kind === 'network' ? raw.kind : 'command'
  const path = text(raw.path)
  const host = text(raw.host)
  if (kind === 'access' && !path.trim()) return null
  if (kind === 'network' && !host.trim()) return null

  const smartDenied = raw.smart_denied === true
  const allowSession = raw.allow_session !== false
  const allowPermanent = raw.allow_permanent !== false

  let choices = Array.isArray(raw.choices)
    ? raw.choices.filter(
        (choice): choice is ApprovalChoice =>
          typeof choice === 'string' &&
          (VALID_CHOICES as string[]).includes(choice),
      )
    : []
  choices = [...new Set(choices)]
  if (!choices.length) {
    choices = ['once']
    if (!smartDenied && allowSession) {
      choices.push('session')
      if (allowPermanent) choices.push('always')
    }
    choices.push('deny')
  }

  const command = text(raw.command)
  const description =
    text(raw.description).trim() ||
    (kind === 'command' ? 'Hermes needs your approval before running this command.' : '')
  const toolName = text(raw.tool_name).trim()
  const label = text(raw.label).trim()
  const risk = text(raw.risk).trim()
  const requestId = text(raw.request_id).trim()
  const access =
    raw.access === 'read' || raw.access === 'read_write' ? raw.access : undefined

  return {
    ...(requestId ? { requestId } : {}),
    command,
    description,
    choices,
    allowPermanent,
    allowSession,
    smartDenied,
    kind,
    ...(toolName ? { toolName } : {}),
    ...(kind === 'access' ? { path } : {}),
    ...(kind === 'access' && access ? { access } : {}),
    ...(kind === 'network' ? { host } : {}),
    ...(kind === 'network' && label ? { label } : {}),
    ...(risk ? { risk } : {}),
  }
}

export function approvalKey(serverRequestId: string | undefined, requestId: string | undefined, runtime: string) {
  if (serverRequestId) return `srq:${serverRequestId}`
  if (requestId) return `req:${requestId}`
  return `local:${runtime}`
}

/** The JSON-RPC result for an approval request. */
export function approvalResult(choice: ApprovalChoice, reason?: string): Record<string, unknown> {
  const trimmed = reason?.trim()
  return {
    choice,
    ...(choice === 'deny' && trimmed ? { reason: trimmed } : {}),
  }
}
