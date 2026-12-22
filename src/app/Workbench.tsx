import { storedReply } from './storedReply'
import { AgentGridWave } from './AgentGridWave'
import { useTranscriptSync } from './useTranscriptSync'
import { cleanThread, mergeTurn, precedingHistory, reconcileHistory } from './mergeTurn'
import { useMessageSync } from './useMessageSync'
import { RemoteFile } from './RemoteFile'
import { useAgentSync, sharedAgent } from './useAgentSync'
import { isWebAgent, profileIdentity } from './profileIdentity'
import { parseVaultRequest, secureVaultEndpoint } from '../lib/serverVault'
import type { VaultPrompt } from '../lib/serverVault'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { MessageCircle, Plus, UsersRound } from 'lucide-react'
import { AgentGroupDialog } from './AgentGroupDialog'
import { useGroups, groupHistory, groupMembers, groupPrompt, groupPlan, leadDecision, streamGroupStep, publicStep, recentGroupWork, type AgentGroup, type GroupStep } from './agentGroups'
import { Button } from '../ui/Button'
import { useTheme } from '../lib/useTheme'
import { useAppearance } from '../lib/useAppearance'
import { usePearlLight } from './PearlWord'
import { useWallpapers } from '../lib/useWallpapers'
import {
  AGENTS,
  ORCHESTRATOR_PROVIDER,
} from './data'
import type { Agent, ChatAttachment, ChatMessage, ChatModel, ChatRun, ChatRunResult, MessageBlock, MessageQuote, MessageReaction, ModelGroup } from './data'
import { AgentsSidebar } from './AgentsSidebar'
import { AgentTeam } from './AgentMessages'
import teamSkill from '../../skills/agent-messages/SKILL.md?raw'
import { addressedTask, deliveryState, messageInstructions, MESSAGE_FENCE, readSender, receiptAfterTurn, visibleRequest } from '../lib/agentMessages'
import type { AgentMessage, Delivery, Teammate } from '../lib/agentMessages'
import productSkill from '../../skills/product-cards/SKILL.md?raw'
import { PRODUCT_FENCE, wantsProductLinks } from '../lib/products'
import { demoAgents, demoConversations, demoProducts } from './agentDemo'
import { AgentInspector } from './AgentInspector'
import { AgentCreateDialog } from './AgentCreateDialog'
import type { CreateAgentInput } from './AgentCreateDialog'
import { ChatView } from './ChatView'
import { ArtifactViewer } from './ArtifactViewer'
import type { HtmlArtifact } from '../lib/artifacts'
import { htmlFilePath, parseHtmlArtifacts, withHtmlArtifactRule } from '../lib/artifacts'
import { extractImageRefs } from '../lib/agentMedia'
import type { AgentImage } from '../lib/agentMedia'
import { VoiceCall } from './VoiceCall'
import {
  approvalKey,
  approvalResult,
  parseApprovalPayload,
} from '../lib/approvals'
import type { ApprovalChoice, ApprovalPayload, ApprovalRequest } from '../lib/approvals'
import { toChatAttachments } from './attachments'
import { BootScreen } from './BootScreen'
import { DEMO_CHAT_MODELS } from './chatDemo'
import { isWorking, statusForTool } from './agentStatus'
import type { AgentActivity, AgentStatus } from './agentStatus'
import type { MessageSegment } from './chatGroups'
import { AGENT_COLORS, AGENT_SHAPES, defaultMascot } from './agentLook'
import { CustomThemeContext } from '../lib/customThemes'
import { displayModelName } from '../lib/models'
import { playAgentReplySound } from '../lib/notificationSound'
import { SettingsView } from './SettingsView'
import { SidebarResizeHandle, useSidebarWidth } from './SidebarResizeHandle'
import type { ConnectionState } from './SettingsView'
import { ConfirmDialog } from '../ui/Dialog'
import { IconButton } from '../ui/IconButton'
import {
  HermesGateway,
  describeHermesError,
  fetchHistory,
  fetchModelOptions,
  fetchSessions,
  formatClock,
  isLoopbackUrl,
  normalizeUrl,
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
  HermesEndpoint,
  HermesHistoryMessage,
  HermesLiveSessionItem,
  HermesModelOptions,
  HermesServerRequest,
  HermesSessionRecord,
} from '../lib/hermes'

const CONNECTION_KEY = 'hermes-connection'
const LEGACY_SERVER_KEY = 'hermes-server'
const SESSION_PROFILES_KEY = 'hermes-session-profiles'
const MESSAGE_REACTIONS_KEY = 'hermes-message-reactions'
const WEB_PIN_KEY = 'hermes-web-pinned-agent'
const AGENT_OVERRIDES_KEY = 'hermes-agent-overrides'
const LOCAL_AGENTS_KEY = 'hermes-local-agents'
const AGENT_SESSION_OWNERS_KEY = 'hermes-agent-session-owners'
const AGENT_ORDER_KEY = 'hermes-agent-order'
const AGENT_CONTEXT_KEY = 'hermes-agent-contexts'
type AppTab = 'agents' | 'settings'
const CHAT_DRAFTS_KEY = 'hermes-chat-drafts'
const UNREAD_AGENTS_KEY = 'hermes-unread-agents'
const CALL_SUMMARIES_KEY = 'hermes-call-summaries'
const DESKTOP = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
const DEFAULT_SERVER = DESKTOP || typeof window === 'undefined' ? 'http://127.0.0.1:9119' :
  window.location.origin === 'https://turbo-gust-1a7z3yk.vercel.app'
    ? 'https://virtual-petal-sztkhm.mycloudvps.de/mobile'
    : window.location.origin + '/hermes'
// A QR link can only fill in the key for the bridge serving this page.
// Confirming the connection still requires an explicit tap.
const pairingKey = !DESKTOP && typeof window !== 'undefined' && window.location.hash.match(/^#pair=([a-zA-Z0-9_-]{24})$/)?.[1]
if (pairingKey) window.history.replaceState(null, '', location.pathname + location.search)
const PROXY_TARGET = typeof __HERMES_PROXY_TARGET__ === 'string' ? __HERMES_PROXY_TARGET__ : ''
const PROXY_URL = !DESKTOP && PROXY_TARGET ? `${window.location.origin}/hermes` : ''
const ENV_TOKEN = !DESKTOP && typeof __HERMES_DEFAULT_TOKEN__ === 'string' ? __HERMES_DEFAULT_TOKEN__ : ''
/** The packaged desktop app only ever shows data from a real gateway. */
const USE_DEMO = !DESKTOP && !pairingKey && opensDemo()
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

function readWebPin(): string {
  try {
    const saved = localStorage.getItem(WEB_PIN_KEY)
    if (saved !== null) return saved
    // Older builds stored one flag per agent and allowed multiple pins.
    return Object.entries(readAgentOverrides()).find(([id, agent]) =>
      isWebAgent(id) && agent.pinned && !agent.hidden)?.[0] ?? ''
  } catch {
    return ''
  }
}

function storedAgents() {
  // Older versions automatically gave every new agent the same placeholder role.
  const local = readLocalAgents().map(agent =>
    typeof agent.role !== 'string' || agent.role === 'Custom agent' ? { ...agent, role: '' } : agent,
  )
  const roster = DESKTOP ? [...AGENTS, ...local] : local.filter(agent => isWebAgent(agent.id))
  return applyAgentOrder(applyAgentOverrides(roster, readAgentOverrides()))
}

interface Relay {
  from: Teammate
  receiptId: string
}

interface ChatTurn extends ChatRun {
  previewPath?: string
  group?: GroupStep
  relay?: Relay
  accepted?: boolean
  canDelegate?: boolean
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
  executionGeneration?: number
  recovering?: boolean
  submittedText?: string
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
  execution_generation?: number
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

function previewOf(
  messages: ChatMessage[] | undefined,
  fallback: string,
): string {
  for (let i = (messages?.length ?? 0) - 1; i >= 0; i--) {
    const message = messages![i]
    if (message.fromAgent) return 'Получено сообщение от ' + message.fromAgent.name
    const text = message.blocks
      .map((block) => (block.kind === 'text'
        ? block.text
        : block.kind === 'products' ? block.items[0]?.title
        : block.kind === 'artifact' ? block.artifact.title : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (text) return text
    if (message.attachments?.length) return message.attachments[0].name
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

function opensDemo() {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === '1'
}

function readStoredConnection(): HermesEndpoint | null {
  try {
    const raw = localStorage.getItem(CONNECTION_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { url?: unknown; token?: unknown }
      if (typeof parsed.url === 'string' && parsed.url.trim()) {
        // Loopback credentials are never saved. Reuse this dev server's
        // current connection only for the exact configured proxy address.
        if (PROXY_URL && normalizeUrl(parsed.url) === PROXY_URL && !parsed.token) {
          return { url: PROXY_URL, token: ENV_TOKEN }
        }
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

const NON_AGENT_PROFILES = new Set(['default', 'mac', AGENT_TEMPLATE_NAME])
// Remote messaging lanes cannot host private desktop prompts. Never adopt
// Telegram or another messenger as the active GUI session.
function isUserSessionSource(session: HermesSessionRecord): boolean {
  return ['desktop', 'gui', 'local'].includes(session.source?.trim().toLowerCase() ?? '')
}

function agentIdForProfile(profile?: string | null): string {
  if (!profile || profile === AGENT_PROFILE_NAME) return 'hermes'
  return profile
}

function agentIdForTurn(turn?: ChatTurn) {
  if (turn?.group) return null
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

function mascotForProfile(name: string) {
  const mascot = defaultMascot()
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) | 0
  const color = AGENT_COLORS[Math.abs(hash) % AGENT_COLORS.length]
  const shape = AGENT_SHAPES[Math.abs(hash) % AGENT_SHAPES.length]
  return { ...mascot, shape, color }
}

function isAgentSession(
  session: HermesSessionRecord,
  agentProfiles: Set<string>,
): boolean {
  const profile = session.profile_name || session.profile || 'default'
  return agentProfiles.has(profile)
}

function contentFromText(text: string, linksOnly: boolean): { blocks: MessageBlock[]; images: AgentImage[]; handoff?: AgentMessage } {
  let handoff: AgentMessage | undefined
  const blocks: MessageBlock[] = []
  const images: AgentImage[] = []
  const seen = new Set<string>()
  for (const part of parseHtmlArtifacts(text, linksOnly)) {
    if (part.kind === 'handoff') {
      handoff = part.message
      continue
    }
    if (part.kind !== 'text') {
      blocks.push(part)
      continue
    }
    const extracted = extractImageRefs(part.text)
    if (extracted.text.trim()) blocks.push({ kind: 'text', text: extracted.text.trim() })
    for (const image of extracted.images) {
      const key = image.url ?? image.path
      if (seen.has(key)) continue
      seen.add(key)
      images.push(image)
    }
  }
  return { blocks, images, handoff }
}

function mapHistory(messages: HermesHistoryMessage[]): ChatMessage[] {
  const result: ChatMessage[] = []
  let linksOnly = false

  for (const message of messages) {
    if (isHiddenGatewayMessage(message)) continue
    const rawText = textFromContent(message.content).trim()
    if (message.role === 'user') {
      const text = cleanUserMessageText(message, rawText)
      if (!text || isSyntheticUserNotice(text)) continue
      linksOnly = wantsProductLinks(text)
      result.push({
        id: `u-${message.id}`,
        ...visibleRequest(text, readSender(rawText)),
        role: 'user',
        timestamp: message.timestamp,
      })
      continue
    }

    const text = rawText
    if (message.role === 'assistant') {
      if (!text) continue
      const { blocks, images, handoff } = contentFromText(text, linksOnly)
      if (!blocks.length && !images.length && !handoff) continue
      result.push({
        id: `a-${message.id}`,
        handoff,
        role: 'assistant',
        time: formatClock(message.timestamp),
        timestamp: message.timestamp,
        blocks,
        ...(images.length ? { images } : {}),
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
    () => Boolean(pairingKey) || USE_DEMO || (!DESKTOP && !PROXY_URL && !readStoredConnection()),
  )
  const bootFinished = useRef(bootReady)
  const bootDeadline = useRef(0)
  const bootDelay = useRef(0)
  const [bootPhase, setBootPhase] = useState('Connecting to Hermes')
  const [bootDetail, setBootDetail] = useState('Preparing your workspace')
  const [bootProgress, setBootProgress] = useState({ done: 0, total: 0 })
  const [tab, setTab] = useState<AppTab>(() => pairingKey || (DESKTOP && !readStoredConnection()) ? 'settings' : 'agents')
  const [settingsAgentProfile, setSettingsAgentProfile] = useState<string>()

  const [sessionProfiles, setSessionProfiles] = useState<Record<string, string>>(
    () => readStringMap(SESSION_PROFILES_KEY),
  )
  const sessionProfilesRef = useRef(sessionProfiles)
  sessionProfilesRef.current = sessionProfiles
  const [agents, setAgents] = useState<Agent[]>(() =>
    USE_DEMO ? [...storedAgents(), ...demoAgents] : storedAgents())
  const [selectedAgentId, setSelectedAgentId] = useState(
    agents.find(agent => !agent.hidden)?.id ?? '',
  )
  const [creatingAgent, setCreatingAgent] = useState(false)
  const [inspectorAgentId, setInspectorAgentId] = useState<string | null>(() =>
    window.innerWidth / (appearance.uiScale / 100) >= 1120 ? selectedAgentId : null)
  const sidebar = useSidebarWidth(tab === 'agents' && Boolean(inspectorAgentId), appearance.uiScale / 100)
  const mobile = !DESKTOP && (sidebar.layoutWidth <= 900 || window.innerWidth <= 900)
  const [webPin, setWebPin] = useState(readWebPin)
  function saveWebPin(id: string) {
    setWebPin(id)
    sync({pin:id})
    try { localStorage.setItem(WEB_PIN_KEY, id) } catch { /* session only */ }
  }

  const [drawer, setDrawer] = useState(true)
  const expanded = mobile && (drawer || agents.length === 0) && tab === 'agents'
  const compact = !mobile && sidebar.compact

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
  const [chatModelPicks, setChatModelPicks] = useState<Record<string, ChatModel>>({})
  const [refreshingModels, setRefreshingModels] = useState(false)
  const [chatActionError, setChatActionError] = useState('')
  const [filePreview, setFilePreview] = useState<ChatAttachment>()
  const [openArtifact, setOpenArtifact] = useState<HtmlArtifact | null>(null)
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>(
    () => USE_DEMO ? demoConversations(new URLSearchParams(location.search).has('messages')) : {},
  )

  const [live, setLive] = useState(false)
  const [endpoint, setEndpoint] = useState<HermesEndpoint | null>(null)
  const [groupsTab, setGroupsTab] = useState(false)
  const [selectedGroup, setSelectedGroup] = useState('')
  const [editingGroup, setEditingGroup] = useState<AgentGroup | 'new' | null>(null)
  const groupServer = endpoint?.url === PROXY_URL ? PROXY_TARGET : endpoint?.url
  const groupData = useGroups(groupServer ?? 'demo', endpoint, threads, setThreads)
  const { groups } = groupData
  const activeGroup = groupsTab ? groups.find(group => group.id === selectedGroup) ?? groups[0] : undefined
  const members = activeGroup ? groupMembers(activeGroup, agents) : []
  const visibleId = groupsTab ? activeGroup?.id : selectedAgentId
  useEffect(() => { setEditingGroup(null) }, [visibleId, tab])
  const [agentMeta, setAgentMeta] = useState<Record<string, HermesSessionRecord>>({})
  const [profileModels, setProfileModels] = useState<Record<string, ChatModel>>({})
  const [agentSessionIds, setAgentSessionIds] = useState<Record<string, string>>({})
  const [agentSessionId, setAgentSessionId] = useState<string | null>(null)
  const resettingAgentSessions = useRef(new Set<string>())
  const [liveModels, setLiveModels] = useState<HermesModelOptions | null>(null)
  const [chatTurns, setChatTurns] = useState<Record<string, ChatTurn>>({})
  const [vaultPrompts, setVaultPrompts] = useState<VaultPrompt[]>([])
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([])
  const [liveSessions, setLiveSessions] = useState<Record<string, LiveSessionInfo>>({})
  const [callOpen, setCallOpen] = useState(false)
  const [historyLoading, setHistoryLoading] = useState<Record<string, boolean>>({})
  const [historyError, setHistoryError] = useState<{ id: string; message: string } | null>(null)

  const [serverUrl, setServerUrl] = useState(
    () => pairingKey ? DEFAULT_SERVER : readStoredConnection()?.url ?? (PROXY_URL || DEFAULT_SERVER),
  )
  const [token, setToken] = useState(
    () => pairingKey || (readStoredConnection()?.token ?? (PROXY_URL ? ENV_TOKEN : '')),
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
  const rosterRequest = useRef(0)
  const historyLoadedRef = useRef<Set<string>>(new Set())
  const startingThreads = useRef(new Set<string>())
  const mirroredSessions = useRef(new Map<string,number>())
  const turnsRef = useRef<Map<string, ChatTurn>>(new Map())
  const agentSessionOwnersRef = useRef<Record<string, string>>(
    readAgentSessionOwners(),
  )
  const eventHandlerRef = useRef<(params: unknown) => void>(() => {})
  const serverRequestHandlerRef = useRef<(request: HermesServerRequest) => void>(() => {})
  const liveSessionRefreshTimer = useRef(0)
  const activeViewRef = useRef<{ tab: AppTab; agentId: string | null }>({ tab: 'agents', agentId: null })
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
    writeStringMap(CHAT_DRAFTS_KEY, chatDrafts)
  }, [chatDrafts])

  useEffect(() => {
    writeUnreadAgents(unreadAgents)
  }, [unreadAgents])

  useEffect(() => {
    if (!DESKTOP) return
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
    setOpenArtifact(null)
  }, [visibleId, tab])

  useEffect(() => {
    setAgentSessionId(agentSessionIds[selectedAgentId] ?? null)
  }, [selectedAgentId, agentSessionIds])

  useEffect(() => {
    if (tab !== 'agents' || expanded) return
    const clearActiveAgentUnread = () => {
      if (document.hidden) return
      const id = visibleId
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
  }, [tab, visibleId, expanded])

  const selected = agents.find(agent => agent.id === selectedAgentId) ??
    agents.find(agent => agent.pinned && !agent.hidden) ?? agents.find(agent => !agent.hidden) ?? agents[0]
  useEffect(() => {
    if (selected && selected.id !== selectedAgentId) setSelectedAgentId(selected.id)
  }, [selected?.id, selectedAgentId])
  // The empty state below renders no conversation and opens no session.
  const activeAgent = selected ?? AGENTS[0]
  activeViewRef.current = { tab, agentId: expanded ? null : visibleId ?? null }
  callOpenRef.current = callOpen
  const inspectedAgent =
    (!groupsTab && inspectorAgentId &&
      agents.find((agent) => agent.id === inspectorAgentId)) ||
    null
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
  const lastActivity = useMemo(() => Object.fromEntries(agents.map((agent) => {
    const session = agentMeta[agentSessionIds[agent.id]]
    const latest = threads[`agent:${agent.id}`]?.at(-1)
    return [agent.id, latest?.timestamp ?? session?.last_active ?? session?.started_at ?? undefined]
  })), [agents, threads, agentMeta, agentSessionIds])
  const threadKey = `agent:${activeAgent.id}`
  const agentSession = agentSessionId ? agentMeta[agentSessionId] : undefined
  const historyId = live && selected?.id === selectedAgentId && tab === 'agents' ? agentSessionId : null
  const historyKey = historyId && `${threadKey}:${historyId}`
  const threadMessages = threads[threadKey]
  const messages = useMemo(()=>cleanThread(threadMessages ?? []),[threadMessages])
  const agentSessionModel = agentSessionId ? chatModelPicks[agentSessionId]?.id : undefined
  const activeAgentProfileModel = live ? profileModels[profileForAgent(activeAgent)] : undefined
  const model = live
    ? activeAgentProfileModel?.id || agentSession?.model || agentSessionModel || liveModels?.model || 'hermes-agent'
    : chatModels[threadKey] ?? (activeAgent.local ? 'local/qwen3-8b' : 'hermes-agent')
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
    pinned: DESKTOP ? agent.pinned : agent.id === webPin,
    currentModel: currentModel(agent),
  }))

  function turnIsCurrent(turn: ChatTurn) {
    return turnsRef.current.get(turn.threadKey) === turn
  }

  function publishTurn(turn: ChatTurn) {
    if (!turnIsCurrent(turn)) return
    if (!turn.group) mirror.current(turn)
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
    const step = turn.group
    const decision = step?.routing ? leadDecision(step,turn.text) : undefined
    const delegated = status === 'Completed' && turn.stage !== 'Stopping' ? decision?.next : undefined
    const finalStep = step && !delegated && step.index === step.members.length - 1
    if (step) {
      options.restoreDraft = false
      if (turn.stage === 'Stopping' && status !== 'Failed') status = 'Stopped'
      if (decision || (step.routing && status !== 'Completed' && !streamGroupStep(step,turn.text))) {
        // Never render or persist the internal routing envelope.
        turn.segments = []
        turn.text = decision?.answer ?? ''
        if (decision?.invalid && status === 'Completed') {
          status = 'Failed'
          options.error = 'The lead could not assign the task. Please retry.'
        }
      }
      if (status === 'Stopped') options.error = 'Group task stopped.'
      if (!delegated && status === 'Completed' && !turn.text.trim() && !turn.previewPath) {
        status = 'Failed'
        options.error = 'No answer received. The group task stopped.'
      }
    }
    const receivedAt = performance.now()
    const replyTime = nowTime()
    const run = { status, durationMs: receivedAt - turn.startedAt }
    const errorOnly = Boolean(options.error && !turn.text && !turn.tools.length)
    const replies: ChatMessage[] = []
    const requestsLinks = (message: ChatMessage) =>
      message.blocks.some(block => block.kind === 'text' && wantsProductLinks(block.text))
    let linksOnly = requestsLinks(turn.userMessage)

    const appendAssistant = (
      id: string,
      blocks: MessageBlock[],
      error = false,
      images?: AgentImage[],
    ) => {
      const message: ChatMessage = {
        id,
        receivedAt,
        role: 'assistant',
        time: replyTime,
        timestamp: Date.now() / 1000,
        blocks,
        ...(images?.length ? { images } : {}),
        ...(error ? { error: true } : {}),
      }
      replies.push(message)
      return message
    }

    if (key.startsWith('agent:') && turn.segments.length) {
      let index = 0
      for (const segment of turn.segments) {
        if (segment.kind === 'user') {
          linksOnly = requestsLinks(segment.message)
          replies.push(segment.message)
          continue
        }
        if (segment.kind === 'activity') continue
        if (segment.kind === 'text' && !segment.text.trim()) continue
        if (segment.kind === 'text') {
          const content = contentFromText(segment.text, linksOnly)
          if (!content.blocks.length && !content.images.length && !content.handoff) continue
          const reply = appendAssistant(`${turn.userMessage.id}-reply-${index++}`, content.blocks, false, content.images)
          reply.handoff = content.handoff
          continue
        }
        appendAssistant(
          `${turn.userMessage.id}-reply-${index++}`,
          segment.kind === 'code'
            ? [{ kind: 'code', language: segment.language, code: segment.code }]
            : [{ kind: 'artifact', artifact: segment.artifact }],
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
      let images: AgentImage[] = []
      let index = 0
      const flushAssistant = () => {
        if (!blocks.length && !images.length) return
        const id = index === 0 ? turn.replyId : `${turn.replyId}-${index}`
        index += 1
        appendAssistant(id, blocks, false, images)
        blocks = []
        images = []
      }
      for (const segment of turn.segments) {
        if (segment.kind === 'user') {
          flushAssistant()
          linksOnly = requestsLinks(segment.message)
          replies.push(segment.message)
          continue
        }
        if (segment.kind === 'activity') {
          blocks.push(...segment.tools)
        } else if (segment.kind === 'text') {
          if (segment.text.trim()) {
            const content = contentFromText(segment.text, linksOnly)
            blocks.push(...content.blocks)
            images.push(...content.images)
          }
        } else if (segment.kind === 'code') {
          blocks.push({ kind: 'code', language: segment.language, code: segment.code })
        } else if (segment.kind === 'artifact') {
          blocks.push({ kind: 'artifact', artifact: segment.artifact })
        }
      }
      if (options.error) blocks.push({ kind: 'text', text: options.error })
      flushAssistant()
    } else {
      const blocks: MessageBlock[] = []
      const images: AgentImage[] = []
      if (turn.text.trim()) {
        const content = contentFromText(turn.text, linksOnly)
        blocks.push(...content.blocks)
        images.push(...content.images)
      }
      blocks.push(...turn.tools)
      if (options.error) blocks.push({ kind: 'text', text: options.error })
      appendAssistant(turn.replyId, blocks, errorOnly, images)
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
        timestamp: Date.now() / 1000,
        blocks: options.error ? [{ kind: 'text', text: options.error }] : [],
        error: errorOnly,
        run,
      })
    }

    if (turn.previewPath && !replies.some(reply => reply.blocks.some(block =>
      block.kind === 'artifact' && block.artifact.path === turn.previewPath))) {
      const path = turn.previewPath
      const name = path.split('/').pop()!
      replies.at(-1)!.blocks.push({ kind: 'artifact', artifact: { path, name, title: name, html: '' } })
    }
    if (step) {
      for (const message of replies) {
        for (const block of message.blocks) {
          if (block.kind === 'artifact' && block.artifact.path) block.artifact.sessionId = chatId
        }
        message.author = step.members[step.index].name
        message.authorProfile = turn.profile
        if (status === 'Completed' && (finalStep || step.mode === 'direct')) {
          message.groupParticipants = [...new Set(step.members.map(agent => agent.id))]
          const roles = decision?.roles ?? step.roleChanges
          if (roles && Object.keys(roles).length) message.groupRoles = roles
        }
      }
      if (turn.runtime) {
        runtimeRef.current.delete(chatId)
        reasoningRef.current.delete(turn.runtime)
        void gatewayRef.current?.request('session.close', {
          session_id: turn.runtime, profile: turn.profile,
        }, 8000).catch(() => undefined)
      }
    }
    if (live && (!step || finalStep || status !== 'Completed')) {
      if (status === 'Completed' && !callOpenRef.current) {
        playAgentReplySound()
      }
      const finishedAgentId = step ? key : key.startsWith('agent:') ? key.slice('agent:'.length) : null
      if (
        finishedAgentId &&
        status === 'Completed' &&
        replies.some(
          (message) =>
            message.role === 'assistant' &&
            (message.blocks.some(block => block.kind !== 'tool') || Boolean(message.images?.length)),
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

    // History, resumed streams and incoming agent messages are display-only.
    const last = replies.at(-1)
    const source = agents.find(agent => agent.id === turn.agentId)
    const request = turn.userMessage.blocks[0]
    const outgoing = last?.handoff
    if (outgoing && status === 'Completed' && source && turn.canDelegate && !turn.relay) {
      const explicit = request?.kind === 'text' && !turn.segments.some(segment => segment.kind === 'user')
      const task = explicit ? addressedTask(request.text, agents) : undefined
      // Only relay the user's own words, even when the model paraphrased them.
      if (task?.target.id === outgoing.to) outgoing.text = task.text
      outgoing.state = deliveryState(outgoing, source.id, agents, explicit ? request.text : '')
    }
    if (turn.relay) {
      const hasAnswer = replies.some(reply => reply.role === 'assistant' &&
        (reply.blocks.some(block => block.kind !== 'tool') || reply.images?.length))
      updateReceipt(turn.relay, receiptAfterTurn({
        completed: status === 'Completed',
        hasAnswer,
        accepted: Boolean(turn.accepted),
        uncertain: turn.dispatched && !options.restoreDraft,
      }))
    }
    const { restoreDraft } = options
    if (restoreDraft && !turn.relay) {
      const firstBlock = turn.userMessage.blocks[0]
      if (firstBlock?.kind === 'text') {
        setChatDrafts((current) => ({
          ...current,
          [chatId]: [firstBlock.text, current[chatId]].filter(Boolean).join('\n\n'),
        }))
      }
    }

    if (!step) mirror.current(turn,replies)
    if (live && key.startsWith('agent:')) syncHistory.current(key.slice(6))
    const helperFailed = !!step?.assignments && !finalStep && status === 'Failed' && turn.stage !== 'Stopping'
    if (step && (delegated || !publicStep(step))) {
      // Private notes go only to subsequent agents, including when a turn fails.
      replies.length = 0
      if (!helperFailed && status !== 'Completed') replies.push({
        id: turn.replyId, role: 'assistant', error: true, run,
        blocks: [{ kind: 'text', text: options.error || 'Group task stopped.' }],
      })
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
    if (outgoing?.state === 'sending' && source && last) deliverMessage(source, last.id, outgoing)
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
    if (delegated) {
      void startGroupStep(key, turn.userMessage, turn.files, delegated)
    } else if (step && (status === 'Completed' || helperFailed) && !finalStep) {
      void startGroupStep(key, turn.userMessage, turn.files, {
        ...step, index: step.index + 1,
        contributions: [...step.contributions, { name: step.members[step.index].name,
          text: helperFailed ? 'Assignment failed. No verified result.' : turn.text || turn.previewPath || '' }],
      })
    }
  }

  function resetAgentActivity() {
    startingThreads.current.clear()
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
    if (!snapshot.running || (mirroredSessions.current.get(chatId) ?? 0) > Date.now()) return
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
      submittedText: inflight?.user,
      ...(threadKey.startsWith('agent:')
        ? { agentId: threadKey.slice('agent:'.length) }
        : {}),
      ...(profile ? { profile, sessionProfile: profile } : {}),
      userMessage: {
        id: userId,
        timestamp: startedSeconds,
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
      executionGeneration: snapshot.execution_generation,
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
      chatId: agentSessionId ?? activeAgent.id,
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

  // Reattach to the original session only. A lost acknowledgement does not
  // tell us whether the server accepted the prompt, so never resubmit it.
  function recoverTurn(turn: ChatTurn) {
    const gateway = gatewayRef.current
    if (!gateway || !endpoint || !turnIsCurrent(turn) || turn.recovering) return
    turn.recovering = true
    const profile = turn.sessionProfile || turn.profile || agentProfileForSession(turn.chatId)
    const agentId = agentIdForTurn(turn)
    if (agentId) updateAgentStatus(agentId, 'connecting', false)
    const current = () => gatewayRef.current === gateway && turnIsCurrent(turn)
    let misses = 0

    const resume = async () => {
      if (!current()) return
      if (!navigator.onLine || document.hidden) {
        turn.timer = window.setTimeout(resume, 2000)
        return
      }
      try {
        const snapshot = await gateway.resumeSession<ResumeSnapshot>(turn.chatId, profile)
        if (!current()) return
        runtimeRef.current.set(turn.chatId, snapshot.session_id)
        const sameGeneration = turn.executionGeneration == null || snapshot.execution_generation == null ||
          snapshot.execution_generation === turn.executionGeneration
        if (snapshot.running && sameGeneration) {
          turn.runtime = snapshot.session_id
          turn.executionGeneration = snapshot.execution_generation ?? turn.executionGeneration
          const partial = snapshot.inflight?.assistant
          if (partial && partial.startsWith(turn.text)) appendTurnText(turn, partial.slice(turn.text.length))
          turn.recovering = false
          restoreApprovalsFromResume(snapshot, turn.chatId, turn.threadKey)
          if (agentId) updateAgentStatus(agentId, snapshot.pending_approval ? 'approval' : 'thinking')
          publishTurn(turn)
          return
        }

        // Completion may have been emitted while Safari was suspended.
        const history = await fetchHistory(endpoint, turn.chatId, profile)
        if (!current()) return
        const replies = storedReply(history.messages, turn.submittedText ?? '', turn.userMessage.timestamp ?? 0)
        if (replies.length) {
          turn.text = replies.join('\n\n')
          turn.segments = replies.map(text => ({kind:'text', text}))
          turn.canDelegate = false
          finishTurn(turn, 'Completed')
          void refreshRoster()
          return
        }
        // Give the database time to commit the final response.
        misses++
      } catch {
        if (!current()) return
        if (navigator.onLine && !document.hidden) misses++
      }
      if (misses >= 12) {
        finishTurn(turn, 'Failed', {error:'Could not confirm the response. Check the conversation before sending again.'})
        return
      }
      turn.timer = window.setTimeout(resume, Math.min(5000, 1000 + misses * 500))
    }
    turn.timer = window.setTimeout(resume, 500)
  }

  function handleGatewayEvent(raw: unknown) {
    const { type, payload = {}, session_id: sessionId, execution_generation } = raw as {
      execution_generation?: number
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
      if (live) {
        for (const active of turnsRef.current.values()) {
          if (active.dispatched) recoverTurn(active)
          else finishTurn(active, 'Failed', { error: 'Connection lost before sending.', restoreDraft: true })
        }
      }
      return
    }

    if (type === 'preview.open') {
      const owner = turn ?? [...turnsRef.current.values()].find(active =>
        active.chatId === payload.session_id || (active.runtime && active.runtime === payload.session_id))
      const path = htmlFilePath(payload.path ?? payload.file ?? payload.url)
      if (owner && path) owner.previewPath = path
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
          chatId: agentSessionId ?? activeAgent.id,
          threadKey,
        }
        addApprovalFromPayload(parsed, runtime, location)
      }
      return
    }

    if (!turn?.dispatched || !turn.runtime || turn.runtime !== sessionId) return

    const generation = execution_generation ?? payload.execution_generation
    if (typeof generation === 'number' && Number.isSafeInteger(generation) && type === 'message.start') {
      turn.executionGeneration = generation
    }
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
      const stopped = payload.status === 'interrupted' || (!payload.status && turn.stage === 'Stopping') ||
        (turn.group && ['stopped', 'cancelled', 'canceled'].includes(String(payload.status)))
      const error = typeof payload.failure_reason === 'string' ? payload.failure_reason :
        typeof payload.error === 'string' ? payload.error : undefined
      const status = stopped ? 'Stopped' : error || payload.status === 'error' || (turn.group && payload.status === 'failed') ? 'Failed' : 'Completed'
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
      gateway.onEvent((params) => { if (gatewayRef.current === gateway) eventHandlerRef.current(params) })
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
      .filter((profile) => (DESKTOP || isWebAgent(profile.name)) && !NON_AGENT_PROFILES.has(profile.name) && profile.name !== AGENT_PROFILE_NAME)
      .filter((profile) => !localIds.has(profile.name))
      .map((profile) => ({
        id: profile.name,
        ...profileIdentity(profile),
        greeting:
          profile.description?.trim() ||
          `Hermes profile ${profile.name} on the server.`,
        profile: profile.name,
        server: true,
        local: false,
        initialStatus: 'idle' as AgentStatus,
        mascot: profile.mobileDisplay?.mascot ?? mascotForProfile(profile.name),
        ...(profile.mobileDisplay && {
          role: profile.mobileDisplay.role,
          tagline: profile.mobileDisplay.role,
          avatar: profile.mobileDisplay.avatar,
          workMode: profile.mobileDisplay.workMode,
          hidden: profile.mobileDisplay.hidden,
        }),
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
            }
          : agent
      })
      const builtin = current.filter((agent) => agent.id === 'hermes')
      const local = current.filter((agent) => agent.local)
      const result = [
        ...(DESKTOP ? (builtin.length ? builtin : AGENTS) : []),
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
    sessionList: HermesSessionRecord[],
    profiles: HermesProfile[],
    source: HermesEndpoint,
  ) {
    applyServerProfiles(profiles)
    const agentProfiles = new Set([
      AGENT_PROFILE_NAME,
      ...profiles.filter((profile) => (DESKTOP || isWebAgent(profile.name)) && !NON_AGENT_PROFILES.has(profile.name)).map((profile) => profile.name),
    ])
    const nextAgentSessions = sessionList.filter((session) =>
      !session.hidden && !agentSessionOwnersRef.current[session.id]?.startsWith('group:') &&
      isUserSessionSource(session) && isAgentSession(session, agentProfiles))
    const nextAgentMeta = Object.fromEntries(nextAgentSessions.map((session) => [session.id, session]))
    setAgentMeta(nextAgentMeta)
    setSessionProfiles((current) => {
      const next = { ...current }
      for (const session of nextAgentSessions) {
        next[session.id] = session.profile_name || session.profile || AGENT_PROFILE_NAME
      }
      sessionProfilesRef.current = next
      writeStringMap(SESSION_PROFILES_KEY, next)
      return next
    })
    const latestAgentSessions: Record<string, string> = {}
    const latestAgentTimes: Record<string, number> = {}
    const sessionOwners = agentSessionOwnersRef.current
    for (const session of nextAgentSessions) {
      const profile = session.profile_name || session.profile || AGENT_PROFILE_NAME
      const ownedBy =
        profile === AGENT_PROFILE_NAME ? sessionOwners[session.id] : undefined
      const sessionTime = session.last_active ?? session.started_at ?? 0
      const agentId = ownedBy || agentIdForProfile(profile)
      if (!DESKTOP && !isWebAgent(agentId)) continue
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
        if (nextAgentMeta[context.active]) latestAgentSessions[agentId] = context.active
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
    return { agentSessions: latestAgentSessions }
  }

  async function fetchAgentSessions(
    source: HermesEndpoint,
    profiles: HermesProfile[],
  ): Promise<HermesSessionRecord[]> {
    const names = new Set([
      AGENT_PROFILE_NAME,
      ...profiles
        .filter((profile) => (DESKTOP || isWebAgent(profile.name)) && !NON_AGENT_PROFILES.has(profile.name))
        .map((profile) => profile.name),
    ])
    if (!DESKTOP) names.delete(AGENT_PROFILE_NAME)
    const lists = await Promise.all(
      [...names].map((name) =>
        fetchSessions(source, 100, name)
          .then((list) => ({ sessions: list.sessions.map((session) => ({
            ...session, profile_name: session.profile_name || session.profile || name,
          })) }))
          .catch(() => ({ sessions: [] })),
      ),
    )
    return lists.flatMap((list) => list.sessions)
  }

  const [remoteTurns, setRemoteTurns] = useState<Record<string,string>>({})
  const peerTurns = useRef(new Map<string,{id:string; at:number; session:string; started:number}>())
  function clearPeer(key:string) {
    if (!peerTurns.current.delete(key)) return
    setRemoteTurns(prev=>{const next={...prev}; delete next[key]; return next})
  }

  const syncHistory = useTranscriptSync(live ? endpoint : null, agentSessionIds, activeViewRef.current.agentId,
    async (id, session, current) => {
      const key = 'agent:'+id
      const label = key+':'+session
      if (!endpoint || !historyLoadedRef.current.has(label)) return false
      const local = turnsRef.current.get(key)
      if (local && (!local.dispatched || !local.userMessage.timestamp)) return false
      const profile = agentProfileForSession(session)
      if (profile !== id) return true
      const peer = peerTurns.current.get(key)
      // Do not replace an in-progress stream with a partial database snapshot.
      if (peer && Date.now()-peer.at < 5000) return false
      if (local || peer) {
        // Check the tail first: a long tool run may produce many megabytes.
        const tail = await fetchHistory(endpoint,session,profile,1)
        if (!current() || local!==turnsRef.current.get(key) || peer!==peerTurns.current.get(key)) return false
        const last=tail.messages.at(-1)
        const started=local?.userMessage.timestamp ?? peer?.started ?? 0
        if (!last || last.role!=='assistant' || !textFromContent(last.content).trim() ||
            (Array.isArray(last.tool_calls) ? last.tool_calls.length : last.tool_calls) ||
            (last.timestamp??0)<started) return false
        if (local) {
          const snapshot=await ensureGateway().resumeSession<ResumeSnapshot>(session,profile)
          if (snapshot.running || !current() || !turnIsCurrent(local)) return false
        }
      }
      const [history,...older]=await Promise.all([fetchHistory(endpoint,session,profile),
        ...archivedAgentHistory(endpoint,id,session,profile)])
      if (!current() || local!==turnsRef.current.get(key) || peer!==peerTurns.current.get(key) ||
          older.some(item=>!item) || !history.messages.length) return false
      if (local) {
        // The socket missed message.complete. Retire only this exact turn,
        // without replaying the prompt or triggering any handoff twice.
        const raw=local.userMessage.blocks.find(b=>b.kind==='text')?.text
        const prompt=raw ? cleanUserMessageText({}, raw) : ''
        const confirmed=history.messages.some(m=>m.role==='user' &&
          (m.timestamp??0) >= local.userMessage.timestamp!-3 &&
          (!prompt || cleanUserMessageText(m,textFromContent(m.content)).startsWith(prompt)))
        if (!confirmed) return false
        window.clearTimeout(local.timer)
        turnsRef.current.delete(key)
        setChatTurns(prev=>{const next={...prev}; delete next[key]; return next})
        updateAgentStatus(id,'done')
      }
      if (peer) {
        clearPeer(key)
        mirroredSessions.current.delete(session)
      }
      const saved = withCallSummaries(key,[
        ...older.flatMap(item=>item ? mapHistory(item.messages) : []),
        ...mapHistory(history.messages),
      ])
      historyLoadedRef.current.add(label)
      setThreads(prev=>{
        if (!current() || turnsRef.current.has(key) || peerTurns.current.has(key)) return prev
        return {...prev,[key]:reconcileHistory(saved,prev[key]??[])}
      })
      return true
    })
  const mirror = useMessageSync(live ? endpoint : null, ({key,session,user,text,replies,steps,followupFor}) => {
    const id = key.slice(6)
    if(user.id.startsWith('resume-')) return
    const label = key + ':' + session
    const observer = turnsRef.current.get(key)
    if (followupFor) {
      // The other device steered our running job. Attach it exactly once.
      if (observer?.userMessage.id===followupFor && observer.chatId===session &&
          !observer.segments.some(s=>s.kind==='user' && s.message.id===user.id)) {
        observer.segments=[...observer.segments,{kind:'user',message:user}]
        publishTurn(observer)
      }
      syncHistory.current(id)
      return
    }
    const peer=peerTurns.current.get(key)
    if (peer && peer.id!==user.id && (user.timestamp??0)<peer.started) {
      syncHistory.current(id)
      return
    }
    if (replies) {
      clearPeer(key)
    } else {
      peerTurns.current.set(key,{id:user.id, at:Date.now(), session, started:user.timestamp??0})
      if (peer?.id!==user.id) setRemoteTurns(prev=>({...prev,[key]:user.id}))
    }
    mirroredSessions.current.set(session,Date.now()+(replies ? 3000 : 600000))
    if(observer?.chatId===session && observer.userMessage.id.startsWith('resume-')){
      turnsRef.current.delete(key)
      setChatTurns(prev=>{const next={...prev};delete next[key];return next})
      updateAgentStatus(id,'idle')
    }
    setAgentSessionIds(prev => prev[id] === session ? prev : {...prev,[id]:session})
    const response:ChatMessage[] = replies ?? []
    if (!replies) {
      for (const step of steps ?? [{kind:'text' as const,text}]) {
        if (step.kind==='user') response.push(step.message)
        else if (step.text.trim()) {
          const content=contentFromText(step.text,false)
          response.push({id:user.id+'-stream-'+response.length,role:'assistant',blocks:content.blocks,images:content.images})
        }
      }
    }
    setThreads(current => {
      const thread = current[key] ?? []
      return {...current,[key]:mergeTurn(thread,user,response)}
    })
    if (replies || !peer) syncHistory.current(id)
    if (!historyLoadedRef.current.has(label) && endpoint) {
      historyLoadedRef.current.add(label)
      Promise.all([fetchHistory(endpoint,session,id),...archivedAgentHistory(endpoint,id,session,id)])
        .then(([history,...earlier]) => {
          const prior = [...earlier.flatMap(item=>item ? mapHistory(item.messages) : []),...precedingHistory(mapHistory(history.messages),user)]
          setThreads(current=>{
            const thread=current[key] ?? []
            if(thread[0]?.id!==user.id) return current
            return {...current,[key]:[...prior,...thread]}
          })
        }).catch(()=>historyLoadedRef.current.delete(label))
    }
  })
  const sync = useAgentSync(live ? endpoint : null, (state, refresh) => {
    const overrides = readAgentOverrides()
    for (const [id, fields] of Object.entries(state.agents)) {
      if (sharedAgent(id)) overrides[id] = { ...overrides[id], ...fields }
    }
    if (state.pin !== null) {
      for (const id of new Set([...Object.keys(overrides), ...agents.map(agent => agent.id)])) {
        if (sharedAgent(id)) overrides[id] = { ...overrides[id], pinned: state.pin === id }
      }
      setWebPin(state.pin)
      try { localStorage.setItem(WEB_PIN_KEY, state.pin) } catch { /* session only */ }
    }
    writeAgentOverrides(overrides)
    if (state.order.length) writeAgentOrder([...readAgentOrder().filter(id => !sharedAgent(id)), ...state.order])
    const removed = new Set(state.removed)
    if (readLocalAgents().some(a => removed.has(a.id))) writeLocalAgents(readLocalAgents().filter(a => !removed.has(a.id)))
    setAgents(current => applyAgentOrder(applyAgentOverrides(current.filter(a => !removed.has(a.id)), overrides)))
    if (refresh) void refreshRoster()
  })

  async function refreshRoster(targetEndpoint?: HermesEndpoint | null) {
    const source = targetEndpoint ?? endpoint
    if (!source) return
    const gateway = gatewayRef.current
    const requestId = ++rosterRequest.current
    try {
      const profileList = await fetchProfiles(source)
      const agentSessions = await fetchAgentSessions(source, profileList.profiles)
      if (gatewayRef.current === gateway && rosterRequest.current === requestId) {
        applyRoster(agentSessions, profileList.profiles, source)
      }
    } catch {
      /* keep the current sidebar */
    }
  }

  async function preloadWorkspace(
    source: HermesEndpoint,
    roster: {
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
      const [agentSessionList, models] = await Promise.all([
        fetchAgentSessions(next, profileList.profiles),
        fetchModelOptions(next).catch(() => null),
      ])

      gatewayRef.current?.close()
      const gateway = new HermesGateway(next)
      gateway.onEvent((params) => { if (gatewayRef.current === gateway) eventHandlerRef.current(params) })
      gateway.onServerRequest((request) => {
        if (gatewayRef.current === gateway) serverRequestHandlerRef.current(request)
      })
      gatewayRef.current = gateway
      runtimeRef.current = new Map()
      reasoningRef.current.clear()
      historyLoadedRef.current = new Set()
      setVaultPrompts([])
      setApprovals([])
      setLiveSessions({})
      for (const active of turnsRef.current.values()) {
        window.clearTimeout(active.timer)
      }
      turnsRef.current.clear()
      mirroredSessions.current.clear()
      peerTurns.current.clear()
      setRemoteTurns({})
      setChatTurns({})
      setHistoryLoading({})
      setChatModelPicks({})
      setAgents(storedAgents())
      if (!DESKTOP) {
        setThreads({})
        setOpenArtifact(null)
        setInspectorAgentId(null)
      }
      setAgentMeta({})
      setAgentSessionIds({})
      setAgentSessionId(null)
      resetAgentActivity()
      setRefreshingModels(false)

      setEditingGroup(null)
      setGroupsTab(false)
      setEndpoint(next)
      setServerUrl(url)
      setToken(workingToken)
      setLiveModels(models)
      setLive(true)
      const roster = applyRoster(agentSessionList, profileList.profiles, next)
      setConnection({
        kind: 'ok',
        detail: `Gateway ${tested.version} · ${tested.sessions} sessions`,
      })

      if (options.preload) {
        options.onPhase?.('Loading agents')
        await preloadWorkspace(
          next,
          roster,
          agentSessionList,
          options.onProgress,
        )
      }

      // Keep the agent-only profile in place without delaying the first paint.
      if (DESKTOP) void ensureAgentProfile(next)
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
    if (USE_DEMO) {
      finishBoot()
      return
    }
    bootedRef.current = true
    const bootWasSettings = tab === 'settings'
    const leaveSettings = () => {
      if (bootWasSettings) setTab('agents')
    }
    const onPhase = (phase: string) => setBootPhase(phase)
    const onProgress = (done: number, total: number) => {
      setBootProgress({ done, total })
      if (total > 0) setBootDetail(`${done} of ${total} agents`)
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
        preload: true,
        onPhase,
        onProgress,
      }).then(complete)
    } else if (PROXY_URL) {
      void connectLive(
        { url: PROXY_URL, token: ENV_TOKEN },
        { preload: true, onPhase, onProgress },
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
    if (!endpoint || !historyId || !historyKey) return
    if (historyLoadedRef.current.has(historyKey)) return
    let cancelled = false
    setHistoryError(null)
    setHistoryLoading((current) =>
      current[historyKey] ? current : { ...current, [historyKey]: true },
    )

    const profile = agentProfileForSession(historyId)
    const archived = archivedAgentHistory(endpoint, activeAgent.id, historyId, profile)
    Promise.all([fetchHistory(endpoint, historyId, profile), ...archived])
      .then(([history, ...earlier]) => {
        if (cancelled || historyLoadedRef.current.has(historyKey)) return
        historyLoadedRef.current.add(historyKey)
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
  }, [endpoint, historyId, historyKey, threadKey])

  useEffect(() => {
    if (!live || tab !== 'agents' || !endpoint || !agentSessionId) return
    let cancelled = false
    const gateway = ensureGateway()
    const agentProfile = agentProfileForSession(agentSessionId)
    gateway
      .resumeSession<ResumeSnapshot>(agentSessionId, agentProfile)
      .then((result) => {
        if (cancelled || gatewayRef.current !== gateway) return
        runtimeRef.current.set(agentSessionId, result.session_id)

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

  function openSettings() {
    setSettingsAgentProfile(undefined)
    changeTab('settings')
  }

  function changeTab(next: AppTab) {
    setDrawer(next === 'agents')
    setTab(next)
    if (next === 'agents' && live) void refreshRoster()
  }

  function openInspector(id: string) {
    setDrawer(false)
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
    setDrawer(false)
    setGroupsTab(false)
    setUnreadAgents((current) => {
      if (!current[id]) return current
      const next = { ...current }
      delete next[id]
      return next
    })
    setSelectedAgentId(id)
    setTab('agents')
    if (mobile) setInspectorAgentId(null)
    else if (inspectorAgentId) openInspector(id)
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
      sync({order:next.map(agent => agent.id).filter(sharedAgent)})
      return next
    })
  }

  function editAgentFromSidebar(id: string) {
    setSelectedAgentId(id)
    setTab('agents')
    openInspector(id)
  }

  function updateAgent(id: string, patch: Partial<Agent>) {
    setAgents((current) =>
      current.map((agent) =>
        agent.id === id ? { ...agent, ...patch } : agent,
      ),
    )
    rememberAgentOverride(id, patch)
    if (patch.pinned !== undefined) sync({id, pin:patch.pinned ? id : ''})
    else sync({id, patch:{ ...patch, ...('avatar' in patch ? {avatar:patch.avatar ?? null} : {}) }})
  }

  async function changeAgentWorkMode(id: string, workMode: AgentWorkMode) {
    const agent = agents.find((item) => item.id === id)
    if (!agent) return
    if (live && endpoint) {
      const profile = profileForAgent(agent)
      if (agent.local && !profileModels[profile]) await provisionNamedAgent(endpoint, profile, agent.name, agent.role)
      const session = agentSessionIds[id]
      if (session) {
        const gateway = ensureGateway()
        const runtime = await getChatRuntime(gateway, session, profile)
        await setAgentProfileMode(gateway, profile, workMode, runtime)
        reasoningRef.current.delete(runtime)
      }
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
      sync({id, patch:{hidden:false}})
      return
    }

    if (agents.filter((agent) => !agent.hidden).length <= 1) return
    if (!DESKTOP && webPin === id) saveWebPin('')

    setAgents((current) =>
      current.map((agent) =>
        agent.id === id ? { ...agent, hidden: true } : agent,
      ),
    )
    rememberAgentOverride(id, { hidden: true })
    sync({id, patch:{hidden:true}})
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

    if (!DESKTOP && webPin === id) saveWebPin('')
    setAgents(nextAgents)
    sync({id,remove:true})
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
    setChatDrafts((current) => {
      if (!(key in current)) return current
      const next = { ...current }
      delete next[key]
      return next
    })
    startingThreads.current.delete(key)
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
    if (!USE_DEMO && (!live || !endpoint)) throw new Error('Connect to Hermes before creating an agent.')
    if (live && endpoint) {
      const gateway = ensureGateway()
      const created = await provisionDesktopAgent(endpoint, gateway, id, input.name, input.role, input.model, input.workMode)
      if (gateway !== gatewayRef.current) throw new Error('The active gateway changed.')
      const session = created.stored_session_id
      rememberAgentSession(session, id)
      runtimeRef.current.set(session, created.session_id)
      const profiles = { ...sessionProfilesRef.current, [session]: id }
      sessionProfilesRef.current = profiles
      setSessionProfiles(profiles)
      writeStringMap(SESSION_PROFILES_KEY, profiles)
      setAgentSessionIds(current => ({ ...current, [id]: session }))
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
    sync({id, roster:true, patch:{name:agent.name, role:agent.role, mascot:agent.mascot, workMode:agent.workMode}})
    setAgentActivity((current) => ({ ...current, [id]: { status: 'idle' } }))
    setSelectedAgentId(id)
    setCreatingAgent(false)
    setTab('agents')
    openInspector(id)
    if (live && endpoint) void refreshRoster(endpoint)
  }

  async function applyAgentProfileModel(profile: string, choice: ChatModel) {
    setProfileModels((current) => ({ ...current, [profile]: choice }))
    if (!live || !endpoint) return
    sync({roster:true})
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

  function openAttachment(item: ChatAttachment) {
    setFilePreview(item)
  }

  function setChatDraft(id: string, value: string) {
    setChatDrafts((current) => {
      if (value) return { ...current, [id]: value }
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
    const profile = profileOverride ?? agentProfileForSession(chatId)
    const result = await gateway.resumeSession<ResumeSnapshot>(chatId, profile)
    if (gatewayRef.current !== gateway) throw new Error('The active gateway changed.')
    runtimeRef.current.set(chatId, result.session_id)

    const ownerId =
      agentSessionOwnersRef.current[chatId] ??
      Object.entries(agentSessionIds).find(([, sessionId]) => sessionId === chatId)?.[0]
    const threadKey = threadKeyOverride ?? (ownerId ? `agent:${ownerId}` : `chat:${chatId}`)
    if (result.running && turnsRef.current.get(threadKey)?.relay) {
      throw new Error('Агент уже выполняет другое поручение.')
    }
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
        source: 'gui',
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

  /** Hide the project and its chats before the server confirms the delete. */

  /** Drop a chat from the UI immediately; the server catches up afterwards. */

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
    // A final event may include an attachment absent from the streamed deltas.
    if (PRODUCT_FENCE.test(text) || MESSAGE_FENCE.test(text)) {
      const last = turn.segments.at(-1)
      if (last?.kind === 'text' && (PRODUCT_FENCE.test(last.text) || MESSAGE_FENCE.test(last.text) || text.startsWith(last.text.trim()))) {
        turn.segments = [...turn.segments.slice(0, -1), { kind: 'text', text }]
      } else {
        turn.segments = [...turn.segments, { kind: 'text', text }]
      }
      return
    }
    const streamed = turn.segments.filter(segment=>segment.kind==='text')
    if (streamed.length) {
      const last = turn.segments.at(-1)
      if (last?.kind === 'text' && /\.html?\b/i.test(text) && last.text !== text &&
          parseHtmlArtifacts(text).some(part => part.kind === 'artifact' && part.artifact.path)) {
        turn.segments = [...turn.segments.slice(0, -1), { kind: 'text', text }]
        return
      }
      // A completion following a tool or correction may contain a new
      // answer even if an earlier progress report was already streamed.
      if (last?.kind==='text' || streamed.some(s=>s.text.trim()===text.trim()) ||
          streamed.map(s=>s.text).join('').trim()===text.trim()) return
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
    target = activeAgent,
    relay?: Relay,
  ): ChatTurn {
    const userMessageId = 'local-' + crypto.randomUUID()
    const turn: ChatTurn = {
      chatId,
      threadKey,
      replyId: userMessageId + '-reply',
      relay,
      canDelegate: !relay,
      userMessage: {
        id: userMessageId,
        fromAgent: relay?.from,
        timestamp: Date.now() / 1000,
        role: 'user',
        blocks: text ? [{ kind: 'text', text }] : [],
        attachments: toChatAttachments(files),
        replyTo,
      },
      files,
      orchestrating: currentModel(target)?.provider === ORCHESTRATOR_PROVIDER,
      text: '',
      tools: [],
      segments: [],
      startedAt: performance.now(),
      stage: 'Preparing',
      dispatched: false,
    }
    // Reactions belong to agent conversations, not to the regular chat list.
    turn.reaction = !relay
      ? assistantReactionFor(text, turn.userMessage.id) ?? undefined
      : undefined
    if (turn.reaction) {
      const hint = turn.reaction
      const timer = window.setTimeout(() => {
        setMessageReaction(turn.userMessage.id, { emoji: hint.emoji, by: 'assistant' })
      }, 850)
      timers.current.push(timer)
    }
    if (!relay) setChatDraft(chatId, '')
    const visible = relay ? { ...turn.userMessage, ...visibleRequest(text, relay.from) } : turn.userMessage
    setThreads((current) => ({ ...current, [threadKey]: [...(current[threadKey] ?? []), visible] }))
    turnsRef.current.set(turn.threadKey, turn)
    publishTurn(turn)
    return turn
  }

  async function sendLiveTurn(turn: ChatTurn, text: string) {
    const gateway = ensureGateway()
    const statusAgentId = agentIdForTurn(turn)
    if (statusAgentId) updateAgentStatus(statusAgentId, 'thinking')
    const stagedImages: string[] = []
    function checkTurn() {
      if (!turnIsCurrent(turn) || turn.stage === 'Stopping') throw new Error('Send stopped.')
    }

    try {
      const runtime = turn.runtime ?? await getChatRuntime(gateway, turn.chatId, turn.profile, turn.threadKey)
      turn.runtime = runtime
      turn.sessionProfile = turn.profile || agentProfileForSession(turn.chatId)
      checkTurn()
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
      publishTurn(turn)
      const promptText = [text || 'Please review the attached files.', ...references].join('\n\n')
      const prompt = turn.threadKey.startsWith('agent:')
        ? withHtmlArtifactRule(promptText, productSkill,
          [messageInstructions(teamSkill, agents, turn.agentId ?? '', turn.relay?.from),
            !turn.relay && turn.agentId ? recentGroupWork(turn.agentId, groups, threads) : ''].filter(Boolean).join('\n'))
        : turn.group && turn.group.mode !== 'direct' && turn.group.index === turn.group.members.length - 1
          ? withHtmlArtifactRule(promptText, productSkill) : promptText
      turn.submittedText = promptText
      turn.dispatched = true
      const result = await gateway.request<{ voice_stopped?: boolean; execution_generation?: number }>('prompt.submit', {
        session_id: runtime,
        text: prompt,
        ...(sessionProfile !== 'default' ? { profile: sessionProfile } : {}),
      })
      if (turn.relay && turnIsCurrent(turn)) {
        turn.accepted = true
        updateReceipt(turn.relay, 'delivered')
      }
      if (typeof result?.execution_generation === 'number') turn.executionGeneration ??= result.execution_generation
      if (result?.voice_stopped) finishTurn(turn, 'Stopped')
    } catch (error) {
      if (!turnIsCurrent(turn)) return
      const message = describeHermesError(error)
      const unknownDelivery = turn.dispatched && /did not answer|socket closed/i.test(message)
      if (unknownDelivery) {
        recoverTurn(turn)
        return
      }
      if (turn.runtime) {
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
        restoreDraft: true,
      })
    }
  }

  async function steerTurn(threadKey: string, text: string, replyTo?: MessageQuote) {
    const trimmed = text.trim()
    const turn = turnsRef.current.get(threadKey)
    const peer=peerTurns.current.get(threadKey)
    if (!turn && peer && trimmed && live) {
      // A second prompt.submit would create a competing turn for this runtime.
      // Bind the correction to the generation confirmed by the gateway instead.
      const gateway=ensureGateway()
      const profile=threadKey.slice(6)
      const snapshot=await gateway.resumeSession<ResumeSnapshot>(peer.session,profile)
      if (gateway!==gatewayRef.current || peerTurns.current.get(threadKey)?.id!==peer.id) return false
      if (!snapshot.running) {
        clearPeer(threadKey)
        syncHistory.current(profile)
        return false
      }
      const result=await gateway.steerSession(snapshot.session_id,profile,trimmed,snapshot.execution_generation)
      if (result?.status!=='queued' && result?.status!=='redirected') return false
      const userMessage:ChatMessage={
        id:'steer-'+crypto.randomUUID(),role:'user',timestamp:Date.now()/1000,
        blocks:[{kind:'text',text:trimmed}],replyTo,
      }
      mirror.current({threadKey,chatId:peer.session,userMessage,text:'',followupFor:peer.id},[])
      setThreads(prev=>({...prev,[threadKey]:[...(prev[threadKey]??[]),userMessage]}))
      syncHistory.current(profile)
      return true
    }
    if (!trimmed || !turn || turn.stage === 'Stopping') return false
    if (live && (!turn.runtime || !turn.dispatched)) return false
    const messageId = `steer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const userMessage: ChatMessage = {
      id: messageId,
      receivedAt: performance.now(),
      role: 'user',
      time: nowTime(),
      timestamp: Date.now() / 1000,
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
      const result = await gateway.steerSession(turn.runtime!, turn.sessionProfile, trimmed, turn.executionGeneration)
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
    const callProfile = profileForAgent(activeAgent)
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
        source: 'gui',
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

  function markPending(key: string, active: boolean) {
    if (active) startingThreads.current.add(key)
    else startingThreads.current.delete(key)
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
    agent: Agent,
    text: string,
    key: string,
    replyTo?: MessageQuote,
    files: File[] = [],
    relay?: Relay,
  ) {
    if (!endpoint) {
      setChatActionError('No server is connected.')
      return
    }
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
        source: 'gui',
        ...(profileName !== 'default' ? { profile: profileName } : {}),
        reasoning,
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
      if (activeViewRef.current.agentId === agent.id) setAgentSessionId(id)

      const turn = beginTurn(id, text, files, key, replyTo, agent, relay)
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
      if (relay) updateReceipt(relay, 'failed')
      else setChatActionError(describeHermesError(error))
    }
  }

  function startLiveAgentTurn(agent: Agent, text: string, files: File[], replyTo?: MessageQuote, relay?: Relay) {
    const key = 'agent:' + agent.id
    const profile = profileForAgent(agent)
    const sessionId = agentSessionIds[agent.id]
    if (sessionId && agentProfileForSession(sessionId) === profile) {
      rememberAgentSession(sessionId, agent.id)
      const turn = beginTurn(sessionId, text, files, key, replyTo, agent, relay)
      turn.profile = profile
      turn.agentId = agent.id
      turn.reasoning = agentReasoning(agent.workMode, text, agent.name, Boolean(replyTo || files.length))
      void sendLiveTurn(turn, text)
    } else {
      void startAgentProfileTurn(agent, text, key, replyTo, files, relay)
    }
  }

  function updateReceipt(relay: Relay, state: Delivery) {
    const key = 'agent:' + relay.from.id
    setThreads(current => {
      if (!current[key]) return current
      return { ...current, [key]: current[key].map(item =>
        item.id === relay.receiptId && item.handoff
          ? { ...item, handoff: { ...item.handoff, state } }
          : item) }
    })
  }

  function deliverMessage(from: Agent, receiptId: string, message: AgentMessage) {
    const relay = { from: { id: from.id, name: from.name }, receiptId }
    const target = agents.find(agent => agent.id === message.to)
    if (!target || target.id === from.id || (!live && !opensDemo())) {
      updateReceipt(relay, 'unavailable')
      return
    }
    const key = 'agent:' + target.id
    const sessionId = agentSessionIds[target.id]
    const activity = liveSessions[sessionId]?.status
    if (turnsRef.current.has(key) || peerTurns.current.has(key) || startingThreads.current.has(key) ||
        voiceCallThreadKeyRef.current === key || resettingAgentSessions.current.has(sessionId) ||
        (activity && !['idle', 'ready'].includes(activity))) {
      updateReceipt(relay, 'busy')
      return
    }
    if (live) {
      updateReceipt(relay, 'sending')
      startLiveAgentTurn(target, message.text, [], undefined, relay)
      return
    }

    // Only the explicit browser demo simulates an inbox and a reply.
    const incoming: ChatMessage = {
      id: receiptId + '-in', role: 'user', timestamp: Date.now() / 1000,
      ...visibleRequest(message.text, relay.from),
    }
    const response: ChatMessage = /куфар|kufar|pixel/i.test(message.text)
      ? demoProducts(receiptId + '-answer', wantsProductLinks(message.text))
      : { id: receiptId + '-answer', role: 'assistant', timestamp: Date.now() / 1000,
          blocks: [{ kind: 'text', text: 'Получил сообщение от [@' + from.name + '](#agent:' + from.id + ').' }] }
    setThreads(current => ({ ...current, [key]: [...(current[key] ?? []), incoming, response] }))
    setUnreadAgents(current => ({ ...current, [target.id]: true }))
    updateReceipt(relay, 'answered')
  }

  function sendGroup(text: string, replyTo?: MessageQuote, files: File[] = []) {
    if (!activeGroup || !live || !endpoint || !groupData.ready || members.length !== activeGroup.members.length ||
        turnsRef.current.has(activeGroup.id) || (!text && !files.length)) return
    const key = activeGroup.id
    const userMessage: ChatMessage = {
      id: key + '-u-' + crypto.randomUUID(), role: 'user', timestamp: Date.now() / 1000,
      blocks: text ? [{ kind: 'text', text }] : [], replyTo, attachments: toChatAttachments(files),
    }
    setThreads(current => ({ ...current, [key]: [...(current[key] ?? []), userMessage] }))
    void startGroupStep(key, userMessage, files, {
      ...groupPlan(activeGroup, members, text, threads[key]), index: 0, context: groupHistory(threads[key] ?? []), contributions: [],
      task: replyTo ? 'Quoted message: ' + JSON.stringify(replyTo.excerpt) + '\n\n' + text : text,
    })
  }

  async function startGroupStep(key: string, userMessage: ChatMessage, files: File[], step: GroupStep) {
    if (!endpoint) return
    const member = step.members[step.index]
    const profile = profileForAgent(member)
    const turn: ChatTurn = {
      group: step, threadKey: key, chatId: key, agentId: member.id, profile, userMessage, files,
      replyId: userMessage.id + '-member-' + step.index, startedAt: performance.now(),
      stage: 'Preparing', dispatched: false, orchestrating: false, text: '', tools: [], segments: [],
    }
    turnsRef.current.set(key, turn)
    publishTurn(turn)
    try {
      const gateway = ensureGateway()
      if (profile === AGENT_PROFILE_NAME) await ensureAgentProfile(endpoint)
      else if (member.local && !profileModels[profile]) await provisionNamedAgent(endpoint, profile, member.name, member.role)
      if (!turnIsCurrent(turn)) return
      // Each member works in a fresh session, separate from their personal chat.
      const created = await gateway.request<{ session_id: string; stored_session_id: string }>('session.create', {
        // Like a voice call, a group step must stay out of the personal session list.
        source: 'gui', hidden: true, profile,
        reasoning: agentReasoning(member.workMode, step.task, member.name, !!files.length),
      })
      if (gatewayRef.current !== gateway) return
      rememberAgentSession(created.stored_session_id, key)
      if (!turnIsCurrent(turn)) {
        void gateway.request('session.close', { session_id: created.session_id, profile }, 8000).catch(() => undefined)
        return
      }
      turn.chatId = created.stored_session_id
      turn.runtime = created.session_id
      await sendLiveTurn(turn, groupPrompt(step))
    } catch (error) {
      finishTurn(turn, 'Failed', { error: describeHermesError(error) })
    }
  }

  async function stopGroup(key: string) {
    const turn = turnsRef.current.get(key)
    if (!turn?.group || turn.stage === 'Stopping') return
    turn.stage = 'Stopping'
    publishTurn(turn)
    try {
      if (turn.dispatched && turn.runtime) {
        await ensureGateway().request('session.interrupt', { session_id: turn.runtime, profile: turn.profile }, 6000)
      }
      finishTurn(turn, 'Stopped')
    } catch (error) {
      finishTurn(turn, 'Failed', { error: 'Could not confirm cancellation. ' + describeHermesError(error) })
    }
  }

  function sendAgent(text: string, replyTo?: MessageQuote, files: File[] = []) {
    const key = threadKey
    if (!live && !USE_DEMO) return
    if (live) {
      if (turnsRef.current.has(key) || startingThreads.current.has(key) || pendingKeys[key]) return
      if (!text && !files.length) return
      setChatActionError('')
      if (resettingAgentSessions.current.has(agentSessionIds[activeAgent.id])) return
      startLiveAgentTurn(activeAgent, text, files, replyTo)
      return
    }
    const { id: statusAgentId, name: replyName } = activeAgent
    const userMessage: ChatMessage = {
      id: key + '-u-' + Date.now(),
      timestamp: Date.now() / 1000,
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

    const task = opensDemo() && addressedTask(text, agents)
    if (task) {
      const mention = '[@' + task.target.name + '](#agent:' + task.target.id + ')'
      const content = contentFromText([
        'Передаю поручение ' + mention + '.',
        '```hermes-message', JSON.stringify({ to: task.target.id, text: task.text }), '```',
      ].join('\n'), false)
      const reply: ChatMessage = {
        id: userMessage.id + '-reply', role: 'assistant', timestamp: Date.now() / 1000, ...content,
      }
      setThreads(current => ({ ...current, [key]: [...(current[key] ?? []), reply] }))
      markPending(key, false)
      updateAgentStatus(statusAgentId, 'done')
      if (content.handoff) deliverMessage(activeAgent, reply.id, content.handoff)
      return
    }

    if (opensDemo() && (wantsProductLinks(text) || /куфар|kufar|карточк|товар|pixel|product/i.test(text))) {
      const reply = demoProducts(userMessage.id + '-reply', wantsProductLinks(text))
      setThreads(current => ({ ...current, [key]: [...(current[key] ?? []), reply] }))
      markPending(key, false)
      updateAgentStatus(statusAgentId, 'done')
      return
    }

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
        timestamp: Date.now() / 1000,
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

  function saveConnection() {
    if (!DESKTOP) {
      void connectLive({ url: serverUrl, token }, { persist: true }).then(ok => {
        if (ok) changeTab('agents')
      })
      return
    }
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
    setEditingGroup(null)
    setGroupsTab(false)
    gatewayRef.current?.close()
    gatewayRef.current = null
    runtimeRef.current.clear()
    reasoningRef.current.clear()
    historyLoadedRef.current.clear()
    for (const active of turnsRef.current.values()) {
      window.clearTimeout(active.timer)
    }
    turnsRef.current.clear()
    peerTurns.current.clear()
    setRemoteTurns({})
    mirroredSessions.current.clear()
    setChatTurns({})
    setVaultPrompts([])
    setApprovals([])
    setLiveSessions({})
    setHistoryLoading({})
    setEndpoint(null)
    setLive(false)
    setLiveModels(null)
    setAgentMeta({})
    setAgentSessionIds({})
    setAgentSessionId(null)
    setConnection({ kind: 'idle' })
    setSavedAt(null)
    if (!DESKTOP) setToken('')
    resetAgentActivity()
    setAgents(storedAgents())
    setInspectorAgentId(null)
    setDeleteAgentTarget(null)
    setThreads({})
    setOpenArtifact(null)
    setChatDrafts({})
    setChatModelPicks({})
    setRefreshingModels(false)
    setChatActionError('')
    setHistoryError(null)
    setTab(USE_DEMO ? 'agents' : 'settings')
    try {
      localStorage.removeItem(CONNECTION_KEY)
      localStorage.removeItem(LEGACY_SERVER_KEY)
    } catch {
      /* storage may be unavailable */
    }
  }

  const activeAgentTurn = tab === 'agents' ? chatTurns[threadKey] : undefined
  const vaultPrompt = vaultPrompts.find(prompt => prompt.threadKey === threadKey)
  const activeApprovals = approvals.filter((item) => item.threadKey === threadKey)
  const localAgentTurnIds = new Set(
    Object.keys(chatTurns)
      .filter((key) => key.startsWith('agent:'))
      .map((key) => key.slice('agent:'.length)),
  )
  const agentActivityView = { ...agentActivity }
  for (const key of Object.keys(remoteTurns)) {
    const id = key.slice(6)
    if (!localAgentTurnIds.has(id)) agentActivityView[id] = {status:'thinking'}
  }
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
  const offline = !DESKTOP && !live && !USE_DEMO
  const startCreating = () => {
    if (offline) openSettings()
    else setCreatingAgent(true)
  }
  const backToRoster = useCallback(() => { setEditingGroup(null); setDrawer(true) }, [])
  const hasSidebar = tab !== 'settings'
  const groupTurn = activeGroup ? chatTurns[activeGroup.id] : undefined
  const groupPanel = !!activeGroup && editingGroup && editingGroup !== 'new' && editingGroup.id === activeGroup.id
  function saveGroup(group: AgentGroup) {
    groupData.update(group)
    setDrawer(false)
    setSelectedGroup(group.id)
    setEditingGroup(null)
  }
  function deleteGroup(group: AgentGroup) {
    const next = groupData.update(group, true)
    setChatDraft(group.id, '')
    setDrawer(true)
    setSelectedGroup(next[0]?.id ?? '')
    setEditingGroup(null)
  }
  const groupNotice = !live || !endpoint ? 'Connect to Hermes in Settings to send a task.'
    : !groupData.ready ? 'Loading group history…'
    : activeGroup && members.length !== activeGroup.members.length ? 'An agent is unavailable. Edit the group to continue.' : ''
  const groupProgress: Record<string, string> = {}
  const groupPreviews = Object.fromEntries(groups.map(group => {
    const turn = chatTurns[group.id]
    const step = turn?.group
    if (step) groupProgress[group.id] = (step.members.length > 1 ? (step.index + 1) + '/' + step.members.length + ' · ' : '') + step.members[step.index].name + ' · ' + turn.stage
    return [group.id, previewOf(threads[group.id], '')]
  }))
  const createLabel = groupsTab ? 'Create group' : 'Create agent'
  const startCreate = () => groupsTab && !offline ? setEditingGroup('new') : startCreating()
  const sidebarId = 'agents-sidebar'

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
      data-sidebar-open={hasSidebar}
      data-mobile={mobile}
      data-roster={expanded}
      data-compact={compact}
      data-snapping={sidebar.snapping}
      style={{ '--chats-sidebar-preferred-width': `${sidebar.width}px` } as CSSProperties}
    >
      <div className="app-titlebar" data-tauri-drag-region />
      {hasSidebar && !mobile && (
        <div className="app-left-toolbar" data-tauri-drag-region>
          {sidebar.compact ? (
            <IconButton small label={groupsTab ? 'Chats' : 'Groups'} onClick={() => setGroupsTab(!groupsTab)}>
              {groupsTab ? <MessageCircle size={19} /> : <UsersRound size={19} />}
            </IconButton>
          ) : (
            <div className="roster-tabs" role="tablist" aria-label="Conversations">
              <button role="tab" aria-selected={!groupsTab} onClick={() => setGroupsTab(false)}>Chats</button>
              <button role="tab" aria-selected={groupsTab} onClick={() => setGroupsTab(true)}>Groups</button>
            </div>
          )}
          {!sidebar.compact && (
            <IconButton small label={createLabel} title={createLabel} onClick={startCreate}>
              <Plus size={19} strokeWidth={1.7} />
            </IconButton>
          )}
        </div>
      )}

      {hasSidebar ? (
        <AgentsSidebar
          mobile={mobile}
          inactive={mobile && !expanded}
          offline={offline}
          dark={resolved === 'dark'}
          onTheme={() => setPref(resolved === 'dark' ? 'light' : 'dark')}
          compact={compact}
          onCreateAgent={startCreate}
          groups={groups}
          groupsTab={groupsTab}
          onSwitch={setGroupsTab}
          onSelectGroup={id => { setSelectedGroup(id); setDrawer(false) }}
          progress={groupProgress}
          agents={agentRoster}
          activity={agentActivityView}
          previews={{ ...agentPreviews, ...groupPreviews }}
          selectedAgentId={groupsTab ? activeGroup?.id ?? '' : activeAgent.id}
          unreadAgents={unreadAgents}
          onSelectAgent={selectAgent}
          onReorderAgent={reorderAgents}
          onEditAgent={editAgentFromSidebar}
          onTogglePinned={agent => {
            if (DESKTOP) return updateAgent(agent.id, { pinned: !agent.pinned })
            if (agent.hidden) toggleAgentHidden(agent.id)
            saveWebPin(agent.pinned ? '' : agent.id)
          }}
          onToggleHidden={toggleAgentHidden}
          onRequestDeleteAgent={(agent) => {
            if (deletingAgent) return
            setDeleteAgentError('')
            setDeleteAgentTarget(agent)
          }}
          lastActivity={lastActivity}
          onOpenSettings={openSettings}
        />
      ) : null}

      {hasSidebar && !mobile ? (
        <SidebarResizeHandle width={sidebar.width} minWidth={sidebar.minWidth} maxWidth={sidebar.maxWidth} onResize={sidebar.setWidth} controls={sidebarId} />
      ) : null}

      <main
        key={tab}
        inert={expanded}
        className={`app-main${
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
            onBackToApp={() => changeTab('agents')}
            onDeleteProfile={removeProfile}
            onProfileModelChanged={(change) => applyAgentProfileModel(change.profile, {
              id: change.model,
              provider: change.provider,
              label: displayModelName(change.model),
            })}
            onClearAgentContext={clearAgentContext}
            initialAgentProfile={settingsAgentProfile}
          />
        ) : groupsTab ? (activeGroup ? (
          <div className="agent-screen">
            <div className="agent-screen-chat">
              <ChatView
                key={activeGroup.id}
                onBack={mobile ? backToRoster : undefined}
                title={activeGroup.name}
                agent={members.find(member => member.id === (groupTurn?.agentId ?? activeGroup.lead)) ?? activeAgent}
                agentChat
                group={{ members, lead: activeGroup.lead, mode: activeGroup.mode ?? 'normal',
                  progress: groupProgress[activeGroup.id], notice: groupNotice || groupData.error,
                  onStop: () => void stopGroup(activeGroup.id) }}
                messages={threads[activeGroup.id] ?? []}
                draft={chatDrafts[activeGroup.id] ?? ''}
                onDraftChange={value => setChatDraft(activeGroup.id, value)}
                pending={!!groupTurn}
                liveSegments={groupTurn?.group && streamGroupStep(groupTurn.group,groupTurn.text) ? groupTurn.segments : undefined}
                liveMessageId={groupTurn?.userMessage.id}
                vaultPrompt={vaultPrompts.find(prompt => prompt.threadKey === activeGroup.id)}
                approvals={approvals.filter(item => item.threadKey === activeGroup.id)}
                onApprovalRespond={respondApproval}
                busyElsewhere={!!groupNotice}
                reactions={messageReactions}
                onReactMessage={toggleMessageReaction}
                model={model}
                onOpenAgent={() => setEditingGroup(groupPanel ? null : activeGroup)}
                onSend={sendGroup}
                onOpenAttachment={openAttachment}
                onOpenArtifact={setOpenArtifact}
                imageEndpoint={endpoint}
                imageProfile={groupTurn?.profile}
              />
            </div>
            {groupPanel && <AgentGroupDialog key={activeGroup.id} group={activeGroup}
              agents={agentRoster} busy={!!groupTurn} onClose={() => setEditingGroup(null)}
              onSave={saveGroup} onDelete={deleteGroup} />}
          </div>
        ) : (
          <div className="group-welcome">
            <UsersRound size={40} strokeWidth={1.5} />
            <h2>Bring agents together</h2>
            <p>{live ? 'Choose two or more agents to work on one task.' : 'Connect to your Hermes server to load your agents.'}</p>
            {live || opensDemo() ? <Button variant="primary" onClick={startCreate}>New group</Button> :
              <Button variant="primary" onClick={() => { setSettingsAgentProfile(undefined); changeTab('settings') }}>Open Settings</Button>}
          </div>
        )
        ) : !selected ? (
          <div className="roster-empty">
            <button type="button" className="roster-connect" onClick={startCreating}>
              {offline ? 'Connect to Hermes' : 'Create agent'}
            </button>
          </div>
        ) : (
          <div className="agent-screen">
            <div className="agent-screen-chat">
              {mobile && !expanded && (
                <AgentGridWave key={activeAgent.id} agentId={activeAgent.id} color={activeAgent.mascot.color} />
              )}
              <AgentTeam.Provider value={{ agents, open: selectAgent, send: (id, message) => deliverMessage(activeAgent, id, message) }}>
              <ChatView
                key={threadKey}
                title={activeAgent.name}
                agent={{ ...activeAgent, currentModel: currentModel(activeAgent) }}
                agentActivity={agentActivityView[activeAgent.id]}
                agentChat
                detailsOpen={Boolean(inspectedAgent && !inspectorClosing)}
                messages={messages}
                draft={chatDrafts[threadKey] ?? ''}
                onDraftChange={(value) => setChatDraft(threadKey, value)}
                pending={Boolean(activeAgentTurn || remoteTurns[threadKey] || pendingKeys[threadKey])}
                liveSegments={activeAgentTurn?.segments}
                liveMessageId={activeAgentTurn?.userMessage.id}
                vaultPrompt={vaultPrompt}
                approvals={activeApprovals}
                onApprovalRespond={respondApproval}
                loadingHistory={loadingHistory}
                busyElsewhere={offline}
                onConnect={offline ? openSettings : undefined}
                actionError={chatActionError}
                onDismissError={() => setChatActionError('')}
                reactions={messageReactions}
                onReactMessage={toggleMessageReaction}
                model={model}
                modelGroups={modelGroups}
                onBack={mobile ? backToRoster : undefined}
                unreadCount={agents.filter(agent => unreadAgents[agent.id]).length}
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
                onStartCall={offline ? openSettings : openVoiceCall}
                onOpenAttachment={openAttachment}
                onOpenArtifact={setOpenArtifact}
                imageEndpoint={endpoint}
                imageProfile={agentSessionId ? agentProfileForSession(agentSessionId) : profileForAgent(activeAgent)}
                imageSessionId={agentSessionId ?? undefined}
              />
              </AgentTeam.Provider>
            </div>

            {inspectedAgent ? (
              <AgentInspector
                key={inspectedAgent.id}
                agent={{ ...inspectedAgent, currentModel: currentModel(inspectedAgent) }}
                messages={messages}
                activity={agentActivityView[inspectedAgent.id]}
                onOpenAttachment={openAttachment}
                onUpdate={updateAgent}
                onWorkModeChange={changeAgentWorkMode}
                onClose={closeInspector}
                onOpenSettings={() => {
                  setSettingsAgentProfile(profileForAgent(inspectedAgent))
                  changeTab('settings')
                }}
                closing={inspectorClosing}
              />
            ) : null}
          </div>
        )}
        {filePreview && <RemoteFile item={filePreview} endpoint={endpoint} onClose={()=>setFilePreview(undefined)}/>}
        {openArtifact?.path && endpoint ? <RemoteFile key={openArtifact.path} endpoint={endpoint} path={openArtifact.path}
          profile={openArtifact.profile} sessionId={openArtifact.sessionId} onClose={()=>setOpenArtifact(null)}/> : openArtifact ? (
          <ArtifactViewer artifact={openArtifact} onClose={() => setOpenArtifact(null)} />
        ) : null}
      </main>

      {editingGroup === 'new' && <AgentGroupDialog
        agents={agentRoster}
        onClose={() => setEditingGroup(null)}
        onSave={saveGroup}
        onDelete={deleteGroup}
      />}
      {creatingAgent ? (
        <AgentCreateDialog
          onClose={() => setCreatingAgent(false)}
          onCreate={createAgent}
          modelGroups={modelGroups}
          defaultModel={liveModels?.model ? { id: liveModels.model, provider: liveModels.provider } : undefined}
          onRefreshModels={live ? () => void refreshModelCatalog() : undefined}
        />
      ) : null}

      {callOpen ? (
        <VoiceCall
          agent={activeAgent}
          activity={agentActivityView[activeAgent.id]}
          busy={false}
          streamingTranscription={DESKTOP && live && Boolean(endpoint)}
          transcribe={live && endpoint
            ? (recording, signal, options) => transcribeAudio(
                endpoint,
                recording,
                signal,
                profileForAgent(activeAgent),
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
