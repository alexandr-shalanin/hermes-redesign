import { parseVaultRequest, secureVaultEndpoint } from '../lib/serverVault'
import type { VaultPrompt } from '../lib/serverVault'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Archive, PanelLeft, Search } from 'lucide-react'
import { useTheme } from '../lib/useTheme'
import { useAppearance } from '../lib/useAppearance'
import { usePearlLight } from './PearlWord'
import { useWallpapers } from '../lib/useWallpapers'
import {
  AGENTS,
  LOOSE_CHATS,
  ORCHESTRATOR_PROVIDER,
  PROJECTS,
  THREADS,
} from './data'
import type { Agent, Chat, ChatAttachment, ChatMessage, ChatModel, ChatRun, ChatRunResult, MessageBlock, MessageQuote, MessageReaction, ModelGroup, Project } from './data'
import { AppNavigation } from './AppRail'
import type { AppTab } from './AppRail'
import { ChatsSidebar } from './ChatsSidebar'
import { AgentsSidebar } from './AgentsSidebar'
import { AgentInspector } from './AgentInspector'
import { AgentCreateDialog } from './AgentCreateDialog'
import type { CreateAgentInput } from './AgentCreateDialog'
import { ProjectCreateDialog } from './ProjectCreateDialog'
import type { CreateProjectInput } from './ProjectCreateDialog'
import { ChatView } from './ChatView'
import { VoiceCall } from './VoiceCall'
import { ChatsView } from './ChatsView'
import { OpenCodeFiles, OpenCodeFolderDialog, OpenCodeQuestionDialog } from './OpenCodePanels'
import { useOpenCodeWorkspace } from './useOpenCodeWorkspace'
import { openCodeRequest, readOpenCodeEndpoint, saveOpenCodeEndpoint } from '../lib/openCode'
import type { OpenCodeEndpoint } from '../lib/openCode'
import {
  approvalKey,
  approvalResult,
  parseApprovalPayload,
} from '../lib/approvals'
import type { ApprovalChoice, ApprovalPayload, ApprovalRequest } from '../lib/approvals'
import { toChatAttachments } from './attachments'
import { BootScreen } from './BootScreen'
import { ImageLightbox, isImageAttachment } from './FileAttachment'
import { ChatWorkspace, workspaceUrl } from './ChatWorkspace'
import { DEMO_CHAT_MODELS, demoReply } from './chatDemo'
import { RenameChatDialog } from './ChatActions'
import { isWorking, statusForTool } from './agentStatus'
import type { AgentActivity, AgentStatus } from './agentStatus'
import type { MessageSegment } from './chatGroups'
import { AGENT_COLORS, defaultMascot } from './agentLook'
import { CustomThemeContext } from '../lib/customThemes'
import { displayModelName } from '../lib/models'
import { playAgentReplySound } from '../lib/notificationSound'
import { SettingsView } from './SettingsView'
import { SidebarResizeHandle, useSidebarWidth } from './SidebarResizeHandle'
import type { ConnectionState } from './SettingsView'
import { filesFromHistory, filesFromTool, mergeWorkspaceFiles } from './workspaceFiles'
import type { WorkspaceFile } from './workspaceFiles'
import { ConfirmDialog } from '../ui/Dialog'
import { IconButton } from '../ui/IconButton'
import {
  HermesGateway,
  basename,
  describeHermesError,
  fetchHistory,
  fetchModelOptions,
  fetchProjectTree,
  fetchSessions,
  formatClock,
  formatSessionTime,
  isLoopbackUrl,
  normalizeUrl,
  readContextUsage,
  request,
  stageChatAttachment,
  testConnection as testHermesConnection,
  textFromContent,
  transcribeAudio,
} from '../lib/hermes'
import {
  cleanUserMessageText,
  isHiddenGatewayMessage,
  isSyntheticUserNotice,
} from '../lib/gatewayHistory'
import { deleteProfile as deleteHermesProfile, fetchProfiles, saveProfileModel } from '../lib/hermesSettings'
import type { HermesProfile } from '../lib/hermesSettings'
import { AGENT_PROFILE_NAME, AGENT_TEMPLATE_NAME, ensureAgentProfile, provisionNamedAgent, provisionDesktopAgent, setAgentProfileMode } from '../lib/agentProfile'
import { agentReasoning, isAgentWorkMode } from '../lib/agentMode'
import type { AgentReasoning, AgentWorkMode } from '../lib/agentMode'
import type {
  ContextUsage,
  HermesEndpoint,
  HermesHistoryMessage,
  HermesLiveSessionItem,
  HermesModelOptions,
  HermesProjectTree,
  HermesServerRequest,
  HermesSessionPreview,
  HermesSessionRecord,
} from '../lib/hermes'

const NARROW = '(max-width: 900px)'
const CONNECTION_KEY = 'hermes-connection'
const LEGACY_SERVER_KEY = 'hermes-server'
const SESSION_PROJECT_KEY = 'hermes-session-projects'
const PROJECT_PROFILES_KEY = 'hermes-project-profiles'
const SESSION_PROFILES_KEY = 'hermes-session-profiles'
const MESSAGE_REACTIONS_KEY = 'hermes-message-reactions'
const AGENT_OVERRIDES_KEY = 'hermes-agent-overrides'
const LOCAL_AGENTS_KEY = 'hermes-local-agents'
const AGENT_SESSION_OWNERS_KEY = 'hermes-agent-session-owners'
const AGENT_ORDER_KEY = 'hermes-agent-order'
const AGENT_CONTEXT_KEY = 'hermes-agent-contexts'
const LAST_TAB_KEY = 'hermes-last-tab'
const CHAT_DRAFTS_KEY = 'hermes-chat-drafts'
const UNREAD_AGENTS_KEY = 'hermes-unread-agents'
const CALL_SUMMARIES_KEY = 'hermes-call-summaries'
const DESKTOP = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
const DEFAULT_SERVER = 'http://127.0.0.1:9119'
const PROXY_TARGET = typeof __HERMES_PROXY_TARGET__ === 'string' ? __HERMES_PROXY_TARGET__ : ''
const PROXY_URL = !DESKTOP && PROXY_TARGET ? `${window.location.origin}/hermes` : ''
const ENV_TOKEN = !DESKTOP && typeof __HERMES_DEFAULT_TOKEN__ === 'string' ? __HERMES_DEFAULT_TOKEN__ : ''
/** The packaged desktop app only ever shows data from a real gateway. */
const USE_DEMO = !DESKTOP
const DRAFT_ID = '__draft__'
const DRAFT_CHAT: Chat = { id: DRAFT_ID, title: 'New chat', time: '' }
/** Keep in sync with --agent-panel-motion in app.css (plus a small buffer). */
const INSPECTOR_CLOSE_MS = 280
/** Per-turn model note for voice calls: answer fast and briefly, without tool/memory detours. */
const VOICE_CALL_RULE =
  '[Живой голосовой звонок — режим максимально быстрого ответа. Отвечай сразу, 1–3 короткими предложениями, разговорно, без markdown, списков и блоков кода. Не вызывай инструменты, не ищи по памяти и не пересказывай контекст без прямой необходимости. Отвечай на языке пользователя.]'

interface ReactionHint {
  emoji: string
  reactionOnly: boolean
}

interface AgentContext {
  active: string
  archived: { id: string; profile: string }[]
}

function agentContexts(endpoint: HermesEndpoint): Record<string, AgentContext> {
  try {
    return JSON.parse(localStorage.getItem(`${AGENT_CONTEXT_KEY}:${endpoint.url}`) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

/** User-editable fields that survive a restart. `avatar: null` clears a photo. */
interface AgentOverride {
  name?: string
  role?: string
  tagline?: string
  greeting?: string
  hidden?: boolean
  pinned?: boolean
  avatar?: string | null
  mascot?: Agent['mascot']
  workMode?: AgentWorkMode
}

function readAgentOverrides(): Record<string, AgentOverride> {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(AGENT_OVERRIDES_KEY) ?? 'null',
    ) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const next: Record<string, AgentOverride> = {}
    for (const [id, value] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue
      const source = value as Record<string, unknown>
      const override: AgentOverride = {}
      if (typeof source.name === 'string') override.name = source.name
      if (typeof source.role === 'string') override.role = source.role
      if (typeof source.tagline === 'string') override.tagline = source.tagline
      if (typeof source.greeting === 'string') override.greeting = source.greeting
      if (typeof source.hidden === 'boolean') override.hidden = source.hidden
      if (typeof source.pinned === 'boolean') override.pinned = source.pinned
      if (isAgentWorkMode(source.workMode)) override.workMode = source.workMode
      if (typeof source.avatar === 'string') override.avatar = source.avatar
      else if (source.avatar === null) override.avatar = null
      if (source.mascot && typeof source.mascot === 'object') {
        override.mascot = source.mascot as Agent['mascot']
      }
      next[id] = override
    }
    return next
  } catch {
    return {}
  }
}

function writeAgentOverrides(value: Record<string, AgentOverride>) {
  try {
    localStorage.setItem(AGENT_OVERRIDES_KEY, JSON.stringify(value))
  } catch {
    /* storage may be unavailable or full */
  }
}

function applyAgentOverrides(
  agents: Agent[],
  overrides: Record<string, AgentOverride>,
): Agent[] {
  return agents.map((agent) => {
    const override = overrides[agent.id]
    if (!override) return agent
    const next: Agent = { ...agent }
    if (typeof override.name === 'string') next.name = override.name
    if (typeof override.role === 'string') next.role = override.role
    if (typeof override.tagline === 'string') next.tagline = override.tagline
    if (typeof override.greeting === 'string') next.greeting = override.greeting
    if (typeof override.hidden === 'boolean') next.hidden = override.hidden
    if (typeof override.pinned === 'boolean') next.pinned = override.pinned
    if (override.workMode) next.workMode = override.workMode
    if (override.avatar === null) next.avatar = undefined
    else if (typeof override.avatar === 'string') next.avatar = override.avatar
    if (override.mascot) next.mascot = override.mascot
    return next
  })
}

function rememberAgentOverride(id: string, patch: Partial<Agent>) {
  const all = readAgentOverrides()
  const next: AgentOverride = { ...(all[id] ?? {}) }
  if (typeof patch.name === 'string') next.name = patch.name
  if (typeof patch.role === 'string') next.role = patch.role
  if (typeof patch.tagline === 'string') next.tagline = patch.tagline
  if (typeof patch.greeting === 'string') next.greeting = patch.greeting
  if (typeof patch.hidden === 'boolean') next.hidden = patch.hidden
  if (typeof patch.pinned === 'boolean') next.pinned = patch.pinned
  if (patch.workMode) next.workMode = patch.workMode
  if ('avatar' in patch) {
    next.avatar = typeof patch.avatar === 'string' ? patch.avatar : null
  }
  if (patch.mascot) next.mascot = patch.mascot
  all[id] = next
  writeAgentOverrides(all)
}

function forgetAgentOverride(id: string) {
  const all = readAgentOverrides()
  if (!(id in all)) return
  delete all[id]
  writeAgentOverrides(all)
}

function readLocalAgents(): Agent[] {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(LOCAL_AGENTS_KEY) ?? 'null',
    ) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (value): value is Agent =>
        Boolean(
          value &&
            typeof value === 'object' &&
            typeof (value as Agent).id === 'string' &&
            typeof (value as Agent).name === 'string' &&
            (value as Agent).local === true &&
            (value as Agent).mascot &&
            typeof (value as Agent).mascot === 'object',
        ),
    )
  } catch {
    return []
  }
}

function writeLocalAgents(agents: Agent[]) {
  try {
    localStorage.setItem(
      LOCAL_AGENTS_KEY,
      JSON.stringify(agents.filter((agent) => agent.local)),
    )
  } catch {
    /* storage may be unavailable or full */
  }
}

/** Keep the local ownership of legacy conversations on the shared profile. */
function readAgentSessionOwners(): Record<string, string> {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(AGENT_SESSION_OWNERS_KEY) ?? 'null',
    ) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const next: Record<string, string> = {}
    for (const [sessionId, agentId] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      if (typeof agentId === 'string' && agentId) next[sessionId] = agentId
    }
    return next
  } catch {
    return {}
  }
}

function writeAgentSessionOwners(value: Record<string, string>) {
  try {
    localStorage.setItem(AGENT_SESSION_OWNERS_KEY, JSON.stringify(value))
  } catch {
    /* storage may be unavailable or full */
  }
}

function readAgentOrder(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(AGENT_ORDER_KEY) ?? 'null') as unknown
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === 'string' && value.length > 0)
      : []
  } catch {
    return []
  }
}

function writeAgentOrder(ids: string[]) {
  try {
    localStorage.setItem(AGENT_ORDER_KEY, JSON.stringify(ids))
  } catch {
    /* storage may be unavailable or full */
  }
}

/** Apply the user's manual order; agents without a saved rank stay at the end. */
function applyAgentOrder<T extends { id: string }>(items: T[]): T[] {
  const order = readAgentOrder()
  if (!order.length) return items
  const rank = new Map(order.map((id, index) => [id, index]))
  return [...items].sort(
    (left, right) =>
      (rank.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
      (rank.get(right.id) ?? Number.MAX_SAFE_INTEGER),
  )
}

/** Base roster plus agents the user created locally. */
function storedAgents() {
  // Older versions automatically gave every new agent the same placeholder role.
  const local = readLocalAgents().map(agent =>
    typeof agent.role !== 'string' || agent.role === 'Custom agent' ? { ...agent, role: '' } : agent,
  )
  return applyAgentOrder(applyAgentOverrides([...AGENTS, ...local], readAgentOverrides()))
}

function readLastTab(): 'chats' | 'agents' | null {
  try {
    const value = localStorage.getItem(LAST_TAB_KEY)
    return value === 'agents' || value === 'chats' ? value : null
  } catch {
    return null
  }
}

function writeLastTab(tab: 'chats' | 'agents') {
  try {
    localStorage.setItem(LAST_TAB_KEY, tab)
  } catch {
    /* storage may be unavailable */
  }
}

interface ChatTurn extends ChatRun {
  chatId: string
  threadKey: string
  replyId: string
  /** Agent whose turn this is. */
  agentId?: string
  reasoning?: AgentReasoning
  /** Agent profile used for status, when the turn belongs to an agent. */
  profile?: string
  /** Hermes profile that owns the session (chat projects may use `mac`). */
  sessionProfile?: string
  userMessage: ChatMessage
  files: File[]
  orchestrating: boolean
  text: string
  tools: Extract<MessageBlock, { kind: 'tool' }>[]
  /** Ordered activity/text fragments for the live reply. */
  segments: MessageSegment[]
  runtime?: string
  dispatched: boolean
  timer?: number
  reaction?: ReactionHint
}

interface ResumeInflight {
  assistant?: string
  streaming?: boolean
  user?: string
  corrections?: unknown[]
  correction_offsets?: unknown[]
  error?: string
  status?: string
  recoverable?: boolean
}

interface ResumeSnapshot {
  session_id: string
  running?: boolean
  status?: string
  turn_started_at?: number | null
  started_at?: number
  inflight?: ResumeInflight | null
  pending_approval?: Record<string, unknown> | null
  open_requests?: unknown[]
  info?: {
    model?: string
    provider?: string
    usage?: unknown
    profile_name?: string
  }
}

interface LiveSessionInfo {
  runtime: string
  status: string
  startedAt: number
}

/** A thanks with nothing after it can be answered with a reaction alone. */
const GRATITUDE_RE = /^(?:ок(?:ей)?|ok(?:ay)?|хорошо|ладно|отлично|супер|great|cool|большое|огромное)?[\s,!.…—-]*(?:спасибо|благодарю|спс|thanks|thank\s+you|thx|ty)(?:\s+(?:тебе|вам|большое|огромное|за\s+помощь|за\s+всё|за\s+все|за\s+ответ))?[\s!.,…)]*$/i

/** Winning something deserves a reaction even when a reply follows. */
const CELEBRATION_RE = /(?:\ba\s*\+|\bа\s*\+|\bура\b|\bпобеда\b|\bвыиграл(?:а)?\b|\bсдал(?:а)?\b|\bзащитил(?:а)?\b|\bполучил(?:а)?\s+(?:оффер|работу|повышение|a\s*\+|пят[её]рку|награду|приз)|\bзарелизил(?:а)?\b|\bвыпустил(?:а)?\s+(?:релиз|версию)|\bзапустил(?:а)?\s+(?:релиз|версию|проект)|\bпромоут\b|\bpromoted\b)/i

function stableBucket(value: string) {
  let hash = 0
  for (let index = 0; index < value.length; index++) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0
  }
  return Math.abs(hash) % 100
}

/** Reactions are occasional on purpose: the same message gets a stable answer. */
function assistantReactionFor(text: string, seed: string): ReactionHint | null {
  const value = text.trim()
  if (!value) return null
  const bucket = stableBucket(seed)
  if (GRATITUDE_RE.test(value)) {
    if (bucket >= 60) return null
    return { emoji: bucket % 2 ? '❤️' : '👍', reactionOnly: true }
  }
  if (CELEBRATION_RE.test(value)) {
    if (bucket >= 90) return null
    return { emoji: '🔥', reactionOnly: false }
  }
  return null
}

function readMessageReactions(): Record<string, MessageReaction> {
  try {
    const parsed = JSON.parse(localStorage.getItem(MESSAGE_REACTIONS_KEY) ?? 'null') as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed).flatMap(([id, value]) => {
        if (!value || typeof value !== 'object') return []
        const { emoji, by } = value as { emoji?: unknown; by?: unknown }
        if (typeof emoji !== 'string' || (by !== 'user' && by !== 'assistant')) return []
        return [[id, { emoji, by }] as const]
      }),
    )
  } catch {
    return {}
  }
}

function writeMessageReactions(value: Record<string, MessageReaction>) {
  try {
    localStorage.setItem(MESSAGE_REACTIONS_KEY, JSON.stringify(value))
  } catch {
    /* storage may be unavailable */
  }
}

interface ModelConfirmation {
  chatId: string
  model: ChatModel
  message: string
}

function isBusyLiveStatus(status?: string) {
  return status === 'working' || status === 'waiting' || status === 'starting' || status === 'streaming'
}

function nowTime() {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function isNarrow() {
  return window.matchMedia(NARROW).matches
}

function previewOf(
  messages: ChatMessage[] | undefined,
  fallback: string,
): string {
  for (let i = (messages?.length ?? 0) - 1; i >= 0; i--) {
    const message = messages![i]
    const text = message.blocks
      .map((block) => (block.kind === 'text' ? block.text : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (text) return text
  }
  return fallback
}

interface StoredCallSummary {
  id: string
  durationMs: number
  endedAt: number
}

function readCallSummaries(): Record<string, StoredCallSummary[]> {
  try {
    const raw = localStorage.getItem(CALL_SUMMARIES_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const result: Record<string, StoredCallSummary[]> = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(value)) continue
      const entries = value.flatMap((item) => {
        if (!item || typeof item !== 'object') return []
        const record = item as Record<string, unknown>
        if (
          typeof record.id !== 'string'
          || typeof record.durationMs !== 'number'
          || typeof record.endedAt !== 'number'
        ) return []
        return [{ id: record.id, durationMs: record.durationMs, endedAt: record.endedAt }]
      })
      if (entries.length) result[key] = entries
    }
    return result
  } catch {
    return {}
  }
}

function writeCallSummaries(value: Record<string, StoredCallSummary[]>) {
  try {
    localStorage.setItem(CALL_SUMMARIES_KEY, JSON.stringify(value))
  } catch {
    /* storage may be unavailable */
  }
}

function callSummaryMessage(record: StoredCallSummary): ChatMessage {
  return {
    id: record.id,
    role: 'assistant',
    time: formatClock(record.endedAt / 1000),
    blocks: [],
    call: { durationMs: record.durationMs },
    timestamp: record.endedAt / 1000,
  }
}

function withCallSummaries(threadKey: string, messages: ChatMessage[]): ChatMessage[] {
  const records = readCallSummaries()[threadKey]
  if (!records?.length) return messages
  const combined = [...messages, ...records.map(callSummaryMessage)]
  return combined.sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0))
}

function moveStoredCallSummaries(fromKey: string, toKey: string) {
  if (fromKey === toKey) return
  const map = readCallSummaries()
  const entries = map[fromKey]
  if (!entries?.length) return
  map[toKey] = [...(map[toKey] ?? []), ...entries]
  delete map[fromKey]
  writeCallSummaries(map)
}

function opensDemo() {
  return new URLSearchParams(window.location.search).get('demo') === '1'
}

function readStoredConnection(): HermesEndpoint | null {
  try {
    const raw = localStorage.getItem(CONNECTION_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { url?: unknown; token?: unknown }
      if (typeof parsed.url === 'string' && parsed.url.trim()) {
        return {
          url: parsed.url,
          token: typeof parsed.token === 'string' ? parsed.token : '',
        }
      }
    }
    const legacy = localStorage.getItem(LEGACY_SERVER_KEY)
    if (legacy?.trim()) return { url: legacy, token: '' }
  } catch {
    /* storage may be unavailable */
  }
  return null
}

const jsonBody = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

async function ensureServerProjectFolder(
  endpoint: HermesEndpoint,
  name: string,
): Promise<string> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Project name is required.')
  if (/[\\/]/.test(trimmed)) throw new Error('Project names cannot contain slashes.')
  const base = await request<{ path: string }>(
    endpoint,
    '/api/files/mkdir',
    jsonBody('POST', { path: '~/User_Projects' }),
  )
  const listing = await request<{
    entries?: { name?: string; is_directory?: boolean }[]
  }>(endpoint, `/api/files?path=${encodeURIComponent(base.path)}`)
  const exists = (listing.entries ?? []).some(
    (entry) => entry.is_directory && entry.name?.toLowerCase() === trimmed.toLowerCase(),
  )
  if (exists) {
    throw new Error(`A folder named “${trimmed}” already exists in ~/User_Projects.`)
  }
  const made = await request<{ path: string }>(
    endpoint,
    '/api/files/mkdir',
    jsonBody('POST', { path: `${base.path}/${trimmed}` }),
  )
  return made.path
}

async function deleteServerProjectFolder(endpoint: HermesEndpoint, path: string) {
  if (!path || !path.includes('/User_Projects/')) return
  await request(endpoint, '/api/files', jsonBody('DELETE', { path, recursive: true }))
}

function readSessionProjects(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SESSION_PROJECT_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.fromEntries(
        Object.entries(parsed).filter(
          ([key, value]) => typeof key === 'string' && typeof value === 'string',
        ),
      ) as Record<string, string>
    }
  } catch {
    /* storage may be unavailable */
  }
  return {}
}

function writeSessionProjects(value: Record<string, string>) {
  try {
    localStorage.setItem(SESSION_PROJECT_KEY, JSON.stringify(value))
  } catch {
    /* storage may be unavailable */
  }
}

function readStringMap(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.fromEntries(
        Object.entries(parsed).filter(
          ([entryKey, value]) => typeof entryKey === 'string' && typeof value === 'string',
        ),
      ) as Record<string, string>
    }
  } catch {
    /* storage may be unavailable */
  }
  return {}
}

function writeStringMap(key: string, value: Record<string, string>) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage may be unavailable */
  }
}

function readUnreadAgents(): Record<string, boolean> {
  return Object.fromEntries(Object.keys(readStringMap(UNREAD_AGENTS_KEY)).map((id) => [id, true]))
}

function writeUnreadAgents(value: Record<string, boolean>) {
  writeStringMap(
    UNREAD_AGENTS_KEY,
    Object.fromEntries(Object.entries(value).filter(([, flag]) => flag).map(([id]) => [id, '1'])),
  )
}

function regroupBySessionProject(
  projects: Project[],
  loose: Chat[],
  mapping: Record<string, string>,
): { projects: Project[]; loose: Chat[] } {
  const byId = new Map<string, Project>(
    projects.map((project) => [project.id, { ...project, chats: [] as Chat[] }]),
  )
  const nextLoose: Chat[] = []
  const all = [...loose, ...projects.flatMap((project) => project.chats)]
  const seen = new Set<string>()
  for (const chat of all) {
    if (seen.has(chat.id)) continue
    seen.add(chat.id)
    const mapped = mapping[chat.id] ? byId.get(mapping[chat.id]) : undefined
    if (mapped) {
      mapped.chats.push(chat)
      continue
    }
    const owner = projects.find((project) => project.chats.some((item) => item.id === chat.id))
    if (owner) byId.get(owner.id)?.chats.push(chat)
    else nextLoose.push(chat)
  }
  return { projects: [...byId.values()], loose: nextLoose }
}

function makeInitialThreads(): Record<string, ChatMessage[]> {
  const initial: Record<string, ChatMessage[]> = {}
  for (const [id, messages] of Object.entries(THREADS)) {
    initial[`chat:${id}`] = messages
  }
  return initial
}

function sessionTitle(session: HermesSessionPreview): string {
  const title = session.title?.trim()
  if (title) return title
  const preview = session.preview?.trim().split('\n')[0]
  if (preview) return preview.slice(0, 60)
  return 'Untitled chat'
}

const NON_AGENT_PROFILES = new Set(['default', 'mac', AGENT_TEMPLATE_NAME])
const USER_SESSION_SOURCES = new Set([
  'desktop',
  'webapp',
  'web',
  'tui',
  'gui',
  'telegram',
  'discord',
  'slack',
  'signal',
  'whatsapp',
  'teams',
  'google_chat',
  'local',
])

function isUserSessionSource(session: HermesSessionRecord): boolean {
  const source = session.source?.trim().toLowerCase()
  return !source || USER_SESSION_SOURCES.has(source)
}

function agentIdForProfile(profile?: string | null): string {
  if (!profile || profile === AGENT_PROFILE_NAME) return 'hermes'
  return profile
}

function agentIdForTurn(turn?: ChatTurn) {
  if (turn?.agentId) return turn.agentId
  if (turn?.threadKey.startsWith('agent:')) return turn.threadKey.slice('agent:'.length)
  return turn?.profile ? agentIdForProfile(turn.profile) : null
}

function initialAgentActivity(): Record<string, AgentActivity> {
  return Object.fromEntries(
    storedAgents().map((agent) => [agent.id, { status: agent.initialStatus }]),
  )
}

function profileForAgent(agent: Agent): string {
  return agent.profile || agent.id
}

function agentDisplayName(name: string, displayName?: string | null): string {
  const explicit = displayName?.trim()
  if (explicit) return explicit
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : name
}

function mascotForProfile(name: string) {
  const mascot = defaultMascot()
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) | 0
  const color = AGENT_COLORS[Math.abs(hash) % AGENT_COLORS.length]
  return color ? { ...mascot, color } : mascot
}

function isAgentSession(
  session: HermesSessionRecord,
  agentProfiles: Set<string>,
): boolean {
  const profile = session.profile_name || session.profile || 'default'
  return agentProfiles.has(profile)
}

function mapRoster(
  tree: HermesProjectTree,
  sessionsById: Map<string, HermesSessionRecord>,
  projectProfiles: Record<string, string>,
  agentProfiles: Set<string>,
) {
  const meta: Record<string, HermesSessionPreview> = {}
  const agentMeta: Record<string, HermesSessionRecord> = {}
  const projects: Project[] = []
  const agentSessions: HermesSessionRecord[] = []
  let loose: Chat[] = []

  for (const project of tree.projects ?? []) {
    const sessions = [...(project.previewSessions ?? [])]
      .filter((session) => !(session as { archived?: boolean }).archived)
      .sort(
        (a, b) =>
          (b.last_active ?? b.started_at ?? 0) -
          (a.last_active ?? a.started_at ?? 0),
      )

    const chats: Chat[] = []
    for (const session of sessions) {
      if (!isUserSessionSource(session)) continue
      const merged: HermesSessionRecord = {
        ...session,
        ...(sessionsById.get(session.id) ?? {}),
        cwd:
          sessionsById.get(session.id)?.cwd ??
          session.cwd ??
          (project.isNoProject || project.id === '__no_project__'
            ? undefined
            : project.path),
      }

      if (isAgentSession(merged, agentProfiles)) {
        agentSessions.push(merged)
        agentMeta[merged.id] = merged
        continue
      }

      meta[session.id] = merged
      chats.push({
        id: session.id,
        title: sessionTitle(merged),
        time: formatSessionTime(merged.last_active ?? merged.started_at),
      })
    }

    if (project.isNoProject || project.id === '__no_project__') {
      loose = chats
      continue
    }
    // Keep explicitly created projects even when they have no chats yet; hide
    // empty auto-discovered repos so the sidebar does not fill with noise.
    if (chats.length === 0 && project.isAuto) continue
    projects.push({
      id: project.id,
      name:
        project.label?.trim() || basename(project.path) || 'Project',
      chats,
      path: project.path ?? undefined,
      profile: projectProfiles[project.id],
      location: project.path && /^[A-Za-z]:[\\/]|^\/(Users|Volumes)\//.test(project.path)
        ? 'device'
        : 'cloud',
    })
  }

  agentSessions.sort(
    (a, b) => (b.last_active ?? b.started_at ?? 0) - (a.last_active ?? a.started_at ?? 0),
  )

  return { projects, loose, meta, agentSessions, agentMeta }
}

function mostRecentChat(
  projects: Project[],
  loose: Chat[],
  meta: Record<string, HermesSessionPreview>,
): string | null {
  const all = [...projects.flatMap((project) => project.chats), ...loose]
  all.sort(
    (a, b) =>
      (meta[b.id]?.last_active ?? 0) - (meta[a.id]?.last_active ?? 0),
  )
  return all[0]?.id ?? null
}

function mapHistory(messages: HermesHistoryMessage[]): ChatMessage[] {
  const result: ChatMessage[] = []

  for (const message of messages) {
    if (isHiddenGatewayMessage(message)) continue
    const rawText = textFromContent(message.content).trim()
    if (message.role === 'user') {
      const text = cleanUserMessageText(message, rawText)
      if (!text || isSyntheticUserNotice(text)) continue
      result.push({
        id: `u-${message.id}`,
        role: 'user',
        timestamp: message.timestamp,
        blocks: [{ kind: 'text', text }],
      })
      continue
    }

    const text = rawText
    if (message.role === 'assistant') {
      if (!text) continue
      result.push({
        id: `a-${message.id}`,
        role: 'assistant',
        time: formatClock(message.timestamp),
        timestamp: message.timestamp,
        blocks: [{ kind: 'text', text }],
      })
      continue
    }

    if (message.role === 'tool') {
      const block: MessageBlock = {
        kind: 'tool',
        name: message.tool_name || 'tool',
        result: text.replace(/\s+/g, ' ').slice(0, 140),
        duration: '',
      }
      const last = result[result.length - 1]
      if (last && last.role === 'assistant') {
        last.blocks.push(block)
      } else {
        result.push({
          id: `t-${message.id}`,
          role: 'assistant',
          time: formatClock(message.timestamp),
          timestamp: message.timestamp,
          blocks: [block],
        })
      }
    }
  }

  return result
}

/** Run async work with a small concurrency cap while keeping order stable. */
async function mapWithLimit<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
) {
  let next = 0
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const item = items[next]
        next += 1
        await worker(item)
      }
    },
  )
  await Promise.all(workers)
}

export function Workbench() {
  const { pref, resolved, setPref } = useTheme()
  const { appearance, updateAppearance } = useAppearance(resolved)
  usePearlLight(appearance.customTheme === 'nacre')
  const wallpapers = useWallpapers()
  const commandMode = appearance.customTheme === 'command-98'
  const wallpaper = commandMode ? undefined : wallpapers.items.find((item) => item.id === appearance.wallpaperId)
  const [bootReady, setBootReady] = useState(
    () => opensDemo() || (!DESKTOP && !PROXY_URL && !readStoredConnection()),
  )
  const bootFinished = useRef(bootReady)
  const bootDeadline = useRef(0)
  const bootDelay = useRef(0)
  const [bootPhase, setBootPhase] = useState('Connecting to Hermes')
  const [bootDetail, setBootDetail] = useState('Preparing your workspace')
  const [bootProgress, setBootProgress] = useState({ done: 0, total: 0 })
  const lastAppTabRef = useRef<AppTab>(readLastTab() ?? 'chats')
  const [tab, setTab] = useState<AppTab>(() => {
    if (opensDemo()) return 'chats'
    const remembered = readLastTab()
    if (remembered) return remembered
    return DESKTOP && !readStoredConnection() ? 'settings' : 'chats'
  })
  const [sidebarOpen, setSidebarOpen] = useState(() => !isNarrow())
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const [settingsAgentProfile, setSettingsAgentProfile] = useState<string>()
  const [openCodeEndpoint, setOpenCodeEndpoint] = useState(readOpenCodeEndpoint)
  const [openCodeFolderOpen, setOpenCodeFolderOpen] = useState(false)
  const [openCodeRename, setOpenCodeRename] = useState<Chat>()
  const [openCodeDelete, setOpenCodeDelete] = useState<Chat>()
  const [openCodeRemoveFolder, setOpenCodeRemoveFolder] = useState<Project>()
  const [hermesArchive, setHermesArchive] = useState(false)
  const openCodeEnabled = DESKTOP || openCodeEndpoint.password !== '' || openCodeEndpoint.url !== 'http://127.0.0.1:4096'
  const workChats = tab === 'chats' && openCodeEnabled && !hermesArchive
  const openCode = useOpenCodeWorkspace(openCodeEndpoint, workChats)
  const sidebar = useSidebarWidth(tab === 'chats' && workspaceOpen, appearance.uiScale / 100)
  const [searchOpen, setSearchOpen] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    desktop: true,
  })
  const [projects, setProjects] = useState<Project[]>(() => USE_DEMO ? PROJECTS : [])
  const [looseChats, setLooseChats] = useState<Chat[]>(() => USE_DEMO ? LOOSE_CHATS : [])
  const looseChatsRef = useRef(looseChats)
  looseChatsRef.current = looseChats
  const [selectedChatId, setSelectedChatId] = useState<string | null>(() =>
    USE_DEMO ? (opensDemo() ? null : 'nav') : null,
  )
  const [draftProject, setDraftProject] = useState<Project | null>(null)
  const [sessionProjects, setSessionProjects] = useState<Record<string, string>>(readSessionProjects)
  const sessionProjectsRef = useRef(sessionProjects)
  sessionProjectsRef.current = sessionProjects
  const [projectProfiles, setProjectProfiles] = useState<Record<string, string>>(
    () => readStringMap(PROJECT_PROFILES_KEY),
  )
  const projectProfilesRef = useRef(projectProfiles)
  projectProfilesRef.current = projectProfiles
  const [sessionProfiles, setSessionProfiles] = useState<Record<string, string>>(
    () => readStringMap(SESSION_PROFILES_KEY),
  )
  const sessionProfilesRef = useRef(sessionProfiles)
  sessionProfilesRef.current = sessionProfiles
  const [agents, setAgents] = useState<Agent[]>(storedAgents)
  const [selectedAgentId, setSelectedAgentId] = useState(
    () => storedAgents()[0]?.id ?? AGENTS[0].id,
  )
  const [creatingAgent, setCreatingAgent] = useState(false)
  const [creatingProject, setCreatingProject] = useState(false)
  const [attachmentPreview, setAttachmentPreview] = useState<{ chatId: string; items: ChatAttachment[]; index: number } | null>(null)
  const [imageLightbox, setImageLightbox] = useState<ChatAttachment | null>(null)
  const [inspectorAgentId, setInspectorAgentId] = useState<string | null>(null)
  const [inspectorClosing, setInspectorClosing] = useState(false)
  const [deleteAgentTarget, setDeleteAgentTarget] = useState<Agent | null>(null)
  const [deletingAgent, setDeletingAgent] = useState(false)
  const [deleteAgentError, setDeleteAgentError] = useState('')
  const [pendingKeys, setPendingKeys] = useState<Record<string, boolean>>({})
  const [agentActivity, setAgentActivity] = useState(initialAgentActivity)
  const [chatModels, setChatModels] = useState<Record<string, string>>({})
  const [messageReactions, setMessageReactions] = useState<Record<string, MessageReaction>>(readMessageReactions)
  const [chatDrafts, setChatDrafts] = useState<Record<string, string>>(() => readStringMap(CHAT_DRAFTS_KEY))
  const [unreadAgents, setUnreadAgents] = useState<Record<string, boolean>>(readUnreadAgents)
  const [chatFiles, setChatFiles] = useState<Record<string, File[]>>({})
  const [chatModelPicks, setChatModelPicks] = useState<Record<string, ChatModel>>({})
  const [changingModel, setChangingModel] = useState<string | null>(null)
  const [refreshingModels, setRefreshingModels] = useState(false)
  const [modelConfirmation, setModelConfirmation] = useState<ModelConfirmation | null>(null)
  const [renameTarget, setRenameTarget] = useState<Chat | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Chat | null>(null)
  const [deleteProjectTarget, setDeleteProjectTarget] = useState<Project | null>(null)
  const [chatActionError, setChatActionError] = useState('')
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>(
    () => USE_DEMO ? makeInitialThreads() : {},
  )

  const [live, setLive] = useState(false)
  const [endpoint, setEndpoint] = useState<HermesEndpoint | null>(null)
  const [liveMeta, setLiveMeta] = useState<
    Record<string, HermesSessionPreview>
  >({})
  const [agentMeta, setAgentMeta] = useState<Record<string, HermesSessionRecord>>({})
  const [profileModels, setProfileModels] = useState<Record<string, ChatModel>>({})
  const [agentSessionIds, setAgentSessionIds] = useState<Record<string, string>>({})
  const [agentSessionId, setAgentSessionId] = useState<string | null>(null)
  const resettingAgentSessions = useRef(new Set<string>())
  const [liveModels, setLiveModels] = useState<HermesModelOptions | null>(null)
  const [contextByChat, setContextByChat] = useState<Record<string, ContextUsage>>({})
  const [workspaceFiles, setWorkspaceFiles] = useState<Record<string, WorkspaceFile[]>>({})
  const [workspacePreviews, setWorkspacePreviews] = useState<Record<string, string>>({})
  const [chatTurns, setChatTurns] = useState<Record<string, ChatTurn>>({})
  const [vaultPrompts, setVaultPrompts] = useState<VaultPrompt[]>([])
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([])
  const [liveSessions, setLiveSessions] = useState<Record<string, LiveSessionInfo>>({})
  const [callOpen, setCallOpen] = useState(false)
  const [historyLoading, setHistoryLoading] = useState<Record<string, boolean>>({})
  const [historyError, setHistoryError] = useState<{ id: string; message: string } | null>(null)
  const [historyAttempt, setHistoryAttempt] = useState(0)

  const [serverUrl, setServerUrl] = useState(
    () => readStoredConnection()?.url ?? (PROXY_URL || DEFAULT_SERVER),
  )
  const [token, setToken] = useState(
    () => readStoredConnection()?.token ?? (PROXY_URL ? ENV_TOKEN : ''),
  )
  const [connection, setConnection] = useState<ConnectionState>({
    kind: 'idle',
  })
  const [savedAt, setSavedAt] = useState<string | null>(null)

  const timers = useRef<number[]>([])
  const inspectorTimer = useRef(0)
  const statusTimers = useRef<Record<string, number>>({})
  const gatewayRef = useRef<HermesGateway | null>(null)
  const runtimeRef = useRef<Map<string, string>>(new Map())
  const reasoningRef = useRef(new Map<string, AgentReasoning>())
  const contextReads = useRef(new Map<string, symbol>())
  const unpublishedChatIds = useRef(new Set<string>())
  const rosterRequest = useRef(0)
  const localProjects = useRef<Project[]>([])
  const historyLoadedRef = useRef<Set<string>>(new Set())
  const turnsRef = useRef<Map<string, ChatTurn>>(new Map())
  const agentSessionOwnersRef = useRef<Record<string, string>>(
    readAgentSessionOwners(),
  )
  const eventHandlerRef = useRef<(params: unknown) => void>(() => {})
  const serverRequestHandlerRef = useRef<(request: HermesServerRequest) => void>(() => {})
  const liveSessionRefreshTimer = useRef(0)
  const activeViewRef = useRef<{ tab: AppTab; agentId: string | null }>({ tab: 'chats', agentId: null })
  const callOpenRef = useRef(false)
  const voiceCallThreadKeyRef = useRef<string | null>(null)
  const voiceCallStartedAtRef = useRef(0)
  const voiceCallRuntimeRef = useRef<string | null>(null)
  const voiceCallStoredIdRef = useRef<string | null>(null)
  const voiceCallProfileRef = useRef('default')
  const voiceCallReadyRef = useRef<Promise<void> | null>(null)
  const voiceCallGenerationRef = useRef(0)
  const voiceReplyRef = useRef<{
    resolve: (text: string) => void
    reject: (error: Error) => void
  } | null>(null)
  const bootedRef = useRef(false)

  useEffect(() => {
    const pendingTimers = timers.current
    const pendingStatusTimers = statusTimers.current
    return () => {
      for (const timer of pendingTimers) window.clearTimeout(timer)
      for (const turn of turnsRef.current.values()) {
        window.clearTimeout(turn.timer)
      }
      for (const timer of Object.values(pendingStatusTimers)) {
        window.clearTimeout(timer)
      }
      window.clearTimeout(liveSessionRefreshTimer.current)
      gatewayRef.current?.close()
    }
  }, [])

  useEffect(() => {
    if (tab === 'settings') return
    lastAppTabRef.current = tab
    writeLastTab(tab)
  }, [tab])

  useEffect(() => {
    writeStringMap(CHAT_DRAFTS_KEY, chatDrafts)
  }, [chatDrafts])

  useEffect(() => {
    writeUnreadAgents(unreadAgents)
  }, [unreadAgents])

  useEffect(() => {
    const selector = 'input, textarea, [contenteditable="true"]'

    function applyOne(element: Element) {
      if (!(element instanceof HTMLElement)) return
      element.setAttribute('autocorrect', 'off')
      element.setAttribute('autocapitalize', 'off')
      element.setAttribute('spellcheck', 'false')
      if (element instanceof HTMLInputElement) {
        const type = element.type.toLowerCase()
        if (!['password', 'email', 'tel', 'number', 'date', 'time'].includes(type)) {
          element.setAttribute('autocomplete', 'off')
        }
      }
    }

    function applyAll(root: ParentNode) {
      if (root instanceof Element && root.matches(selector)) applyOne(root)
      root.querySelectorAll(selector).forEach(applyOne)
    }

    document.body.setAttribute('autocorrect', 'off')
    document.body.setAttribute('autocapitalize', 'off')
    document.body.setAttribute('spellcheck', 'false')
    applyAll(document)

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node instanceof Element) applyAll(node)
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })

    function onFocus(event: FocusEvent) {
      if (event.target instanceof Element) applyOne(event.target)
    }

    // The native text-selection menu is where macOS offers Siri suggestions.
    // Copy and paste shortcuts still work; only the system popup is suppressed.
    function onContextMenu(event: MouseEvent) {
      const selection = window.getSelection()
      if (!selection || selection.isCollapsed) return
      event.preventDefault()
    }

    document.addEventListener('focusin', onFocus, true)
    document.addEventListener('contextmenu', onContextMenu)
    return () => {
      observer.disconnect()
      document.removeEventListener('focusin', onFocus, true)
      document.removeEventListener('contextmenu', onContextMenu)
    }
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented && !searchOpen && isNarrow()) setSidebarOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [searchOpen])

  useEffect(() => {
    setAgentSessionId(agentSessionIds[selectedAgentId] ?? null)
  }, [selectedAgentId, agentSessionIds])

  useEffect(() => {
    if (tab !== 'agents') return
    const clearActiveAgentUnread = () => {
      if (document.hidden) return
      const id = selectedAgentId
      if (!id) return
      setUnreadAgents((current) => {
        if (!current[id]) return current
        const next = { ...current }
        delete next[id]
        return next
      })
    }
    clearActiveAgentUnread()
    window.addEventListener('focus', clearActiveAgentUnread)
    document.addEventListener('visibilitychange', clearActiveAgentUnread)
    return () => {
      window.removeEventListener('focus', clearActiveAgentUnread)
      document.removeEventListener('visibilitychange', clearActiveAgentUnread)
    }
  }, [tab, selectedAgentId])

  useEffect(() => {
    if (agents.length && !agents.some((agent) => agent.id === selectedAgentId)) {
      setSelectedAgentId(agents[0].id)
    }
  }, [agents, selectedAgentId])

  const allChats = useMemo<(Chat & { project?: string })[]>(
    () => [
      ...projects.flatMap((project) =>
        project.chats.map((chat) => ({ ...chat, project: project.name })),
      ),
      ...looseChats,
    ],
    [projects, looseChats],
  )

  const draftChat: Chat = DRAFT_CHAT
  const activeChat: Chat & { project?: string } = selectedChatId
    ? allChats.find((chat) => chat.id === selectedChatId) ?? allChats[0] ?? draftChat
    : draftChat

  const activeAgent =
    agents.find((agent) => agent.id === selectedAgentId) ?? agents[0]
  activeViewRef.current = { tab, agentId: activeAgent?.id ?? null }
  callOpenRef.current = callOpen
  const inspectedAgent =
    (inspectorAgentId &&
      agents.find((agent) => agent.id === inspectorAgentId)) ||
    null
  const chatAgent = agents.find((agent) => agent.id === 'hermes') ?? agents[0]
  const agentPreviews = useMemo(
    () =>
      Object.fromEntries(
        agents.map((agent) => [
          agent.id,
          previewOf(threads[`agent:${agent.id}`], agent.tagline),
        ]),
      ) as Record<string, string>,
    [threads, agents],
  )
  const threadKey =
    tab === 'agents'
      ? `agent:${activeAgent.id}`
      : `chat:${activeChat.id}`
  const agentSession = agentSessionId ? agentMeta[agentSessionId] : undefined
  const historyId = live
    ? tab === 'agents'
      ? agentSessionId
      : activeChat.id !== DRAFT_ID
        ? activeChat.id
        : null
    : null
  const historyKey = historyId && (tab === 'agents' ? `${threadKey}:${historyId}` : threadKey)
  const messages = threads[threadKey] ?? []
  const agentSessionModel = agentSessionId ? chatModelPicks[agentSessionId]?.id : undefined
  const activeAgentProfileModel = live ? profileModels[profileForAgent(activeAgent)] : undefined
  const model = live
    ? tab === 'agents'
      ? activeAgentProfileModel?.id || agentSession?.model || agentSessionModel || liveModels?.model || 'hermes-agent'
      : liveMeta[activeChat.id]?.model || liveModels?.model || 'hermes-agent'
    : chatModels[threadKey] ??
      (tab === 'agents' && activeAgent.local
        ? 'local/qwen3-8b'
        : 'hermes-agent')
  const modelGroups = useMemo<ModelGroup[]>(() => {
    if (!live) return DEMO_CHAT_MODELS
    return (liveModels?.providers ?? []).flatMap((provider) => {
      if (!provider.models?.length) return []
      return [{
        provider: provider.slug === ORCHESTRATOR_PROVIDER ? 'Orchestrator' : provider.name || provider.slug,
        providerId: provider.slug,
        models: [...new Set(provider.models)].map((id) => ({
          id,
          label: id === 'hermes-agent' ? 'Default model' : displayModelName(id),
          note: '',
        })),
      }]
    })
  }, [live, liveModels])
  const storedProvider = liveMeta[activeChat.id]?.provider
    ?? (liveMeta[activeChat.id]?.model ? undefined : liveModels?.provider)
  const matchingGroups = storedProvider ? [] : modelGroups.filter((group) => group.models.some((option) => option.id === model))
  const selectedModel = chatModelPicks[activeChat.id] ?? {
    id: model,
    provider: live ? storedProvider ?? (matchingGroups.length === 1 ? matchingGroups[0].providerId : undefined) : undefined,
    label: model === 'hermes-agent' ? 'Default model' : displayModelName(model),
  }

  function profileForSession(id: string): string {
    return sessionProfiles[id] || liveMeta[id]?.profile_name || liveMeta[id]?.profile || 'default'
  }

  /** Agent sessions live in their own map; the selected agent profile wins. */
  function agentProfileForSession(id: string): string {
    return agentMeta[id]?.profile_name || agentMeta[id]?.profile || sessionProfiles[id] || 'default'
  }

  function currentModel(agent: Agent): ChatModel | undefined {
    const profile = profileForAgent(agent)
    const profileModel = live ? profileModels[profile] : undefined
    const session = agentSessionIds[agent.id]
    const info = session ? agentMeta[session] : undefined
    return profileModel
      ?? (session ? chatModelPicks[session] : undefined)
      ?? (info?.model ? { id: info.model, provider: info.provider || undefined } : undefined)
      ?? agent.currentModel
      ?? (liveModels?.model ? { id: liveModels.model, provider: liveModels.provider } : undefined)
  }

  const agentRoster = agents.map((agent) => ({
    ...agent,
    currentModel: currentModel(agent),
  }))

  function saveContext(chatId: string, usage: ContextUsage) {
    setContextByChat((current) => {
      const previous = current[chatId]
      if (previous?.used === usage.used && previous.limit === usage.limit && previous.estimated === usage.estimated) return current
      return { ...current, [chatId]: usage }
    })
  }

  function clearContext(chatId: string) {
    contextReads.current.delete(chatId)
    setContextByChat((current) => {
      if (!(chatId in current)) return current
      const next = { ...current }
      delete next[chatId]
      return next
    })
  }

  async function inspectContext(chatId: string) {
    if (!endpoint || contextByChat[chatId] || contextReads.current.has(chatId)) return
    const gateway = ensureGateway()
    const request = Symbol()
    contextReads.current.set(chatId, request)
    try {
      const runtime = runtimeRef.current.get(chatId) ?? chatId
      const result = await gateway.request<unknown>('session.context_breakdown', { session_id: runtime }, 4_000)
      const usage = readContextUsage(result)
      if (usage && gatewayRef.current === gateway && contextReads.current.get(chatId) === request) {
        setContextByChat((current) => current[chatId] ? current : { ...current, [chatId]: usage })
      }
    } catch {
      // Some gateways only expose context for attached sessions. Usage events can fill it in later.
    } finally {
      if (contextReads.current.get(chatId) === request) contextReads.current.delete(chatId)
    }
  }

  function turnIsCurrent(turn: ChatTurn) {
    return turnsRef.current.get(turn.threadKey) === turn
  }

  function publishTurn(turn: ChatTurn) {
    if (!turnIsCurrent(turn)) return
    setChatTurns((current) => ({ ...current, [turn.threadKey]: { ...turn } }))
  }

  function finishTurn(
    turn: ChatTurn,
    status: ChatRunResult['status'],
    options: { error?: string; restoreDraft?: boolean } = {},
  ) {
    if (turnsRef.current.get(turn.threadKey) !== turn) return
    window.clearTimeout(turn.timer)
    const chatId = turn.chatId
    const key = turn.threadKey
    const receivedAt = performance.now()
    const replyTime = nowTime()
    const run = { status, durationMs: receivedAt - turn.startedAt }
    const errorOnly = Boolean(options.error && !turn.text && !turn.tools.length)
    const replies: ChatMessage[] = []

    const appendAssistant = (
      id: string,
      blocks: MessageBlock[],
      error = false,
    ) => {
      const message: ChatMessage = {
        id,
        receivedAt,
        role: 'assistant',
        time: replyTime,
        blocks,
        ...(error ? { error: true } : {}),
      }
      replies.push(message)
      return message
    }

    if (key.startsWith('agent:') && turn.segments.length) {
      let index = 0
      for (const segment of turn.segments) {
        if (segment.kind === 'user') {
          replies.push(segment.message)
          continue
        }
        if (segment.kind === 'activity') continue
        if (segment.kind === 'text' && !segment.text.trim()) continue
        appendAssistant(
          `${turn.userMessage.id}-reply-${index++}`,
          segment.kind === 'text'
            ? [{ kind: 'text', text: segment.text }]
            : [{ kind: 'code', language: segment.language, code: segment.code }],
        )
      }
      if (options.error) {
        appendAssistant(
          `${turn.userMessage.id}-reply-error`,
          [{ kind: 'text', text: options.error }],
          errorOnly,
        )
      }
      if (!replies.some((message) => message.role === 'assistant')) {
        const toolBlocks = turn.segments.flatMap((segment) =>
          segment.kind === 'activity' ? segment.tools : [],
        )
        if (toolBlocks.length) appendAssistant(`${turn.userMessage.id}-reply-0`, toolBlocks)
      }
    } else if (turn.segments.length) {
      let blocks: MessageBlock[] = []
      let index = 0
      const flushAssistant = () => {
        if (!blocks.length) return
        const id = index === 0 ? turn.replyId : `${turn.replyId}-${index}`
        index += 1
        appendAssistant(id, blocks)
        blocks = []
      }
      for (const segment of turn.segments) {
        if (segment.kind === 'user') {
          flushAssistant()
          replies.push(segment.message)
          continue
        }
        if (segment.kind === 'activity') {
          blocks.push(...segment.tools)
        } else if (segment.kind === 'text') {
          if (segment.text.trim()) blocks.push({ kind: 'text', text: segment.text })
        } else if (segment.kind === 'code') {
          blocks.push({ kind: 'code', language: segment.language, code: segment.code })
        }
      }
      if (options.error) blocks.push({ kind: 'text', text: options.error })
      flushAssistant()
    } else {
      const blocks: MessageBlock[] = []
      if (turn.text.trim()) blocks.push({ kind: 'text', text: turn.text })
      blocks.push(...turn.tools)
      if (options.error) blocks.push({ kind: 'text', text: options.error })
      appendAssistant(turn.replyId, blocks, errorOnly)
    }

    if (errorOnly) {
      for (let index = replies.length - 1; index >= 0; index -= 1) {
        if (replies[index].role === 'assistant') {
          replies[index] = { ...replies[index], error: true }
          break
        }
      }
    }
    for (let index = replies.length - 1; index >= 0; index -= 1) {
      if (replies[index].role === 'assistant') {
        replies[index] = { ...replies[index], run }
        break
      }
    }
    if (!replies.length) {
      replies.push({
        id: turn.replyId,
        receivedAt,
        role: 'assistant',
        time: replyTime,
        blocks: options.error ? [{ kind: 'text', text: options.error }] : [],
        error: errorOnly,
        run,
      })
    }

    if (live) {
      if (status === 'Completed' && !callOpenRef.current) playAgentReplySound()
      const finishedAgentId = key.startsWith('agent:') ? key.slice('agent:'.length) : null
      if (
        finishedAgentId &&
        status === 'Completed' &&
        replies.some(
          (message) =>
            message.role === 'assistant' &&
            message.blocks.some((block) => block.kind === 'text' || block.kind === 'code'),
        )
      ) {
        const view = activeViewRef.current
        const inCall = callOpenRef.current && voiceCallThreadKeyRef.current === key
        const viewing = (view.tab === 'agents'
          && view.agentId === finishedAgentId
          && !document.hidden) || inCall
        if (!viewing) {
          setUnreadAgents((current) =>
            current[finishedAgentId] ? current : { ...current, [finishedAgentId]: true },
          )
        }
      }
    }

    const { restoreDraft } = options
    if (restoreDraft) {
      const firstBlock = turn.userMessage.blocks[0]
      if (firstBlock?.kind === 'text') {
        setChatDrafts((current) => ({
          ...current,
          [chatId]: [firstBlock.text, current[chatId]].filter(Boolean).join('\n\n'),
        }))
      }
      if (turn.files.length) {
        setChatFiles((current) => ({
          ...current,
          [chatId]: [...turn.files, ...(current[chatId] ?? [])],
        }))
      }
    }

    setThreads((current) => {
      const thread = current[key] ?? []
      const kept = restoreDraft ? thread.filter((message) => message.id !== turn.userMessage.id) : thread
      return { ...current, [key]: [...kept, ...replies] }
    })
    setVaultPrompts(current => current.filter(prompt => prompt.threadKey !== key))
    setApprovals((current) => {
      const next = current.filter(
        (item) => !(item.threadKey === key && item.kind === 'command'),
      )
      return next.length === current.length ? current : next
    })
    turnsRef.current.delete(key)
    setChatTurns((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })
    if (live) {
      const statusAgentId = agentIdForTurn(turn)
      if (statusAgentId) {
        updateAgentStatus(statusAgentId, status === 'Failed' ? 'error' : status === 'Completed' ? 'done' : 'idle')
      }
      }
  }

  function resetAgentActivity() {
    // Drop pending starts and delayed status changes from the previous connection.
    setPendingKeys({})
    for (const timer of timers.current) window.clearTimeout(timer)
    timers.current.length = 0
    for (const [id, timer] of Object.entries(statusTimers.current)) {
      window.clearTimeout(timer)
      delete statusTimers.current[id]
    }
    setAgentActivity(initialAgentActivity())
  }

  function updateAgentStatus(
    agentId: string,
    status: AgentStatus,
    autoIdle = true,
  ) {
    const existing = statusTimers.current[agentId]
    if (existing) {
      window.clearTimeout(existing)
      delete statusTimers.current[agentId]
    }
    const now = performance.now()
    setAgentActivity((current) => {
      const previous = current[agentId]
      if (previous?.status === status) return current
      const startedAt = isWorking(status) ? previous?.startedAt ?? now : undefined
      return { ...current, [agentId]: { status, startedAt } }
    })
    if (autoIdle && (status === 'done' || status === 'error')) {
      statusTimers.current[agentId] = window.setTimeout(
        () => {
          setAgentActivity((current) => ({ ...current, [agentId]: { status: 'idle' } }))
          delete statusTimers.current[agentId]
        },
        status === 'done' ? 2600 : 5000,
      )
    }
  }

  function applyLiveSessions(items: HermesLiveSessionItem[]) {
    const runtimeToStored = new Map(
      [...runtimeRef.current].map(([storedId, runtimeId]) => [runtimeId, storedId]),
    )
    const next: Record<string, LiveSessionInfo> = {}
    for (const item of items) {
      if (!item || typeof item.id !== 'string') continue
      const storedId = runtimeToStored.get(item.id)
        || (typeof item.session_key === 'string' && item.session_key ? item.session_key : item.id)
      const status = typeof item.status === 'string' ? item.status : 'idle'
      const startsAt = typeof item.started_at === 'number'
        ? item.started_at
        : typeof item.last_active === 'number'
          ? item.last_active
          : Date.now() / 1000
      next[storedId] = { runtime: item.id, status, startedAt: startsAt * 1000 }
    }
    setLiveSessions(next)
  }

  async function refreshLiveSessions() {
    if (!live || !endpoint) return
    const gateway = gatewayRef.current ?? ensureGateway()
    try {
      const result = await gateway.request<{ sessions?: HermesLiveSessionItem[] }>(
        'session.active_list',
        {},
        8_000,
      )
      if (gatewayRef.current === gateway) applyLiveSessions(result.sessions ?? [])
    } catch {
      /* optional status surface */
    }
  }

  function scheduleLiveSessionsRefresh() {
    if (!live || !endpoint || liveSessionRefreshTimer.current) return
    liveSessionRefreshTimer.current = window.setTimeout(() => {
      liveSessionRefreshTimer.current = 0
      void refreshLiveSessions()
    }, 250)
  }

  function restoreLiveTurnFromResume(
    snapshot: ResumeSnapshot,
    chatId: string,
    threadKey: string,
    profile?: string,
  ) {
    if (!snapshot.running) return
    if (turnsRef.current.has(threadKey)) return
    const inflight = snapshot.inflight
    const assistant = typeof inflight?.assistant === 'string' ? inflight.assistant : ''
    const corrections = Array.isArray(inflight?.corrections)
      ? inflight.corrections.filter(
          (value): value is string => typeof value === 'string' && value.trim().length > 0,
        )
      : []
    const offsets = Array.isArray(inflight?.correction_offsets)
      ? inflight.correction_offsets
      : []
    const segments: MessageSegment[] = []
    const appendText = (text: string) => {
      if (text.trim()) segments.push({ kind: 'text', text })
    }
    if (assistant || corrections.length) {
      const allOffsets = corrections.length > 0
        && corrections.every((_, index) => typeof offsets[index] === 'number')
      if (allOffsets) {
        let cursor = 0
        corrections.forEach((text, index) => {
          const raw = offsets[index] as number
          const cut = Math.max(cursor, Math.min(assistant.length, raw))
          if (cut > cursor) appendText(assistant.slice(cursor, cut))
          segments.push({
            kind: 'user',
            message: {
              id: `resume-steer-${snapshot.session_id}-${index}`,
              role: 'user',
              blocks: [{ kind: 'text', text }],
            },
          })
          cursor = cut
        })
        if (cursor < assistant.length) appendText(assistant.slice(cursor))
      } else {
        if (assistant) appendText(assistant)
        corrections.forEach((text, index) => {
          segments.push({
            kind: 'user',
            message: {
              id: `resume-steer-${snapshot.session_id}-${index}`,
              role: 'user',
              blocks: [{ kind: 'text', text }],
            },
          })
        })
      }
    }
    const waitingApproval = Boolean(snapshot.pending_approval)
      || snapshot.status === 'waiting'
    const stage: ChatTurn['stage'] = waitingApproval
      ? 'Waiting for approval'
      : snapshot.status === 'starting'
        ? 'Preparing'
        : assistant.trim()
          ? 'Writing'
          : 'Thinking'
    const startedSeconds = typeof snapshot.turn_started_at === 'number' && snapshot.turn_started_at > 0
      ? snapshot.turn_started_at
      : typeof snapshot.started_at === 'number' && snapshot.started_at > 0
        ? snapshot.started_at
        : Date.now() / 1000
    const userId = `resume-${snapshot.session_id}`
    const turn: ChatTurn = {
      chatId,
      threadKey,
      replyId: `${userId}-reply`,
      ...(threadKey.startsWith('agent:')
        ? { agentId: threadKey.slice('agent:'.length) }
        : {}),
      ...(profile ? { profile, sessionProfile: profile } : {}),
      userMessage: {
        id: userId,
        role: 'user',
        blocks: typeof inflight?.user === 'string' && inflight.user
          ? [{ kind: 'text', text: inflight.user }]
          : [],
      },
      files: [],
      orchestrating: false,
      text: assistant,
      tools: [],
      segments,
      startedAt: startedSeconds * 1000,
      dispatched: true,
      stage,
      runtime: snapshot.session_id,
    }
    turnsRef.current.set(threadKey, turn)
    setChatTurns((current) => ({ ...current, [threadKey]: { ...turn } }))
    const statusAgentId = agentIdForTurn(turn)
    if (statusAgentId) {
      updateAgentStatus(
        statusAgentId,
        waitingApproval ? 'approval' : assistant.trim() ? 'composing' : 'thinking',
      )
    }
  }

  function threadLocationForRuntime(runtime: string): { chatId: string; threadKey: string } | null {
    const active = [...turnsRef.current.values()].find((turn) => turn.runtime === runtime)
    if (active) return { chatId: active.chatId, threadKey: active.threadKey }
    const chatId = [...runtimeRef.current].find(([, value]) => value === runtime)?.[0]
    if (!chatId) return null
    const ownerId =
      Object.entries(agentSessionOwnersRef.current).find(([sessionId]) => sessionId === chatId)?.[1] ??
      Object.entries(agentSessionIds).find(([, sessionId]) => sessionId === chatId)?.[0]
    if (ownerId) return { chatId, threadKey: `agent:${ownerId}` }
    return { chatId, threadKey: `chat:${chatId}` }
  }

  function upsertApproval(next: ApprovalRequest) {
    setApprovals((current) => {
      const index = current.findIndex(
        (item) =>
          (next.serverRequestId && item.serverRequestId === next.serverRequestId) ||
          (next.requestId && item.requestId === next.requestId) ||
          (!next.serverRequestId && !next.requestId && item.key === next.key),
      )
      if (index < 0) return [...current, next]
      const existing = current[index]
      const merged: ApprovalRequest = {
        ...existing,
        ...next,
        key: existing.key,
        serverRequestId: next.serverRequestId ?? existing.serverRequestId,
        runtime: next.runtime || existing.runtime,
        threadKey: existing.threadKey || next.threadKey,
        chatId: existing.chatId || next.chatId,
      }
      const copy = [...current]
      copy[index] = merged
      return copy
    })
  }

  function markApprovalPending(runtime: string) {
    const turn = [...turnsRef.current.values()].find((active) => active.runtime === runtime)
    if (!turn) return
    turn.stage = 'Waiting for approval'
    const statusAgentId = agentIdForTurn(turn)
    if (statusAgentId) updateAgentStatus(statusAgentId, 'approval')
    publishTurn(turn)
  }

  function addApprovalFromPayload(
    payload: ApprovalPayload,
    runtime: string,
    location: { chatId: string; threadKey: string },
    serverRequestId?: string,
  ) {
    const request: ApprovalRequest = {
      ...payload,
      key: approvalKey(serverRequestId, payload.requestId, runtime),
      runtime,
      threadKey: location.threadKey,
      chatId: location.chatId,
      ...(serverRequestId ? { serverRequestId } : {}),
    }
    upsertApproval(request)
    if (payload.requestId) {
      void gatewayRef.current
        ?.request('approval.received', { session_id: runtime, request_id: payload.requestId }, 8_000)
        .catch(() => undefined)
    }
    markApprovalPending(runtime)
  }

  function receiveVaultPrompt(request: HermesServerRequest, restoredThread?: string) {
    const gateway = gatewayRef.current
    if (!gateway) return
    const runtime = request.params.session_id
    const owner = typeof runtime === 'string' && runtime
      ? restoredThread ?? threadLocationForRuntime(runtime)?.threadKey : undefined
    const prompt = parseVaultRequest(request)
    const target = endpoint?.url === PROXY_URL ? PROXY_TARGET : endpoint?.url
    if (!prompt || !owner || typeof runtime !== 'string' || !target ||
        !secureVaultEndpoint(target) || !secureVaultEndpoint(endpoint?.url ?? '')) {
      gateway.rejectServerRequest(request.id, -32602, 'Vault requires a trusted chat and HTTPS or loopback.')
      return
    }
    const id = request.id
    const reply = gateway.vaultResponder(id)
    const respond = (value: string) => {
      if (gatewayRef.current !== gateway || !reply(value)) return false
      setVaultPrompts(current => current.filter(item => item.id !== id))
      const turn = turnsRef.current.get(owner)
      if (turn?.runtime === runtime && turn.stage === 'Waiting for approval') {
        turn.stage = 'Using tool'
        const agentId = agentIdForTurn(turn)
        if (agentId) updateAgentStatus(agentId, 'working')
        publishTurn(turn)
      }
      return true
    }
    setVaultPrompts(current => current.some(item => item.id === id)
      ? current : [...current, { ...prompt, id, threadKey: owner, respond }])
    markApprovalPending(runtime)
  }

  function restoreApprovalsFromResume(
    snapshot: {
      session_id: string
      pending_approval?: Record<string, unknown> | null
      open_requests?: unknown[]
    },
    chatId: string,
    threadKey: string,
  ) {
    const open = Array.isArray(snapshot.open_requests) ? snapshot.open_requests : []
    for (const entry of open) {
      if (!entry || typeof entry !== 'object') continue
      const request = entry as { id?: unknown; method?: unknown; params?: unknown }
      if (typeof request.id !== 'string' || typeof request.method !== 'string') continue
      if (request.method.startsWith('vault.')) {
        const params = request.params as Record<string, unknown> | undefined
        if (params?.session_id && params.session_id !== snapshot.session_id) continue
        receiveVaultPrompt({ id: request.id, method: request.method,
          params: { ...params, session_id: snapshot.session_id } }, threadKey)
        continue
      }
      if (request.method !== 'approval') {
        gatewayRef.current?.rejectServerRequest(
          request.id,
          -32601,
          `This client does not support ${request.method} requests.`,
        )
        continue
      }
      if (!request.params || typeof request.params !== 'object') continue
      const params = request.params as Record<string, unknown>
      const payload = parseApprovalPayload(params)
      if (!payload) continue
      const runtime =
        typeof params.session_id === 'string' ? params.session_id : snapshot.session_id
      addApprovalFromPayload(payload, runtime, { chatId, threadKey }, request.id)
    }
    if (snapshot.pending_approval && typeof snapshot.pending_approval === 'object') {
      const payload = parseApprovalPayload(snapshot.pending_approval)
      if (payload) addApprovalFromPayload(payload, snapshot.session_id, { chatId, threadKey })
    }
  }

  function handleGatewayServerRequest(request: HermesServerRequest) {
    const gateway = gatewayRef.current
    if (request.method.startsWith('vault.')) return receiveVaultPrompt(request)
    if (request.method !== 'approval') {
      gateway?.rejectServerRequest(
        request.id,
        -32601,
        `This client does not support ${request.method} requests.`,
      )
      return
    }
    const runtime =
      typeof request.params.session_id === 'string' ? request.params.session_id : ''
    const payload = parseApprovalPayload(request.params)
    if (!runtime || !payload) {
      gateway?.rejectServerRequest(request.id, -32602, 'Invalid approval request.')
      return
    }
    const location = threadLocationForRuntime(runtime) ?? {
      chatId: activeChat.id,
      threadKey,
    }
    addApprovalFromPayload(payload, runtime, location, request.id)
  }

  function clearServerRequest(id: string) {
    setVaultPrompts(current => current.filter(item => item.id !== id))
    setApprovals((current) => {
      if (!current.some((item) => item.serverRequestId === id)) return current
      return current.filter((item) => item.serverRequestId !== id)
    })
    gatewayRef.current?.forgetServerRequest(id)
  }

  function clearApprovalById(id: string) {
    setApprovals((current) => {
      const next = current.filter(
        (item) => item.serverRequestId !== id && item.requestId !== id,
      )
      return next.length === current.length ? current : next
    })
    gatewayRef.current?.forgetServerRequest(id)
  }

  async function respondApproval(
    request: ApprovalRequest,
    choice: ApprovalChoice,
    reason?: string,
  ) {
    const gateway = gatewayRef.current
    if (!gateway) throw new Error('The gateway is not connected. Reconnect and try again.')
    const result = approvalResult(choice, reason)
    let sent = false
    if (request.serverRequestId) {
      sent = gateway.respondServerRequest(request.serverRequestId, result)
    }
    if (!sent) {
      const params: Record<string, unknown> = {
        session_id: request.runtime,
        choice,
        ...(request.requestId ? { request_id: request.requestId } : {}),
        ...(typeof result.reason === 'string' ? { reason: result.reason } : {}),
      }
      try {
        await gateway.request('approval.respond', params, 330_000)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (!/did not answer/i.test(message)) throw error
        await gateway.request('approval.respond', params, 330_000)
      }
    }
    setApprovals((current) =>
      current.filter(
        (item) =>
          item.key !== request.key &&
          !(request.requestId && item.requestId === request.requestId),
      ),
    )
    const turn = [...turnsRef.current.values()].find((active) => active.runtime === request.runtime)
    if (turn && turn.stage === 'Waiting for approval') {
      turn.stage = choice === 'deny' ? 'Thinking' : 'Using tool'
      const statusAgentId = agentIdForTurn(turn)
      if (statusAgentId) {
        updateAgentStatus(statusAgentId, choice === 'deny' ? 'thinking' : 'working')
      }
      publishTurn(turn)
    }
  }

  function handleGatewayEvent(raw: unknown) {
    const { type, payload = {}, session_id: sessionId } = raw as {
      type?: string
      payload?: Record<string, unknown>
      session_id?: string
    }
    if (sessionId && sessionId === voiceCallRuntimeRef.current) {
      if (type === 'message.complete') {
        const pending = voiceReplyRef.current
        if (pending) {
          voiceReplyRef.current = null
          const text = textFromContent(payload.text).trim()
          const failure = typeof payload.error === 'string'
            ? payload.error
            : typeof payload.failure_reason === 'string'
              ? payload.failure_reason
              : undefined
          if (payload.status === 'error' || failure) {
            pending.reject(new Error(failure || 'The response failed.'))
          } else if (text) {
            pending.resolve(text)
          } else {
            pending.reject(new Error('The agent returned an empty reply.'))
          }
        }
        return
      }
      if (type === 'error') {
        const pending = voiceReplyRef.current
        if (pending) {
          voiceReplyRef.current = null
          pending.reject(new Error(
            typeof payload.message === 'string' ? payload.message : 'The response failed.',
          ))
        }
        return
      }
      return
    }
    const turn = sessionId
      ? [...turnsRef.current.values()].find(
          (active) => active.runtime === sessionId,
        )
      : undefined
    const turnAgentId = agentIdForTurn(turn)

    if (type === 'gateway.closed') {
      setVaultPrompts([])
      setApprovals([])
      setLiveSessions({})
      runtimeRef.current.clear()
      reasoningRef.current.clear()
      const activeTurns = [...turnsRef.current.values()]
      if (live && activeTurns.length) {
        for (const active of activeTurns) {
          finishTurn(active, 'Failed', {
            error: 'The gateway disconnected before the response finished.',
            restoreDraft: !active.dispatched,
          })
        }
      } else {
        updateAgentStatus(chatAgent.id, 'error')
          }
      setConnection((current) =>
        current.kind === 'checking'
          ? current
          : { kind: 'error', message: 'The gateway socket closed.' },
      )
      return
    }

    if (type === 'session.title') {
      if (typeof payload.session_id === 'string' && typeof payload.title === 'string' && payload.title) {
        applyTitle(payload.session_id, payload.title)
      }
      return
    }

    const chatId = sessionId
      ? turn?.runtime === sessionId ? turn.chatId : [...runtimeRef.current].find(([, runtime]) => runtime === sessionId)?.[0]
      : undefined

    if (chatId && (type === 'session.usage' || type === 'session.info' || type === 'message.complete')) {
      const usage = readContextUsage(payload.usage) ?? readContextUsage(payload)
      if (usage) saveContext(chatId, usage)
    }

    if (chatId && type === 'tool.complete') {
      const changes = filesFromTool(payload)
      if (changes.length) setWorkspaceFiles((current) => ({
        ...current, [chatId]: mergeWorkspaceFiles(current[chatId] ?? [], changes),
      }))
    }

    if (type === 'preview.open' && typeof payload.url === 'string') {
      const owner = chatId ?? (!sessionId ? turn?.chatId : undefined)
      const url = /^https?:\/\//i.test(payload.url.trim()) ? workspaceUrl(payload.url) : undefined
      if (owner && url) setWorkspacePreviews((current) => ({ ...current, [owner]: url }))
      return
    }

    if (type === 'request.cancel') {
      const id = typeof payload.id === 'string' ? payload.id : ''
      if (id) clearServerRequest(id)
      return
    }

    if (type === 'approval.settled') {
      const id = typeof payload.prompt_id === 'string'
        ? payload.prompt_id
        : typeof payload.id === 'string'
          ? payload.id
          : ''
      if (id) clearApprovalById(id)
      return
    }

    if (type === 'approval.request') {
      const runtime = sessionId ?? (typeof payload.session_id === 'string' ? payload.session_id : '')
      const parsed = parseApprovalPayload(payload)
      if (runtime && parsed) {
        const location = threadLocationForRuntime(runtime) ?? {
          chatId: activeChat.id,
          threadKey,
        }
        addApprovalFromPayload(parsed, runtime, location)
      }
      return
    }

    if (!turn?.dispatched || !turn.runtime || turn.runtime !== sessionId) return

    if (type === 'message.start' && turn.stage !== 'Stopping') {
      scheduleLiveSessionsRefresh()
      turn.stage = turn.orchestrating ? 'Consulting models' : 'Thinking'
      if (turnAgentId) updateAgentStatus(turnAgentId, 'thinking')
      } else if (type === 'thinking.delta' || type === 'reasoning.delta' || type === 'reasoning.available') {
      if (turn.stage !== 'Stopping') {
        if (turnAgentId) updateAgentStatus(turnAgentId, 'thinking')
          }
      return
    } else if (type === 'moa.progress' && turn.stage !== 'Stopping') {
      turn.orchestrating = true
      turn.stage = 'Consulting models'
      const { refs_done: done, refs_total: total } = payload
      if (typeof done === 'number' && typeof total === 'number' && total > 0 && done >= 0 && done <= total) {
        turn.references = { done, total }
      }
    } else if ((type === 'moa.aggregating' || (type === 'moa.phase' && payload.phase === 'aggregator')) && turn.stage !== 'Stopping') {
      turn.orchestrating = true
      turn.stage = 'Combining responses'
    } else if (type === 'message.delta' || type === 'message.interim') {
      if (type === 'message.interim' && payload.already_streamed) return
      const delta = typeof payload.text === 'string' ? payload.text : ''
      if (!delta) return
      appendTurnText(turn, delta)
      if (turn.stage !== 'Stopping') {
        turn.stage = 'Writing'
        if (turnAgentId) updateAgentStatus(turnAgentId, 'composing')
          }
    } else if ((type === 'tool.start' || type === 'tool.progress') && turn.stage !== 'Stopping') {
      scheduleLiveSessionsRefresh()
      turn.stage = 'Using tool'
      turn.tool = typeof payload.name === 'string' ? payload.name : undefined
      beginTurnTool(turn, turn.tool)
      if (turnAgentId) updateAgentStatus(turnAgentId, turn.tool ? statusForTool(turn.tool) : 'working')
      } else if (type === 'tool.complete') {
      const result =
        typeof payload.summary === 'string'
          ? payload.summary
          : typeof payload.result_text === 'string'
            ? payload.result_text
            : ''
      const tool: Extract<MessageBlock, { kind: 'tool' }> = {
        kind: 'tool',
        name: typeof payload.name === 'string' ? payload.name : 'tool',
        result: result.replace(/\s+/g, ' ').slice(0, 140),
        duration: typeof payload.duration_s === 'number' ? payload.duration_s.toFixed(1) + 's' : '',
      }
      turn.tools = [...turn.tools, tool]
      completeTurnTool(turn, tool)
      if (turn.stage !== 'Stopping') {
        turn.stage = turn.text ? 'Writing' : 'Thinking'
        if (turnAgentId) updateAgentStatus(turnAgentId, turn.text ? 'composing' : 'thinking')
          }
    } else if (type === 'message.complete') {
      scheduleLiveSessionsRefresh()
      const text = textFromContent(payload.text)
      setTurnFinalText(turn, text)
      const stopped = payload.status === 'interrupted' || (!payload.status && turn.stage === 'Stopping')
      const error = typeof payload.failure_reason === 'string' ? payload.failure_reason :
        typeof payload.error === 'string' ? payload.error : undefined
      const status = stopped ? 'Stopped' : error || payload.status === 'error' ? 'Failed' : 'Completed'
      finishTurn(turn, status, status === 'Failed' && (!turn.text || error) ? { error: error || 'The response failed.' } : {})
      void refreshRoster()
      return
    } else if (type === 'error') {
      scheduleLiveSessionsRefresh()
      const stopped = turn.stage === 'Stopping'
      finishTurn(turn, stopped ? 'Stopped' : 'Failed', stopped ? {} : {
        error: typeof payload.message === 'string' ? payload.message : 'The response failed.',
      })
      return
    } else {
      return
    }
    publishTurn(turn)
  }


  useEffect(() => {
    eventHandlerRef.current = handleGatewayEvent
    serverRequestHandlerRef.current = handleGatewayServerRequest
  })

  function ensureGateway(): HermesGateway {
    if (!endpoint) throw new Error('No server is connected.')
    if (!gatewayRef.current) {
      const gateway = new HermesGateway(endpoint)
      gateway.onEvent((params) => eventHandlerRef.current(params))
      gateway.onServerRequest((request) => {
        if (gatewayRef.current === gateway) serverRequestHandlerRef.current(request)
      })
      gatewayRef.current = gateway
    }
    return gatewayRef.current
  }

  function applyServerProfiles(profiles: HermesProfile[]) {
    setProfileModels(Object.fromEntries(profiles.flatMap((profile) => (
      profile.model
        ? [[profile.name, { id: profile.model, provider: profile.provider || undefined }]]
        : []
    ))))
    const localIds = new Set(readLocalAgents().map((agent) => agent.id))
    const serverAgents = profiles
      .filter((profile) => !NON_AGENT_PROFILES.has(profile.name) && profile.name !== AGENT_PROFILE_NAME)
      .filter((profile) => !localIds.has(profile.name))
      .map((profile) => ({
        id: profile.name,
        name: agentDisplayName(profile.name, profile.display_name),
        role: '',
        tagline: profile.description?.trim() || `Hermes profile · ${profile.name}`,
        greeting:
          profile.description?.trim() ||
          `Hermes profile ${profile.name} on the server.`,
        profile: profile.name,
        server: true,
        local: false,
        initialStatus: 'idle' as AgentStatus,
        mascot: mascotForProfile(profile.name),
      }))

    setAgents((current) => {
      const byId = new Map(current.map((agent) => [agent.id, agent]))
      const mergedServer = serverAgents.map((agent) => {
        const existing = byId.get(agent.id)
        return existing
          ? {
              ...agent,
              hidden: existing.hidden,
              pinned: existing.pinned,
              role: existing.role,
              avatar: existing.avatar,
              mascot: existing.mascot,
            }
          : agent
      })
      const builtin = current.filter((agent) => agent.id === 'hermes')
      const local = current.filter((agent) => agent.local)
      const result = [
        ...(builtin.length ? builtin : AGENTS),
        ...mergedServer,
        ...local,
      ]
      const seen = new Set<string>()
      const unique = result.filter((agent) => {
        if (seen.has(agent.id)) return false
        seen.add(agent.id)
        return true
      })
      // A fresh session rebuilds the roster from the server, so re-apply the
      // saved avatar, name, description and visibility for every agent.
      return applyAgentOrder(applyAgentOverrides(unique, readAgentOverrides()))
    })

    setAgentActivity((current) => {
      const next = { ...current }
      for (const agent of serverAgents) next[agent.id] ??= { status: 'idle' }
      return next
    })
  }

  function applyRoster(
    tree: HermesProjectTree,
    sessionList: HermesSessionRecord[],
    selectFirst: boolean,
    profiles: HermesProfile[] = [],
    source?: HermesEndpoint,
  ) {
    applyServerProfiles(profiles)
    const agentProfiles = new Set([
      AGENT_PROFILE_NAME,
      ...profiles
        .filter((profile) => !NON_AGENT_PROFILES.has(profile.name))
        .map((profile) => profile.name),
    ])
    const sessionsById = new Map(sessionList.map((session) => [session.id, session]))
    const {
      projects: nextProjects,
      loose,
      meta,
      agentSessions: nextAgentSessions,
      agentMeta: nextAgentMeta,
    } = mapRoster(tree, sessionsById, projectProfilesRef.current, agentProfiles)
    // Sessions from other profiles (the `mac` SSH profile) are not in the
    // default project tree. Merge them in by project mapping or workspace path.
    const knownChats = new Set([
      ...nextProjects.flatMap((project) => project.chats.map((chat) => chat.id)),
      ...loose.map((chat) => chat.id),
    ])
    const projectByPath = new Map(
      nextProjects
        .filter((project) => project.path)
        .map((project) => [project.path as string, project.id]),
    )
    const profileUpdates: Record<string, string> = {}
    for (const session of sessionList) {
      if (!isUserSessionSource(session)) continue
      const sessionProfile = session.profile_name || session.profile || 'default'
      if (knownChats.has(session.id) && !agentProfiles.has(sessionProfile)) continue
      const merged: HermesSessionRecord = { ...session }
      if (isAgentSession(merged, agentProfiles)) {
        nextAgentSessions.push(merged)
        nextAgentMeta[merged.id] = merged
      } else {
        const projectId =
          sessionProjectsRef.current[session.id] ||
          projectByPath.get(merged.cwd ?? '')
        const target = projectId
          ? nextProjects.find((project) => project.id === projectId)
          : undefined
        const chat: Chat = {
          id: session.id,
          title: sessionTitle(merged),
          time: formatSessionTime(merged.last_active ?? merged.started_at),
        }
        if (target) target.chats.push(chat)
        else loose.push(chat)
        meta[session.id] = merged
        knownChats.add(session.id)
      }
      if (sessionProfile && sessionProfile !== 'default') {
        profileUpdates[session.id] = sessionProfile
      }
    }
    if (Object.keys(profileUpdates).length) {
      setSessionProfiles((current) => {
        const next = { ...current, ...profileUpdates }
        sessionProfilesRef.current = next
        writeStringMap(SESSION_PROFILES_KEY, next)
        return next
      })
    }
    // A turn can finish before its newly created session appears in the REST tree.
    for (const id of Object.keys(meta)) unpublishedChatIds.current.delete(id)
    const unpublished = new Set(unpublishedChatIds.current)
    const seen = new Set(nextProjects.map((project) => project.id))
    const kept = localProjects.current.filter((project) => !seen.has(project.id))
    localProjects.current = kept
    const localLoose = looseChatsRef.current.filter((chat) => unpublished.has(chat.id))
    const grouped = regroupBySessionProject(
      [...kept, ...nextProjects],
      [...localLoose, ...loose],
      sessionProjectsRef.current,
    )
    setProjects(grouped.projects)
    setLooseChats(grouped.loose)
    setLiveMeta(meta)
    setAgentMeta(nextAgentMeta)
    const latestAgentSessions: Record<string, string> = {}
    const latestAgentTimes: Record<string, number> = {}
    const sessionOwners = agentSessionOwnersRef.current
    for (const session of nextAgentSessions) {
      const profile = session.profile_name || session.profile || AGENT_PROFILE_NAME
      const ownedBy =
        profile === AGENT_PROFILE_NAME ? sessionOwners[session.id] : undefined
      const sessionTime = session.last_active ?? session.started_at ?? 0
      const agentId = ownedBy || agentIdForProfile(profile)
      const existing = nextAgentMeta[latestAgentSessions[agentId]]
      const existingIsLegacy = (existing?.profile_name || existing?.profile) === AGENT_PROFILE_NAME && agentId !== 'hermes'
      if (!latestAgentSessions[agentId] || (existingIsLegacy && !ownedBy) ||
        (Boolean(ownedBy) === existingIsLegacy && sessionTime > (latestAgentTimes[agentId] ?? -Infinity))) {
        latestAgentSessions[agentId] = session.id
        latestAgentTimes[agentId] = sessionTime
      }
    }
    if (source) {
      for (const [agentId, context] of Object.entries(agentContexts(source))) {
        latestAgentSessions[agentId] = context.active
      }
    }
    setAgentSessionIds((current) => {
      const next = { ...current }
      for (const [agentId, sessionId] of Object.entries(latestAgentSessions)) {
        // Keep a session created in this client until the server lists it.
        if (!next[agentId]) next[agentId] = sessionId
      }
      return next
    })
    setExpanded((current) => {
      const next = { ...current }
      for (const project of nextProjects) next[project.id] ??= true
      return next
    })
    if (selectFirst) {
      setSelectedChatId(mostRecentChat(nextProjects, loose, meta))
    }
    return {
      projects: grouped.projects,
      loose: grouped.loose,
      agentSessions: latestAgentSessions,
    }
  }

  async function fetchAgentSessions(
    source: HermesEndpoint,
    profiles: HermesProfile[],
  ): Promise<HermesSessionRecord[]> {
    const names = new Set([
      AGENT_PROFILE_NAME,
      ...profiles
        .filter((profile) => !NON_AGENT_PROFILES.has(profile.name))
        .map((profile) => profile.name),
    ])
    const lists = await Promise.all(
      [...names].map((name) =>
        fetchSessions(source, 100, name).catch(() => ({ sessions: [] })),
      ),
    )
    return lists.flatMap((list) => list.sessions)
  }

  async function refreshRoster(targetEndpoint?: HermesEndpoint | null) {
    const source = targetEndpoint ?? endpoint
    if (!source) return
    const gateway = gatewayRef.current
    const requestId = ++rosterRequest.current
    try {
      const profileList = await fetchProfiles(source)
        .catch(() => ({ profiles: [] as HermesProfile[] }))
      const [tree, sessionList, macSessions, agentSessions] = await Promise.all([
        fetchProjectTree(source),
        fetchSessions(source).catch(() => ({ sessions: [] })),
        fetchSessions(source, 100, 'mac').catch(() => ({ sessions: [] })),
        fetchAgentSessions(source, profileList.profiles),
      ])
      if (gatewayRef.current === gateway && rosterRequest.current === requestId) {
        applyRoster(
          tree,
          [...sessionList.sessions, ...macSessions.sessions, ...agentSessions],
          false,
          profileList.profiles,
          source,
        )
      }
    } catch {
      /* keep the current sidebar */
    }
  }

  async function preloadWorkspace(
    source: HermesEndpoint,
    roster: {
      projects: Project[]
      loose: Chat[]
      agentSessions: Record<string, string>
    },
    sessions: HermesSessionRecord[],
    onProgress?: (done: number, total: number) => void,
  ) {
    const sessionById = new Map(
      sessions.map((session) => [session.id, session]),
    )
    const tasks = new Map<
      string,
      { key: string; historyId: string; profile: string; label: string }
    >()
    const add = (key: string, historyId: string, profile: string) => {
      const label = key.startsWith('agent:') ? `${key}:${historyId}` : key
      if (tasks.has(label) || historyLoadedRef.current.has(label)) return
      tasks.set(label, { key, historyId, profile, label })
    }

    for (const chat of [
      ...roster.loose,
      ...roster.projects.flatMap((project) => project.chats),
    ]) {
      const session = sessionById.get(chat.id)
      add(
        `chat:${chat.id}`,
        chat.id,
        session?.profile_name ||
          session?.profile ||
          sessionProfilesRef.current[chat.id] ||
          'default',
      )
    }
    for (const [agentId, sessionId] of Object.entries(roster.agentSessions)) {
      const session = sessionById.get(sessionId)
      add(
        `agent:${agentId}`,
        sessionId,
        session?.profile_name || session?.profile || sessionProfilesRef.current[sessionId] || 'agent',
      )
    }

    const queue = [...tasks.values()]
    const total = queue.length
    if (!total) {
      onProgress?.(0, 0)
      return
    }
    let done = 0
    await mapWithLimit(queue, 6, async (task) => {
      try {
        const [history, ...earlier] = await Promise.all([
          fetchHistory(source, task.historyId, task.profile),
          ...(task.key.startsWith('agent:') ? archivedAgentHistory(source, task.key.slice(6), task.historyId, task.profile) : []),
        ])
        historyLoadedRef.current.add(task.label)
        setThreads((current) =>
          current[task.key]
            ? current
            : { ...current, [task.key]: withCallSummaries(task.key, [
              ...earlier.flatMap((item) => item ? mapHistory(item.messages) : []),
              ...mapHistory(history.messages),
            ]) },
        )
      } catch {
        /* A chat that fails here can still load on demand. */
      } finally {
        done += 1
        onProgress?.(done, total)
      }
    })
  }

  async function connectLive(
    input: HermesEndpoint,
    options: {
      persist?: boolean
      select?: boolean
      preload?: boolean
      onPhase?: (phase: string) => void
      onProgress?: (done: number, total: number) => void
    } = {},
  ) {
    setConnection({ kind: 'checking' })
    const url = normalizeUrl(input.url)

    try {
      const tested = await testHermesConnection(url, input.token)
      const workingToken = input.token.trim() || tested.discoveredToken || ''
      if (!workingToken) {
        throw new Error('Enter the access token for this server.')
      }

      const next: HermesEndpoint = { url, token: workingToken }
      const profileList = await fetchProfiles(next)
        .catch(() => ({ profiles: [] as HermesProfile[] }))
      const agentSessionList = await fetchAgentSessions(next, profileList.profiles)
      const [tree, models, sessionList, macSessions] = await Promise.all([
        fetchProjectTree(next),
        fetchModelOptions(next).catch(() => null),
        fetchSessions(next).catch(() => ({ sessions: [] })),
        fetchSessions(next, 100, 'mac').catch(() => ({ sessions: [] })),
      ])

      gatewayRef.current?.close()
      const gateway = new HermesGateway(next)
      gateway.onEvent((params) => eventHandlerRef.current(params))
      gateway.onServerRequest((request) => {
        if (gatewayRef.current === gateway) serverRequestHandlerRef.current(request)
      })
      gatewayRef.current = gateway
      runtimeRef.current = new Map()
      reasoningRef.current.clear()
      contextReads.current.clear()
      unpublishedChatIds.current.clear()
      historyLoadedRef.current = new Set()
      setVaultPrompts([])
      setApprovals([])
      setLiveSessions({})
      for (const active of turnsRef.current.values()) {
        window.clearTimeout(active.timer)
      }
      turnsRef.current.clear()
      setChatTurns({})
      setHistoryLoading({})
      setChatModelPicks({})
      setAgents(storedAgents())
      setAgentMeta({})
      setAgentSessionIds({})
      setAgentSessionId(null)
      resetAgentActivity()
      setContextByChat({})
      setWorkspaceFiles({})
      setWorkspacePreviews({})
      setChangingModel(null)
      setRefreshingModels(false)
      setModelConfirmation(null)

      setEndpoint(next)
      setServerUrl(url)
      setToken(workingToken)
      setLiveModels(models)
      setLive(true)
      const roster = applyRoster(
        tree,
        [...sessionList.sessions, ...macSessions.sessions, ...agentSessionList],
        options.select ?? true,
        profileList.profiles,
        next,
      )
      setConnection({
        kind: 'ok',
        detail: `Gateway ${tested.version} · ${tested.sessions} sessions`,
      })

      if (options.preload) {
        options.onPhase?.('Loading chats')
        await preloadWorkspace(
          next,
          roster,
          [
            ...sessionList.sessions,
            ...macSessions.sessions,
            ...agentSessionList,
          ],
          options.onProgress,
        )
      }

      // Keep the agent-only profile in place without delaying the first paint.
      void ensureAgentProfile(next)
        .then(() => refreshRoster(next))
        .catch(() => undefined)

      if (options.persist) {
        try {
          localStorage.setItem(CONNECTION_KEY, JSON.stringify(next))
          localStorage.removeItem(LEGACY_SERVER_KEY)
        } catch {
          /* storage may be unavailable */
        }
        setSavedAt(nowTime())
      }
      return true
    } catch (error) {
      setConnection({
        kind: 'error',
        message: describeHermesError(error),
      })
      if (!live) setLive(false)
      return false
    }
  }

  function finishBoot(delay = 0) {
    if (bootFinished.current) return
    window.clearTimeout(bootDeadline.current)
    if (delay > 0) {
      window.clearTimeout(bootDelay.current)
      bootDelay.current = window.setTimeout(() => {
        if (bootFinished.current) return
        bootFinished.current = true
        setBootReady(true)
      }, delay)
      return
    }
    bootFinished.current = true
    setBootReady(true)
  }

  useEffect(() => {
    if (bootFinished.current) return
    bootDeadline.current = window.setTimeout(() => {
      if (bootFinished.current) return
      setBootPhase('Taking longer than usual')
      setBootDetail('Opening the app without waiting for every chat')
      // 14.3s + the 0.7s fallback message = 15s total.
      finishBoot(700)
    }, 14_300)
    return () => {
      window.clearTimeout(bootDeadline.current)
      window.clearTimeout(bootDelay.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (bootFinished.current || bootedRef.current) return
    if (opensDemo()) {
      finishBoot()
      return
    }
    bootedRef.current = true
    const bootWasSettings = tab === 'settings'
    const leaveSettings = () => {
      if (bootWasSettings) setTab(lastAppTabRef.current)
    }
    const onPhase = (phase: string) => setBootPhase(phase)
    const onProgress = (done: number, total: number) => {
      setBootProgress({ done, total })
      if (total > 0) setBootDetail(`${done} of ${total} chats`)
    }
    const complete = (connected: boolean) => {
      if (connected) {
        leaveSettings()
      } else {
        setBootPhase('Gateway unavailable')
        setBootDetail('Opening the app anyway')
      }
      finishBoot(connected ? 0 : 800)
    }

    const saved = readStoredConnection()
    if (saved) {
      void connectLive(saved, {
        select: true,
        preload: true,
        onPhase,
        onProgress,
      }).then(complete)
    } else if (PROXY_URL) {
      void connectLive(
        { url: PROXY_URL, token: ENV_TOKEN },
        { select: true, preload: true, onPhase, onProgress },
      ).then(complete)
    } else if (DESKTOP) {
      void (async () => {
        for (const url of [DEFAULT_SERVER, 'http://127.0.0.1:9120']) {
          try {
            await testHermesConnection(url, '')
          } catch {
            continue
          }
          const connected = await connectLive(
            { url, token: '' },
            {
              select: true,
              persist: true,
              preload: true,
              onPhase,
              onProgress,
            },
          )
          complete(connected)
          return
        }
        const connected = await connectLive(
          { url: DEFAULT_SERVER, token: '' },
          {
            select: true,
            persist: true,
            preload: true,
            onPhase,
            onProgress,
          },
        )
        complete(connected)
      })()
    } else {
      finishBoot()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!endpoint || !historyId || !historyKey || workChats) return
    if (historyLoadedRef.current.has(historyKey)) return
    let cancelled = false
    setHistoryError(null)
    setHistoryLoading((current) =>
      current[historyKey] ? current : { ...current, [historyKey]: true },
    )

    const profile = tab === 'agents' ? agentProfileForSession(historyId) : profileForSession(historyId)
    const archived = tab === 'agents' ? archivedAgentHistory(endpoint, activeAgent.id, historyId, profile) : []
    Promise.all([fetchHistory(endpoint, historyId, profile), ...archived])
      .then(([history, ...earlier]) => {
        if (cancelled) return
        historyLoadedRef.current.add(historyKey)
        const files = filesFromHistory(history.messages)
        if (files.length) setWorkspaceFiles((current) => ({
          ...current, [historyId]: mergeWorkspaceFiles(files, current[historyId] ?? []),
        }))
        setThreads((current) => ({
          ...current,
          [threadKey]: withCallSummaries(threadKey, [
            ...earlier.flatMap((item) => item ? mapHistory(item.messages) : []),
            ...mapHistory(history.messages),
          ]),
        }))
      })
      .catch((error) => {
        if (cancelled) return
        setHistoryError({ id: historyId, message: describeHermesError(error) })
      })
      .finally(() => {
        if (cancelled) return
        setHistoryLoading((current) => {
          if (!(historyKey in current)) return current
          const next = { ...current }
          delete next[historyKey]
          return next
        })
      })

    return () => {
      cancelled = true
    }
  }, [endpoint, historyId, historyKey, historyAttempt, threadKey, workChats])

  useEffect(() => {
    if (!live || tab !== 'agents' || !endpoint || !agentSessionId) return
    let cancelled = false
    const gateway = ensureGateway()
    const agentProfile = agentProfileForSession(agentSessionId)
    gateway
      .request<ResumeSnapshot>('session.resume', {
        session_id: agentSessionId,
        source: 'desktop',
        ...(agentProfile !== 'default' ? { profile: agentProfile } : {}),
        omit_messages: true,
      })
      .then((result) => {
        if (cancelled || gatewayRef.current !== gateway) return
        runtimeRef.current.set(agentSessionId, result.session_id)
        const usage = readContextUsage(result.info?.usage)
        if (usage) saveContext(agentSessionId, usage)
        const ownerId =
          agentSessionOwnersRef.current[agentSessionId] ??
          Object.entries(agentSessionIds).find(([, sessionId]) => sessionId === agentSessionId)?.[0]
        const resolvedThreadKey = ownerId ? `agent:${ownerId}` : threadKey
        restoreLiveTurnFromResume(result, agentSessionId, resolvedThreadKey, agentProfile)
        restoreApprovalsFromResume(result, agentSessionId, resolvedThreadKey)
        scheduleLiveSessionsRefresh()
        const model = result.info?.model
        if (model) {
          setChatModelPicks((current) =>
            current[agentSessionId]?.id === model
              ? current
              : {
                  ...current,
                  [agentSessionId]: {
                    id: model,
                    provider: result.info?.provider,
                    label: model,
                  },
                },
          )
        }
      })
      .catch(() => {
        /* the history view still works; the session may be closed */
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, tab, endpoint, agentSessionId])

  useEffect(() => {
    if (!live || tab !== 'chats' || !endpoint) return
    const chatId = activeChat.id
    if (chatId === DRAFT_ID) return
    const liveInfo = liveSessions[chatId]
    if (!liveInfo || !isBusyLiveStatus(liveInfo.status)) return
    if (turnsRef.current.has(`chat:${chatId}`)) return
    let cancelled = false
    const gateway = ensureGateway()
    const profile = profileForSession(chatId)
    gateway
      .request<ResumeSnapshot>('session.resume', {
        session_id: chatId,
        source: 'desktop',
        ...(profile !== 'default' ? { profile } : {}),
        omit_messages: true,
      })
      .then((result) => {
        if (cancelled || gatewayRef.current !== gateway) return
        runtimeRef.current.set(chatId, result.session_id)
        const usage = readContextUsage(result.info?.usage)
        if (usage) saveContext(chatId, usage)
        restoreLiveTurnFromResume(result, chatId, `chat:${chatId}`, profile)
        restoreApprovalsFromResume(result, chatId, `chat:${chatId}`)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, tab, endpoint, activeChat.id, liveSessions[activeChat.id]?.status])

  useEffect(() => {
    if (!live || !endpoint) {
      setLiveSessions({})
      return
    }
    let cancelled = false
    const tick = () => {
      if (cancelled || document.visibilityState === 'hidden') return
      void refreshLiveSessions()
    }
    tick()
    const timer = window.setInterval(tick, 5_000)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, endpoint])

  useEffect(() => {
    if (tab !== 'chats' || renameTarget || deleteTarget || modelConfirmation) return

    function focusSearch(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      setSearchOpen(true)
      document.getElementById('chat-search-input')?.focus()
    }

    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [tab, renameTarget, deleteTarget, modelConfirmation])

  function closeSidebarIfNarrow() {
    if (isNarrow()) setSidebarOpen(false)
  }

  function changeTab(next: AppTab) {
    setSearchOpen(false)
    if (next !== 'chats') setWorkspaceOpen(false)
    if (next !== 'agents') {
      if (inspectorTimer.current) window.clearTimeout(inspectorTimer.current)
      inspectorTimer.current = 0
      setInspectorAgentId(null)
      setInspectorClosing(false)
    }
    setTab(next)
    if (next === 'agents' && live) void refreshRoster()
    if (next === 'settings') {
      if (isNarrow()) setSidebarOpen(false)
      return
    }
    if (isNarrow()) setSidebarOpen(true)
  }

  function selectChat(id: string) {
    const project = projects.find((entry) => entry.chats.some((chat) => chat.id === id))
    if (project) setExpanded((current) => ({ ...current, [project.id]: true }))
    setDraftProject(null)
    setSelectedChatId(id)
    setTab('chats')
    setSearchOpen(false)
    closeSidebarIfNarrow()
  }

  function openInspector(id: string) {
    if (inspectorTimer.current) {
      window.clearTimeout(inspectorTimer.current)
      inspectorTimer.current = 0
    }
    setInspectorClosing(false)
    setInspectorAgentId(id)
  }

  function closeInspector() {
    if (!inspectorAgentId) return
    setInspectorClosing(true)
    if (inspectorTimer.current) window.clearTimeout(inspectorTimer.current)
    inspectorTimer.current = window.setTimeout(() => {
      setInspectorAgentId(null)
      setInspectorClosing(false)
      inspectorTimer.current = 0
    }, INSPECTOR_CLOSE_MS)
  }

  function toggleAgentEditor(id: string) {
    if (inspectorAgentId === id && !inspectorClosing) closeInspector()
    else openInspector(id)
  }

  function selectAgent(id: string) {
    setUnreadAgents((current) => {
      if (!current[id]) return current
      const next = { ...current }
      delete next[id]
      return next
    })
    setSelectedAgentId(id)
    setTab('agents')
    if (inspectorAgentId) openInspector(id)
    closeSidebarIfNarrow()
  }

  function reorderAgents(sourceId: string, beforeId: string | null) {
    setAgents((current) => {
      const from = current.findIndex((agent) => agent.id === sourceId)
      if (from < 0) return current
      const moved = current[from]
      const next = current.filter(agent => agent.id !== sourceId)
      // The sidebar groups pinned rows first, independently of the stored order.
      const requested = beforeId
        ? next.findIndex(agent => agent.id === beforeId && Boolean(agent.pinned) === Boolean(moved.pinned))
        : next.length
      const to = requested < 0 ? next.length : requested
      next.splice(to, 0, moved)
      if (next.every((agent, index) => agent.id === current[index]?.id)) {
        return current
      }
      writeAgentOrder(next.map((agent) => agent.id))
      return next
    })
  }

  function editAgentFromSidebar(id: string) {
    setSelectedAgentId(id)
    setTab('agents')
    openInspector(id)
    closeSidebarIfNarrow()
  }

  function updateAgent(id: string, patch: Partial<Agent>) {
    setAgents((current) =>
      current.map((agent) =>
        agent.id === id ? { ...agent, ...patch } : agent,
      ),
    )
    rememberAgentOverride(id, patch)
  }

  async function changeAgentWorkMode(id: string, workMode: AgentWorkMode) {
    const agent = agents.find((item) => item.id === id)
    if (!agent) return
    if (live && endpoint) {
      const profile = profileForAgent(agent)
      if (agent.local && !profileModels[profile]) await provisionNamedAgent(endpoint, profile, agent.name, agent.role)
      await setAgentProfileMode(ensureGateway(), profile, workMode)
    }
    updateAgent(id, { workMode })
  }

  function toggleAgentHidden(id: string) {
    const target = agents.find((agent) => agent.id === id)
    if (!target) return

    if (target.hidden) {
      setAgents((current) =>
        current.map((agent) =>
          agent.id === id ? { ...agent, hidden: false } : agent,
        ),
      )
      rememberAgentOverride(id, { hidden: false })
      return
    }

    if (agents.filter((agent) => !agent.hidden).length <= 1) return

    setAgents((current) =>
      current.map((agent) =>
        agent.id === id ? { ...agent, hidden: true } : agent,
      ),
    )
    rememberAgentOverride(id, { hidden: true })
    if (inspectorAgentId === id) setInspectorAgentId(null)
    if (selectedAgentId === id) {
      const next = agents.find((agent) => agent.id !== id && !agent.hidden)
      if (next) setSelectedAgentId(next.id)
    }
  }

  function collectAgentSessionIds(profile: string, agentId?: string): Set<string> {
    const ids = new Set<string>()
    if (agentId) {
      const active = agentSessionIds[agentId]
      if (active) ids.add(active)
      for (const [sessionId, ownerId] of Object.entries(agentSessionOwnersRef.current)) {
        if (ownerId === agentId) ids.add(sessionId)
      }
    }
    for (const [sessionId, sessionProfile] of Object.entries(sessionProfilesRef.current)) {
      if (sessionProfile === profile) ids.add(sessionId)
    }
    for (const [sessionId, meta] of Object.entries(agentMeta)) {
      if ((meta.profile_name || meta.profile) === profile) ids.add(sessionId)
    }
    if (agentId && endpoint) {
      const contexts = agentContexts(endpoint)[agentId]
      if (contexts?.active) ids.add(contexts.active)
      for (const archived of contexts?.archived ?? []) {
        if (archived?.id) ids.add(archived.id)
      }
    }
    return ids
  }

  function forgetAgentContexts(source: HermesEndpoint, agentId: string) {
    try {
      const key = `${AGENT_CONTEXT_KEY}:${source.url}`
      const parsed = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
      if (!(agentId in (parsed as Record<string, unknown>))) return
      const next = { ...(parsed as Record<string, unknown>) }
      delete next[agentId]
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      /* storage may be unavailable */
    }
  }

  async function deleteServerProfile(
    profile: string,
    options: { agentId?: string; removeSessions?: boolean } = {},
  ) {
    if (!endpoint) throw new Error('Connect to the gateway first.')
    if (!profile || profile === 'default') throw new Error('The default profile cannot be deleted.')
    const { agentId, removeSessions = true } = options
    if (agentId) {
      const key = `agent:${agentId}`
      if (turnsRef.current.has(key) || pendingKeys[key]) {
        throw new Error('Wait for the current reply to finish before deleting this agent.')
      }
    }
    const { profiles } = await fetchProfiles(endpoint)
    if (!profiles.some((item) => item.name === profile)) return false

    if (removeSessions) {
      const sessionIds = collectAgentSessionIds(profile, agentId)
      const listed = await fetchSessions(endpoint, 100, profile).catch(() => ({ sessions: [] }))
      for (const session of listed.sessions ?? []) sessionIds.add(session.id)
      const gateway = ensureGateway()
      const profileParams = profile !== 'default' ? { profile } : {}
      for (const sessionId of sessionIds) {
        const runtime = runtimeRef.current.get(sessionId)
        if (runtime) {
          await gateway
            .request('session.close', { session_id: runtime, ...profileParams }, 12_000)
            .catch(() => undefined)
          runtimeRef.current.delete(sessionId)
          reasoningRef.current.delete(runtime)
        }
        await gateway
          .request('session.delete', { session_id: sessionId, ...profileParams }, 15_000)
          .catch(() => undefined)
      }
    }

    // Remove agent-scoped memory while the profile directory still exists.
    // Gateways running the pre-fix plugin raise "no such table: entries" for a
    // fresh profile that never had a scoped-memory database; keep deleting.
    try {
      await runScopedMemoryCommand(['delete-agent', profile])
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      if (!/no such table:\s*entries/i.test(detail)) throw error
    }
    const result = await deleteHermesProfile(endpoint, profile)
    if (result?.ok === false) {
      throw new Error(`The server did not delete the “${profile}” profile.`)
    }
    const after = await fetchProfiles(endpoint)
    if (after.profiles.some((item) => item.name === profile)) {
      throw new Error(`The server kept the “${profile}” profile after deletion.`)
    }
    return true
  }

  function removeAgentLocally(agent: Agent) {
    const id = agent.id
    const profile = profileForAgent(agent)
    const removedSessions = collectAgentSessionIds(profile, id)
    const key = `agent:${id}`
    const remaining = agents.filter((item) => item.id !== id)
    const nextAgents = remaining.some((item) => !item.hidden)
      ? remaining
      : remaining.map((item) => ({ ...item, hidden: false }))

    setAgents(nextAgents)
    forgetAgentOverride(id)
    writeLocalAgents(nextAgents)
    writeAgentOrder(readAgentOrder().filter((agentId) => agentId !== id))

    const owners = { ...agentSessionOwnersRef.current }
    let ownersChanged = false
    for (const [sessionId, ownerId] of Object.entries(owners)) {
      if (ownerId === id || removedSessions.has(sessionId)) {
        delete owners[sessionId]
        ownersChanged = true
      }
    }
    if (ownersChanged) {
      agentSessionOwnersRef.current = owners
      writeAgentSessionOwners(owners)
    }

    const nextSessionProfiles = { ...sessionProfilesRef.current }
    let profilesChanged = false
    for (const [sessionId, sessionProfile] of Object.entries(nextSessionProfiles)) {
      if (sessionProfile === profile || removedSessions.has(sessionId)) {
        delete nextSessionProfiles[sessionId]
        profilesChanged = true
      }
    }
    if (profilesChanged) {
      sessionProfilesRef.current = nextSessionProfiles
      setSessionProfiles(nextSessionProfiles)
      writeStringMap(SESSION_PROFILES_KEY, nextSessionProfiles)
    }

    for (const sessionId of removedSessions) {
      const runtime = runtimeRef.current.get(sessionId)
      if (runtime) reasoningRef.current.delete(runtime)
      runtimeRef.current.delete(sessionId)
      historyLoadedRef.current.delete(`${key}:${sessionId}`)
      clearContext(sessionId)
    }
    historyLoadedRef.current.delete(key)
    if (endpoint) forgetAgentContexts(endpoint, id)

    const summaries = readCallSummaries()
    let summariesChanged = false
    for (const summaryKey of [key, ...removedSessions]) {
      if (summaryKey in summaries) {
        delete summaries[summaryKey]
        summariesChanged = true
      }
    }
    if (summariesChanged) writeCallSummaries(summaries)

    const dropSessionKeys = <T,>(current: Record<string, T>) => {
      let changed = key in current
      const next = { ...current }
      if (key in next) delete next[key]
      for (const sessionId of removedSessions) {
        if (sessionId in next) {
          delete next[sessionId]
          changed = true
        }
      }
      return changed ? next : current
    }

    setAgentMeta(dropSessionKeys)
    setChatModelPicks(dropSessionKeys)
    setWorkspaceFiles(dropSessionKeys)
    setWorkspacePreviews(dropSessionKeys)
    setChatDrafts((current) => {
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key]
      return next
    })
    setChatFiles((current) => {
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key]
      return next
    })
    setPendingKeys((current) => {
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key]
      return next
    })
    setChatTurns((current) => {
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key]
      return next
    })
    setProfileModels((current) => {
      if (!(profile in current)) return current
      const next = { ...current }
      delete next[profile]
      return next
    })
    setAgentSessionIds((current) => {
      if (!(id in current)) return current
      const next = { ...current }
      delete next[id]
      return next
    })
    setAgentSessionId((current) => current && removedSessions.has(current) ? null : current)
    setAgentActivity((current) => {
      if (!(id in current)) return current
      const next = { ...current }
      delete next[id]
      return next
    })
    setUnreadAgents((current) => {
      if (!(id in current)) return current
      const next = { ...current }
      delete next[id]
      return next
    })
    setThreads((current) => {
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key]
      return next
    })
    if (selectedAgentId === id) {
      const next = nextAgents.find((item) => !item.hidden) ?? nextAgents[0]
      if (next) setSelectedAgentId(next.id)
    }
    if (inspectorAgentId === id) setInspectorAgentId(null)
  }

  async function deleteAgent(agent: Agent) {
    if (deletingAgent) return
    if (agent.id === 'hermes') {
      setDeleteAgentError('Hermes is the built-in agent and cannot be deleted.')
      return
    }
    setDeletingAgent(true)
    setDeleteAgentError('')
    try {
      if (live && endpoint) {
        await deleteServerProfile(profileForAgent(agent), { agentId: agent.id })
      }
      removeAgentLocally(agent)
      setDeleteAgentTarget(null)
      if (live && endpoint) void refreshRoster(endpoint)
    } catch (reason) {
      setDeleteAgentError(describeHermesError(reason))
    } finally {
      setDeletingAgent(false)
    }
  }

  async function removeProfile(name: string) {
    if (!endpoint) throw new Error('Connect to the gateway first.')
    if (name === 'default') throw new Error('The default profile cannot be deleted.')
    const linked = agents.filter((agent) => agent.id !== 'hermes' && profileForAgent(agent) === name)
    await deleteServerProfile(name, { removeSessions: name !== 'mac' })
    for (const agent of linked) removeAgentLocally(agent)
    if (name === 'mac') {
      setProjectProfiles((current) => {
        const next = { ...current }
        let changed = false
        for (const [key, value] of Object.entries(next)) {
          if (value === 'mac') {
            next[key] = 'default'
            changed = true
          }
        }
        if (!changed) return current
        projectProfilesRef.current = next
        writeStringMap(PROJECT_PROFILES_KEY, next)
        return next
      })
      setSessionProfiles((current) => {
        const next = { ...current }
        let changed = false
        for (const [key, value] of Object.entries(next)) {
          if (value === 'mac') {
            next[key] = 'default'
            changed = true
          }
        }
        if (!changed) return current
        sessionProfilesRef.current = next
        writeStringMap(SESSION_PROFILES_KEY, next)
        return next
      })
    }
    await refreshRoster()
  }

  async function createAgent(input: CreateAgentInput) {
    const id = input.id
    if (DESKTOP && (!live || !endpoint)) throw new Error('Connect to Hermes before creating an agent.')
    if (live && endpoint) {
      await provisionDesktopAgent(endpoint, ensureGateway(), id, input.name, input.role, input.model, input.workMode)
      setProfileModels((current) => ({ ...current, [id]: input.model }))
    }
    const agent: Agent = {
      id,
      name: input.name,
      role: input.role,
      tagline: 'A fresh agent, ready for a task.',
      greeting: 'A fresh agent, ready for a task.',
      local: true,
      server: live,
      profile: id,
      workMode: input.workMode,
      currentModel: input.model,
      initialStatus: 'idle',
      mascot: input.mascot,
    }
    setAgents((current) => {
      const next = [...current.filter((item) => item.id !== id), agent]
      writeLocalAgents(next)
      return next
    })
    rememberAgentOverride(id, { role: agent.role, workMode: input.workMode })
    setAgentActivity((current) => ({ ...current, [id]: { status: 'idle' } }))
    setSelectedAgentId(id)
    setCreatingAgent(false)
    setTab('agents')
    setInspectorAgentId(id)
    if (live && endpoint) void refreshRoster(endpoint)
  }

  function toggleProject(id: string) {
    setExpanded((current) => ({ ...current, [id]: !current[id] }))
  }

  async function applyAgentProfileModel(profile: string, choice: ChatModel) {
    setProfileModels((current) => ({ ...current, [profile]: choice }))
    if (!live || !endpoint) return
    if (profile === 'default') void refreshModelCatalog()
    const linkedAgents = agents.filter((agent) => profileForAgent(agent) === profile)
    if (!linkedAgents.length) return
    const gateway = ensureGateway()
    for (const agent of linkedAgents) {
      const sessionId = agentSessionIds[agent.id]
      if (!sessionId) continue
      const runtime = await getChatRuntime(gateway, sessionId, profile, `agent:${agent.id}`)
      const switched = await gateway.request<{
        value?: string
        confirm_required?: boolean
        confirm_message?: string
      }>('config.set', {
        session_id: runtime,
        ...(profile !== 'default' ? { profile } : {}),
        key: 'model',
        value: 'reset',
      }, 30_000)
      if (gatewayRef.current !== gateway) return
      if (switched.confirm_required) {
        throw new Error(switched.confirm_message || 'The gateway refused to switch models.')
      }
      reasoningRef.current.delete(runtime)
      clearContext(sessionId)
      setChatModelPicks((current) => {
        if (!(sessionId in current)) return current
        const next = { ...current }
        delete next[sessionId]
        return next
      })
      setAgentMeta((current) => current[sessionId]
        ? {
            ...current,
            [sessionId]: {
              ...current[sessionId],
              model: choice.id,
              provider: choice.provider,
            },
          }
        : current)
    }
  }

  async function pickAgentProfileModel(agent: Agent, choice: ChatModel) {
    if (!endpoint || !live || !choice.provider) return
    const profile = profileForAgent(agent)
    if (agent.local) await provisionNamedAgent(endpoint, profile, agent.name, agent.role)
    await saveProfileModel(endpoint, profile, choice.provider, choice.id)
    await applyAgentProfileModel(profile, choice)
  }

  function openAttachment(item: ChatAttachment, items?: ChatAttachment[]) {
    if (isImageAttachment(item)) {
      setImageLightbox(item)
      return
    }
    const list = items?.length ? items : [item]
    setAttachmentPreview({ chatId: activeChat.id, items: list, index: Math.max(0, list.indexOf(item)) })
    setWorkspaceOpen(true)
  }

  async function createProject(input: CreateProjectInput) {
    const name = input.name.trim()
    let folder = input.location === 'device' ? input.path.trim() : ''
    const runtimeProfile = input.runtime === 'mac' ? 'mac' : 'default'
    if (!name) return
    if (input.location === 'device' && !folder) return
    if (!live) {
      const id = `project-${Date.now()}`
      setProjects((current) => [{ id, name, chats: [], location: input.location, path: folder || undefined, profile: runtimeProfile }, ...current])
      const nextProfiles = { ...projectProfilesRef.current, [id]: runtimeProfile }
      projectProfilesRef.current = nextProfiles
      setProjectProfiles(nextProfiles)
      writeStringMap(PROJECT_PROFILES_KEY, nextProfiles)
      setExpanded((current) => ({ ...current, [id]: true }))
      return
    }
    const gateway = ensureGateway()
    if (!endpoint) throw new Error('Connect to the gateway first.')
    let createdFolder = ''
    if (input.location === 'cloud') {
      try {
        createdFolder = await ensureServerProjectFolder(endpoint, name)
        folder = createdFolder
      } catch (error) {
        throw new Error(describeHermesError(error))
      }
    }
    let created: { project?: { id?: string; name?: string | null } | null }
    try {
      created = await gateway.request('projects.create', {
        name,
        folders: folder ? [folder] : [],
        ...(folder ? { primary_path: folder } : {}),
      })
    } catch (error) {
      if (createdFolder) {
        await deleteServerProjectFolder(endpoint, createdFolder).catch(() => undefined)
      }
      throw new Error(describeHermesError(error))
    }
    const id = created.project?.id
    if (!id) throw new Error('The gateway did not return the new project.')
    const project: Project = {
      id,
      name: created.project?.name?.trim() || name,
      chats: [],
      location: input.location,
      path: folder || undefined,
      profile: runtimeProfile,
    }
    const nextProfiles = { ...projectProfilesRef.current, [id]: runtimeProfile }
    projectProfilesRef.current = nextProfiles
    setProjectProfiles(nextProfiles)
    writeStringMap(PROJECT_PROFILES_KEY, nextProfiles)
    localProjects.current = [project, ...localProjects.current.filter((item) => item.id !== id)]
    setProjects((current) => [project, ...current.filter((item) => item.id !== id)])
    setExpanded((current) => ({ ...current, [id]: true }))
    await refreshRoster()
  }

  function newChat() {
    setDraftProject(null)
    setSelectedChatId(null)
    setTab('chats')
    setSearchOpen(false)
    closeSidebarIfNarrow()
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>('.chats-main .composer-input')?.focus()
    })
  }

  function newChatInProject(project: Project) {
    setDraftProject(project)
    setExpanded((current) => ({ ...current, [project.id]: true }))
    setSelectedChatId(null)
    setTab('chats')
    setSearchOpen(false)
    closeSidebarIfNarrow()
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLTextAreaElement>('.chats-main .composer-input')?.focus()
    })
  }

  function setChatDraft(id: string, value: string) {
    setChatDrafts((current) => {
      if (value) return { ...current, [id]: value }
      if (!(id in current)) return current
      const { [id]: removed, ...remaining } = current
      return remaining
    })
  }

  function setChatAttachments(id: string, files: File[]) {
    setChatFiles((current) => {
      if (files.length) return { ...current, [id]: files }
      if (!(id in current)) return current
      const { [id]: removed, ...remaining } = current
      return remaining
    })
  }

  async function getChatRuntime(
    gateway: HermesGateway,
    chatId: string,
    profileOverride?: string,
    threadKeyOverride?: string,
  ): Promise<string> {
    const cached = runtimeRef.current.get(chatId)
    if (cached) return cached
    const profile = profileOverride ?? profileForSession(chatId)
    const result = await gateway.request<ResumeSnapshot>('session.resume', {
      session_id: chatId,
      source: 'desktop',
      ...(profile !== 'default' ? { profile } : {}),
      omit_messages: true,
    })
    if (gatewayRef.current !== gateway) throw new Error('The active gateway changed.')
    runtimeRef.current.set(chatId, result.session_id)
    const usage = readContextUsage(result.info?.usage)
    if (usage) saveContext(chatId, usage)
    const ownerId =
      agentSessionOwnersRef.current[chatId] ??
      Object.entries(agentSessionIds).find(([, sessionId]) => sessionId === chatId)?.[0]
    const threadKey = threadKeyOverride ?? (ownerId ? `agent:${ownerId}` : `chat:${chatId}`)
    restoreLiveTurnFromResume(result, chatId, threadKey, profile)
    restoreApprovalsFromResume(result, chatId, threadKey)
    scheduleLiveSessionsRefresh()
    return result.session_id
  }

  async function clearAgentContext(profile: string): Promise<string> {
    if (!endpoint) throw new Error('Подключите Hermes, чтобы очистить контекст.')
    const agent = agentRoster.find((item) => profileForAgent(item) === profile && agentSessionIds[item.id])
    const sessionId = agent && agentSessionIds[agent.id]
    if (!agent || !sessionId) return 'У агента пока нет активного контекста.'
    if (agentProfileForSession(sessionId) !== profile) return 'Личная сессия появится после следующего сообщения агенту.'
    const key = `agent:${agent.id}`
    const liveStatus = liveSessions[sessionId]?.status
    if (turnsRef.current.has(key) || pendingKeys[key] || voiceCallThreadKeyRef.current === key ||
        (liveStatus && !['idle', 'ready'].includes(liveStatus)) || resettingAgentSessions.current.has(sessionId)) {
      throw new Error('Дождитесь завершения текущего ответа.')
    }

    const gateway = ensureGateway()
    resettingAgentSessions.current.add(sessionId)
    markPending(key, true)
    try {
      const selected = currentModel(agent)
      const created = await gateway.request<{ session_id: string; stored_session_id: string }>('session.create', {
        source: 'desktop',
        ...(profile !== 'default' ? { profile } : {}),
        ...(selected?.provider ? { model: selected.id, provider: selected.provider } : {}),
      }, 30_000)
      if (gatewayRef.current !== gateway) throw new Error('Подключение к Hermes изменилось.')
      const id = created.stored_session_id
      const contexts = agentContexts(endpoint)
      const archived = contexts[agent.id]?.archived ?? []
      contexts[agent.id] = { active: id, archived: [...archived, { id: sessionId, profile }] }
      localStorage.setItem(`${AGENT_CONTEXT_KEY}:${endpoint.url}`, JSON.stringify(contexts))
      rememberAgentSession(id, agent.id)
      const profiles = { ...sessionProfilesRef.current, [id]: profile }
      sessionProfilesRef.current = profiles
      setSessionProfiles(profiles)
      writeStringMap(SESSION_PROFILES_KEY, profiles)
      runtimeRef.current.set(id, created.session_id)
      if (threads[key]) historyLoadedRef.current.add(`${key}:${id}`)
      setAgentSessionIds((current) => ({ ...current, [agent.id]: id }))
      clearContext(sessionId)
      return 'Контекст очищен. История чата и память агента сохранены.'
    } finally {
      resettingAgentSessions.current.delete(sessionId)
      markPending(key, false)
    }
  }

  async function refreshModelCatalog() {
    if (!endpoint || refreshingModels) return
    const gateway = gatewayRef.current
    setChatActionError('')
    setRefreshingModels(true)
    try {
      const models = await fetchModelOptions(endpoint)
      if (gatewayRef.current === gateway) setLiveModels(models)
    } catch (error) {
      if (gatewayRef.current === gateway) setChatActionError(`Couldn’t load presets. ${describeHermesError(error)}`)
    } finally {
      if (gatewayRef.current === gateway) setRefreshingModels(false)
    }
  }

  async function pickChatModel(chatId: string, choice: ChatModel, confirmed = false) {
    if (changingModel || turnsRef.current.has(`chat:${chatId}`)) return
    setChatActionError('')
    if (!live || chatId === DRAFT_ID) {
      setChatModelPicks((current) => ({ ...current, [chatId]: choice }))
      return
    }

    setChangingModel(chatId)
    try {
      if (/(^|\s)--|[\u2012-\u2015]/u.test(choice.id) || !choice.provider || /\s/u.test(choice.provider)) {
        throw new Error('The gateway returned an invalid model or provider identifier.')
      }
      const gateway = ensureGateway()
      const runtime = await getChatRuntime(gateway, chatId)
      const switched = await gateway.request<{
        value?: string
        confirm_required?: boolean
        confirm_message?: string
        scope?: string
      }>('config.set', {
        session_id: runtime,
        key: 'model',
        value: `${choice.id} --provider ${choice.provider} --session`,
        ...(confirmed ? { confirm_expensive_model: true } : {}),
      })
      if (gatewayRef.current !== gateway) return
      if (switched.confirm_required) {
        if (confirmed) throw new Error(switched.confirm_message || 'The gateway refused to switch models.')
        setModelConfirmation({
          chatId,
          model: choice,
          message: switched.confirm_message || `Switch to ${choice.label || choice.id}?`,
        })
        return
      }
      const applied = switched.value && switched.value !== choice.id
        ? { id: switched.value, provider: choice.provider }
        : choice
      setChatModelPicks((current) => ({ ...current, [chatId]: applied }))
      reasoningRef.current.delete(runtime)
      clearContext(chatId)
    } catch (error) {
      setChatActionError(`Couldn’t switch models. ${describeHermesError(error)}`)
    } finally {
      setChangingModel((current) => current === chatId ? null : current)
    }
  }

  function applyTitle(id: string, title: string) {
    setProjects((current) =>
      current.map((project) => ({
        ...project,
        chats: project.chats.map((chat) =>
          chat.id === id ? { ...chat, title } : chat,
        ),
      })),
    )
    setLooseChats((current) =>
      current.map((chat) => (chat.id === id ? { ...chat, title } : chat)),
    )
  }

  async function renameLive(id: string, title: string) {
    if (!endpoint) return
    const profile = profileForSession(id)
    try {
      const gateway = ensureGateway()
      let runtime = runtimeRef.current.get(id)
      let resumed = false
      if (!runtime) {
        const result = await gateway.request<{ session_id: string }>(
          'session.resume',
          { session_id: id, source: 'desktop', ...(profile !== 'default' ? { profile } : {}), omit_messages: true },
        )
        runtime = result.session_id
        runtimeRef.current.set(id, runtime)
        resumed = true
      }
      await gateway.request('session.title', {
        session_id: runtime,
        title,
        ...(profile !== 'default' ? { profile } : {}),
      })
      applyTitle(id, title)
      if (resumed) {
        await gateway
          .request('session.close', { session_id: runtime, ...(profile !== 'default' ? { profile } : {}) })
          .catch(() => undefined)
        runtimeRef.current.delete(id)
      }
      void refreshRoster()
    } catch (error) {
      setChatActionError(`Couldn’t rename chat. ${describeHermesError(error)}`)
    }
  }

  function renameChat(id: string, title: string) {
    setChatActionError('')
    if (live) {
      void renameLive(id, title)
    } else {
      applyTitle(id, title)
    }
  }

  async function forkLive(id: string) {
    const source = allChats.find((chat) => chat.id === id)
    if (!source || !endpoint) return
    const profile = profileForSession(id)

    try {
      const gateway = ensureGateway()
      let runtime = runtimeRef.current.get(id)
      if (!runtime) {
        const result = await gateway.request<{ session_id: string }>(
          'session.resume',
          { session_id: id, source: 'desktop', ...(profile !== 'default' ? { profile } : {}), omit_messages: true },
        )
        runtime = result.session_id
        runtimeRef.current.set(id, runtime)
      }
      const branch = await gateway.request<{
        session_id: string
        stored_session_id: string
        title?: string
      }>('session.branch_whole', {
        session_id: runtime,
        name: `${source.title} (fork)`,
        ...(profile !== 'default' ? { profile } : {}),
      })
      runtimeRef.current.set(branch.stored_session_id, branch.session_id)
      unpublishedChatIds.current.add(branch.stored_session_id)
      if (profile !== 'default') {
        setSessionProfiles((current) => {
          const next = { ...current, [branch.stored_session_id]: profile }
          sessionProfilesRef.current = next
          writeStringMap(SESSION_PROFILES_KEY, next)
          return next
        })
      }
      const projectId = sessionProjectsRef.current[id]
      if (projectId) {
        setSessionProjects((current) => {
          const next = { ...current, [branch.stored_session_id]: projectId }
          sessionProjectsRef.current = next
          writeSessionProjects(next)
          return next
        })
      }
      setLooseChats((current) => [
        {
          id: branch.stored_session_id,
          title: branch.title || `${source.title} (fork)`,
          time: '',
        },
        ...current,
      ])
      setSelectedChatId(branch.stored_session_id)
      setTab('chats')
      void refreshRoster()
    } catch (error) {
      setChatActionError(`Couldn’t fork chat. ${describeHermesError(error)}`)
    }
  }

  function forkChat(id: string) {
    setChatActionError('')
    if (live) {
      void forkLive(id)
      return
    }

    const source = allChats.find((chat) => chat.id === id)
    if (!source) return

    const fork: Chat = {
      id: `fork-${Date.now()}`,
      title: `${source.title} (fork)`,
      time: '',
    }
    const parent = projects.find((project) =>
      project.chats.some((chat) => chat.id === id),
    )

    if (parent) {
      const index = parent.chats.findIndex((chat) => chat.id === id)
      setProjects((current) =>
        current.map((project) =>
          project.id === parent.id
            ? {
                ...project,
                chats: [
                  ...project.chats.slice(0, index + 1),
                  fork,
                  ...project.chats.slice(index + 1),
                ],
              }
            : project,
        ),
      )
      setExpanded((current) => ({ ...current, [parent.id]: true }))
    } else {
      const index = looseChats.findIndex((chat) => chat.id === id)
      setLooseChats((current) => [
        ...current.slice(0, index + 1),
        fork,
        ...current.slice(index + 1),
      ])
    }

    setThreads((current) => ({
      ...current,
      [`chat:${fork.id}`]: (current[`chat:${id}`] ?? []).map(
        (message, index) => ({
          ...message,
          id: `${fork.id}-${index}`,
        }),
      ),
    }))
    setChatModelPicks((current) => current[id] ? { ...current, [fork.id]: current[id] } : current)
    setSelectedChatId(fork.id)
    setTab('chats')
  }

  function requestDelete(id: string) {
    const chat = allChats.find((entry) => entry.id === id)
    if (chat) setDeleteTarget(chat)
  }

  function requestRename(id: string) {
    const chat = allChats.find((entry) => entry.id === id)
    if (chat) setRenameTarget(chat)
  }

  async function runScopedMemoryCommand(args: string[]) {
    const gateway = ensureGateway()
    const result = await gateway.request<{
      blocked?: boolean
      code?: number
      output?: string
    }>('cli.exec', { argv: ['scoped-memory', ...args] }, 30_000)
    if (result.blocked) throw new Error(result.output || 'Memory cleanup is blocked.')
    if (typeof result.code === 'number' && result.code !== 0) {
      throw new Error(result.output || 'Memory cleanup failed.')
    }
    return result.output ?? ''
  }

  async function deleteLive(id: string) {
    const profile = profileForSession(id)
    try {
      const gateway = ensureGateway()
      const runtime = runtimeRef.current.get(id)
      if (runtime) {
        await gateway
          .request('session.close', { session_id: runtime, ...(profile !== 'default' ? { profile } : {}) })
          .catch(() => undefined)
        runtimeRef.current.delete(id)
      }
      await gateway.request('session.delete', { session_id: id, ...(profile !== 'default' ? { profile } : {}) })
      await runScopedMemoryCommand(['delete-chat', id]).catch((error) => {
        setChatActionError(`Chat deleted, but its memory could not be removed. ${describeHermesError(error)}`)
      })
    } catch (error) {
      setChatActionError(`Couldn’t delete chat. ${describeHermesError(error)}`)
      void refreshRoster()
      return
    }
    void refreshRoster()
  }

  /** Hide the project and its chats before the server confirms the delete. */
  function removeProjectLocally(project: Project, removedChatIds: Set<string>) {
    for (const id of removedChatIds) removeChatLocally(id)
    setProjects((current) => current.filter((item) => item.id !== project.id))
    localProjects.current = localProjects.current.filter((item) => item.id !== project.id)
    setExpanded((current) => {
      if (!(project.id in current)) return current
      const next = { ...current }
      delete next[project.id]
      return next
    })
    setSelectedChatId((current) => {
      if (!current || !removedChatIds.has(current)) return current
      return allChats.find((chat) => !removedChatIds.has(chat.id))?.id ?? null
    })
    setDeleteProjectTarget(null)
  }

  async function deleteProject(project: Project) {
    setChatActionError('')
    const removedChatIds = new Set(project.chats.map((chat) => chat.id))
    removeProjectLocally(project, removedChatIds)
    if (live) {
      const gateway = ensureGateway()
      if (!endpoint) throw new Error('Connect to the gateway first.')
      try {
        for (const chat of project.chats) {
          const profile = profileForSession(chat.id)
          const runtime = runtimeRef.current.get(chat.id)
          if (runtime) {
            await gateway
              .request('session.close', { session_id: runtime, ...(profile !== 'default' ? { profile } : {}) }, 12_000)
              .catch(() => undefined)
            runtimeRef.current.delete(chat.id)
          }
          await gateway.request(
            'session.delete',
            { session_id: chat.id, ...(profile !== 'default' ? { profile } : {}) },
            12_000,
          )
        }
        if (removedChatIds.size) {
          await runScopedMemoryCommand(['delete-chat', ...removedChatIds])
        }
        await gateway.request('projects.delete', { id: project.id }, 12_000)
        if (project.path) {
          await runScopedMemoryCommand(['delete-project', project.path])
        }
        if (project.path?.includes('/User_Projects/')) {
          await deleteServerProjectFolder(endpoint, project.path)
        }
      } catch (error) {
        setChatActionError(`Couldn’t delete project. ${describeHermesError(error)}`)
        void refreshRoster()
        return
      }
    }

    if (live) void refreshRoster()
  }

  /** Drop a chat from the UI immediately; the server catches up afterwards. */
  function removeChatLocally(id: string) {
    const next = allChats.find((chat) => chat.id !== id)
    const parent = next
      ? projects.find((project) => project.chats.some((chat) => chat.id === next.id))
      : undefined
    historyLoadedRef.current.delete(`chat:${id}`)
    unpublishedChatIds.current.delete(id)
    clearContext(id)
    setWorkspaceFiles((current) => {
      const updated = { ...current }
      delete updated[id]
      return updated
    })
    setWorkspacePreviews((current) => {
      const updated = { ...current }
      delete updated[id]
      return updated
    })
    setChatDraft(id, '')
    setChatAttachments(id, [])
    setProjects((current) =>
      current.map((project) => ({
        ...project,
        chats: project.chats.filter((chat) => chat.id !== id),
      })),
    )
    setLooseChats((current) => current.filter((chat) => chat.id !== id))
    setThreads((current) => {
      const updated = { ...current }
      delete updated[`chat:${id}`]
      return updated
    })
    setChatModelPicks((current) => {
      const updated = { ...current }
      delete updated[id]
      return updated
    })
    setSessionProjects((current) => {
      if (!(id in current)) return current
      const updated = { ...current }
      delete updated[id]
      sessionProjectsRef.current = updated
      writeSessionProjects(updated)
      return updated
    })
    setSessionProfiles((current) => {
      if (!(id in current)) return current
      const updated = { ...current }
      delete updated[id]
      sessionProfilesRef.current = updated
      writeStringMap(SESSION_PROFILES_KEY, updated)
      return updated
    })
    setSelectedChatId((current) => (current === id ? next?.id ?? null : current))
    if (parent) setExpanded((current) => ({ ...current, [parent.id]: true }))
  }

  function deleteChat(id: string) {
    setChatActionError('')
    setDeleteTarget(null)
    removeChatLocally(id)
    if (live) void deleteLive(id)
  }

  function setMessageReaction(id: string, reaction?: MessageReaction) {
    setMessageReactions((current) => {
      if (!reaction && !(id in current)) return current
      const next = { ...current }
      if (reaction) next[id] = reaction
      else delete next[id]
      writeMessageReactions(next)
      return next
    })
  }

  function toggleMessageReaction(id: string, emoji: string) {
    setMessageReactions((current) => {
      const next = { ...current }
      // Clicking the reaction badge (or the same emoji in the menu) removes it.
      if (next[id]?.emoji === emoji) delete next[id]
      else next[id] = { emoji, by: 'user' }
      writeMessageReactions(next)
      return next
    })
  }

  function appendTurnText(turn: ChatTurn, delta: string) {
    if (!delta) return
    turn.text += delta
    const segments = [...turn.segments]
    const last = segments.at(-1)
    if (last?.kind === 'text') {
      segments[segments.length - 1] = {
        kind: 'text',
        text: last.text + delta,
      }
    } else {
      if (last?.kind === 'activity' && last.activeTool) {
        // Freeze the activity line as soon as text starts streaming.
        segments[segments.length - 1] = { ...last, activeTool: undefined }
      }
      segments.push({ kind: 'text', text: delta })
    }
    turn.segments = segments
  }

  function beginTurnTool(turn: ChatTurn, name: string | undefined) {
    if (!name) return
    const segments = [...turn.segments]
    const last = segments.at(-1)
    if (last?.kind === 'activity') {
      segments[segments.length - 1] = { ...last, activeTool: name }
    } else {
      segments.push({ kind: 'activity', tools: [], activeTool: name })
    }
    turn.segments = segments
  }

  function completeTurnTool(
    turn: ChatTurn,
    tool: Extract<MessageBlock, { kind: 'tool' }>,
  ) {
    const segments = [...turn.segments]
    const last = segments.at(-1)
    if (last?.kind === 'activity') {
      segments[segments.length - 1] = {
        kind: 'activity',
        tools: [...last.tools, tool],
      }
    } else {
      segments.push({ kind: 'activity', tools: [tool] })
    }
    turn.segments = segments
  }

  function setTurnFinalText(turn: ChatTurn, text: string) {
    if (!text.trim()) return
    turn.text = text
    if (turn.segments.some((segment) => segment.kind === 'text' && segment.text.trim())) {
      return
    }
    const segments = [...turn.segments]
    const last = segments.at(-1)
    if (last?.kind === 'activity' && last.activeTool) {
      segments[segments.length - 1] = { ...last, activeTool: undefined }
    }
    segments.push({ kind: 'text', text })
    turn.segments = segments
  }

  function beginTurn(
    chatId: string,
    text: string,
    files: File[],
    threadKey = 'chat:' + chatId,
    replyTo?: MessageQuote,
    allowReactions = false,
  ): ChatTurn {
    const userMessageId = 'local-' + Date.now()
    const turn: ChatTurn = {
      chatId,
      threadKey,
      replyId: userMessageId + '-reply',
      userMessage: {
        id: userMessageId,
        role: 'user',
        blocks: text ? [{ kind: 'text', text }] : [],
        attachments: toChatAttachments(files),
        replyTo,
      },
      files,
      orchestrating: selectedModel.provider === ORCHESTRATOR_PROVIDER,
      text: '',
      tools: [],
      segments: [],
      startedAt: performance.now(),
      stage: 'Preparing',
      dispatched: false,
    }
    // Reactions belong to agent conversations, not to the regular chat list.
    turn.reaction = allowReactions
      ? assistantReactionFor(text, turn.userMessage.id) ?? undefined
      : undefined
    if (turn.reaction) {
      const hint = turn.reaction
      const timer = window.setTimeout(() => {
        setMessageReaction(turn.userMessage.id, { emoji: hint.emoji, by: 'assistant' })
      }, 850)
      timers.current.push(timer)
    }
    setChatDraft(chatId, '')
    setChatAttachments(chatId, [])
    setThreads((current) => ({ ...current, [threadKey]: [...(current[threadKey] ?? []), turn.userMessage] }))
    turnsRef.current.set(turn.threadKey, turn)
    publishTurn(turn)
    return turn
  }

  function moveDraftThread(turn: ChatTurn, chatId: string) {
    const draftKey = turn.threadKey
    const nextKey = `chat:${chatId}`
    turn.chatId = chatId
    turn.threadKey = nextKey
    if (voiceCallThreadKeyRef.current === draftKey) voiceCallThreadKeyRef.current = nextKey
    moveStoredCallSummaries(draftKey, nextKey)
    if (turnsRef.current.get(draftKey) === turn) {
      turnsRef.current.delete(draftKey)
      turnsRef.current.set(nextKey, turn)
    }
    setChatTurns((current) => {
      if (!(draftKey in current)) return current
      const next = { ...current }
      delete next[draftKey]
      next[nextKey] = { ...turn }
      return next
    })
    setSelectedChatId((current) => current === null ? chatId : current)
    setThreads((current) => {
      const next = {
        ...current,
        [nextKey]: [...(current[nextKey] ?? []), ...(current[draftKey] ?? [])],
      }
      delete next[draftKey]
      return next
    })
  }

  async function sendLiveTurn(turn: ChatTurn, text: string, modelChoice?: ChatModel) {
    const gateway = ensureGateway()
    const projectForTurn = draftProject
    const statusAgentId = agentIdForTurn(turn)
    if (statusAgentId) updateAgentStatus(statusAgentId, 'thinking')
    const stagedImages: string[] = []
    function checkTurn() {
      if (!turnIsCurrent(turn) || turn.stage === 'Stopping') throw new Error('Send stopped.')
    }

    try {
      if (turn.chatId === DRAFT_ID) {
        const projectPath = draftProject?.path?.trim()
        const runtimeProfile = projectForTurn?.profile || 'default'
        turn.sessionProfile = runtimeProfile
        const created = await gateway.request<{
          session_id: string
          stored_session_id: string
          info?: { usage?: unknown }
        }>('session.create', {
          source: 'desktop',
          ...(runtimeProfile !== 'default' ? { profile: runtimeProfile } : {}),
          ...(projectPath ? { cwd: projectPath, cwd_explicit: true } : {}),
          ...(modelChoice ? { model: modelChoice.id, provider: modelChoice.provider } : {}),
        })
        if (!turnIsCurrent(turn) || gatewayRef.current !== gateway) return
        if (turn.stage === 'Stopping') {
          await gateway.request('session.close', { session_id: created.session_id }, 8000).catch(() => undefined)
          finishTurn(turn, 'Stopped', { restoreDraft: true })
          return
        }
        const newId = created.stored_session_id
        turn.runtime = created.session_id
        runtimeRef.current.set(newId, created.session_id)
        if (projectForTurn) {
          const next = { ...sessionProjectsRef.current, [newId]: projectForTurn.id }
          sessionProjectsRef.current = next
          setSessionProjects(next)
          writeSessionProjects(next)
        }
        if (runtimeProfile !== 'default') {
          const next = { ...sessionProfilesRef.current, [newId]: runtimeProfile }
          sessionProfilesRef.current = next
          setSessionProfiles(next)
          writeStringMap(SESSION_PROFILES_KEY, next)
        }
        const usage = readContextUsage(created.info?.usage)
        if (usage) saveContext(newId, usage)
        historyLoadedRef.current.add(`chat:${newId}`)
        unpublishedChatIds.current.add(newId)
        setDraftProject(null)
        setLooseChats((current) => [{ id: newId, title: 'New chat', time: '' }, ...current])
        moveDraftThread(turn, newId)
        if (modelChoice) setChatModelPicks((current) => ({ ...current, [newId]: modelChoice }))
        publishTurn(turn)
      } else {
        turn.runtime = await getChatRuntime(gateway, turn.chatId, turn.profile, turn.threadKey)
        turn.sessionProfile = turn.profile || profileForSession(turn.chatId)
      }
      checkTurn()
      const runtime = turn.runtime
      const sessionProfile = turn.sessionProfile || 'default'
      if (turn.reasoning && reasoningRef.current.get(runtime) !== turn.reasoning) {
        const applied = await gateway.request<{ value?: string }>('config.set', {
          session_id: runtime,
          profile: sessionProfile,
          key: 'reasoning',
          value: turn.reasoning,
          scope: 'session',
        }, 12_000)
        if (applied.value !== turn.reasoning) throw new Error('Hermes did not confirm the reasoning setting.')
        reasoningRef.current.set(runtime, turn.reasoning)
        checkTurn()
      }
      const references: string[] = []
      if (turn.files.length) {
        turn.stage = 'Uploading files'
        publishTurn(turn)
        for (const file of turn.files) {
          const { imagePath, reference } = await stageChatAttachment(
            gateway,
            runtime,
            file,
            sessionProfile,
          )
          if (imagePath) stagedImages.push(imagePath)
          if (reference) references.push(reference)
          checkTurn()
        }
      }

      turn.stage = turn.orchestrating ? 'Consulting models' : 'Thinking'
      turn.dispatched = true
      publishTurn(turn)
      const prompt = [text || 'Please review the attached files.', ...references].join('\n\n')
      const result = await gateway.request<{ voice_stopped?: boolean }>('prompt.submit', {
        session_id: runtime,
        text: prompt,
        ...(sessionProfile !== 'default' ? { profile: sessionProfile } : {}),
      })
      if (result?.voice_stopped) finishTurn(turn, 'Stopped')
    } catch (error) {
      if (!turnIsCurrent(turn)) return
      const message = describeHermesError(error)
      const unknownDelivery = turn.dispatched && /did not answer|socket closed/i.test(message)
      if (!unknownDelivery && turn.runtime) {
        await Promise.allSettled(stagedImages.map((path) =>
          gateway.request('image.detach', {
            session_id: turn.runtime,
            path,
            ...(turn.sessionProfile && turn.sessionProfile !== 'default'
              ? { profile: turn.sessionProfile }
              : {}),
          }, 8000),
        ))
      }
      const stopped = turn.stage === 'Stopping' && !turn.dispatched
      finishTurn(turn, stopped ? 'Stopped' : 'Failed', {
        error: stopped ? undefined : message,
        restoreDraft: !unknownDelivery,
      })
    }
  }

  function playPreviewTurn(turn: ChatTurn) {
    const preview = demoReply(selectedModel, turn.files.length)
    const words = preview.text.match(/\S+\s*/g) ?? []
    let index = 0

    function write() {
      if (!turnIsCurrent(turn)) return
      turn.stage = 'Writing'
      appendTurnText(turn, words.slice(index, index + 2).join(''))
      index += 2
      publishTurn(turn)
      if (index >= words.length) {
        turn.timer = window.setTimeout(() => finishTurn(turn, 'Completed'), 280)
      } else {
        turn.timer = window.setTimeout(write, preview.interval)
      }
    }

    if (turn.orchestrating) {
      const total = 2
      let done = 0
      function collectReview() {
        if (!turnIsCurrent(turn)) return
        done += 1
        turn.references = { done, total }
        if (done === total) turn.stage = 'Combining responses'
        publishTurn(turn)
        turn.timer = window.setTimeout(done === total ? write : collectReview, 460)
      }
      turn.stage = 'Consulting models'
      turn.references = { done, total }
      publishTurn(turn)
      turn.timer = window.setTimeout(collectReview, 460)
    } else {
      turn.stage = 'Thinking'
      publishTurn(turn)
      turn.timer = window.setTimeout(write, 400)
    }
  }

  async function steerTurn(threadKey: string, text: string, replyTo?: MessageQuote) {
    const trimmed = text.trim()
    const turn = turnsRef.current.get(threadKey)
    if (!trimmed || !turn || turn.stage === 'Stopping') return false
    if (live && (!turn.runtime || !turn.dispatched)) return false
    const messageId = `steer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const userMessage: ChatMessage = {
      id: messageId,
      receivedAt: performance.now(),
      role: 'user',
      time: nowTime(),
      blocks: [{ kind: 'text', text: trimmed }],
      ...(replyTo ? { replyTo } : {}),
    }
    turn.segments = [...turn.segments, { kind: 'user', message: userMessage }]
    publishTurn(turn)
    if (!live) return true
    const rollback = () => {
      if (turnIsCurrent(turn)) {
        turn.segments = turn.segments.filter(
          (segment) => !(segment.kind === 'user' && segment.message.id === messageId),
        )
        publishTurn(turn)
      }
      setThreads((current) => {
        const thread = current[threadKey]
        if (!thread) return current
        const next = thread.filter((message) => message.id !== messageId)
        return next.length === thread.length ? current : { ...current, [threadKey]: next }
      })
    }
    try {
      const gateway = ensureGateway()
      const result = await gateway.request<{ status?: string; text?: string }>('session.steer', {
        session_id: turn.runtime,
        text: trimmed,
        ...(turn.sessionProfile && turn.sessionProfile !== 'default'
          ? { profile: turn.sessionProfile }
          : {}),
      }, 60_000)
      if (result?.status === 'queued' || result?.status === 'redirected') return true
      rollback()
      if (result?.status === 'rejected') {
        throw new Error('Hermes declined the follow-up. Try again when the agent is ready.')
      }
      throw new Error('Hermes did not accept the follow-up.')
    } catch (error) {
      rollback()
      const message = describeHermesError(error)
      if (/does not support steer/i.test(message)) {
        throw new Error('This Hermes gateway does not support steering a running turn.')
      }
      throw error instanceof Error ? error : new Error(message)
    }
  }

  function stopVoiceCallSession(runtime: string, storedId: string | null, profile: string) {
    const gateway = gatewayRef.current
    if (!gateway) return
    const profileParams = profile !== 'default' ? { profile } : {}
    void (async () => {
      await gateway
        .request('session.interrupt', { session_id: runtime, ...profileParams }, 6_000)
        .catch(() => undefined)
      await gateway
        .request('session.close', { session_id: runtime, ...profileParams }, 8_000)
        .catch(() => undefined)
      if (storedId) {
        await gateway
          .request('session.delete', { session_id: storedId, ...profileParams }, 8_000)
          .catch(() => undefined)
      }
    })()
  }

  function openVoiceCall() {
    if (callOpen) return
    const gateway = ensureGateway()
    const callThreadKey = threadKey
    const callProfile = tab === 'agents'
      ? profileForAgent(activeAgent)
      : activeChat.id !== DRAFT_ID
        ? profileForSession(activeChat.id)
        : draftProject?.profile || 'default'
    voiceCallThreadKeyRef.current = callThreadKey
    callOpenRef.current = true
    setCallOpen(true)
    voiceCallStartedAtRef.current = Date.now()
    voiceCallProfileRef.current = callProfile
    voiceCallRuntimeRef.current = null
    voiceCallStoredIdRef.current = null
    const generation = ++voiceCallGenerationRef.current
    const profileParams = callProfile !== 'default' ? { profile: callProfile } : {}
    const ready = (async () => {
      if (callProfile === AGENT_PROFILE_NAME && endpoint) {
        await ensureAgentProfile(endpoint).catch(() => undefined)
      } else if (tab === 'agents' && activeAgent.local && endpoint) {
        await provisionNamedAgent(endpoint, callProfile, activeAgent.name, activeAgent.role)
      }
      const created = await gateway.request<{
        session_id: string
        stored_session_id: string
      }>('session.create', {
        source: 'desktop',
        hidden: true,
        ...profileParams,
      }, 20_000)
      if (generation !== voiceCallGenerationRef.current || !callOpenRef.current) {
        stopVoiceCallSession(created.session_id, created.stored_session_id, callProfile)
        throw new Error('Call ended.')
      }
      voiceCallRuntimeRef.current = created.session_id
      voiceCallStoredIdRef.current = created.stored_session_id
    })()
    ready.catch(() => undefined)
    voiceCallReadyRef.current = ready
  }

  function closeVoiceCall() {
    const pending = voiceReplyRef.current
    voiceReplyRef.current = null
    const callThreadKey = voiceCallThreadKeyRef.current
    const startedAt = voiceCallStartedAtRef.current
    const endedAt = Date.now()
    const durationMs = Math.max(0, endedAt - startedAt)
    const runtime = voiceCallRuntimeRef.current
    const storedId = voiceCallStoredIdRef.current
    const profile = voiceCallProfileRef.current
    voiceCallThreadKeyRef.current = null
    callOpenRef.current = false
    voiceCallRuntimeRef.current = null
    voiceCallStoredIdRef.current = null
    voiceCallReadyRef.current = null
    voiceCallStartedAtRef.current = 0
    voiceCallGenerationRef.current += 1
    setCallOpen(false)
    pending?.reject(new Error('Call ended.'))
    if (callThreadKey) {
      const record: StoredCallSummary = {
        id: `call-${endedAt}-${Math.random().toString(36).slice(2, 6)}`,
        durationMs,
        endedAt,
      }
      const summaries = readCallSummaries()
      summaries[callThreadKey] = [...(summaries[callThreadKey] ?? []), record]
      writeCallSummaries(summaries)
      setThreads((current) => ({
        ...current,
        [callThreadKey]: [...(current[callThreadKey] ?? []), callSummaryMessage(record)],
      }))
    }
    if (runtime) stopVoiceCallSession(runtime, storedId, profile)
  }

  function submitVoiceUtterance(text: string): Promise<string> {
    if (!live) return Promise.reject(new Error('Connect to a Hermes gateway to use voice calls.'))
    if (!callOpenRef.current || !voiceCallThreadKeyRef.current) {
      return Promise.reject(new Error('The call has ended.'))
    }
    if (voiceReplyRef.current) {
      return Promise.reject(new Error('The agent is still working on the previous reply.'))
    }
    return new Promise<string>((resolve, reject) => {
      const pending = { resolve, reject }
      voiceReplyRef.current = pending
      const gateway = ensureGateway()
      const profile = voiceCallProfileRef.current
      void (async () => {
        try {
          await voiceCallReadyRef.current
          if (!callOpenRef.current || voiceReplyRef.current !== pending) return
          const runtime = voiceCallRuntimeRef.current
          if (!runtime) throw new Error('The call session is not available.')
          const result = await gateway.request<{ voice_stopped?: boolean }>('prompt.submit', {
            session_id: runtime,
            text,
            ...(profile !== 'default' ? { profile } : {}),
            voice_turn: true,
            surface: 'voice-live',
            voice_context: VOICE_CALL_RULE,
          })
          if (result?.voice_stopped && voiceReplyRef.current === pending) {
            voiceReplyRef.current = null
            reject(new Error('The call has ended.'))
          }
        } catch (error) {
          if (voiceReplyRef.current === pending) {
            voiceReplyRef.current = null
            reject(error instanceof Error ? error : new Error(describeHermesError(error)))
          }
        }
      })()
    })
  }

  function sendChat(text: string, files: File[], replyTo?: MessageQuote) {
    if (
      turnsRef.current.has(`chat:${activeChat.id}`) ||
      changingModel === activeChat.id ||
      (!text && !files.length)
    ) {
      return
    }
    setChatActionError('')
    const turn = beginTurn(activeChat.id, text, files, undefined, replyTo)
    if (live) {
      void sendLiveTurn(turn, text, chatModelPicks[activeChat.id])
      return
    }
    if (activeChat.id === DRAFT_ID) {
      const id = 'chat-' + Date.now()
      const title = (text.split('\n')[0] || files[0]?.name || 'New chat').slice(0, 72)
      if (draftProject) {
        const projectId = draftProject.id
        setProjects((current) =>
          current.map((project) =>
            project.id === projectId
              ? { ...project, chats: [{ id, title, time: '' }, ...project.chats] }
              : project,
          ),
        )
        setSelectedChatId(id)
        setDraftProject(null)
      } else {
        setLooseChats((current) => [{ id, title, time: '' }, ...current])
      }
      setChatModelPicks((current) => ({ ...current, [id]: selectedModel }))
      moveDraftThread(turn, id)
    }
    if (turn.reaction?.reactionOnly && !turn.files.length) {
      // A closing thank-you can be acknowledged with a reaction alone.
      turn.timer = window.setTimeout(() => {
        if (!turnIsCurrent(turn)) return
        turnsRef.current.delete(turn.threadKey)
        setChatTurns((current) => {
          const next = { ...current }
          delete next[turn.threadKey]
          return next
        })
      }, 900)
      return
    }
    playPreviewTurn(turn)
  }

  function markPending(key: string, active: boolean) {
    setPendingKeys((current) => {
      if (active) {
        if (current[key]) return current
        return { ...current, [key]: true }
      }
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  function rememberAgentSession(sessionId: string, agentId: string) {
    if (agentSessionOwnersRef.current[sessionId] === agentId) return
    const next = { ...agentSessionOwnersRef.current, [sessionId]: agentId }
    agentSessionOwnersRef.current = next
    writeAgentSessionOwners(next)
  }

  function archivedAgentHistory(source: HermesEndpoint, agentId: string, historyId: string, profile: string) {
    const earlier = new Map<string, string>()
    if (profile !== AGENT_PROFILE_NAME && readLocalAgents().some((agent) => agent.id === agentId)) {
      for (const [id, owner] of Object.entries(agentSessionOwnersRef.current)) {
        if (owner === agentId && (sessionProfilesRef.current[id] || agentProfileForSession(id)) === AGENT_PROFILE_NAME) {
          earlier.set(id, AGENT_PROFILE_NAME)
        }
      }
    }
    for (const session of agentContexts(source)[agentId]?.archived ?? []) {
      earlier.set(session.id, session.profile)
    }
    earlier.delete(historyId)
    return [...earlier].map(([id, profile]) => fetchHistory(source, id, profile).catch(() => undefined))
  }

  async function startAgentProfileTurn(
    text: string,
    key: string,
    replyTo?: MessageQuote,
    files: File[] = [],
  ) {
    if (!endpoint) {
      setChatActionError('No server is connected.')
      return
    }
    const agent = activeAgent
    const profileName = profileForAgent(agent)
    const reasoning = agentReasoning(agent.workMode, text, agent.name, Boolean(replyTo || files.length))
    const gateway = ensureGateway()
    markPending(key, true)
    updateAgentStatus(agent.id, 'thinking')
    try {
      // Older local cards may not have a real profile until their first turn.
      if (profileName === AGENT_PROFILE_NAME) await ensureAgentProfile(endpoint)
      else if (agent.local && !profileModels[profileName]) await provisionNamedAgent(endpoint, profileName, agent.name, agent.role)
      if (gatewayRef.current !== gateway) return
      const created = await gateway.request<{
        session_id: string
        stored_session_id: string
      }>('session.create', {
        source: 'desktop',
        ...(profileName !== 'default' ? { profile: profileName } : {}),
        reasoning_effort: reasoning,
      })
      if (gatewayRef.current !== gateway) return

      const id = created.stored_session_id
      rememberAgentSession(id, agent.id)
      runtimeRef.current.set(id, created.session_id)
      reasoningRef.current.set(created.session_id, reasoning)
      const nextProfiles = { ...sessionProfilesRef.current, [id]: profileName }
      sessionProfilesRef.current = nextProfiles
      setSessionProfiles(nextProfiles)
      writeStringMap(SESSION_PROFILES_KEY, nextProfiles)
      historyLoadedRef.current.add(`${key}:${id}`)
      setThreads((current) => ({ ...current, [key]: current[key] ?? withCallSummaries(key, []) }))
      setAgentSessionIds((current) => ({ ...current, [agent.id]: id }))
      setAgentSessionId(id)

      const turn = beginTurn(id, text, files, key, replyTo, true)
      turn.profile = profileName
      turn.agentId = agent.id
      // The new runtime was created with the selected effort already.
      void sendLiveTurn(turn, text)
      markPending(key, false)
      void refreshRoster(endpoint)
    } catch (error) {
      if (gatewayRef.current !== gateway) return
      markPending(key, false)
      updateAgentStatus(agent.id, 'error')
      const message = describeHermesError(error)
      setChatActionError(message)
    }
  }

  function sendAgent(text: string, replyTo?: MessageQuote, files: File[] = []) {
    const key = threadKey
    if (live) {
      if (turnsRef.current.has(key) || pendingKeys[key]) return
      if (!text && !files.length) return
      setChatActionError('')
      const agent = activeAgent
      const profileName = profileForAgent(agent)
      const sessionId = agentSessionIds[agent.id]
      if (sessionId && resettingAgentSessions.current.has(sessionId)) return
      if (sessionId && agentProfileForSession(sessionId) === profileName) {
        rememberAgentSession(sessionId, agent.id)
        const turn = beginTurn(sessionId, text, files, key, replyTo, true)
        turn.profile = profileName
        turn.agentId = agent.id
        turn.reasoning = agentReasoning(agent.workMode, text, agent.name, Boolean(replyTo || files.length))
        void sendLiveTurn(turn, text)
        return
      }
      // First message for this agent (or a session from another profile):
      // create a session under the agent's own Hermes profile.
      void startAgentProfileTurn(text, key, replyTo, files)
      return
    }
    const { id: statusAgentId, name: replyName } = activeAgent
    const userMessage: ChatMessage = {
      id: key + '-u-' + Date.now(),
      role: 'user',
      blocks: [{ kind: 'text', text }],
      attachments: toChatAttachments(files),
      replyTo,
    }

    setThreads((current) => ({
      ...current,
      [key]: [...(current[key] ?? []), userMessage],
    }))
    markPending(key, true)
    updateAgentStatus(statusAgentId, 'thinking')

    const reaction = assistantReactionFor(text, userMessage.id)
    if (reaction) {
      const reactionTimer = window.setTimeout(() => {
        setMessageReaction(userMessage.id, { emoji: reaction.emoji, by: 'assistant' })
      }, 650)
      timers.current.push(reactionTimer)
    }
    if (reaction?.reactionOnly) {
      const settleTimer = window.setTimeout(() => {
        markPending(key, false)
        updateAgentStatus(statusAgentId, 'done')
      }, 950)
      timers.current.push(settleTimer)
      return
    }

    if (appearance.customTheme) {
      const replyText = live
        ? `Agent profiles are not wired to the gateway yet, so this is a preview reply from ${replyName}.`
        : `This preview is not connected to the gateway yet, so this is a stub reply from ${replyName}. Connect a server in Settings to use the real agent.`
      const turn: ChatTurn = {
        chatId: activeAgent.id,
        threadKey: key,
        replyId: userMessage.id + '-reply',
        agentId: activeAgent.id,
        userMessage,
        files,
        orchestrating: false,
        text: '',
        tools: [],
        segments: [],
        startedAt: performance.now(),
        stage: 'Thinking',
        dispatched: false,
      }
      turnsRef.current.set(key, turn)
      publishTurn(turn)
      const composingTimer = window.setTimeout(() => {
        updateAgentStatus(statusAgentId, 'composing')
      }, 380)
      timers.current.push(composingTimer)

      const words = replyText.match(/\S+\s*/g) ?? []
      let index = 0
      function write() {
        if (!turnIsCurrent(turn)) return
        turn.stage = 'Writing'
        appendTurnText(turn, words.slice(index, index + 2).join(''))
        index += 2
        publishTurn(turn)
        if (index >= words.length) {
          turn.timer = window.setTimeout(() => {
            if (!turnIsCurrent(turn)) return
            finishTurn(turn, 'Completed')
            markPending(key, false)
            updateAgentStatus(statusAgentId, 'done')
          }, 320)
        } else {
          turn.timer = window.setTimeout(write, 95)
        }
      }
      turn.timer = window.setTimeout(write, 420)
      return
    }

    const composingTimer = window.setTimeout(() => {
      updateAgentStatus(statusAgentId, 'composing')
    }, 450)
    timers.current.push(composingTimer)

    const timer = window.setTimeout(() => {
      const reply: ChatMessage = {
        id: key + '-a-' + Date.now(),
        receivedAt: performance.now(),
        role: 'assistant',
        time: nowTime(),
        blocks: [
          {
            kind: 'text',
            text: live
              ? `Agent profiles are not wired to the gateway yet, so this is a preview reply from ${replyName}.`
              : `This preview is not connected to the gateway yet, so this is a stub reply from ${replyName}. Connect a server in Settings to use the real agent.`,
          },
        ],
      }
      setThreads((current) => current[key]
        ? { ...current, [key]: [...current[key], reply] }
        : current)
      markPending(key, false)
      updateAgentStatus(statusAgentId, 'done')
    }, 900)
    timers.current.push(timer)
  }


  function testLiveConnection() {
    void connectLive({ url: serverUrl, token })
  }

  async function connectOpenCode(value: OpenCodeEndpoint) {
    const url = new URL(value.url.trim())
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error('Enter an HTTP or HTTPS OpenCode server address.')
    }
    if (value.password && url.protocol !== 'https:' && !isLoopbackUrl(url.href)) {
      throw new Error('Use HTTPS for a password-protected remote OpenCode server.')
    }
    const candidate = { ...value, url: url.href.replace(/\/+$/, ''), username: value.username.trim() || 'opencode' }
    const result = await openCodeRequest<{ healthy?: boolean }>(candidate, '/global/health')
    if (!result.healthy) throw new Error('The OpenCode server did not report a healthy connection.')
    await openCodeRequest(candidate, '/path')
    const saved = saveOpenCodeEndpoint(candidate)
    setOpenCodeEndpoint({ ...saved, address: candidate.address })
  }

  function saveConnection() {
    const url = normalizeUrl(serverUrl)
    const persistedToken = isLoopbackUrl(url) ? '' : token
    try {
      localStorage.setItem(
        CONNECTION_KEY,
        JSON.stringify({ url, token: persistedToken }),
      )
      localStorage.removeItem(LEGACY_SERVER_KEY)
    } catch {
      /* storage may be unavailable */
    }
    setSavedAt(nowTime())
  }

  function disconnect() {
    gatewayRef.current?.close()
    gatewayRef.current = null
    runtimeRef.current.clear()
    reasoningRef.current.clear()
    contextReads.current.clear()
    unpublishedChatIds.current.clear()
    historyLoadedRef.current.clear()
    for (const active of turnsRef.current.values()) {
      window.clearTimeout(active.timer)
    }
    turnsRef.current.clear()
    setChatTurns({})
    setVaultPrompts([])
    setApprovals([])
    setLiveSessions({})
    setHistoryLoading({})
    setEndpoint(null)
    setLive(false)
    setLiveModels(null)
    setLiveMeta({})
    setAgentMeta({})
    setAgentSessionIds({})
    setAgentSessionId(null)
    setContextByChat({})
    setWorkspaceFiles({})
    setWorkspacePreviews({})
    setConnection({ kind: 'idle' })
    setSavedAt(null)
    resetAgentActivity()
    setAgents(storedAgents())
    setInspectorAgentId(null)
    setDeleteAgentTarget(null)
    localProjects.current = []
    setProjects(USE_DEMO ? PROJECTS : [])
    setLooseChats(USE_DEMO ? LOOSE_CHATS : [])
    setSelectedChatId(USE_DEMO ? 'nav' : null)
    setDraftProject(null)
    setThreads(USE_DEMO ? makeInitialThreads() : {})
    setChatDrafts({})
    setChatFiles({})
    setChatModelPicks({})
    setChangingModel(null)
    setRefreshingModels(false)
    setModelConfirmation(null)
    setChatActionError('')
    setHistoryError(null)
    setExpanded({ desktop: true })
    setTab(USE_DEMO ? 'chats' : 'settings')
    try {
      localStorage.removeItem(CONNECTION_KEY)
      localStorage.removeItem(LEGACY_SERVER_KEY)
    } catch {
      /* storage may be unavailable */
    }
  }

  const isNewChat = activeChat.id === DRAFT_ID
  const activeChatTurn = chatTurns[`chat:${activeChat.id}`]
  const activeAgentTurn = tab === 'agents' ? chatTurns[threadKey] : undefined
  const vaultPrompt = vaultPrompts.find(prompt => prompt.threadKey === threadKey)
  const activeApprovals = approvals.filter((item) => item.threadKey === threadKey)
  const busyChatIds = [
    ...new Set([
      ...Object.keys(chatTurns)
        .filter((key) => key.startsWith('chat:'))
        .map((key) => key.slice(5)),
      ...Object.entries(liveSessions)
        .filter(([, info]) => isBusyLiveStatus(info.status))
        .map(([id]) => id),
      ...(changingModel ? [changingModel] : []),
    ]),
  ]
  const localAgentTurnIds = new Set(
    Object.keys(chatTurns)
      .filter((key) => key.startsWith('agent:'))
      .map((key) => key.slice('agent:'.length)),
  )
  const agentActivityView = { ...agentActivity }
  for (const [agentId, sessionId] of Object.entries(agentSessionIds)) {
    if (localAgentTurnIds.has(agentId)) continue
    const live = liveSessions[sessionId]
    if (!live || !isBusyLiveStatus(live.status)) continue
    const current = agentActivityView[agentId]
    if (!current || !isWorking(current.status)) {
      agentActivityView[agentId] = {
        status: live.status === 'waiting' ? 'approval' : 'thinking',
        startedAt: live.startedAt,
      }
    }
  }
  const activeHistoryError = historyError?.id === historyId ? historyError.message : undefined
  const loadingHistory = Boolean(
    historyKey &&
      !activeHistoryError &&
      (historyLoading[historyKey] ||
        (!historyLoadedRef.current.has(historyKey) && threads[threadKey] === undefined)),
  )
  const hasSidebar = tab !== 'settings'
  const sidebarVisible = hasSidebar && sidebarOpen
  const toggleSidebarLabel = tab === 'agents'
    ? sidebarVisible ? 'Hide sidebar' : 'Show sidebar'
    : sidebarVisible ? 'Hide chat list' : 'Show chat list'
  const sidebarId = tab === 'agents' ? 'agents-sidebar' : 'chats-sidebar'

  if (!bootReady) {
    if (commandMode) {
      return (
        <div className="command-boot" role="status">
          Hermes Desktop [Version {__APP_VERSION__}]<br />
          {bootPhase}... {bootDetail}
        </div>
      )
    }
    return (
      <BootScreen
        wallpaper={wallpaper}
        status={bootPhase}
        detail={bootDetail}
        progress={bootProgress}
        appIcon={appearance.appIcon}
      />
    )
  }

  return (
    <CustomThemeContext.Provider value={appearance.customTheme}>
    <div
      className={`app-shell ${tab}-shell`}
      data-sidebar-open={sidebarVisible}
      style={{ '--chats-sidebar-preferred-width': `${sidebar.width}px` } as CSSProperties}
    >
      <div className="app-titlebar" data-tauri-drag-region />
      <div className="app-left-toolbar">
        <AppNavigation
          tab={tab}
          resolved={resolved}
          onTabChange={(next) => {
            setSettingsAgentProfile(undefined)
            changeTab(next)
          }}
          onToggleTheme={() => setPref(resolved === 'dark' ? 'light' : 'dark')}
        />
        {hasSidebar ? (
          <div className="app-left-toolbar-actions">
            <IconButton
              small
              id={tab === 'chats' ? 'chats-sidebar-toggle' : 'agents-sidebar-toggle'}
              label={toggleSidebarLabel}
              title={toggleSidebarLabel}
              aria-expanded={sidebarVisible}
              aria-controls={sidebarId}
              onClick={() => setSidebarOpen((open) => !open)}
            >
              <PanelLeft size={18} strokeWidth={1.5} />
            </IconButton>
            {tab === 'chats' ? (
              <IconButton
                small
                label="Search chats"
                title="Search chats (Ctrl / ⌘ K)"
                aria-haspopup="dialog"
                aria-expanded={searchOpen}
                aria-controls="chat-search-dialog"
                aria-keyshortcuts="Control+K Meta+K"
                onClick={() => setSearchOpen(true)}
              >
                <Search size={17} strokeWidth={1.65} />
              </IconButton>
            ) : null}
            {tab === 'chats' && openCodeEnabled && live ? (
              <IconButton small label={hermesArchive ? 'Back to OpenCode chats' : 'Open Hermes chat archive'}
                aria-pressed={hermesArchive} onClick={() => {
                  setHermesArchive((current) => !current)
                  setWorkspaceOpen(false)
                  setSearchOpen(false)
                }}>
                <Archive size={16} strokeWidth={1.6} />
              </IconButton>
            ) : null}
          </div>
        ) : null}
      </div>

      {workChats ? (
        <ChatsSidebar
          open={sidebarVisible}
          newChatActive={openCode.isNew}
          projects={openCode.projects}
          looseChats={openCode.looseChats}
          selectedChatId={openCode.selectedId}
          busyChatIds={openCode.busyIds}
          projectActionLabel="Remove project from sidebar"
          expanded={openCode.expanded}
          onToggleProject={openCode.toggleFolder}
          onSelectChat={(id) => { openCode.select(id); closeSidebarIfNarrow() }}
          onNewChat={() => openCode.newChat()}
          onNewChatInProject={(project) => openCode.newChat(project.path)}
          onNewProject={() => setOpenCodeFolderOpen(true)}
          onRequestDeleteProject={setOpenCodeRemoveFolder}
          onRequestRename={(id) => setOpenCodeRename([...openCode.looseChats, ...openCode.projects.flatMap((project) => project.chats)].find((chat) => chat.id === id))}
          onForkChat={(id) => void openCode.editSession(id, 'fork')}
          onRequestDelete={(id) => setOpenCodeDelete([...openCode.looseChats, ...openCode.projects.flatMap((project) => project.chats)].find((chat) => chat.id === id))}
        />
      ) : tab === 'chats' ? (
        <ChatsSidebar
          open={sidebarVisible}
          newChatActive={isNewChat}
          projects={projects}
          looseChats={looseChats}
          selectedChatId={activeChat.id}
          busyChatIds={busyChatIds}
          readOnly={hermesArchive}
          expanded={expanded}
          onToggleProject={toggleProject}
          onSelectChat={selectChat}
          onNewChat={newChat}
          onNewChatInProject={newChatInProject}
          onNewProject={() => setCreatingProject(true)}
          onRequestDeleteProject={setDeleteProjectTarget}
          onRequestRename={requestRename}
          onForkChat={forkChat}
          onRequestDelete={requestDelete}
        />
      ) : tab === 'agents' ? (
        <AgentsSidebar
          open={sidebarVisible}
          agents={agentRoster}
          activity={agentActivityView}
          previews={agentPreviews}
          selectedAgentId={activeAgent.id}
          unreadAgents={unreadAgents}
          onSelectAgent={selectAgent}
          onReorderAgent={reorderAgents}
          onEditAgent={editAgentFromSidebar}
          onTogglePinned={agent => updateAgent(agent.id, { pinned: !agent.pinned })}
          onToggleHidden={toggleAgentHidden}
          onRequestDeleteAgent={(agent) => {
            if (deletingAgent) return
            setDeleteAgentError('')
            setDeleteAgentTarget(agent)
          }}
          onCreateAgent={() => setCreatingAgent(true)}
        />
      ) : null}

      {sidebarVisible ? (
        <SidebarResizeHandle width={sidebar.width} minWidth={sidebar.minWidth} maxWidth={sidebar.maxWidth} onResize={sidebar.setWidth} controls={sidebarId} />
      ) : null}

      <div
        className="app-scrim"
        data-open={sidebarVisible}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <main
        key={tab}
        className={`app-main${tab === 'chats' ? ' chats-main' : ''}${
          inspectedAgent && tab === 'agents' ? ' is-inspecting' : ''
        }`}
      >
        {tab === 'settings' ? (
          <SettingsView
            pref={pref}
            resolved={resolved}
            appearance={appearance}
            wallpapers={wallpapers}
            onAppearanceChange={updateAppearance}
            serverUrl={serverUrl}
            token={token}
            connection={connection}
            savedAt={savedAt}
            live={live}
            endpoint={endpoint}
            proxyTarget={DESKTOP ? '' : PROXY_TARGET}
            proxyUrl={PROXY_URL}
            envToken={ENV_TOKEN}
            onPrefChange={setPref}
            onServerUrlChange={(value) => {
              setServerUrl(value)
              setSavedAt(null)
            }}
            onTokenChange={setToken}
            onTest={testLiveConnection}
            onSave={saveConnection}
            onDisconnect={disconnect}
            onBackToApp={() => changeTab(lastAppTabRef.current)}
            onDeleteProfile={removeProfile}
            onProfileModelChanged={(change) => applyAgentProfileModel(change.profile, {
              id: change.model,
              provider: change.provider,
              label: displayModelName(change.model),
            })}
            onClearAgentContext={clearAgentContext}
            openCodeEndpoint={openCodeEndpoint}
            onSaveOpenCode={connectOpenCode}
            initialAgentProfile={settingsAgentProfile}
          />
        ) : workChats ? (
          <ChatsView
            key={openCode.selectedId}
            title={openCode.room?.title ?? 'New chat'}
            wallpaper={wallpaper}
            project={openCode.projects.find((project) => project.path === openCode.directory ||
              project.chats.some((chat) => chat.id === openCode.selectedId))?.name}
            isNew={openCode.isNew}
            preview={false}
            messages={openCode.messages}
            run={openCode.run}
            approvals={openCode.approvals}
            onApprovalRespond={openCode.respondApproval}
            busyElsewhere={!openCode.ready || (!openCode.run && openCode.busyIds.includes(openCode.selectedId))}
            loadingHistory={openCode.historyLoading}
            historyError={openCode.historyError}
            actionError={openCode.error}
            model={openCode.selectedModel}
            modelGroups={openCode.modelGroups}
            changingModel={false}
            refreshingModels={openCode.loading}
            sidebarOpen={sidebarVisible}
            workspaceOpen={workspaceOpen}
            searchOpen={searchOpen}
            chats={[...openCode.looseChats, ...openCode.projects.flatMap((project) => project.chats.map((chat) => ({ ...chat, project: project.name })))]}
            draft={openCode.draft?.text ?? ''}
            attachments={openCode.draft?.files ?? []}
            appIcon={appearance.appIcon}
            onDraftChange={(text) => openCode.updateDraft(openCode.selectedId, { text })}
            onFilesChange={(files) => openCode.updateDraft(openCode.selectedId, { files })}
            onCloseSearch={() => setSearchOpen(false)}
            onToggleWorkspace={() => setWorkspaceOpen((current) => !current)}
            onSelectChat={openCode.select}
            onNewChat={() => openCode.newChat()}
            onRename={() => openCode.room && setOpenCodeRename({ ...openCode.room, time: '' })}
            onFork={() => void openCode.editSession(openCode.selectedId, 'fork')}
            onDelete={() => openCode.room && setOpenCodeDelete({ ...openCode.room, time: '' })}
            onDismissError={() => openCode.setError('')}
            onRetryHistory={openCode.retryHistory}
            onModelChange={openCode.setModel}
            onRefreshModels={() => void openCode.refresh()}
            onSend={(text, quote, files) => void openCode.send(text, quote, files)}
            onStop={() => void openCode.stop()}
            onOpenAttachment={openAttachment}
          />
        ) : tab === 'chats' ? (
          <ChatsView
            key={threadKey}
            title={activeChat.title}
            readOnly={hermesArchive}
            wallpaper={wallpaper}
            project={activeChat.project ?? draftProject?.name}
            isNew={isNewChat}
            preview={!live}
            messages={messages}
            run={activeChatTurn}
            vaultPrompt={vaultPrompt}
            approvals={activeApprovals}
            onApprovalRespond={respondApproval}
            busyElsewhere={false}
            loadingHistory={loadingHistory}
            historyError={activeHistoryError}
            actionError={chatActionError}
            model={selectedModel}
            modelGroups={modelGroups}
            changingModel={changingModel === activeChat.id}
            refreshingModels={refreshingModels}
            sidebarOpen={sidebarVisible}
            workspaceOpen={workspaceOpen}
            searchOpen={searchOpen}
            chats={allChats}
            context={contextByChat[activeChat.id]}
            draft={chatDrafts[activeChat.id] ?? ''}
            attachments={chatFiles[activeChat.id] ?? []}
            appIcon={appearance.appIcon}
            onDraftChange={(value) => setChatDraft(activeChat.id, value)}
            onFilesChange={(files) => setChatAttachments(activeChat.id, files)}
            onCloseSearch={() => setSearchOpen(false)}
            onToggleWorkspace={() => setWorkspaceOpen((current) => !current)}
            onSelectChat={selectChat}
            onInspectContext={endpoint && historyId ? () => inspectContext(historyId) : undefined}
            onNewChat={newChat}
            onRename={() => requestRename(activeChat.id)}
            onFork={() => forkChat(activeChat.id)}
            onDelete={() => requestDelete(activeChat.id)}
            onDismissError={() => setChatActionError('')}
            onRetryHistory={() => {
              setHistoryError(null)
              setHistoryAttempt((current) => current + 1)
            }}
            onModelChange={(choice) => void pickChatModel(activeChat.id, choice)}
            onRefreshModels={live ? () => void refreshModelCatalog() : undefined}
            onSend={(text, replyTo, files) => sendChat(text, files ?? chatFiles[activeChat.id] ?? [], replyTo)}
            onSteer={(text, replyTo) => steerTurn(threadKey, text, replyTo)}
            onStartCall={openVoiceCall}
            onOpenAttachment={openAttachment}
          />
        ) : (
          <div className="agent-screen">
            <div className="agent-screen-chat">
              <ChatView
                key={threadKey}
                title={activeAgent.name}
                agent={{ ...activeAgent, currentModel: currentModel(activeAgent) }}
                agentActivity={agentActivityView[activeAgent.id]}
                agentChat
                messages={messages}
                draft={chatDrafts[threadKey] ?? ''}
                onDraftChange={(value) => setChatDraft(threadKey, value)}
                pending={Boolean(activeAgentTurn) || Boolean(pendingKeys[threadKey])}
                liveSegments={activeAgentTurn?.segments}
                liveMessageId={activeAgentTurn?.userMessage.id}
                vaultPrompt={vaultPrompt}
                approvals={activeApprovals}
                onApprovalRespond={respondApproval}
                loadingHistory={loadingHistory}
                busyElsewhere={false}
                actionError={chatActionError}
                onDismissError={() => setChatActionError('')}
                reactions={messageReactions}
                onReactMessage={toggleMessageReaction}
                model={model}
                modelGroups={modelGroups}
                onOpenAgent={() => toggleAgentEditor(activeAgent.id)}
                onModelChange={(id) => {
                  const group = modelGroups.find((item) => item.models.some((option) => option.id === id))
                  if (live && group?.providerId) {
                    void pickAgentProfileModel(activeAgent, { id, provider: group.providerId, label: id })
                      .catch((reason) => setChatActionError(describeHermesError(reason)))
                    return
                  }
                  setChatModels((current) => ({ ...current, [threadKey]: id }))
                }}
                onSend={(text, replyTo, files) => sendAgent(text, replyTo, files)}
                onSteer={(text, replyTo) => steerTurn(threadKey, text, replyTo)}
                onStartCall={openVoiceCall}
                onOpenAttachment={openAttachment}
              />
            </div>

            {inspectedAgent ? (
              <AgentInspector
                key={inspectedAgent.id}
                agent={inspectedAgent}
                onUpdate={updateAgent}
                onWorkModeChange={changeAgentWorkMode}
                onClose={closeInspector}
                onOpenSettings={() => {
                  if (inspectorTimer.current) {
                    window.clearTimeout(inspectorTimer.current)
                    inspectorTimer.current = 0
                  }
                  setInspectorAgentId(null)
                  setInspectorClosing(false)
                  setSettingsAgentProfile(profileForAgent(inspectedAgent))
                  changeTab('settings')
                }}
                closing={inspectorClosing}
              />
            ) : null}
          </div>
        )}
      </main>

      {workChats ? (
        <OpenCodeFiles key={openCode.directory} endpoint={openCodeEndpoint} directory={openCode.directory}
          open={workspaceOpen} onClose={() => {
            setWorkspaceOpen(false)
            document.getElementById('chat-workspace-toggle')?.focus()
          }} />
      ) : tab === 'chats' && !hermesArchive ? (
        <ChatWorkspace
          open={workspaceOpen}
          chatId={activeChat.id}
          cwd={liveMeta[activeChat.id]?.cwd ?? undefined}
          files={workspaceFiles[activeChat.id] ?? []}
          attachments={attachmentPreview?.chatId === activeChat.id ? attachmentPreview.items : null}
          attachmentIndex={attachmentPreview?.chatId === activeChat.id ? attachmentPreview.index : 0}
          onSelectAttachment={(index) => {
            setAttachmentPreview((current) => current && current.chatId === activeChat.id ? { ...current, index } : current)
          }}
          onClearAttachment={() => setAttachmentPreview(null)}
          agentUrl={workspacePreviews[activeChat.id]}
          endpoint={endpoint}
          light={resolved === 'light'}
          onClose={() => {
            setWorkspaceOpen(false)
            document.getElementById('chat-workspace-toggle')?.focus()
          }}
        />
      ) : null}

      {workChats && openCodeFolderOpen ? (
        <OpenCodeFolderDialog onClose={() => setOpenCodeFolderOpen(false)} onSave={openCode.addFolder} />
      ) : null}

      {workChats && openCode.question ? (
        <OpenCodeQuestionDialog key={openCode.question.id} question={openCode.question}
          onRespond={(answers) => openCode.respondQuestion(openCode.question!.id, answers)} />
      ) : null}

      {workChats && openCodeRename ? (
        <RenameChatDialog key={openCodeRename.id} title={openCodeRename.title}
          onCancel={() => setOpenCodeRename(undefined)} onRename={(title) => {
            void openCode.editSession(openCodeRename.id, 'rename', title)
            setOpenCodeRename(undefined)
          }} />
      ) : null}

      {workChats && openCodeDelete ? (
        <ConfirmDialog title="Delete this OpenCode chat?" confirmLabel="Delete chat"
          onCancel={() => setOpenCodeDelete(undefined)} onConfirm={() => {
            void openCode.editSession(openCodeDelete.id, 'delete')
            setOpenCodeDelete(undefined)
          }}>
          The OpenCode session “{openCodeDelete.title}” and its messages will be deleted.
        </ConfirmDialog>
      ) : null}

      {workChats && openCodeRemoveFolder ? (
        <ConfirmDialog title="Remove project from sidebar?" confirmLabel="Remove project"
          onCancel={() => setOpenCodeRemoveFolder(undefined)} onConfirm={() => {
            openCode.removeFolder(openCodeRemoveFolder)
            setOpenCodeRemoveFolder(undefined)
          }}>
          “{openCodeRemoveFolder.name}” will be removed from the sidebar. Its files stay in the server folder and its chats appear in Recent.
        </ConfirmDialog>
      ) : null}

      {imageLightbox ? (
        <ImageLightbox
          item={imageLightbox}
          onClose={() => setImageLightbox(null)}
        />
      ) : null}

      {renameTarget ? (
        <RenameChatDialog
          key={renameTarget.id}
          title={renameTarget.title}
          onCancel={() => setRenameTarget(null)}
          onRename={(title) => {
            renameChat(renameTarget.id, title)
            setRenameTarget(null)
          }}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          title="Delete this chat?"
          confirmLabel="Delete"
          onConfirm={() => deleteChat(deleteTarget.id)}
          onCancel={() => setDeleteTarget(null)}
        >
          {live
            ? `“${deleteTarget.title}” and its history will be deleted from the gateway.`
            : `“${deleteTarget.title}” will be removed from this preview.`}
        </ConfirmDialog>
      ) : null}

      {deleteProjectTarget ? (
        <ConfirmDialog
          title="Delete this project?"
          confirmLabel="Delete project"
          onConfirm={() => {
            const project = deleteProjectTarget
            setDeleteProjectTarget(null)
            void deleteProject(project)
          }}
          onCancel={() => setDeleteProjectTarget(null)}
        >
          {deleteProjectTarget.location === 'cloud'
            ? `“${deleteProjectTarget.name}”, all of its chats, project memory and the server folder “${deleteProjectTarget.path ?? `~/User_Projects/${deleteProjectTarget.name}`}” with all files will be deleted. This cannot be undone.`
            : `“${deleteProjectTarget.name}” and all of its chats and project memory will be deleted. Files in “${deleteProjectTarget.path ?? 'the device folder'}” stay on your device.`}
        </ConfirmDialog>
      ) : null}

      {modelConfirmation ? (
        <ConfirmDialog
          title="Switch model?"
          confirmLabel="Switch model"
          confirmVariant="primary"
          onCancel={() => setModelConfirmation(null)}
          onConfirm={() => {
            const { chatId, model } = modelConfirmation
            setModelConfirmation(null)
            void pickChatModel(chatId, model, true)
          }}
        >
          {modelConfirmation.message}
        </ConfirmDialog>
      ) : null}

      {creatingAgent ? (
        <AgentCreateDialog
          onClose={() => setCreatingAgent(false)}
          onCreate={createAgent}
          modelGroups={modelGroups}
          defaultModel={liveModels?.model ? { id: liveModels.model, provider: liveModels.provider } : undefined}
          onRefreshModels={live ? () => void refreshModelCatalog() : undefined}
        />
      ) : null}

      {creatingProject ? (
        <ProjectCreateDialog
          onClose={() => setCreatingProject(false)}
          onCreate={createProject}
        />
      ) : null}

      {callOpen ? (
        <VoiceCall
          agent={(tab === 'agents' ? activeAgent : chatAgent) ?? AGENTS[0]}
          activity={tab === 'agents' ? agentActivityView[activeAgent.id] : undefined}
          busy={false}
          streamingTranscription={DESKTOP && live && Boolean(endpoint)}
          transcribe={live && endpoint
            ? (recording, signal, options) => transcribeAudio(
                endpoint,
                recording,
                signal,
                tab === 'agents'
                  ? profileForAgent(activeAgent)
                  : activeChat.id !== DRAFT_ID
                    ? profileForSession(activeChat.id)
                    : draftProject?.profile || 'default',
                options,
              )
            : undefined}
          onSubmitUtterance={submitVoiceUtterance}
          onClose={closeVoiceCall}
        />
      ) : null}

      {deleteAgentTarget ? (
        <ConfirmDialog
          title="Delete this agent?"
          confirmLabel="Delete"
          confirmLoading={deletingAgent}
          onConfirm={() => void deleteAgent(deleteAgentTarget)}
          onCancel={() => {
            if (deletingAgent) return
            setDeleteAgentError('')
            setDeleteAgentTarget(null)
          }}
        >
          {live && endpoint
            ? `“${deleteAgentTarget.name}” will be permanently deleted together with its Hermes profile, conversations, scoped memory and local data. This cannot be undone.`
            : `“${deleteAgentTarget.name}” will be removed from this device. This cannot be undone.`}
          {deleteAgentError ? (
            <span className="modal-error" role="alert">{deleteAgentError}</span>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </div>
    </CustomThemeContext.Provider>
  )
}
