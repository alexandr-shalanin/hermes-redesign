import { useEffect, useMemo, useRef, useState } from 'react'
import type { ApprovalChoice, ApprovalRequest } from '../lib/approvals'
import {
  openCodeApproval,
  openCodeMessages,
  openCodeModels,
  openCodePermissionReply,
  openCodeRequest,
  readOpenCodeAttachment,
  sessionPath,
} from '../lib/openCode'
import type {
  OpenCodeCatalog, OpenCodeEndpoint, OpenCodeMessage,
  OpenCodePermission, OpenCodeProject, OpenCodeQuestion, OpenCodeSession, OpenCodeStatus,
} from '../lib/openCode'
import type { Chat, ChatModel, ChatRun, MessageQuote, Project } from './data'
import type { MessageSegment } from './chatGroups'

export const OPEN_CODE_DRAFT = '__opencode_draft__'
const DEFAULT_MODEL: ChatModel = { id: '', label: 'Server default' }
type Folder = { path: string; name: string }
type Run = ChatRun & { replyId: string; segments: MessageSegment[] }
type OpenCodePath = { directory: string }

function storageKey(url: string) {
  return `opencode-folders:${url}`
}

function readFolders(url: string): { pinned: Folder[]; hidden: string[] } {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey(url)) ?? 'null')
    return { pinned: value?.pinned ?? [], hidden: value?.hidden ?? [] }
  } catch {
    return { pinned: [], hidden: [] }
  }
}

function label(path: string) {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function byTime(a: OpenCodeSession, b: OpenCodeSession) {
  return b.time.updated - a.time.updated
}

export function useOpenCodeWorkspace(endpoint: OpenCodeEndpoint, visible: boolean) {
  const [selectedId, setSelectedId] = useState(OPEN_CODE_DRAFT)
  const [draftDirectory, setDraftDirectory] = useState('')
  const [sessions, setSessions] = useState<OpenCodeSession[]>([])
  const [serverProjects, setServerProjects] = useState<OpenCodeProject[]>([])
  const [root, setRoot] = useState('')
  const [folders, setFolders] = useState(() => readFolders(endpoint.url))
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [history, setHistory] = useState<Record<string, OpenCodeMessage[]>>({})
  const [drafts, setDrafts] = useState<Record<string, { text: string; files: File[] }>>({})
  const [catalog, setCatalog] = useState<OpenCodeCatalog>()
  const [models, setModels] = useState<Record<string, ChatModel>>({})
  const [runs, setRuns] = useState<Record<string, Run>>({})
  const [status, setStatus] = useState<Record<string, OpenCodeStatus>>({})
  const [permissions, setPermissions] = useState<OpenCodePermission[]>([])
  const [questions, setQuestions] = useState<OpenCodeQuestion[]>([])
  const [error, setError] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [loading, setLoading] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [ready, setReady] = useState(false)
  const [historyVersion, retryHistory] = useState(0)
  const currentEndpoint = useRef(endpoint)
  currentEndpoint.current = endpoint
  const sending = useRef(new Set<string>())
  const selectedRef = useRef(selectedId)
  selectedRef.current = selectedId
  const stopPending = useRef(new Set<string>())

  const room = sessions.find((session) => session.id === selectedId)
  const directory = room?.directory || draftDirectory || root
  const isNew = selectedId === OPEN_CODE_DRAFT
  const rawMessages = history[selectedId]
  const modelCatalog = useMemo(() => catalog ? openCodeModels(catalog) : { groups: [], model: undefined }, [catalog])
  const lastModel = rawMessages?.slice().reverse().find((message) => message.info.role === 'user')?.info.model
  const selectedModel = models[selectedId] ?? (lastModel
    ? { id: lastModel.modelID, provider: lastModel.providerID }
    : modelCatalog.model ?? DEFAULT_MODEL)

  const [projects, looseChats] = useMemo(() => {
    const mappings = new Map(serverProjects.filter((project) => project.id !== 'global' && project.worktree !== '/')
      .map((project) => [project.worktree, { id: project.worktree, name: project.name || label(project.worktree),
        path: project.worktree, location: 'cloud' as const, chats: [] as Chat[] }]))
    for (const folder of folders.pinned) {
      mappings.set(folder.path, { id: folder.path, name: folder.name, path: folder.path, location: 'cloud', chats: [] })
    }
    const loose: Chat[] = []
    for (const session of sessions) {
      if (session.time.archived) continue
      const chat = { id: session.id, title: session.title, time: new Date(session.time.updated).toLocaleDateString() }
      const project = serverProjects.find(({ id }) => id === session.projectID)
      const group = mappings.get(session.directory) ?? (project && mappings.get(project.worktree))
      if (group && !folders.hidden.includes(group.id)) group.chats.push(chat)
      else loose.push(chat)
    }
    return [[...mappings.values()].filter((project) => !folders.hidden.includes(project.id)), loose] as const
  }, [sessions, serverProjects, folders])

  useEffect(() => {
    setSelectedId(OPEN_CODE_DRAFT)
    setDraftDirectory('')
    setSessions([])
    setServerProjects([])
    setRoot('')
    setFolders(readFolders(endpoint.url))
    setHistory({})
    setDrafts({})
    setModels({})
    setCatalog(undefined)
    setReady(false)
    setStatus({})
    setPermissions([])
    setQuestions([])
    setError('')
    setRuns({})
    sending.current.clear()
    stopPending.current.clear()
  }, [endpoint])

  useEffect(() => {
    if (visible) void refresh()
  }, [visible, endpoint])

  async function refresh() {
    setLoading(true)
    setError('')
    try {
      const [path, projectList, sessionList, providers] = await Promise.all([
        openCodeRequest<OpenCodePath>(endpoint, '/path'),
        openCodeRequest<OpenCodeProject[]>(endpoint, '/project'),
        openCodeRequest<OpenCodeSession[]>(endpoint, '/session'),
        openCodeRequest<OpenCodeCatalog>(endpoint, '/provider'),
      ])
      if (currentEndpoint.current !== endpoint) return
      setRoot(path.directory)
      setServerProjects(projectList)
      setSessions([...sessionList].sort(byTime))
      setCatalog(providers)
      setReady(true)
    } catch (reason) {
      if (currentEndpoint.current !== endpoint) return
      setError(errorMessage(reason))
    } finally {
      if (currentEndpoint.current === endpoint) setLoading(false)
    }
  }

  useEffect(() => {
    if (!room || !ready || !visible) return
    const id = room.id
    const directory = room.directory
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    let first = true

    async function poll() {
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(10_000)])
      try {
        const [messages, working, requests, queries] = await Promise.all([
          openCodeRequest<OpenCodeMessage[]>(endpoint, `${sessionPath(id)}/message`, { directory, signal }),
          openCodeRequest<Record<string, OpenCodeStatus>>(endpoint, '/session/status', { directory, signal }),
          openCodeRequest<OpenCodePermission[]>(endpoint, '/permission', { directory, signal }),
          openCodeRequest<OpenCodeQuestion[]>(endpoint, '/question', { directory, signal }),
        ])
        if (abort.signal.aborted) return
        setHistory((previous) => ({ ...previous, [id]: messages }))
        setStatus(working)
        setPermissions(requests.filter((item) => item.sessionID === id))
        setQuestions(queries.filter((item) => item.sessionID === id))
        setHistoryError('')
      } catch (reason) {
        if (abort.signal.aborted) return
        setHistoryError(errorMessage(reason))
      } finally {
        if (!abort.signal.aborted) {
          if (first) setHistoryLoading(false)
          first = false
          timer = setTimeout(poll, sending.current.has(id) ? 550 : 1_800)
        }
      }
    }

    setHistoryError('')
    setHistoryLoading(!rawMessages)
    setPermissions([])
    setQuestions([])
    void poll()
    return () => { abort.abort(); clearTimeout(timer) }
  }, [endpoint, ready, room?.id, room?.directory, visible, historyVersion])

  function updateFolders(value: typeof folders) {
    localStorage.setItem(storageKey(endpoint.url), JSON.stringify(value))
    setFolders(value)
  }

  async function addFolder(name: string, path: string) {
    path = path.trim()
    if (!path.startsWith('/') && !/^[a-zA-Z]:[\\/]/.test(path)) {
      throw new Error('Enter the absolute folder path on the OpenCode server.')
    }
    const info = await openCodeRequest<OpenCodePath>(endpoint, '/path', { directory: path })
    await openCodeRequest(endpoint, '/file', { directory: info.directory, query: { path: '.' } })
    if (currentEndpoint.current !== endpoint) return
    path = info.directory
    updateFolders({ pinned: [...folders.pinned.filter((item) => item.path !== path), { path, name }], hidden: folders.hidden.filter((item) => item !== path) })
    newChat(path)
  }

  function removeFolder(project: Project) {
    updateFolders({ pinned: folders.pinned.filter((folder) => folder.path !== project.path), hidden: [...new Set([...folders.hidden, project.id])] })
  }

  function newChat(path = '') {
    setDraftDirectory(path)
    setSelectedId(OPEN_CODE_DRAFT)
    setError('')
    if (path) setExpanded((values) => ({ ...values, [path]: true }))
  }

  function select(id: string) {
    setSelectedId(id)
    setError('')
  }

  function updateDraft(id: string, patch: Partial<{ text: string; files: File[] }>) {
    setDrafts((value) => ({
      ...value,
      [id]: { text: patch.text ?? value[id]?.text ?? '', files: patch.files ?? value[id]?.files ?? [] },
    }))
  }

  function upsertSession(session: OpenCodeSession) {
    setSessions((previous) => [session, ...previous.filter((other) => other.id !== session.id)].sort(byTime))
  }

  async function send(text: string, quote?: MessageQuote, files: File[] = []) {
    if (!ready || sending.current.has(selectedId) || status[selectedId]?.type === 'busy' || status[selectedId]?.type === 'retry') return
    const initial = selectedId
    const explicitModel = models[initial]
    let target = room
    const startedAt = performance.now()
    const busy = { startedAt, stage: 'Preparing' as const, replyId: `pending-${initial}`, segments: [] }
    sending.current.add(initial)
    setRuns((previous) => ({ ...previous, [initial]: busy }))
    setError('')
    let posted = false
    try {
      const attachments = await Promise.all(files.map(readOpenCodeAttachment))
      if (currentEndpoint.current !== endpoint) return
      if (!target) {
        target = await openCodeRequest<OpenCodeSession>(endpoint, '/session', {
          directory,
          method: 'POST',
          body: {},
        })
        if (currentEndpoint.current !== endpoint) return
        upsertSession(target)
        sending.current.add(target.id)
        if (selectedRef.current === initial) setSelectedId(target.id)
        setRuns((previous) => ({ ...previous, [target!.id]: { ...busy, stage: 'Thinking' } }))
        if (models[initial]) setModels((previous) => ({ ...previous, [target!.id]: models[initial] }))
      }
      const content = quote ? `Replying to ${quote.author}:\n> ${quote.excerpt.replace(/\n/g, '\n> ')}\n\n${text}` : text
      const result = await openCodeRequest<OpenCodeMessage>(endpoint, `${sessionPath(target.id)}/message`, {
        directory: target.directory,
        method: 'POST',
        signal: AbortSignal.timeout(15 * 60_000),
        body: {
          parts: [...(content.trim() ? [{ type: 'text', text: content }] : []), ...attachments],
          ...(explicitModel?.provider && explicitModel.id ? { model: { providerID: explicitModel.provider, modelID: explicitModel.id } } : {}),
        },
      })
      posted = true
      if (currentEndpoint.current !== endpoint) return
      if (result?.info.error && !stopPending.current.has(target.id)) {
        setError(result.info.error.data?.message ?? result.info.error.name)
      }
    } catch (reason) {
      if (currentEndpoint.current === endpoint && (!target || !stopPending.current.has(target.id))) {
        setError(errorMessage(reason))
        if (target && initial !== target.id) updateDraft(target.id, { text, files })
      }
    } finally {
      if (currentEndpoint.current === endpoint) {
        sending.current.delete(initial)
        if (target) {
          const id = target.id
          sending.current.delete(id)
          stopPending.current.delete(id)
          void Promise.allSettled([
            openCodeRequest<OpenCodeSession>(endpoint, sessionPath(id), { directory: target.directory }),
            openCodeRequest<OpenCodeMessage[]>(endpoint, `${sessionPath(id)}/message`, { directory: target.directory }),
          ]).then(([session, messages]) => {
            if (currentEndpoint.current !== endpoint) return
            if (session.status === 'fulfilled') upsertSession(session.value)
            if (messages.status === 'fulfilled') setHistory((previous) => ({ ...previous, [id]: messages.value }))
          })
        }
        if (posted) updateDraft(initial, { text: '', files: [] })
        setRuns((previous) => {
          const next = { ...previous }
          delete next[initial]
          if (target) delete next[target.id]
          return next
        })
      }
    }
  }

  async function stop() {
    if (!room) return
    stopPending.current.add(room.id)
    try {
      await openCodeRequest(endpoint, `${sessionPath(room.id)}/abort`, { directory: room.directory, method: 'POST' })
      retryHistory((version) => version + 1)
    } catch (reason) {
      stopPending.current.delete(room.id)
      setError(errorMessage(reason))
    }
  }

  async function editSession(id: string, action: 'rename' | 'fork' | 'delete', title?: string) {
    const session = sessions.find((item) => item.id === id)
    if (!session || sending.current.has(id)) return
    try {
      if (action === 'delete') {
        await openCodeRequest(endpoint, sessionPath(id), { directory: session.directory, method: 'DELETE' })
        if (currentEndpoint.current !== endpoint) return
        setSessions((previous) => previous.filter((item) => item.id !== id))
        if (selectedRef.current === id) newChat(session.directory)
      } else {
        const updated = await openCodeRequest<OpenCodeSession>(endpoint, sessionPath(id) + (action === 'fork' ? '/fork' : ''), {
          directory: session.directory,
          method: action === 'fork' ? 'POST' : 'PATCH',
          body: action === 'fork' ? {} : { title },
        })
        if (currentEndpoint.current !== endpoint) return
        upsertSession(updated)
        if (action === 'fork') select(updated.id)
      }
    } catch (reason) {
      if (currentEndpoint.current === endpoint) setError(errorMessage(reason))
    }
  }

  async function respondApproval(request: ApprovalRequest, choice: ApprovalChoice, reason?: string) {
    const session = sessions.find(({ id }) => id === request.chatId)
    await openCodeRequest(endpoint, `/permission/${encodeURIComponent(request.key)}/reply`, {
      directory: session?.directory,
      method: 'POST',
      body: { reply: openCodePermissionReply(choice), ...(reason ? { message: reason } : {}) },
    })
    setPermissions((current) => current.filter(({ id }) => id !== request.key))
  }

  async function respondQuestion(id: string, answers?: string[][]) {
    await openCodeRequest(endpoint, `/question/${encodeURIComponent(id)}/${answers ? 'reply' : 'reject'}`, {
      directory,
      method: 'POST',
      body: answers ? { answers } : undefined,
    })
    setQuestions((current) => current.filter((question) => question.id !== id))
  }

  const messages = useMemo(() => openCodeMessages(rawMessages ?? []), [rawMessages])
  const run = runs[selectedId]
  const latest = messages.at(-1)
  const question = questions[0]
  const currentRun = run ? {
    ...run,
    stage: permissions.length || question ? 'Waiting for approval' as const :
      latest?.role === 'assistant' && latest.blocks.some((block) => block.kind === 'text') ? 'Writing' as const :
      latest?.role === 'assistant' && latest.blocks.some((block) => block.kind === 'tool') ? 'Using tool' as const : run.stage,
  } : undefined

  return {
    addFolder, directory, draft: drafts[selectedId], editSession, error, expanded, historyError,
    historyLoading, isNew, loading, looseChats, messages, modelGroups: modelCatalog.groups, projects,
    question, ready, refresh, removeFolder, respondApproval, respondQuestion, room, run: currentRun,
    select, selectedId, selectedModel, send, setError, stop, updateDraft, newChat,
    retryHistory: () => retryHistory((version) => version + 1),
    approvals: permissions.map(openCodeApproval),
    busyIds: [...new Set([...Object.keys(runs), ...Object.keys(status).filter((id) => status[id].type !== 'idle')])],
    setModel: (model: ChatModel) => setModels((previous) => ({ ...previous, [selectedId]: model })),
    toggleFolder: (id: string) => setExpanded((previous) => ({ ...previous, [id]: previous[id] === false })),
  }
}
