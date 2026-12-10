import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { useTheme } from '../lib/useTheme'
import {
  AGENTS,
  LOOSE_CHATS,
  MODEL_GROUPS,
  PROJECTS,
  THREADS,
} from './data'
import type { Agent, Chat, ChatMessage, MessageBlock, Project } from './data'
import { AppRail } from './AppRail'
import type { AppTab } from './AppRail'
import { ChatsSidebar } from './ChatsSidebar'
import { AgentsSidebar } from './AgentsSidebar'
import { AgentCreateDialog } from './AgentCreateDialog'
import type { CreateAgentInput } from './AgentCreateDialog'
import { AgentInspector } from './AgentInspector'
import { ChatEmpty, ChatView, FloatingToggle } from './ChatView'
import { isWorking, statusForTool } from './agentStatus'
import type { AgentStatus } from './agentStatus'
import { SettingsView } from './SettingsView'
import type { ConnectionState } from './SettingsView'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/Dialog'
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
  testConnection as testHermesConnection,
  textFromContent,
} from '../lib/hermes'
import type {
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

interface LiveAssistant {
  sessionId: string
  text: string
  tools: { name: string; result?: string; duration?: string }[]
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

function idleStatuses(): Record<string, AgentStatus> {
  return Object.fromEntries(
    AGENTS.map((agent) => [agent.id, 'idle' as AgentStatus]),
  )
}

/** Tool output often arrives as a JSON envelope; show the text inside it. */
function readableToolResult(text: string): string {
  try {
    const parsed = JSON.parse(text) as { output?: unknown }
    if (typeof parsed.output === 'string') return parsed.output
  } catch {
    /* plain text */
  }
  return text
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
      meta[session.id] = session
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
        result: readableToolResult(text).replace(/\s+/g, ' ').slice(0, 140),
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

function errorMessage(text: string): ChatMessage {
  return {
    id: `error-${Date.now()}`,
    role: 'assistant',
    time: nowTime(),
    blocks: [{ kind: 'text', text }],
  }
}

export function Workbench() {
  const { pref, resolved, setPref } = useTheme()
  const [tab, setTab] = useState<AppTab>('chats')
  const [sidebarOpen, setSidebarOpen] = useState(() => !isNarrow())
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    desktop: true,
  })
  const [projects, setProjects] = useState<Project[]>(PROJECTS)
  const [looseChats, setLooseChats] = useState<Chat[]>(LOOSE_CHATS)
  const [selectedChatId, setSelectedChatId] = useState<string | null>('nav')
  const [agents, setAgents] = useState<Agent[]>(AGENTS)
  const [creatingAgent, setCreatingAgent] = useState(false)
  const [selectedAgentId, setSelectedAgentId] = useState(AGENTS[0].id)
  const [inspectorAgentId, setInspectorAgentId] = useState<string | null>(null)
  const [deleteAgentTarget, setDeleteAgentTarget] = useState<Agent | null>(null)
  const [pendingKey, setPendingKey] = useState<string | null>(null)
  const [agentStatuses, setAgentStatuses] = useState<
    Record<string, AgentStatus>
  >(idleStatuses)
  const [chatModels, setChatModels] = useState<Record<string, string>>({})
  const [deleteTarget, setDeleteTarget] = useState<Chat | null>(null)
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>(
    makeInitialThreads,
  )

  const [live, setLive] = useState(false)
  const [endpoint, setEndpoint] = useState<HermesEndpoint | null>(null)
  const [liveMeta, setLiveMeta] = useState<
    Record<string, HermesSessionPreview>
  >({})
  const [liveModels, setLiveModels] = useState<HermesModelOptions | null>(null)
  const [liveAssistant, setLiveAssistant] = useState<LiveAssistant | null>(null)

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
  const statusTimers = useRef<Record<string, number>>({})
  const gatewayRef = useRef<HermesGateway | null>(null)
  const runtimeRef = useRef<Map<string, string>>(new Map())
  const historyLoadedRef = useRef<Set<string>>(new Set())
  const activeRuntimeRef = useRef<string | null>(null)
  const streamStoredRef = useRef<string | null>(null)
  const streamTextRef = useRef('')
  const streamFlushRef = useRef(0)
  const streamToolsRef = useRef<
    { name: string; result?: string; duration?: string }[]
  >([])
  const eventHandlerRef = useRef<(params: unknown) => void>(() => {})
  const bootedRef = useRef(false)

  useEffect(() => {
    const pendingTimers = timers.current
    const pendingStatusTimers = statusTimers.current
    return () => {
      for (const timer of pendingTimers) window.clearTimeout(timer)
      for (const timer of Object.values(pendingStatusTimers)) {
        window.clearTimeout(timer)
      }
      if (streamFlushRef.current) window.clearTimeout(streamFlushRef.current)
      gatewayRef.current?.close()
    }
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && isNarrow()) setSidebarOpen(false)
      if (event.key.toLowerCase() === 'b' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setSidebarOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const allChats = useMemo<(Chat & { project?: string })[]>(
    () => [
      ...projects.flatMap((project) =>
        project.chats.map((chat) => ({ ...chat, project: project.name })),
      ),
      ...looseChats,
    ],
    [projects, looseChats],
  )

  const draftChat: Chat = { id: DRAFT_ID, title: 'New chat', time: 'now' }
  const activeChat = useMemo<(Chat & { project?: string }) | null>(() => {
    if (selectedChatId) {
      const found = allChats.find((chat) => chat.id === selectedChatId)
      if (found) return found
      if (live) return allChats[0] ?? draftChat
    }
    if (live) return draftChat
    return allChats[0] ?? null
  }, [selectedChatId, allChats, live])

  const activeAgent =
    agents.find((agent) => agent.id === selectedAgentId) ?? agents[0]
  const inspectedAgent =
    (inspectorAgentId &&
      agents.find((agent) => agent.id === inspectorAgentId)) ||
    null
  const chatAgent = agents.find((agent) => agent.id === 'hermes') ?? agents[0]
  const activeAgentStatus = agentStatuses[activeAgent.id] ?? 'idle'
  const chatAgentStatus = agentStatuses[chatAgent.id] ?? 'idle'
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
      : activeChat
        ? `chat:${activeChat.id}`
        : 'chat:none'
  const messages = threads[threadKey] ?? []
  const model = live
    ? (activeChat && liveMeta[activeChat.id]?.model) ||
      liveModels?.model ||
      'hermes-agent'
    : chatModels[threadKey] ??
      (tab === 'agents' && activeAgent.local
        ? 'local/qwen3-8b'
        : 'hermes-agent')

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

  /** Cancels a pending chunk flush so it cannot revive a finished turn. */
  function clearStreamFlush() {
    if (streamFlushRef.current) {
      window.clearTimeout(streamFlushRef.current)
      streamFlushRef.current = 0
    }
  }

  /**
   * Stream deltas arrive per token. Publishing them on a short timer keeps the
   * answer arriving in readable chunks instead of letter by letter.
   */
  function scheduleStreamFlush() {
    if (streamFlushRef.current) return
    streamFlushRef.current = window.setTimeout(() => {
      streamFlushRef.current = 0
      const id = streamStoredRef.current
      if (!id) return
      setLiveAssistant({
        sessionId: id,
        text: streamTextRef.current,
        tools: [...streamToolsRef.current],
      })
    }, 60)
  }

  /** Moves the streamed text so far into a normal bubble; the status line stays below it. */
  function commitStreamedText(stored: string) {
    clearStreamFlush()
    const text = streamTextRef.current.trim()
    streamTextRef.current = ''
    if (text) {
      const message: ChatMessage = {
        id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: 'assistant',
        time: nowTime(),
        blocks: [{ kind: 'text', text }],
      }
      setThreads((current) => ({
        ...current,
        [`chat:${stored}`]: [...(current[`chat:${stored}`] ?? []), message],
      }))
    }
    setLiveAssistant({
      sessionId: stored,
      text: '',
      tools: [...streamToolsRef.current],
    })
  }

  function handleGatewayEvent(raw: unknown) {
    const params = raw as {
      type?: string
      payload?: Record<string, unknown>
      session_id?: string
    }
    const type = params.type
    const payload = params.payload ?? {}
    const sessionId = params.session_id

    if (type === 'gateway.closed') {
      const stored = streamStoredRef.current
      if (stored) {
        setThreads((current) => ({
          ...current,
          [`chat:${stored}`]: [
            ...(current[`chat:${stored}`] ?? []),
            errorMessage(
              'The gateway socket closed before the turn finished. Reconnect and try again.',
            ),
          ],
        }))
      }
      clearStreamFlush()
      activeRuntimeRef.current = null
      streamStoredRef.current = null
      streamTextRef.current = ''
      streamToolsRef.current = []
      setLiveAssistant(null)
      setPendingKey(null)
      updateAgentStatus('hermes', 'error')
      setConnection((current) =>
        current.kind === 'checking'
          ? current
          : { kind: 'error', message: 'The gateway socket closed.' },
      )
      return
    }

    if (type === 'session.title') {
      const stored =
        typeof payload.session_id === 'string' ? payload.session_id : null
      const title = typeof payload.title === 'string' ? payload.title : ''
      if (stored && title) {
        setProjects((current) =>
          current.map((project) => ({
            ...project,
            chats: project.chats.map((chat) =>
              chat.id === stored ? { ...chat, title } : chat,
            ),
          })),
        )
        setLooseChats((current) =>
          current.map((chat) =>
            chat.id === stored ? { ...chat, title } : chat,
          ),
        )
      }
      return
    }

    if (!activeRuntimeRef.current || sessionId !== activeRuntimeRef.current) {
      return
    }
    const stored = streamStoredRef.current
    if (!stored) return

    if (
      type === 'message.start' ||
      type === 'thinking.delta' ||
      type === 'reasoning.delta' ||
      type === 'reasoning.available'
    ) {
      updateAgentStatus('hermes', 'thinking')
      return
    }

    if (type === 'tool.start' || type === 'tool.progress') {
      // Text written before a tool call is finished: it becomes its own bubble.
      if (type === 'tool.start') commitStreamedText(stored)
      const name = typeof payload.name === 'string' ? payload.name : ''
      updateAgentStatus('hermes', name ? statusForTool(name) : 'working')
      return
    }

    if (type === 'message.interim') {
      // Commentary such as "I'll check the fresh emails now" is a normal bubble.
      const text = typeof payload.text === 'string' ? payload.text : ''
      if (!payload.already_streamed && text) streamTextRef.current = text
      commitStreamedText(stored)
      updateAgentStatus('hermes', 'thinking')
      return
    }

    if (type === 'message.delta') {
      // The final answer is streaming: the status line hides while this text is live.
      const delta = typeof payload.text === 'string' ? payload.text : ''
      if (!delta) return
      updateAgentStatus('hermes', 'composing')
      streamTextRef.current += delta
      scheduleStreamFlush()
      return
    }

    if (type === 'tool.complete') {
      updateAgentStatus('hermes', 'thinking')
      const name = typeof payload.name === 'string' ? payload.name : 'tool'
      const result =
        typeof payload.summary === 'string'
          ? payload.summary
          : typeof payload.result_text === 'string'
            ? payload.result_text
            : ''
      const duration =
        typeof payload.duration_s === 'number'
          ? `${payload.duration_s.toFixed(1)}s`
          : undefined
      streamToolsRef.current.push({
        name,
        result: readableToolResult(result)
          .replace(/\s+/g, ' ')
          .slice(0, 140),
        duration,
      })
      setLiveAssistant({
        sessionId: stored,
        text: streamTextRef.current,
        tools: [...streamToolsRef.current],
      })
      return
    }

    if (type === 'message.complete') {
      const finalText =
        typeof payload.text === 'string' && payload.text.trim()
          ? payload.text
          : streamTextRef.current
      const failure =
        typeof payload.error === 'string'
          ? payload.error
          : typeof payload.failure_reason === 'string'
            ? payload.failure_reason
            : ''

      const blocks: MessageBlock[] = []
      if (finalText.trim()) {
        blocks.push({ kind: 'text', text: finalText })
      }
      for (const tool of streamToolsRef.current) {
        blocks.push({
          kind: 'tool',
          name: tool.name,
          result: tool.result ?? '',
          duration: tool.duration ?? '',
        })
      }
      if (failure && !finalText.trim()) {
        blocks.push({ kind: 'text', text: `Run failed: ${failure}` })
      }

      if (blocks.length > 0) {
        const message: ChatMessage = {
          id: `live-${Date.now()}`,
          role: 'assistant',
          time: nowTime(),
          blocks,
        }
        setThreads((current) => ({
          ...current,
          [`chat:${stored}`]: [...(current[`chat:${stored}`] ?? []), message],
        }))
      }

      clearStreamFlush()
      activeRuntimeRef.current = null
      streamStoredRef.current = null
      streamTextRef.current = ''
      streamToolsRef.current = []
      setLiveAssistant(null)
      setPendingKey(null)
      updateAgentStatus('hermes', failure ? 'error' : 'done')
      void refreshRoster()
    }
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
    setProjects(nextProjects)
    setLooseChats(loose)
    setLiveMeta(meta)
    setExpanded((current) => {
      const next = { ...current }
      for (const project of nextProjects) next[project.id] = true
      return next
    })
    if (selectFirst) {
      setSelectedChatId(mostRecentChat(nextProjects, loose, meta))
    }
  }

  async function refreshRoster() {
    if (!endpoint) return
    try {
      const tree = await fetchProjectTree(endpoint)
      applyRoster(tree, false)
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
      historyLoadedRef.current = new Set()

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
    if (bootedRef.current) return
    bootedRef.current = true
    const saved = readStoredConnection()
    if (saved) {
      void connectLive(saved, { select: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!live || !endpoint || !selectedChatId) return
    if (selectedChatId === DRAFT_ID) return
    if (historyLoadedRef.current.has(selectedChatId)) return

    historyLoadedRef.current.add(selectedChatId)
    let cancelled = false

    fetchHistory(endpoint, selectedChatId)
      .then((history) => {
        if (cancelled) return
        setThreads((current) => ({
          ...current,
          [`chat:${selectedChatId}`]: mapHistory(history.messages),
        }))
      })
      .catch((error) => {
        if (cancelled) return
        historyLoadedRef.current.delete(selectedChatId)
        setThreads((current) => ({
          ...current,
          [`chat:${selectedChatId}`]: [
            ...(current[`chat:${selectedChatId}`] ?? []),
            errorMessage(describeHermesError(error)),
          ],
        }))
      })

    return () => {
      cancelled = true
    }
  }, [live, endpoint, selectedChatId])

  function closeSidebarIfNarrow() {
    if (isNarrow()) setSidebarOpen(false)
  }

  function changeTab(next: AppTab) {
    setTab(next)
    if (next === 'settings') {
      setInspectorAgentId(null)
      if (isNarrow()) setSidebarOpen(false)
      return
    }
    if (isNarrow()) setSidebarOpen(true)
  }

  function selectChat(id: string) {
    setSelectedChatId(id)
    setTab('chats')
    closeSidebarIfNarrow()
  }

  function selectAgent(id: string) {
    setSelectedAgentId(id)
    setTab('agents')
    setInspectorAgentId((current) => (current ? id : null))
    closeSidebarIfNarrow()
  }

  function openAgentEditor(id: string) {
    setInspectorAgentId(id)
  }

  function editAgentFromSidebar(id: string) {
    setSelectedAgentId(id)
    setTab('agents')
    setInspectorAgentId(id)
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

    // Never leave the sidebar without a visible agent.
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

    // If the last visible agent goes away, bring a hidden one back out.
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

  function newChat() {
    if (live) {
      setSelectedChatId(null)
      setTab('chats')
      setQuery('')
      closeSidebarIfNarrow()
      return
    }

    const id = `draft-${Date.now()}`
    setLooseChats((current) => [
      { id, title: 'Untitled chat', time: 'now' },
      ...current,
    ])
    setSelectedChatId(id)
    setTab('chats')
    setQuery('')
    closeSidebarIfNarrow()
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
      if (resumed) {
        await gateway
          .request('session.close', { session_id: runtime })
          .catch(() => undefined)
        runtimeRef.current.delete(id)
      }
      void refreshRoster()
    } catch {
      void refreshRoster()
    }
  }

  function renameChat(id: string, title: string) {
    applyTitle(id, title)
    if (live) void renameLive(id, title)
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
      setLooseChats((current) => [
        {
          id: branch.stored_session_id,
          title: branch.title || `${source.title} (fork)`,
          time: 'now',
        },
        ...current,
      ])
      setSelectedChatId(branch.stored_session_id)
      setTab('chats')
      void refreshRoster()
    } catch {
      void refreshRoster()
    }
  }

  function forkChat(id: string) {
    if (live) {
      void forkLive(id)
      return
    }

    const source = allChats.find((chat) => chat.id === id)
    if (!source) return

    const fork: Chat = {
      id: `fork-${Date.now()}`,
      title: `${source.title} (fork)`,
      time: 'now',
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
    setChatModels((current) => ({
      ...current,
      [`chat:${fork.id}`]: current[`chat:${id}`] ?? 'hermes-agent',
    }))
    setSelectedChatId(fork.id)
    setTab('chats')
  }

  function requestDelete(id: string) {
    const chat = allChats.find((entry) => entry.id === id)
    if (chat) setDeleteTarget(chat)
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
    } catch {
      void refreshRoster()
      return
    }

    historyLoadedRef.current.delete(id)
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
    if (selectedChatId === id) setSelectedChatId(next?.id ?? null)
    void refreshRoster()
  }

  function deleteChat(id: string) {
    if (live) {
      setDeleteTarget(null)
      void deleteLive(id)
      return
    }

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
    setChatModels((current) => {
      const next = { ...current }
      delete next[`chat:${id}`]
      return next
    })
    setPendingKey((current) => (current === `chat:${id}` ? null : current))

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

  async function sendLive(text: string) {
    if (!endpoint || !activeChat) return
    const existingId =
      activeChat.id === DRAFT_ID ? null : activeChat.id
    const optimisticKey = `chat:${existingId ?? DRAFT_ID}`
    const userMessage: ChatMessage = {
      id: `local-${Date.now()}`,
      role: 'user',
      blocks: [{ kind: 'text', text }],
    }

    setThreads((current) => ({
      ...current,
      [optimisticKey]: [...(current[optimisticKey] ?? []), userMessage],
    }))
    setPendingKey(optimisticKey)
    setLiveAssistant({
      sessionId: existingId ?? DRAFT_ID,
      text: '',
      tools: [],
    })
    updateAgentStatus('hermes', 'thinking')
    clearStreamFlush()
    streamTextRef.current = ''
    streamToolsRef.current = []

    let stored = existingId

    try {
      const gateway = ensureGateway()

      if (!stored) {
        const created = await gateway.request<{
          session_id: string
          stored_session_id: string
        }>('session.create', { source: 'desktop' })
        stored = created.stored_session_id
        runtimeRef.current.set(stored, created.session_id)
        historyLoadedRef.current.add(stored)

        setSelectedChatId(stored)
        setLooseChats((current) => [
          { id: stored!, title: 'New chat', time: 'now' },
          ...current,
        ])
        setThreads((current) => {
          const optimistic = current[optimisticKey] ?? []
          const next = {
            ...current,
            [`chat:${stored}`]: [
              ...(current[`chat:${stored}`] ?? []),
              ...optimistic,
            ],
          }
          delete next[optimisticKey]
          return next
        })
        setPendingKey(`chat:${stored}`)
      }

      if (!stored) throw new Error('Could not create a session.')

      let runtime = runtimeRef.current.get(stored)
      if (!runtime) {
        const resumed = await gateway.request<{ session_id: string }>(
          'session.resume',
          { session_id: stored, source: 'desktop', omit_messages: true },
        )
        runtime = resumed.session_id
        runtimeRef.current.set(stored, runtime)
      }

      activeRuntimeRef.current = runtime
      streamStoredRef.current = stored
      setLiveAssistant({ sessionId: stored, text: '', tools: [] })
      setPendingKey(`chat:${stored}`)

      await gateway.request('prompt.submit', {
        session_id: runtime,
        text,
      })
    } catch (error) {
      const message = describeHermesError(error)
      const key = stored ? `chat:${stored}` : optimisticKey
      setThreads((current) => ({
        ...current,
        [key]: [...(current[key] ?? []), errorMessage(message)],
      }))
      setPendingKey(null)
      setLiveAssistant(null)
      clearStreamFlush()
      activeRuntimeRef.current = null
      streamStoredRef.current = null
      streamTextRef.current = ''
      streamToolsRef.current = []
      updateAgentStatus('hermes', 'error')
    }
  }

  function send(text: string) {
    if (live && tab === 'chats') {
      void sendLive(text)
      return
    }

    const key = threadKey
    const replyName = tab === 'agents' ? activeAgent.name : 'Hermes'
    const statusAgentId = tab === 'agents' ? activeAgent.id : 'hermes'
    const userMessage: ChatMessage = {
      id: `${key}-u-${Date.now()}`,
      role: 'user',
      blocks: [{ kind: 'text', text }],
    }

    setThreads((current) => ({
      ...current,
      [key]: [...(current[key] ?? []), userMessage],
    }))
    setPendingKey(key)
    updateAgentStatus(statusAgentId, 'thinking')

    const work = tab === 'agents' ? activeAgent.demoWork : undefined
    const schedule = (ms: number, run: () => void) => {
      timers.current.push(window.setTimeout(run, ms))
    }
    if (work) schedule(400, () => updateAgentStatus(statusAgentId, work))
    schedule(work ? 1100 : 400, () =>
      updateAgentStatus(statusAgentId, 'composing'),
    )

    const timer = window.setTimeout(() => {
      const reply: ChatMessage = {
        id: `${key}-a-${Date.now()}`,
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
      setThreads((current) => ({
        ...current,
        [key]: [...(current[key] ?? []), reply],
      }))
      setPendingKey((current) => (current === key ? null : current))
      updateAgentStatus(statusAgentId, 'done')
    }, 1800)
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
    historyLoadedRef.current.clear()
    clearStreamFlush()
    activeRuntimeRef.current = null
    streamStoredRef.current = null
    streamTextRef.current = ''
    streamToolsRef.current = []
    setEndpoint(null)
    setLive(false)
    setLiveModels(null)
    setLiveMeta({})
    setLiveAssistant(null)
    setConnection({ kind: 'idle' })
    setSavedAt(null)
    setPendingKey(null)
    for (const timer of Object.values(statusTimers.current)) {
      window.clearTimeout(timer)
    }
    statusTimers.current = {}
    setAgentStatuses(idleStatuses())
    setAgents(AGENTS)
    setInspectorAgentId(null)
    setDeleteAgentTarget(null)
    setProjects(PROJECTS)
    setLooseChats(LOOSE_CHATS)
    setSelectedChatId('nav')
    setThreads(makeInitialThreads())
    setExpanded({ desktop: true })
    setTab('chats')
    try {
      localStorage.removeItem(CONNECTION_KEY)
      localStorage.removeItem(LEGACY_SERVER_KEY)
    } catch {
      /* storage may be unavailable */
    }
  }

  const draft = activeChat?.id === DRAFT_ID
  const streamingHere =
    liveAssistant &&
    activeChat &&
    liveAssistant.sessionId === activeChat.id

  const streamingNow =
    Boolean(liveAssistant?.text) && liveAssistant?.sessionId === activeChat?.id
  const liveStatus = tab === 'agents' ? activeAgentStatus : chatAgentStatus
  const activity: AgentStatus | null =
    pendingKey === threadKey && !streamingNow
      ? isWorking(liveStatus)
        ? liveStatus
        : 'thinking'
      : null

  return (
    <div className="app-shell">
      <AppRail
        tab={tab}
        resolved={resolved}
        onTabChange={changeTab}
        onToggleTheme={() =>
          setPref(resolved === 'dark' ? 'light' : 'dark')
        }
      />

      {tab === 'chats' ? (
        <ChatsSidebar
          open={sidebarOpen}
          projects={projects}
          looseChats={looseChats}
          selectedChatId={activeChat?.id ?? ''}
          expanded={expanded}
          query={query}
          onQueryChange={setQuery}
          onToggleProject={toggleProject}
          onSelectChat={selectChat}
          onNewChat={newChat}
          onRenameChat={renameChat}
          onForkChat={forkChat}
          onRequestDelete={requestDelete}
          onOpenSettings={() => changeTab('settings')}
          onHide={() => setSidebarOpen(false)}
        />
      ) : tab === 'agents' ? (
        <AgentsSidebar
          open={sidebarOpen}
          agents={agents}
          statuses={agentStatuses}
          previews={agentPreviews}
          selectedAgentId={activeAgent.id}
          onSelectAgent={selectAgent}
          onEditAgent={editAgentFromSidebar}
          onToggleHidden={toggleAgentHidden}
          onRequestDeleteAgent={setDeleteAgentTarget}
          onCreateAgent={() => setCreatingAgent(true)}
          onOpenSettings={() => changeTab('settings')}
        />
      ) : null}

      <div
        className="app-scrim"
        data-open={sidebarOpen}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <main
        className={`app-main${inspectedAgent && tab !== 'settings' ? ' is-inspecting' : ''}`}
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
          activeChat ? (
            <ChatView
              key={threadKey}
              title={draft ? 'New chat' : activeChat.title}
              agent={chatAgent}
              agentStatus={chatAgentStatus}
              activity={activity}
              messages={messages}
              pending={pendingKey === threadKey}
              model={model}
              modelGroups={live ? undefined : MODEL_GROUPS}
              liveText={streamingHere ? liveAssistant.text : undefined}
              liveTools={streamingHere ? liveAssistant.tools : undefined}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((open) => !open)}
              onOpenAgent={() => openAgentEditor(chatAgent.id)}
              onModelChange={
                live
                  ? undefined
                  : (id) =>
                      setChatModels((current) => ({
                        ...current,
                        [threadKey]: id,
                      }))
              }
              onSend={send}
            />
          ) : (
            <section className="chat-view">
              {sidebarOpen ? null : (
                <FloatingToggle onClick={() => setSidebarOpen(true)} />
              )}
              <div className="chat-scroll">
                <ChatEmpty
                  agent={chatAgent}
                  title="No chat selected"
                  line="Create a chat to start writing."
                >
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={Plus}
                    onClick={newChat}
                  >
                    New chat
                  </Button>
                </ChatEmpty>
              </div>
            </section>
          )
        ) : (
          <ChatView
            key={threadKey}
            title={activeAgent.name}
            agent={activeAgent}
            agentStatus={activeAgentStatus}
            activity={activity}
            agentChat
            messages={messages}
            pending={pendingKey === threadKey}
            model={model}
            modelGroups={MODEL_GROUPS}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((open) => !open)}
            onOpenAgent={() => openAgentEditor(activeAgent.id)}
            onModelChange={(id) =>
              setChatModels((current) => ({ ...current, [threadKey]: id }))
            }
            onSend={send}
          />
        )}

        {inspectedAgent && tab !== 'settings' ? (
          <AgentInspector
            key={inspectedAgent.id}
            agent={inspectedAgent}
            status={agentStatuses[inspectedAgent.id] ?? 'idle'}
            onUpdate={updateAgent}
            onClose={() => setInspectorAgentId(null)}
            onOpenSettings={() => {
              setInspectorAgentId(null)
              changeTab('settings')
            }}
          />
        ) : null}
      </main>

      {creatingAgent ? (
        <AgentCreateDialog
          onClose={() => setCreatingAgent(false)}
          onCreate={createAgent}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          title="Delete this chat?"
          confirmLabel="Delete"
          onConfirm={() => deleteChat(deleteTarget.id)}
          onCancel={() => setDeleteTarget(null)}
        >
          “{deleteTarget.title}” will be removed from this preview. The
          transcript stays on the server until purged.
        </ConfirmDialog>
      ) : null}

      {deleteAgentTarget ? (
        <ConfirmDialog
          title="Delete this agent?"
          confirmLabel="Delete"
          onConfirm={() => deleteAgent(deleteAgentTarget.id)}
          onCancel={() => setDeleteAgentTarget(null)}
        >
          “{deleteAgentTarget.name}” and this preview’s local conversation
          will be removed. Hide the agent instead to keep it around.
        </ConfirmDialog>
      ) : null}
    </div>
  )
}
