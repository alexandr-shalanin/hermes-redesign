import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { PanelLeft, Search } from 'lucide-react'
import { useTheme } from '../lib/useTheme'
import {
  AGENTS,
  LOOSE_CHATS,
  MODEL_GROUPS,
  ORCHESTRATOR_PROVIDER,
  PROJECTS,
  THREADS,
} from './data'
import type { Agent, Chat, ChatAttachment, ChatMessage, ChatModel, ChatRun, ChatRunResult, MessageBlock, ModelGroup, Project } from './data'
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
import { ChatsView } from './ChatsView'
import { ChatWorkspace, workspaceUrl } from './ChatWorkspace'
import { DEMO_CHAT_MODELS, demoReply } from './chatDemo'
import { RenameChatDialog } from './ChatActions'
import { statusForTool } from './agentStatus'
import type { AgentStatus } from './agentStatus'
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
  formatClock,
  formatSessionTime,
  isLoopbackUrl,
  normalizeUrl,
  readContextUsage,
  stageChatAttachment,
  testConnection as testHermesConnection,
  textFromContent,
  transcribeAudio,
} from '../lib/hermes'
import type {
  ContextUsage,
  HermesEndpoint,
  HermesHistoryMessage,
  HermesModelOptions,
  HermesProjectTree,
  HermesSessionPreview,
} from '../lib/hermes'

const NARROW = '(max-width: 900px)'
const CONNECTION_KEY = 'hermes-connection'
const LEGACY_SERVER_KEY = 'hermes-server'
const DEFAULT_SERVER = 'http://127.0.0.1:9119'
const DRAFT_ID = '__draft__'
const DRAFT_CHAT: Chat = { id: DRAFT_ID, title: 'New chat', time: '' }

interface ChatTurn extends ChatRun {
  chatId: string
  userMessage: ChatMessage
  files: File[]
  orchestrating: boolean
  text: string
  tools: Extract<MessageBlock, { kind: 'tool' }>[]
  runtime?: string
  dispatched: boolean
  timer?: number
}

interface ModelConfirmation {
  chatId: string
  model: ChatModel
  message: string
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

function mapRoster(tree: HermesProjectTree) {
  const meta: Record<string, HermesSessionPreview> = {}
  const projects: Project[] = []
  let loose: Chat[] = []

  for (const project of tree.projects ?? []) {
    const sessions = [...(project.previewSessions ?? [])]
      .filter((session) => !(session as { archived?: boolean }).archived)
      .sort(
        (a, b) =>
          (b.last_active ?? b.started_at ?? 0) -
          (a.last_active ?? a.started_at ?? 0),
      )

    const chats: Chat[] = sessions.map((session) => {
      meta[session.id] = { ...session, cwd: session.cwd ?? (project.isNoProject || project.id === '__no_project__' ? undefined : project.path) }
      return {
        id: session.id,
        title: sessionTitle(session),
        time: formatSessionTime(session.last_active ?? session.started_at),
      }
    })

    if (project.isNoProject || project.id === '__no_project__') {
      loose = chats
      continue
    }
    if (chats.length === 0) continue
    projects.push({
      id: project.id,
      name:
        project.label?.trim() || basename(project.path) || 'Project',
      chats,
    })
  }

  return { projects, loose, meta }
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
    const text = textFromContent(message.content).trim()
    if (message.role === 'user') {
      if (!text) continue
      result.push({
        id: `u-${message.id}`,
        role: 'user',
        blocks: [{ kind: 'text', text }],
      })
      continue
    }

    if (message.role === 'assistant') {
      if (!text) continue
      result.push({
        id: `a-${message.id}`,
        role: 'assistant',
        time: formatClock(message.timestamp),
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
          blocks: [block],
        })
      }
    }
  }

  return result
}

export function Workbench() {
  const { pref, resolved, setPref } = useTheme()
  const [tab, setTab] = useState<AppTab>('chats')
  const [sidebarOpen, setSidebarOpen] = useState(() => !isNarrow())
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const sidebar = useSidebarWidth(tab === 'chats' && workspaceOpen)
  const [searchOpen, setSearchOpen] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    desktop: true,
  })
  const [projects, setProjects] = useState<Project[]>(PROJECTS)
  const [looseChats, setLooseChats] = useState<Chat[]>(LOOSE_CHATS)
  const [selectedChatId, setSelectedChatId] = useState<string | null>(() => opensDemo() ? null : 'nav')
  const [agents, setAgents] = useState<Agent[]>(AGENTS)
  const [selectedAgentId, setSelectedAgentId] = useState(AGENTS[0].id)
  const [creatingAgent, setCreatingAgent] = useState(false)
  const [creatingProject, setCreatingProject] = useState(false)
  const [attachmentPreview, setAttachmentPreview] = useState<{ chatId: string; items: ChatAttachment[]; index: number } | null>(null)
  const [inspectorAgentId, setInspectorAgentId] = useState<string | null>(null)
  const [inspectorClosing, setInspectorClosing] = useState(false)
  const [deleteAgentTarget, setDeleteAgentTarget] = useState<Agent | null>(null)
  const [pendingKey, setPendingKey] = useState<string | null>(null)
  const [agentStatuses, setAgentStatuses] = useState<
    Record<string, AgentStatus>
  >(() =>
    Object.fromEntries(AGENTS.map((agent) => [agent.id, agent.initialStatus])),
  )
  const [chatModels, setChatModels] = useState<Record<string, string>>({})
  const [chatDrafts, setChatDrafts] = useState<Record<string, string>>({})
  const [chatFiles, setChatFiles] = useState<Record<string, File[]>>({})
  const [chatModelPicks, setChatModelPicks] = useState<Record<string, ChatModel>>({})
  const [changingModel, setChangingModel] = useState<string | null>(null)
  const [refreshingModels, setRefreshingModels] = useState(false)
  const [modelConfirmation, setModelConfirmation] = useState<ModelConfirmation | null>(null)
  const [renameTarget, setRenameTarget] = useState<Chat | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Chat | null>(null)
  const [chatActionError, setChatActionError] = useState('')
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>(
    makeInitialThreads,
  )

  const [live, setLive] = useState(false)
  const [endpoint, setEndpoint] = useState<HermesEndpoint | null>(null)
  const [liveMeta, setLiveMeta] = useState<
    Record<string, HermesSessionPreview>
  >({})
  const [liveModels, setLiveModels] = useState<HermesModelOptions | null>(null)
  const [contextByChat, setContextByChat] = useState<Record<string, ContextUsage>>({})
  const [workspaceFiles, setWorkspaceFiles] = useState<Record<string, WorkspaceFile[]>>({})
  const [workspacePreviews, setWorkspacePreviews] = useState<Record<string, string>>({})
  const [chatTurn, setChatTurn] = useState<ChatTurn | null>(null)
  const [historyError, setHistoryError] = useState<{ id: string; message: string } | null>(null)
  const [historyAttempt, setHistoryAttempt] = useState(0)

  const [serverUrl, setServerUrl] = useState(
    () => readStoredConnection()?.url ?? DEFAULT_SERVER,
  )
  const [token, setToken] = useState(
    () => readStoredConnection()?.token ?? '',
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
  const contextReads = useRef(new Map<string, symbol>())
  const unpublishedChatIds = useRef(new Set<string>())
  const rosterRequest = useRef(0)
  const localProjects = useRef<Project[]>([])
  const historyLoadedRef = useRef<Set<string>>(new Set())
  const turnRef = useRef<ChatTurn | null>(null)
  const eventHandlerRef = useRef<(params: unknown) => void>(() => {})
  const bootedRef = useRef(false)

  useEffect(() => {
    const pendingTimers = timers.current
    const pendingStatusTimers = statusTimers.current
    return () => {
      for (const timer of pendingTimers) window.clearTimeout(timer)
      window.clearTimeout(turnRef.current?.timer)
      for (const timer of Object.values(pendingStatusTimers)) {
        window.clearTimeout(timer)
      }
      gatewayRef.current?.close()
    }
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented && !searchOpen && isNarrow()) setSidebarOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [searchOpen])

  const allChats = useMemo<(Chat & { project?: string })[]>(
    () => [
      ...projects.flatMap((project) =>
        project.chats.map((chat) => ({ ...chat, project: project.name })),
      ),
      ...looseChats,
    ],
    [projects, looseChats],
  )

  const activeChat: Chat & { project?: string } = selectedChatId
    ? allChats.find((chat) => chat.id === selectedChatId) ?? allChats[0] ?? DRAFT_CHAT
    : DRAFT_CHAT
  const historyId = live && activeChat.id !== DRAFT_ID ? activeChat.id : null

  const activeAgent =
    agents.find((agent) => agent.id === selectedAgentId) ?? agents[0]
  const inspectedAgent =
    (inspectorAgentId &&
      agents.find((agent) => agent.id === inspectorAgentId)) ||
    null
  const chatAgent = agents.find((agent) => agent.id === 'hermes') ?? agents[0]
  const activeAgentStatus = agentStatuses[activeAgent.id] ?? 'idle'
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
  const messages = threads[threadKey] ?? []
  const model = live
    ? liveMeta[activeChat.id]?.model ||
      liveModels?.model ||
      'hermes-agent'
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
          id, label: id === 'hermes-agent' ? 'Default model' : id, note: '',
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
    label: model === 'hermes-agent' ? 'Default model' : undefined,
  }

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

  function publishTurn(turn: ChatTurn) {
    if (turnRef.current === turn) setChatTurn({ ...turn })
  }

  function finishTurn(
    turn: ChatTurn,
    status: ChatRunResult['status'],
    options: { error?: string; restoreDraft?: boolean } = {},
  ) {
    if (turnRef.current !== turn) return
    window.clearTimeout(turn.timer)
    const chatId = turn.chatId
    const key = 'chat:' + chatId
    const blocks: MessageBlock[] = []
    if (turn.text.trim()) blocks.push({ kind: 'text', text: turn.text })
    blocks.push(...turn.tools)
    if (options.error) blocks.push({ kind: 'text', text: options.error })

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

    const reply: ChatMessage = {
      id: turn.userMessage.id + '-reply',
      role: 'assistant',
      time: nowTime(),
      blocks,
      error: Boolean(options.error && !turn.text && !turn.tools.length),
      run: { status, durationMs: performance.now() - turn.startedAt },
    }
    setThreads((current) => {
      const thread = current[key] ?? []
      const kept = restoreDraft ? thread.filter((message) => message.id !== turn.userMessage.id) : thread
      return { ...current, [key]: [...kept, reply] }
    })
    turnRef.current = null
    setChatTurn(null)
    if (live) {
      updateAgentStatus(chatAgent.id, status === 'Failed' ? 'error' : status === 'Completed' ? 'done' : 'idle')
      }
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
    setAgentStatuses((current) =>
      current[agentId] === status ? current : { ...current, [agentId]: status },
    )
    if (autoIdle && (status === 'done' || status === 'error')) {
      statusTimers.current[agentId] = window.setTimeout(
        () => {
          setAgentStatuses((current) => ({ ...current, [agentId]: 'idle' }))
          delete statusTimers.current[agentId]
        },
        status === 'done' ? 2600 : 5000,
      )
    }
  }

  function handleGatewayEvent(raw: unknown) {
    const { type, payload = {}, session_id: sessionId } = raw as {
      type?: string
      payload?: Record<string, unknown>
      session_id?: string
    }
    const turn = turnRef.current

    if (type === 'gateway.closed') {
      runtimeRef.current.clear()
      if (turn && live) {
        finishTurn(turn, 'Failed', {
          error: 'The gateway disconnected before the response finished.',
          restoreDraft: !turn.dispatched,
        })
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

    if (!turn?.dispatched || !turn.runtime || turn.runtime !== sessionId) return

    if (type === 'message.start' && turn.stage !== 'Stopping') {
      turn.stage = turn.orchestrating ? 'Consulting models' : 'Thinking'
      updateAgentStatus(chatAgent.id, 'thinking')
      } else if (type === 'thinking.delta' || type === 'reasoning.delta' || type === 'reasoning.available') {
      if (turn.stage !== 'Stopping') {
        updateAgentStatus(chatAgent.id, 'thinking')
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
      turn.text += delta
      if (turn.stage !== 'Stopping') {
        turn.stage = 'Writing'
        updateAgentStatus(chatAgent.id, 'composing')
          }
    } else if ((type === 'tool.start' || type === 'tool.progress') && turn.stage !== 'Stopping') {
      turn.stage = 'Using tool'
      turn.tool = typeof payload.name === 'string' ? payload.name : undefined
      updateAgentStatus(chatAgent.id, turn.tool ? statusForTool(turn.tool) : 'working')
      } else if (type === 'tool.complete') {
      const result =
        typeof payload.summary === 'string'
          ? payload.summary
          : typeof payload.result_text === 'string'
            ? payload.result_text
            : ''
      turn.tools = [...turn.tools, {
        kind: 'tool',
        name: typeof payload.name === 'string' ? payload.name : 'tool',
        result: result.replace(/\s+/g, ' ').slice(0, 140),
        duration: typeof payload.duration_s === 'number' ? payload.duration_s.toFixed(1) + 's' : '',
      }]
      if (turn.stage !== 'Stopping') {
        turn.stage = turn.text ? 'Writing' : 'Thinking'
        updateAgentStatus(chatAgent.id, turn.text ? 'composing' : 'thinking')
          }
    } else if (type === 'message.complete') {
      const text = textFromContent(payload.text)
      if (text.trim()) turn.text = text
      const stopped = payload.status === 'interrupted' || (!payload.status && turn.stage === 'Stopping')
      const error = typeof payload.failure_reason === 'string' ? payload.failure_reason :
        typeof payload.error === 'string' ? payload.error : undefined
      const status = stopped ? 'Stopped' : error || payload.status === 'error' ? 'Failed' : 'Completed'
      finishTurn(turn, status, status === 'Failed' && (!turn.text || error) ? { error: error || 'The response failed.' } : {})
      void refreshRoster()
      return
    } else if (type === 'error') {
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
  })

  function ensureGateway(): HermesGateway {
    if (!endpoint) throw new Error('No server is connected.')
    if (!gatewayRef.current) {
      const gateway = new HermesGateway(endpoint)
      gateway.onEvent((params) => eventHandlerRef.current(params))
      gatewayRef.current = gateway
    }
    return gatewayRef.current
  }

  function applyRoster(tree: HermesProjectTree, selectFirst: boolean) {
    const { projects: nextProjects, loose, meta } = mapRoster(tree)
    // A turn can finish before its newly created session appears in the REST tree.
    for (const id of Object.keys(meta)) unpublishedChatIds.current.delete(id)
    const unpublished = new Set(unpublishedChatIds.current)
    const seen = new Set(nextProjects.map((project) => project.id))
    const kept = localProjects.current.filter((project) => !seen.has(project.id))
    localProjects.current = kept
    setProjects([...kept, ...nextProjects])
    setLooseChats((current) => [...current.filter((chat) => unpublished.has(chat.id)), ...loose])
    setLiveMeta(meta)
    setExpanded((current) => {
      const next = { ...current }
      for (const project of nextProjects) next[project.id] ??= true
      return next
    })
    if (selectFirst) {
      setSelectedChatId(mostRecentChat(nextProjects, loose, meta))
    }
  }

  async function refreshRoster() {
    if (!endpoint) return
    const gateway = gatewayRef.current
    const requestId = ++rosterRequest.current
    try {
      const tree = await fetchProjectTree(endpoint)
      if (gatewayRef.current === gateway && rosterRequest.current === requestId) applyRoster(tree, false)
    } catch {
      /* keep the current sidebar */
    }
  }

  async function connectLive(
    input: HermesEndpoint,
    options: { persist?: boolean; select?: boolean } = {},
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
      const [tree, models] = await Promise.all([
        fetchProjectTree(next),
        fetchModelOptions(next).catch(() => null),
      ])

      gatewayRef.current?.close()
      const gateway = new HermesGateway(next)
      gateway.onEvent((params) => eventHandlerRef.current(params))
      gatewayRef.current = gateway
      runtimeRef.current = new Map()
      contextReads.current.clear()
      unpublishedChatIds.current.clear()
      historyLoadedRef.current = new Set()
      window.clearTimeout(turnRef.current?.timer)
      turnRef.current = null
      setChatTurn(null)
      setChatModelPicks({})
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
      applyRoster(tree, options.select ?? true)
      setConnection({
        kind: 'ok',
        detail: `Gateway ${tested.version} · ${tested.sessions} sessions`,
      })

      if (options.persist) {
        try {
          localStorage.setItem(CONNECTION_KEY, JSON.stringify(next))
          localStorage.removeItem(LEGACY_SERVER_KEY)
        } catch {
          /* storage may be unavailable */
        }
        setSavedAt(nowTime())
      }
    } catch (error) {
      setConnection({
        kind: 'error',
        message: describeHermesError(error),
      })
      if (!live) setLive(false)
    }
  }

  useEffect(() => {
    if (bootedRef.current || opensDemo()) return
    bootedRef.current = true
    const saved = readStoredConnection()
    if (saved) {
      void connectLive(saved, { select: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!endpoint || !historyId || historyLoadedRef.current.has(historyId)) return
    let cancelled = false
    setHistoryError(null)

    fetchHistory(endpoint, historyId)
      .then((history) => {
        if (cancelled) return
        historyLoadedRef.current.add(historyId)
        const files = filesFromHistory(history.messages)
        if (files.length) setWorkspaceFiles((current) => ({
          ...current, [historyId]: mergeWorkspaceFiles(files, current[historyId] ?? []),
        }))
        setThreads((current) => ({
          ...current,
          [`chat:${historyId}`]: mapHistory(history.messages),
        }))
      })
      .catch((error) => {
        if (cancelled) return
        setHistoryError({ id: historyId, message: describeHermesError(error) })
      })

    return () => {
      cancelled = true
    }
  }, [endpoint, historyId, historyAttempt])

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
    if (next === 'settings') {
      if (isNarrow()) setSidebarOpen(false)
      return
    }
    if (isNarrow()) setSidebarOpen(true)
  }

  function selectChat(id: string) {
    const project = projects.find((entry) => entry.chats.some((chat) => chat.id === id))
    if (project) setExpanded((current) => ({ ...current, [project.id]: true }))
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
    }, 180)
  }

  function toggleAgentEditor(id: string) {
    if (inspectorAgentId === id && !inspectorClosing) closeInspector()
    else openInspector(id)
  }

  function selectAgent(id: string) {
    setSelectedAgentId(id)
    setTab('agents')
    if (inspectorAgentId) openInspector(id)
    closeSidebarIfNarrow()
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
      return
    }

    if (agents.filter((agent) => !agent.hidden).length <= 1) return

    setAgents((current) =>
      current.map((agent) =>
        agent.id === id ? { ...agent, hidden: true } : agent,
      ),
    )
    if (inspectorAgentId === id) setInspectorAgentId(null)
    if (selectedAgentId === id) {
      const next = agents.find((agent) => agent.id !== id && !agent.hidden)
      if (next) setSelectedAgentId(next.id)
    }
  }

  function deleteAgent(id: string) {
    const remaining = agents.filter((agent) => agent.id !== id)
    if (remaining.length === 0) {
      setDeleteAgentTarget(null)
      return
    }

    const nextAgents = remaining.some((agent) => !agent.hidden)
      ? remaining
      : remaining.map((agent) => ({ ...agent, hidden: false }))

    setAgents(nextAgents)
    setAgentStatuses((current) => {
      const next = { ...current }
      delete next[id]
      return next
    })
    setThreads((current) => {
      const next = { ...current }
      delete next[`agent:${id}`]
      return next
    })
    if (selectedAgentId === id) {
      const next = nextAgents.find((agent) => !agent.hidden) ?? nextAgents[0]
      setSelectedAgentId(next.id)
    }
    if (inspectorAgentId === id) setInspectorAgentId(null)
    setDeleteAgentTarget(null)
  }

  function createAgent(input: CreateAgentInput) {
    const id = `agent-${Date.now()}`
    const agent: Agent = {
      id,
      name: input.name,
      role: 'Custom agent',
      tagline: 'A fresh agent, ready for a task.',
      greeting: 'A fresh agent, ready for a task.',
      initialStatus: 'idle',
      mascot: input.mascot,
    }
    setAgents((current) => [...current, agent])
    setAgentStatuses((current) => ({ ...current, [id]: 'idle' }))
    setSelectedAgentId(id)
    setCreatingAgent(false)
    setTab('agents')
    setInspectorAgentId(id)
  }

  function toggleProject(id: string) {
    setExpanded((current) => ({ ...current, [id]: !current[id] }))
  }

  function openAttachment(item: ChatAttachment, items?: ChatAttachment[]) {
    const list = items?.length ? items : [item]
    setAttachmentPreview({ chatId: activeChat.id, items: list, index: Math.max(0, list.indexOf(item)) })
    setWorkspaceOpen(true)
  }

  async function createProject(input: CreateProjectInput) {
    const name = input.name.trim()
    const folder = input.location === 'device' ? input.path.trim() : ''
    if (!name) return
    if (input.location === 'device' && !folder) return
    if (!live) {
      const id = `project-${Date.now()}`
      setProjects((current) => [{ id, name, chats: [], location: input.location }, ...current])
      setExpanded((current) => ({ ...current, [id]: true }))
      return
    }
    const gateway = ensureGateway()
    let created: { project?: { id?: string; name?: string | null } | null }
    try {
      created = await gateway.request('projects.create', {
        name,
        folders: folder ? [folder] : [],
        ...(folder ? { primary_path: folder } : {}),
      })
    } catch (error) {
      throw new Error(describeHermesError(error))
    }
    const id = created.project?.id
    if (!id) throw new Error('The gateway did not return the new project.')
    const project: Project = {
      id,
      name: created.project?.name?.trim() || name,
      chats: [],
      location: input.location,
    }
    localProjects.current = [project, ...localProjects.current.filter((item) => item.id !== id)]
    setProjects((current) => [project, ...current.filter((item) => item.id !== id)])
    setExpanded((current) => ({ ...current, [id]: true }))
    await refreshRoster()
  }

  function newChat() {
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

  function appendDictation(id: string, text: string) {
    setChatDrafts((current) => {
      const draft = current[id] ?? ''
      const joiner = draft && !/\s$/.test(draft) ? ' ' : ''
      return { ...current, [id]: draft + joiner + text }
    })
  }

  async function getChatRuntime(gateway: HermesGateway, chatId: string): Promise<string> {
    const cached = runtimeRef.current.get(chatId)
    if (cached) return cached
    const result = await gateway.request<{ session_id: string; info?: { usage?: unknown } }>('session.resume', {
      session_id: chatId, source: 'desktop', omit_messages: true,
    })
    if (gatewayRef.current !== gateway) throw new Error('The active gateway changed.')
    runtimeRef.current.set(chatId, result.session_id)
    const usage = readContextUsage(result.info?.usage)
    if (usage) saveContext(chatId, usage)
    return result.session_id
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
    if (changingModel || turnRef.current?.chatId === chatId) return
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
    try {
      const gateway = ensureGateway()
      let runtime = runtimeRef.current.get(id)
      let resumed = false
      if (!runtime) {
        const result = await gateway.request<{ session_id: string }>(
          'session.resume',
          { session_id: id, source: 'desktop', omit_messages: true },
        )
        runtime = result.session_id
        runtimeRef.current.set(id, runtime)
        resumed = true
      }
      await gateway.request('session.title', {
        session_id: runtime,
        title,
      })
      applyTitle(id, title)
      if (resumed) {
        await gateway
          .request('session.close', { session_id: runtime })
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

    try {
      const gateway = ensureGateway()
      let runtime = runtimeRef.current.get(id)
      if (!runtime) {
        const result = await gateway.request<{ session_id: string }>(
          'session.resume',
          { session_id: id, source: 'desktop', omit_messages: true },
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
      })
      runtimeRef.current.set(branch.stored_session_id, branch.session_id)
      unpublishedChatIds.current.add(branch.stored_session_id)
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

  async function deleteLive(id: string) {
    const next = allChats.find((chat) => chat.id !== id)
    try {
      const gateway = ensureGateway()
      const runtime = runtimeRef.current.get(id)
      if (runtime) {
        await gateway
          .request('session.close', { session_id: runtime })
          .catch(() => undefined)
        runtimeRef.current.delete(id)
      }
      await gateway.request('session.delete', { session_id: id })
    } catch (error) {
      setChatActionError(`Couldn’t delete chat. ${describeHermesError(error)}`)
      return
    }

    historyLoadedRef.current.delete(id)
    unpublishedChatIds.current.delete(id)
    clearContext(id)
    setWorkspaceFiles(({ [id]: removed, ...remaining }) => remaining)
    setWorkspacePreviews(({ [id]: removed, ...remaining }) => remaining)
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
      const nextThreads = { ...current }
      delete nextThreads[`chat:${id}`]
      return nextThreads
    })
    setSelectedChatId((current) => current === id ? next?.id ?? null : current)
    void refreshRoster()
  }

  function deleteChat(id: string) {
    setChatActionError('')
    if (live) {
      setDeleteTarget(null)
      void deleteLive(id)
      return
    }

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
      const next = { ...current }
      delete next[`chat:${id}`]
      return next
    })
    setChatModelPicks((current) => {
      const next = { ...current }
      delete next[id]
      return next
    })
    if (selectedChatId === id) {
      const next = allChats.find((chat) => chat.id !== id)
      if (next) {
        setSelectedChatId(next.id)
        const parent = projects.find((project) =>
          project.chats.some((chat) => chat.id === next.id),
        )
        if (parent) {
          setExpanded((current) => ({ ...current, [parent.id]: true }))
        }
      } else {
        setSelectedChatId(null)
      }
    }
    setDeleteTarget(null)
  }

  function beginTurn(chatId: string, text: string, files: File[]): ChatTurn {
    const turn: ChatTurn = {
      chatId,
      userMessage: {
        id: 'local-' + Date.now(),
        role: 'user',
        blocks: text ? [{ kind: 'text', text }] : [],
        attachments: files.map((file) => ({
          name: file.name,
          type: file.type,
          size: file.size,
          file,
        })),
      },
      files,
      orchestrating: selectedModel.provider === ORCHESTRATOR_PROVIDER,
      text: '',
      tools: [],
      startedAt: performance.now(),
      stage: 'Preparing',
      dispatched: false,
    }
    setChatDraft(chatId, '')
    setChatAttachments(chatId, [])
    const key = 'chat:' + chatId
    setThreads((current) => ({ ...current, [key]: [...(current[key] ?? []), turn.userMessage] }))
    turnRef.current = turn
    publishTurn(turn)
    return turn
  }

  function moveDraftThread(chatId: string) {
    setSelectedChatId((current) => current === null ? chatId : current)
    setThreads((current) => {
      const draftKey = 'chat:' + DRAFT_ID
      const nextKey = 'chat:' + chatId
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
    updateAgentStatus(chatAgent.id, 'thinking')
    const stagedImages: string[] = []
    function checkTurn() {
      if (turnRef.current !== turn || turn.stage === 'Stopping') throw new Error('Send stopped.')
    }

    try {
      if (turn.chatId === DRAFT_ID) {
        const created = await gateway.request<{
          session_id: string
          stored_session_id: string
          info?: { usage?: unknown }
        }>('session.create', {
          source: 'desktop',
          ...(modelChoice ? { model: modelChoice.id, provider: modelChoice.provider } : {}),
        })
        if (turnRef.current !== turn || gatewayRef.current !== gateway) return
        if (turn.stage === 'Stopping') {
          await gateway.request('session.close', { session_id: created.session_id }, 8000).catch(() => undefined)
          finishTurn(turn, 'Stopped', { restoreDraft: true })
          return
        }
        const newId = created.stored_session_id
        turn.chatId = newId
        turn.runtime = created.session_id
        runtimeRef.current.set(newId, created.session_id)
        const usage = readContextUsage(created.info?.usage)
        if (usage) saveContext(newId, usage)
        historyLoadedRef.current.add(newId)
        unpublishedChatIds.current.add(newId)
        setLooseChats((current) => [{ id: newId, title: 'New chat', time: '' }, ...current])
        moveDraftThread(newId)
        if (modelChoice) setChatModelPicks((current) => ({ ...current, [newId]: modelChoice }))
        publishTurn(turn)
      } else {
        turn.runtime = await getChatRuntime(gateway, turn.chatId)
      }
      checkTurn()
      const runtime = turn.runtime
      const references: string[] = []
      if (turn.files.length) {
        turn.stage = 'Uploading files'
        publishTurn(turn)
        for (const file of turn.files) {
          const { imagePath, reference } = await stageChatAttachment(gateway, runtime, file)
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
      })
      if (result?.voice_stopped) finishTurn(turn, 'Stopped')
    } catch (error) {
      if (turnRef.current !== turn) return
      const message = describeHermesError(error)
      const unknownDelivery = turn.dispatched && /did not answer|socket closed/i.test(message)
      if (!unknownDelivery && turn.runtime) {
        await Promise.allSettled(stagedImages.map((path) =>
          gateway.request('image.detach', { session_id: turn.runtime, path }, 8000),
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
      if (turnRef.current !== turn) return
      turn.stage = 'Writing'
      turn.text += words.slice(index, index + 2).join('')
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
        if (turnRef.current !== turn) return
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

  function sendChat(text: string, files: File[]) {
    if (turnRef.current || changingModel === activeChat.id || (!text && !files.length)) return
    setChatActionError('')
    const turn = beginTurn(activeChat.id, text, files)
    if (live) {
      void sendLiveTurn(turn, text, chatModelPicks[activeChat.id])
      return
    }
    if (activeChat.id === DRAFT_ID) {
      const id = 'chat-' + Date.now()
      const title = (text.split('\n')[0] || files[0]?.name || 'New chat').slice(0, 72)
      setLooseChats((current) => [{ id, title, time: '' }, ...current])
      setChatModelPicks((current) => ({ ...current, [id]: selectedModel }))
      turn.chatId = id
      moveDraftThread(id)
    }
    playPreviewTurn(turn)
  }

  async function stopChat() {
    const turn = turnRef.current
    if (!turn || turn.stage === 'Stopping') return
    if (!live) {
      finishTurn(turn, 'Stopped')
      return
    }
    const stageBeforeStop = turn.stage
    turn.stage = 'Stopping'
    publishTurn(turn)
    if (!turn.dispatched || !turn.runtime) return

    try {
      await ensureGateway().request('session.interrupt', { session_id: turn.runtime }, 12000)
      if (turnRef.current !== turn) return
      turn.timer = window.setTimeout(() => {
        if (turnRef.current !== turn) return
        turn.stage = turn.text ? 'Writing' : stageBeforeStop
        publishTurn(turn)
        setChatActionError('The gateway has not confirmed that the response stopped.')
      }, 12000)
    } catch (error) {
      if (turnRef.current !== turn) return
      turn.stage = turn.text ? 'Writing' : stageBeforeStop
      publishTurn(turn)
      setChatActionError('Couldn’t stop the response. ' + describeHermesError(error))
    }
  }

  function sendAgent(text: string) {
    const key = threadKey
    const { id: statusAgentId, name: replyName } = activeAgent
    const userMessage: ChatMessage = {
      id: key + '-u-' + Date.now(),
      role: 'user',
      blocks: [{ kind: 'text', text }],
    }

    setThreads((current) => ({
      ...current,
      [key]: [...(current[key] ?? []), userMessage],
    }))
    setPendingKey(key)
    updateAgentStatus(statusAgentId, 'thinking')

    const composingTimer = window.setTimeout(() => {
      updateAgentStatus(statusAgentId, 'composing')
    }, 450)
    timers.current.push(composingTimer)

    const timer = window.setTimeout(() => {
      const reply: ChatMessage = {
        id: key + '-a-' + Date.now(),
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
      setPendingKey((current) => (current === key ? null : current))
      updateAgentStatus(statusAgentId, 'done')
    }, 900)
    timers.current.push(timer)
  }


  function testLiveConnection() {
    void connectLive({ url: serverUrl, token })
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
    contextReads.current.clear()
    unpublishedChatIds.current.clear()
    historyLoadedRef.current.clear()
    window.clearTimeout(turnRef.current?.timer)
    turnRef.current = null
    setChatTurn(null)
    setEndpoint(null)
    setLive(false)
    setLiveModels(null)
    setLiveMeta({})
    setContextByChat({})
    setWorkspaceFiles({})
    setWorkspacePreviews({})
    setConnection({ kind: 'idle' })
    setSavedAt(null)
    setPendingKey(null)
    for (const timer of Object.values(statusTimers.current)) {
      window.clearTimeout(timer)
    }
    statusTimers.current = {}
    setAgents(AGENTS)
    setInspectorAgentId(null)
    setDeleteAgentTarget(null)
    setAgentStatuses(
      Object.fromEntries(
        AGENTS.map((agent) => [agent.id, agent.initialStatus]),
      ),
    )
    localProjects.current = []
    setProjects(PROJECTS)
    setLooseChats(LOOSE_CHATS)
    setSelectedChatId('nav')
    setThreads(makeInitialThreads())
    setChatDrafts({})
    setChatFiles({})
    setChatModelPicks({})
    setChangingModel(null)
    setRefreshingModels(false)
    setModelConfirmation(null)
    setChatActionError('')
    setHistoryError(null)
    setExpanded({ desktop: true })
    setTab('chats')
    try {
      localStorage.removeItem(CONNECTION_KEY)
      localStorage.removeItem(LEGACY_SERVER_KEY)
    } catch {
      /* storage may be unavailable */
    }
  }

  const isNewChat = activeChat.id === DRAFT_ID
  const activeChatTurn = chatTurn?.chatId === activeChat.id ? chatTurn : undefined
  const activeHistoryError = historyError?.id === historyId ? historyError.message : undefined
  const loadingHistory = Boolean(historyId && !historyLoadedRef.current.has(historyId) && !activeHistoryError)
  const hasSidebar = tab !== 'settings'
  const sidebarVisible = hasSidebar && sidebarOpen
  const toggleSidebarLabel = tab === 'agents'
    ? sidebarVisible ? 'Hide sidebar' : 'Show sidebar'
    : sidebarVisible ? 'Hide chat list' : 'Show chat list'
  const sidebarId = tab === 'agents' ? 'agents-sidebar' : 'chats-sidebar'

  return (
    <div
      className={`app-shell ${tab}-shell`}
      data-sidebar-open={sidebarVisible}
      style={{ '--chats-sidebar-preferred-width': `${sidebar.width}px` } as CSSProperties}
    >
      <div className="app-left-toolbar">
        <AppNavigation
          tab={tab}
          resolved={resolved}
          onTabChange={changeTab}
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
          </div>
        ) : null}
      </div>

      {tab === 'chats' ? (
        <ChatsSidebar
          open={sidebarVisible}
          newChatActive={isNewChat}
          projects={projects}
          looseChats={looseChats}
          selectedChatId={activeChat.id}
          busyChatId={chatTurn?.chatId ?? changingModel ?? undefined}
          expanded={expanded}
          onToggleProject={toggleProject}
          onSelectChat={selectChat}
          onNewChat={newChat}
          onNewProject={() => setCreatingProject(true)}
          onRequestRename={requestRename}
          onForkChat={forkChat}
          onRequestDelete={requestDelete}
        />
      ) : tab === 'agents' ? (
        <AgentsSidebar
          open={sidebarVisible}
          agents={agents}
          statuses={agentStatuses}
          previews={agentPreviews}
          selectedAgentId={activeAgent.id}
          onSelectAgent={selectAgent}
          onEditAgent={editAgentFromSidebar}
          onToggleHidden={toggleAgentHidden}
          onRequestDeleteAgent={setDeleteAgentTarget}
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
            serverUrl={serverUrl}
            token={token}
            connection={connection}
            savedAt={savedAt}
            live={live}
            onPrefChange={setPref}
            onServerUrlChange={(value) => {
              setServerUrl(value)
              setSavedAt(null)
            }}
            onTokenChange={setToken}
            onTest={testLiveConnection}
            onSave={saveConnection}
            onDisconnect={disconnect}
          />
        ) : tab === 'chats' ? (
          <ChatsView
            key={threadKey}
            title={activeChat.title}
            isNew={isNewChat}
            preview={!live}
            messages={messages}
            run={activeChatTurn}
            busyElsewhere={Boolean(chatTurn && !activeChatTurn)}
            loadingHistory={loadingHistory}
            historyError={activeHistoryError}
            actionError={chatActionError}
            model={selectedModel}
            modelGroups={modelGroups}
            changingModel={changingModel === activeChat.id}
            refreshingModels={refreshingModels}
            liveText={activeChatTurn?.text}
            liveTools={activeChatTurn?.tools}
            sidebarOpen={sidebarVisible}
            workspaceOpen={workspaceOpen}
            searchOpen={searchOpen}
            chats={allChats}
            context={contextByChat[activeChat.id]}
            draft={chatDrafts[activeChat.id] ?? ''}
            attachments={chatFiles[activeChat.id] ?? []}
            onDraftChange={(value) => setChatDraft(activeChat.id, value)}
            onFilesChange={(files) => setChatAttachments(activeChat.id, files)}
            onDictation={(text) => appendDictation(activeChat.id, text)}
            transcribe={live && endpoint ? (recording, signal) => transcribeAudio(endpoint, recording, signal) : undefined}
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
            onSend={(text) => sendChat(text, chatFiles[activeChat.id] ?? [])}
            onStop={() => void stopChat()}
            onOpenAttachment={openAttachment}
          />
        ) : (
          <div className="agent-screen">
            <div className="agent-screen-chat">
              <ChatView
                key={threadKey}
                title={activeAgent.name}
                agent={activeAgent}
                agentStatus={activeAgentStatus}
                agentChat
                messages={messages}
                pending={pendingKey === threadKey}
                model={model}
                modelGroups={MODEL_GROUPS}
                onOpenAgent={() => toggleAgentEditor(activeAgent.id)}
                onModelChange={(id) =>
                  setChatModels((current) => ({ ...current, [threadKey]: id }))
                }
                onSend={sendAgent}
              />
            </div>

            {inspectedAgent ? (
              <AgentInspector
                key={inspectedAgent.id}
                agent={inspectedAgent}
                status={agentStatuses[inspectedAgent.id] ?? 'idle'}
                onUpdate={updateAgent}
                onClose={closeInspector}
                onOpenSettings={() => {
                  if (inspectorTimer.current) {
                    window.clearTimeout(inspectorTimer.current)
                    inspectorTimer.current = 0
                  }
                  setInspectorAgentId(null)
                  setInspectorClosing(false)
                  changeTab('settings')
                }}
                closing={inspectorClosing}
              />
            ) : null}
          </div>
        )}
      </main>

      {tab === 'chats' ? (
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
        />
      ) : null}

      {creatingProject ? (
        <ProjectCreateDialog
          onClose={() => setCreatingProject(false)}
          onCreate={createProject}
        />
      ) : null}

      {deleteAgentTarget ? (
        <ConfirmDialog
          title="Delete this agent?"
          confirmLabel="Delete"
          onConfirm={() => deleteAgent(deleteAgentTarget.id)}
          onCancel={() => setDeleteAgentTarget(null)}
        >
          “{deleteAgentTarget.name}” and this preview's local conversation will
          be removed. Hide the agent instead to keep it around.
        </ConfirmDialog>
      ) : null}
    </div>
  )
}
