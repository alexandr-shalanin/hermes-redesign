import type { ApprovalChoice, ApprovalRequest } from './approvals'
import type { ChatMessage, ChatModel, ModelGroup } from '../app/data'
import { transportFetch } from './transport'

export interface OpenCodeEndpoint {
  url: string
  username: string
  password: string
  address?: string
}

export interface OpenCodeSession {
  id: string
  title: string
  directory: string
  projectID: string
  time: { updated: number; archived?: number }
}

export interface OpenCodeProject {
  id: string
  name?: string
  worktree: string
}

export interface OpenCodeFile {
  name: string
  path: string
  type: 'file' | 'directory'
  ignored: boolean
}

export interface OpenCodePart {
  id: string
  type: string
  text?: string
  synthetic?: boolean
  ignored?: boolean
  mime?: string
  filename?: string
  tool?: string
  state?: {
    status: 'pending' | 'running' | 'completed' | 'error'
    title?: string
    error?: string
    time?: { start: number; end?: number }
  }
}

export interface OpenCodeMessage {
  info: {
    id: string
    role: 'user' | 'assistant'
    time: { created: number; completed?: number }
    error?: { name: string; data?: { message?: string } }
    model?: { providerID: string; modelID: string }
    modelID?: string
    providerID?: string
  }
  parts: OpenCodePart[]
}

export interface OpenCodeQuestion {
  id: string
  sessionID: string
  questions: { header: string; question: string; options: { label: string; description: string }[]; multiple?: boolean; custom?: boolean }[]
}

export interface OpenCodePermission {
  id: string
  sessionID: string
  permission: string
  patterns: string[]
}

export interface OpenCodeCatalog {
  providers: { id: string; name: string; models: Record<string, { id: string; name: string }> }[]
  default: Record<string, string>
}

export interface OpenCodeStatus {
  type: 'idle' | 'busy' | 'retry'
  message?: string
}

export interface OpenCodePromptPart {
  type: 'text' | 'file'
  text?: string
  mime?: string
  filename?: string
  url?: string
}

const STORAGE_KEY = 'open-code-connection'
let provisionedEndpoint: OpenCodeEndpoint | undefined

export function setProvisionedOpenCodeEndpoint(endpoint: OpenCodeEndpoint) {
  const parsed = new URL(endpoint.url)
  if (parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.search && !parsed.hash) {
    provisionedEndpoint = endpoint
  }
}

export function readOpenCodeEndpoint(): OpenCodeEndpoint {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (data && typeof data.url === 'string') {
      if (provisionedEndpoint && provisionedEndpoint.url === data.url &&
          provisionedEndpoint.username === data.username &&
          provisionedEndpoint.password === data.password) return provisionedEndpoint
      return { url: data.url, username: data.username ?? 'opencode', password: data.password ?? '' }
    }
  } catch {
    // An unavailable or malformed settings store uses the local default.
  }
  return provisionedEndpoint ?? { url: 'http://127.0.0.1:4096', username: 'opencode', password: '' }
}

export function saveOpenCodeEndpoint(endpoint: OpenCodeEndpoint) {
  const clean = new URL(endpoint.url.trim())
  if (!['http:', 'https:'].includes(clean.protocol) || clean.username || clean.password || clean.search || clean.hash) {
    throw new Error('Enter an HTTP or HTTPS OpenCode server address.')
  }
  const normalized = {
    url: clean.href.replace(/\/+$/, ''),
    username: endpoint.username.trim() || 'opencode',
    password: endpoint.password,
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized))
  return normalized
}

type RequestOptions = {
  directory?: string
  method?: string
  body?: unknown
  signal?: AbortSignal
  timeout?: number
  query?: Record<string, string>
}

export async function openCodeRequest<T>(endpoint: OpenCodeEndpoint, path: string, options: RequestOptions = {}): Promise<T> {
  const url = new URL(endpoint.url.replace(/\/+$/, '') + path)
  if (options.directory) url.searchParams.set('directory', options.directory)
  for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, value)
  const headers = new Headers({ Accept: 'application/json' })
  if (endpoint.password) {
    const credentials = new TextEncoder().encode(`${endpoint.username}:${endpoint.password}`)
    headers.set('Authorization', 'Basic ' + btoa(Array.from(credentials, (byte) => String.fromCharCode(byte)).join('')))
  }
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  const body = options.body === undefined ? undefined : JSON.stringify(options.body)
  let response: Response
  if (endpoint.address && endpoint.url === provisionedEndpoint?.url &&
      endpoint.username === provisionedEndpoint.username && endpoint.password === provisionedEndpoint.password) {
    const { invoke } = await import('@tauri-apps/api/core')
    options.signal?.throwIfAborted()
    const result = await invoke<{ status: number; body: string; content_type: string }>('request_provisioned_opencode', {
      url: url.href,
      method: options.method ?? 'GET',
      body,
      timeoutMs: options.timeout ?? 15_000,
    })
    options.signal?.throwIfAborted()
    response = new Response(result.body || null, {
      status: result.status,
      headers: { 'content-type': result.content_type },
    })
  } else {
    response = await transportFetch(url, {
      method: options.method,
      headers,
      body,
      signal: options.signal ?? AbortSignal.timeout(options.timeout ?? 15_000),
      redirect: 'error',
    })
  }
  if (!response.ok) {
    if (response.status === 401) throw new Error('OpenCode rejected the username or password.')
    const error = await response.json().catch(() => undefined)
    const detail = error?.data?.message ?? error?.message
    throw new Error(typeof detail === 'string' ? detail : `OpenCode returned HTTP ${response.status}.`)
  }
  if (response.status === 204) return undefined as T
  if (!response.headers.get('content-type')?.includes('json')) throw new Error('This address did not return an OpenCode API response.')
  return response.json() as Promise<T>
}

export const sessionPath = (id: string) => `/session/${encodeURIComponent(id)}`

export function openCodeModels(catalog: OpenCodeCatalog): { groups: ModelGroup[]; model?: ChatModel } {
  const groups = catalog.providers.map((provider) => ({
    provider: provider.name,
    providerId: provider.id,
    models: Object.values(provider.models).map((model) => ({ id: model.id, label: model.name, note: '' })),
  })).filter((group) => group.models.length)
  const group = groups[0]
  const model = group?.models.find((option) => option.id === catalog.default[group.providerId]) ?? group?.models[0]
  return { groups, model: model ? { id: model.id, provider: group.providerId, label: model.label } : undefined }
}

export function openCodeMessages(messages: OpenCodeMessage[]): ChatMessage[] {
  return messages.map(({ info, parts }) => {
    const blocks: ChatMessage['blocks'] = []
    const attachments: NonNullable<ChatMessage['attachments']> = []
    for (const part of parts) {
      if (part.type === 'text' && part.text && !part.synthetic && !part.ignored) {
        blocks.push({ kind: 'text', text: part.text })
      } else if (part.type === 'tool' && part.tool && part.state) {
        const { state } = part
        blocks.push({
          kind: 'tool',
          name: part.tool,
          result: state.error ?? state.title ?? state.status,
          duration: state.time?.end ? `${((state.time.end - state.time.start) / 1000).toFixed(1)}s` : '',
        })
      } else if (info.role === 'user' && part.type === 'file' && part.filename) {
        attachments.push({ name: part.filename, type: part.mime ?? '', size: 0 })
      }
    }
    if (info.error) blocks.push({ kind: 'text', text: info.error.data?.message ?? info.error.name })
    return {
      id: info.id,
      role: info.role,
      timestamp: info.time.created / 1000,
      error: Boolean(info.error),
      blocks,
      attachments,
    }
  }).filter((message) => message.blocks.length || message.attachments.length)
}

export function openCodeApproval(permission: OpenCodePermission): ApprovalRequest {
  return {
    key: permission.id,
    requestId: permission.id,
    runtime: permission.sessionID,
    chatId: permission.sessionID,
    threadKey: permission.sessionID,
    command: permission.patterns.join('\n') || permission.permission,
    description: `OpenCode is requesting ${permission.permission} access.`,
    kind: permission.permission === 'bash' ? 'command' : 'access',
    choices: ['once', 'always', 'deny'],
    allowPermanent: true,
    allowSession: false,
    smartDenied: false,
  }
}

export function openCodePermissionReply(choice: ApprovalChoice) {
  return choice === 'deny' ? 'reject' : choice === 'always' ? 'always' : 'once'
}

export function readOpenCodeAttachment(file: File): Promise<OpenCodePromptPart> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    const mime = file.type || 'application/octet-stream'
    reader.onload = () => resolve({
      type: 'file',
      mime,
      filename: file.name,
      url: typeof reader.result === 'string' ? reader.result : '',
    })
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`))
    reader.readAsDataURL(file)
  })
}
