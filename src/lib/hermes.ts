/**
 * Hermes gateway client used by the chat tab.
 *
 * REST (`/api/*`) covers listings, history and model options. Chat turns,
 * mutations and branching go over the gateway JSON-RPC socket at `/api/ws`.
 * Auth is the dashboard session token, either pasted by the user or read from
 * the backend's own page on loopback (`hermes serve` mints one per start).
 */

import { transportFetch } from './transport'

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
  provider?: string | null
  source?: string
  cwd?: string | null
  profile_name?: string | null
  profile?: string | null
}

export interface HermesSessionRecord extends HermesSessionPreview {
  transcript_revision?: number
  created_source?: string | null
  user_id?: string | null
  session_key?: string | null
  chat_type?: string | null
  profile_name?: string | null
  profile?: string | null
  is_default_profile?: boolean
  archived?: boolean
  hidden?: number
}

export interface HermesSessionList {
  sessions: HermesSessionRecord[]
  total?: number
}

export interface HermesProject {
  id: string
  label?: string | null
  path?: string | null
  isNoProject?: boolean
  isAuto?: boolean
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
  display_kind?: string | null
  display_metadata?: unknown
  tool_name?: string | null
  tool_call_id?: string | null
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

export interface HermesLiveSessionItem {
  id: string
  session_key?: string
  title?: string
  preview?: string
  status?: string
  started_at?: number
  last_active?: number
  message_count?: number
  model?: string
}

export interface HermesTestResult {
  version: string
  sessions: number
  gatewayRunning: boolean
  discoveredToken: string | null
}

export interface ContextUsage {
  used: number
  limit: number
  estimated: boolean
}

export function readContextUsage(value: unknown): ContextUsage | undefined {
  if (!value || typeof value !== 'object') return
  const usage = value as Record<string, unknown>
  const limit = usage.context_max ?? usage.context_length
  const used = usage.context_used ?? usage.context_tokens
  if (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit <= 0) return
  if (typeof used !== 'number' || !Number.isSafeInteger(used) || used < 0) return
  return {
    used: Math.min(used, limit),
    limit,
    estimated: usage.context_estimated === true || usage.context_source === 'local_estimate',
  }
}

function detailText(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item.trim()
        if (item && typeof item === 'object') {
          const record = item as Record<string, unknown>
          if (typeof record.msg === 'string') {
            const location = Array.isArray(record.loc)
              ? record.loc.map((part) => String(part)).join('.')
              : ''
            return location ? `${location}: ${record.msg}` : record.msg
          }
          return detailText(record)
        }
        return item === null || item === undefined ? '' : String(item)
      })
      .filter(Boolean)
      .join('; ')
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of ['message', 'error', 'detail', 'reason', 'msg']) {
      if (key in record) {
        const text = detailText(record[key])
        if (text) return text
      }
    }
    try {
      return JSON.stringify(value)
    } catch {
      return ''
    }
  }
  return value === null || value === undefined ? '' : String(value)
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

export async function request<T>(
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
    response = await transportFetch(`${base}${path}`, { ...init, headers })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new HermesRequestError(
      `Could not reach the server. Check the address, that the backend is running, and that this page is allowed by CORS.${detail ? ` (${detail})` : ''}`,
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
    const parsed =
      detail && typeof detail === 'object' && 'detail' in detail
        ? (detail as { detail: unknown }).detail
        : detail
    const message = detailText(parsed) || `The server answered ${response.status}.`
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
    const response = await transportFetch(`${normalizeUrl(url)}/`, {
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

  const supplied = token.trim()
  let status: HermesStatus
  try {
    status = await fetchStatus({ url: base, token: supplied })
  } catch (error) {
    // A public status endpoint should still answer with a stale token. Some
    // gated deployments reject any Authorization they cannot verify, so retry
    // without one before declaring the server unreachable.
    if (!supplied || !(error instanceof HermesRequestError) || ![401, 403].includes(error.status ?? 0)) {
      throw error
    }
    status = await fetchStatus({ url: base, token: '' })
  }

  let workingToken = supplied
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

export async function fetchSessions(
  endpoint: HermesEndpoint,
  limit = 100,
  profile?: string,
): Promise<HermesSessionList> {
  const query = new URLSearchParams({ limit: String(limit) })
  if (profile) query.set('profile', profile)
  return request<HermesSessionList>(endpoint, `/api/sessions?${query}`)
}

export async function fetchHistory(
  endpoint: HermesEndpoint,
  sessionId: string,
  profile?: string,
  latest?: number,
): Promise<HermesHistory> {
  const query = new URLSearchParams({ inline_images: 'false' })
  if (latest) {
    query.set('order','latest')
    query.set('limit',String(latest))
  }
  if (profile) query.set('profile', profile)
  return request<HermesHistory>(
    endpoint,
    `/api/sessions/${encodeURIComponent(sessionId)}/messages?${query}`,
  )
}

export async function readGatewayImage(
  endpoint: HermesEndpoint,
  path: string,
  profile?: string,
  signal?: AbortSignal,
): Promise<string> {
  const query = new URLSearchParams({ path })
  if (profile && profile !== 'default') query.set('profile', profile)
  const suffix = query.toString()

  const dataUrlFrom = (value: unknown): string | undefined => {
    if (typeof value === 'string' && (value.startsWith('data:') || /^https?:\/\//i.test(value))) return value
    if (value && typeof value === 'object') {
      const record = value as { data_url?: unknown; dataUrl?: unknown }
      for (const candidate of [record.data_url, record.dataUrl]) {
        if (typeof candidate === 'string' && (candidate.startsWith('data:') || /^https?:\/\//i.test(candidate))) {
          return candidate
        }
      }
    }
    return undefined
  }

  let lastError: unknown
  for (const route of ['/api/media', '/api/fs/read-data-url', '/api/files/read']) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    try {
      const result = await request<unknown>(endpoint, `${route}?${suffix}`, { signal })
      const dataUrl = dataUrlFrom(result)
      if (dataUrl) return dataUrl
    } catch (error) {
      if (signal?.aborted) throw error
      lastError = error
    }
  }

  try {
    const headers = new Headers({ Accept: 'image/*,*/*' })
    if (endpoint.token) headers.set('Authorization', `Bearer ${endpoint.token}`)
    const response = await transportFetch(`${normalizeUrl(endpoint.url)}/api/files/download?${suffix}`, {
      headers,
      signal,
    })
    if (response.ok) {
      const buffer = await response.arrayBuffer()
      if (buffer.byteLength > 25 * 1024 * 1024) throw new Error('This image is too large to display.')
      const extension = path.split(/[?#]/)[0].split('.').pop()?.toLowerCase() ?? ''
      const mime = extension === 'svg' ? 'image/svg+xml'
        : extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg'
          : extension === 'gif' ? 'image/gif'
            : extension === 'webp' ? 'image/webp'
              : extension === 'bmp' ? 'image/bmp'
                : extension === 'tif' || extension === 'tiff' ? 'image/tiff'
                  : 'image/png'
      return readDataUrl(new Blob([buffer], { type: mime }))
    }
  } catch (error) {
    if (signal?.aborted) throw error
    lastError = error
  }

  throw lastError instanceof Error ? lastError : new Error('The gateway did not return this image.')
}

export async function readPreviewFile(endpoint: HermesEndpoint, path: string, signal: AbortSignal, profile?: string, sessionId?: string) {
  const query = new URLSearchParams({ path })
  if (profile && profile !== 'default') query.set('profile', profile)
  if (sessionId) query.set('session_id', sessionId)
  const read = (route: string) => request<{data_url?: string; dataUrl?: string}>(endpoint, route + '?' + query, { signal })
  const result = await read('/api/files/read').catch(error => {
    if (!(error instanceof HermesRequestError) || ![404, 405].includes(error.status ?? 0)) throw error
    return read('/api/fs/read-data-url')
  })
  const match = (result.data_url ?? result.dataUrl)?.match(/^data:([^;,]*)[^,]*;base64,(.*)$/s)
  if (!match) throw Error('File unavailable')
  if (match[2].length > 32_000_000) throw Error('File too large for preview')
  const bytes = Uint8Array.from(atob(match[2]), char=>char.charCodeAt(0))
  const name = path.split('/').pop() || 'File'
  const type = /\.pdf$/i.test(name) ? 'application/pdf' : match[1]
  return new File([bytes], name, {type})
}

export async function readWorkspaceFile(endpoint: HermesEndpoint, path: string, signal: AbortSignal) {
  const file = await request<{ data_url?: string; size?: number }>(
    endpoint, `/api/files/read?${new URLSearchParams({ path })}`, { signal },
  )
  const encoded = file.data_url?.match(/^data:[^,]*;base64,(.*)$/s)?.[1]
  if (encoded === undefined) throw new Error('The gateway did not return this file.')
  if ((file.size ?? 0) > 512_000 || encoded.length > 684_000) throw new Error('This file is too large for the text preview.')
  const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))
  if (bytes.includes(0)) throw new Error('This file cannot be shown as text.')
  return new TextDecoder().decode(bytes)
}

export async function hostTerminalUrl(
  endpoint: HermesEndpoint, parameters: Record<string, string>, signal?: AbortSignal,
) {
  let ticket: string | undefined
  try {
    const result = await request<{ ticket?: string }>(
      endpoint, '/api/webapp/socket-ticket?socket=host-terminal', { method: 'POST', signal },
    )
    ticket = result.ticket
  } catch (error) {
    if (error instanceof HermesRequestError && error.status === 404) {
      throw new Error('This gateway does not offer a host terminal. Connect to Hermes Webapp to use it.')
    }
    throw error
  }
  if (!ticket) throw new Error('Hermes did not return a terminal ticket.')

  const url = new URL(`${endpointFor(endpoint)}/api/host-terminal`)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.search = new URLSearchParams({ ...parameters, ticket }).toString()
  return url.toString()
}

export async function fetchModelOptions(
  endpoint: HermesEndpoint,
): Promise<HermesModelOptions> {
  return request<HermesModelOptions>(endpoint, '/api/model/options')
}

export function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'))
    reader.readAsDataURL(blob)
  })
}

/** Transcribe the recording on this Mac when running as the desktop app.
 *  Returns null outside Tauri so the browser build can fall back to the server. */
async function transcribeLocally(
  recording: Blob,
  signal: AbortSignal,
): Promise<string | null> {
  if (typeof window === 'undefined') return null
  let tauri: typeof import('@tauri-apps/api/core')
  try {
    tauri = await import('@tauri-apps/api/core')
  } catch {
    return null
  }
  if (!tauri.isTauri()) return null
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
  const dataUrl = await readDataUrl(recording)
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
  try {
    const transcript = await tauri.invoke<string>('transcribe_local', { dataUrl })
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
    return transcript.trim()
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new HermesRequestError(
      detailText(error) || 'Local transcription failed.',
      undefined,
      error,
    )
  }
}

export async function warmLocalStt(): Promise<void> {
  if (typeof window === 'undefined') return
  try {
    const tauri = await import('@tauri-apps/api/core')
    if (tauri.isTauri()) await tauri.invoke('warm_local_stt')
  } catch {
    /* local transcription stays lazy */
  }
}

export async function stopLocalStt(): Promise<void> {
  if (typeof window === 'undefined') return
  try {
    const tauri = await import('@tauri-apps/api/core')
    if (tauri.isTauri()) await tauri.invoke('stop_local_stt')
  } catch {
    /* ignore */
  }
}

export async function transcribeAudio(
  endpoint: HermesEndpoint,
  recording: Blob,
  signal: AbortSignal,
  profile?: string,
  options?: { partial?: boolean },
): Promise<string> {
  const local = await transcribeLocally(recording, signal)
  if (local !== null) return local
  if (options?.partial) return ''

  const dataUrl = await readDataUrl(recording)
  const query = profile && profile !== 'default'
    ? `?${new URLSearchParams({ profile })}`
    : ''
  const result = await request<{ ok?: boolean; transcript?: string; error?: unknown }>(
    endpoint,
    `/api/audio/transcribe${query}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data_url: dataUrl, mime_type: recording.type }),
      signal,
    },
  )
  if (result.ok === false || result.error) {
    throw new HermesRequestError(detailText(result.error) || 'Transcription failed.', undefined, result)
  }
  return result.transcript?.trim() ?? ''
}

export async function stageChatAttachment(
  gateway: HermesGateway,
  sessionId: string,
  file: File,
  profile?: string,
): Promise<{ imagePath?: string; reference?: string }> {
  try {
    const dataUrl = await readDataUrl(file)
    const scoped = profile && profile !== 'default' ? { profile } : {}

    if (isChatImage(file)) {
      try {
        const { attached, path } = await gateway.request<{ attached: boolean; path?: string }>('image.attach_bytes', {
          session_id: sessionId,
          ...scoped,
          content_base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
          filename: file.name,
        })
        if (attached && path) return { imagePath: path }
      } catch {
        // Older gateways and formats the vision pipeline rejects (HEIC, TIFF, …)
        // still belong to the turn: stage the same bytes as a regular file.
      }
    }

    const { attached, ref_text } = await gateway.request<{ attached: boolean; ref_text?: string }>('file.attach', {
      session_id: sessionId,
      ...scoped,
      data_url: dataUrl,
      name: file.name,
    })
    if (!attached || !ref_text) throw new Error('The file was not accepted.')
    return { reference: ref_text }
  } catch (error) {
    throw new Error(`${file.name}: ${describeHermesError(error)}`)
  }
}

export function isChatImage(file: File): boolean {
  return /^image\//i.test(file.type)
    || /\.(png|jpe?g|gif|webp|avif|bmp|tiff?|heic|heif)$/i.test(file.name)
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

/** A JSON-RPC request initiated by the gateway (approval, clarify, …). */
export interface HermesServerRequest {
  id: string
  method: string
  params: Record<string, unknown>
}

type ServerRequestHandler = (request: HermesServerRequest) => void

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
  private serverRequestHandlers = new Set<ServerRequestHandler>()
  private openServerRequests = new Set<string>()
  private resumes = new Map<string, Promise<unknown>>()
  private nextId = 1
  private silentClose = false

  constructor(endpoint: HermesEndpoint) {
    this.endpoint = endpoint
  }

  onEvent(handler: EventHandler): () => void {
    this.handlers.add(handler)
    return () => this.handlers.delete(handler)
  }

  onServerRequest(handler: ServerRequestHandler): () => void {
    this.serverRequestHandlers.add(handler)
    return () => this.serverRequestHandlers.delete(handler)
  }

  async connect(): Promise<void> {
    if (this.connecting) return this.connecting
    if (this.socket?.readyState === WebSocket.OPEN) return

    const base = normalizeUrl(this.endpoint.url)
    if (!base) throw new Error('Enter the server address first.')
    const wsBase = base.replace(/^http/i, 'ws')
    const token = encodeURIComponent(this.endpoint.token)

    const connecting = new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(`${wsBase}/api/ws?token=${token}`)
      let done = false
      let timeout = 0

      const finish = (error?: Error) => {
        if (done) return
        done = true
        window.clearTimeout(timeout)
        this.connecting = null
        if (error) reject(error)
        else resolve()
      }

      timeout = window.setTimeout(() => {
        socket.close()
        finish(new Error('The gateway did not answer in time.'))
      }, 12_000)

      socket.onopen = () => {
        window.clearTimeout(timeout)
        this.socket = socket
        // Tell the gateway this client renders server→client requests. Without
        // this advertisement Hermes refuses to send approval prompts to the
        // connection at all. Older gateways answer -32601; keep going anyway.
        this.sendOnSocket(socket, 'client.capabilities', { server_requests: true }, 4_000)
          .catch(() => undefined)
          .then(() => {
            if (this.socket !== socket || socket.readyState !== WebSocket.OPEN) {
              finish(new Error('The gateway socket closed during the handshake.'))
              return
            }
            finish()
          })
      }

      socket.onerror = () => {
        if (this.socket !== socket) finish(new Error('Could not open the gateway socket.'))
      }

      socket.onmessage = (event) => {
        this.handleFrame(event.data)
      }

      socket.onclose = () => {
        if (this.socket && this.socket !== socket) return
        if (this.socket === socket) this.socket = null
        this.resumes.clear()
        this.openServerRequests.clear()
        for (const [id, pending] of this.pending) {
          window.clearTimeout(pending.timer)
          pending.reject(new Error('The gateway socket closed.'))
          this.pending.delete(id)
        }
        if (!done) finish(new Error('Could not open the gateway socket.'))
        if (this.silentClose) {
          this.silentClose = false
          return
        }
        for (const handler of this.handlers) {
          handler({ type: 'gateway.closed' })
        }
      }
    })

    this.connecting = connecting
    return connecting
  }

  private handleFrame(raw: unknown) {
    if (typeof raw !== 'string') return
    let frame: GatewayFrame
    try {
      frame = JSON.parse(raw) as GatewayFrame
    } catch {
      return
    }

    // Server→client JSON-RPC request: it carries both an id and a method.
    if (frame.id !== undefined && frame.id !== null && frame.method && frame.method !== 'event') {
      const id = String(frame.id)
      const params = frame.params && typeof frame.params === 'object' ? frame.params : {}
      this.openServerRequests.add(id)
      for (const handler of this.serverRequestHandlers) {
        handler({ id, method: frame.method, params: params as Record<string, unknown> })
      }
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

  private sendOnSocket<T>(
    socket: WebSocket,
    method: string,
    params: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<T> {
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
    return this.sendOnSocket<T>(socket, method, params, timeoutMs)
  }

  // Corrections must target the running generation, never a later turn.
  async steerSession(sessionId: string, profile: string | undefined, text: string, generation?: number) {
    if (!Number.isSafeInteger(generation)) {
      throw new Error('Wait for the agent to start responding before sending a follow-up.')
    }
    return this.request<{ status?: string; text?: string }>('session.steer', {
      session_id: sessionId, execution_generation: generation, text,
      ...(profile && profile !== 'default' ? { profile } : {}),
    }, 60_000)
  }

  // Opening the chat and sending its first message can overlap. Only the
  // read-only resume is retried, never a turn, an approval or a vault answer.
  resumeSession<T>(sessionId: string, profile: string): Promise<T> {
    const key = JSON.stringify([profile, sessionId])
    const pending = this.resumes.get(key)
    if (pending) return pending as Promise<T>
    const params = {
      session_id: sessionId,
      ...(profile !== 'default' ? { profile } : {}),
      omit_messages: true,
    }
    const resume = this.request<T>('session.resume', params, 30_000).catch(error => {
      if (!(error instanceof Error) || error.message !== 'The gateway did not answer session.resume.' ||
          this.socket?.readyState !== WebSocket.OPEN || this.resumes.get(key) !== resume) throw error
      return this.request<T>('session.resume', params, 60_000)
    }).finally(() => {
      if (this.resumes.get(key) === resume) this.resumes.delete(key)
    })
    this.resumes.set(key, resume)
    return resume
  }

  /** Bind a private response to this connection, including requests replayed by session.resume. */
  vaultResponder(id: string) {
    const socket = this.socket
    this.openServerRequests.add(id)
    return (value: string): boolean => {
      if (!socket || this.socket !== socket || !this.openServerRequests.has(id)) return false
      if (!isLoopback(this.endpoint.url) && !/^https:\/\//i.test(normalizeUrl(this.endpoint.url))) return false
      try { return this.respondServerRequest(id, { value }) }
      catch { return false }
    }
  }

  /** Answer a gateway-initiated request over the socket it arrived on. */
  respondServerRequest(id: string, result: Record<string, unknown>): boolean {
    const socket = this.socket
    if (!socket || socket.readyState !== WebSocket.OPEN) return false
    this.openServerRequests.delete(id)
    socket.send(JSON.stringify({ jsonrpc: '2.0', id, result }))
    return true
  }

  /** Refuse an unsupported gateway request so its tool fails fast instead of waiting. */
  rejectServerRequest(id: string, code: number, message: string): boolean {
    const socket = this.socket
    if (!socket || socket.readyState !== WebSocket.OPEN) return false
    this.openServerRequests.delete(id)
    socket.send(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }))
    return true
  }

  forgetServerRequest(id: string) {
    this.openServerRequests.delete(id)
  }

  close() {
    this.resumes.clear()
    this.silentClose = true
    this.openServerRequests.clear()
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
