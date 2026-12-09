/**
 * Hermes gateway client used by the chat tab.
 *
 * REST (`/api/*`) covers listings, history and model options. Chat turns,
 * mutations and branching go over the gateway JSON-RPC socket at `/api/ws`.
 * Auth is the dashboard session token, either pasted by the user or read from
 * the backend's own page on loopback (`hermes serve` mints one per start).
 */

export interface HermesEndpoint {
  url: string
  token: string
}

export interface HermesStatus {
  version?: string
  gateway_running?: boolean
  active_sessions?: number
  auth_required?: boolean
}

export interface HermesSessionPreview {
  id: string
  title?: string | null
  preview?: string | null
  started_at?: number
  last_active?: number
  message_count?: number
  model?: string | null
  source?: string
}

export interface HermesProject {
  id: string
  label?: string | null
  path?: string | null
  isNoProject?: boolean
  sessionCount?: number
  previewSessions?: HermesSessionPreview[]
}

export interface HermesProjectTree {
  projects: HermesProject[]
  active_id?: string | null
  errors?: unknown[]
}

export interface HermesHistoryMessage {
  id: number | string
  role: string
  content?: unknown
  tool_name?: string | null
  tool_calls?: unknown
  timestamp?: number
  reasoning?: string | null
}

export interface HermesHistory {
  session_id: string
  messages: HermesHistoryMessage[]
}

export interface HermesModelProvider {
  slug: string
  name: string
  models: string[]
  is_current?: boolean
}

export interface HermesModelOptions {
  providers: HermesModelProvider[]
  model?: string
  provider?: string
}

export interface HermesTestResult {
  version: string
  sessions: number
  gatewayRunning: boolean
  discoveredToken: string | null
}

export class HermesRequestError extends Error {
  status?: number
  detail?: unknown

  constructor(message: string, status?: number, detail?: unknown) {
    super(message)
    this.name = 'HermesRequestError'
    this.status = status
    this.detail = detail
  }
}

export function normalizeUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`
}

function endpointFor(endpoint: HermesEndpoint): string {
  return normalizeUrl(endpoint.url)
}

function authHeaders(endpoint: HermesEndpoint): HeadersInit {
  return endpoint.token
    ? { Authorization: `Bearer ${endpoint.token}` }
    : {}
}

async function request<T>(
  endpoint: HermesEndpoint,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const base = endpointFor(endpoint)
  if (!base) throw new HermesRequestError('Enter the server address first.')

  const headers = new Headers(init?.headers)
  headers.set('Accept', 'application/json')
  const auth = authHeaders(endpoint)
  for (const [key, value] of Object.entries(auth)) headers.set(key, value)

  let response: Response
  try {
    response = await fetch(`${base}${path}`, { ...init, headers })
  } catch (error) {
    throw new HermesRequestError(
      'Could not reach the server. Check the address, that the backend is running, and that this page is allowed by CORS.',
      undefined,
      error,
    )
  }

  if (!response.ok) {
    let detail: unknown = null
    try {
      detail = await response.json()
    } catch {
      detail = await response.text().catch(() => null)
    }
    const message =
      detail && typeof detail === 'object' && 'detail' in detail
        ? String((detail as { detail: unknown }).detail)
        : `The server answered ${response.status}.`
    throw new HermesRequestError(message, response.status, detail)
  }

  return response.json() as Promise<T>
}

export function describeHermesError(error: unknown): string {
  if (error instanceof HermesRequestError) {
    if (error.status === 401)
      return 'The token was rejected. Paste the deployment session token.'
    if (error.status === 403)
      return 'This token has no permission for that request.'
    return error.message
  }
  if (error instanceof Error) return error.message
  return 'The gateway did not answer.'
}

function isLoopback(value: string): boolean {
  try {
    const host = new URL(normalizeUrl(value)).hostname
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]'
    )
  } catch {
    return false
  }
}

export function isLoopbackUrl(value: string): boolean {
  return isLoopback(value)
}

/**
 * Loopback `hermes serve` injects its per-process token into the SPA HTML.
 * Reading it here saves the user from copying a secret out of the browser.
 */
export async function discoverLocalToken(url: string): Promise<string | null> {
  if (!isLoopback(url)) return null
  try {
    const response = await fetch(`${normalizeUrl(url)}/`, {
      headers: { Accept: 'text/html' },
    })
    if (!response.ok) return null
    const html = await response.text()
    return html.match(/SESSION_TOKEN__\s*=\s*"([^"]+)"/)?.[1] ?? null
  } catch {
    return null
  }
}

export async function fetchStatus(
  endpoint: HermesEndpoint,
): Promise<HermesStatus> {
  return request<HermesStatus>(endpoint, '/api/status')
}

export async function testConnection(
  url: string,
  token: string,
): Promise<HermesTestResult> {
  const base = normalizeUrl(url)
  if (!base) throw new HermesRequestError('Enter the server address first.')

  const status = await fetchStatus({ url: base, token: '' })
  let workingToken = token.trim()
  let discovered: string | null = null

  if (!workingToken && isLoopback(base)) {
    discovered = await discoverLocalToken(base)
    if (discovered) workingToken = discovered
  }
  if (!workingToken) {
    throw new HermesRequestError(
      'Enter the access token. On a loopback backend you can leave it empty and let the app read it from the server page.',
    )
  }

  const readSessions = (value: string) =>
    request<{ total?: number }>(
      { url: base, token: value },
      '/api/sessions?limit=1',
    )

  let sessions: { total?: number }
  try {
    sessions = await readSessions(workingToken)
  } catch (error) {
    if (isLoopback(base) && !discovered) {
      const fresh = await discoverLocalToken(base)
      if (fresh && fresh !== workingToken) {
        workingToken = fresh
        discovered = fresh
        sessions = await readSessions(workingToken)
      } else {
        throw error
      }
    } else {
      throw error
    }
  }

  return {
    version: status.version ?? 'unknown',
    sessions: sessions.total ?? 0,
    gatewayRunning: Boolean(status.gateway_running),
    discoveredToken: discovered,
  }
}

export async function fetchProjectTree(
  endpoint: HermesEndpoint,
): Promise<HermesProjectTree> {
  return request<HermesProjectTree>(
    endpoint,
    '/api/profiles/projects/tree?preview_limit=200&session_limit=2000',
  )
}

export async function fetchHistory(
  endpoint: HermesEndpoint,
  sessionId: string,
): Promise<HermesHistory> {
  return request<HermesHistory>(
    endpoint,
    `/api/sessions/${encodeURIComponent(sessionId)}/messages?inline_images=false`,
  )
}

export async function fetchModelOptions(
  endpoint: HermesEndpoint,
): Promise<HermesModelOptions> {
  return request<HermesModelOptions>(endpoint, '/api/model/options')
}

/* ------------------------------------------------------------------ *
 *  WebSocket JSON-RPC
 * ------------------------------------------------------------------ */

type GatewayFrame = {
  jsonrpc?: string
  id?: string | number
  method?: string
  params?: {
    type?: string
    payload?: Record<string, unknown>
    session_id?: string
    [key: string]: unknown
  }
  result?: unknown
  error?: { code?: number; message?: string; data?: unknown }
}

type EventHandler = (params: NonNullable<GatewayFrame['params']>) => void

interface PendingRequest {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: number
}

export class HermesGateway {
  private readonly endpoint: HermesEndpoint
  private socket: WebSocket | null = null
  private connecting: Promise<void> | null = null
  private pending = new Map<string, PendingRequest>()
  private handlers = new Set<EventHandler>()
  private nextId = 1
  private silentClose = false

  constructor(endpoint: HermesEndpoint) {
    this.endpoint = endpoint
  }

  onEvent(handler: EventHandler): () => void {
    this.handlers.add(handler)
    return () => this.handlers.delete(handler)
  }

  async connect(): Promise<void> {
    if (this.socket?.readyState === WebSocket.OPEN) return
    if (this.connecting) return this.connecting

    const base = normalizeUrl(this.endpoint.url)
    if (!base) throw new Error('Enter the server address first.')
    const wsBase = base.replace(/^http/i, 'ws')
    const token = encodeURIComponent(this.endpoint.token)

    this.connecting = new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(`${wsBase}/api/ws?token=${token}`)
      const timeout = window.setTimeout(() => {
        socket.close()
        reject(new Error('The gateway did not answer in time.'))
      }, 12_000)

      socket.onopen = () => {
        window.clearTimeout(timeout)
        this.socket = socket
        this.connecting = null
        resolve()
      }

      socket.onerror = () => {
        window.clearTimeout(timeout)
        this.connecting = null
        reject(new Error('Could not open the gateway socket.'))
      }

      socket.onmessage = (event) => {
        this.handleFrame(event.data)
      }

      socket.onclose = () => {
        window.clearTimeout(timeout)
        this.socket = null
        this.connecting = null
        for (const [id, pending] of this.pending) {
          window.clearTimeout(pending.timer)
          pending.reject(new Error('The gateway socket closed.'))
          this.pending.delete(id)
        }
        if (this.silentClose) {
          this.silentClose = false
          return
        }
        for (const handler of this.handlers) {
          handler({ type: 'gateway.closed' })
        }
      }
    })

    return this.connecting
  }

  private handleFrame(raw: unknown) {
    if (typeof raw !== 'string') return
    let frame: GatewayFrame
    try {
      frame = JSON.parse(raw) as GatewayFrame
    } catch {
      return
    }

    if (frame.id !== undefined && frame.id !== null) {
      const key = String(frame.id)
      const pending = this.pending.get(key)
      if (pending) {
        window.clearTimeout(pending.timer)
        this.pending.delete(key)
        if (frame.error) {
          pending.reject(
            new Error(frame.error.message ?? 'The gateway refused the request.'),
          )
        } else {
          pending.resolve(frame.result)
        }
      }
      return
    }

    if (frame.method === 'event' && frame.params) {
      for (const handler of this.handlers) handler(frame.params)
    }
  }

  async request<T = Record<string, unknown>>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 120_000,
  ): Promise<T> {
    await this.connect()
    const socket = this.socket
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new Error('The gateway socket is not connected.')
    }

    const id = `h${this.nextId++}`
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`The gateway did not answer ${method}.`))
      }, timeoutMs)

      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      })

      socket.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }))
    })
  }

  close() {
    this.silentClose = true
    this.socket?.close()
    this.socket = null
  }
}

/* ------------------------------------------------------------------ *
 *  Display helpers
 * ------------------------------------------------------------------ */

export function basename(path: string | null | undefined): string {
  if (!path) return ''
  return path.split('/').filter(Boolean).pop() ?? path
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

export function formatSessionTime(epochSeconds?: number): string {
  if (!epochSeconds) return ''
  const date = new Date(epochSeconds * 1000)
  const now = new Date()
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime()
  const startOfDate = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime()
  const days = Math.round((startOfToday - startOfDate) / 86_400_000)

  if (days <= 0) {
    return date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
  }
  if (days === 1) return 'Yesterday'
  if (days < 7) return WEEKDAYS[date.getDay()]
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`
}

export function formatClock(epochSeconds?: number): string | undefined {
  if (!epochSeconds) return undefined
  return new Date(epochSeconds * 1000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export function textFromContent(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object' && 'text' in part) {
          return String((part as { text: unknown }).text ?? '')
        }
        return ''
      })
      .join('')
      .trim()
  }
  if (content && typeof content === 'object' && 'text' in content) {
    return String((content as { text: unknown }).text ?? '')
  }
  return ''
}
