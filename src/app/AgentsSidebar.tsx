import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getUiScale } from '../lib/useAppearance'
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import {
  Moon, Sun, Star, ChevronDown,
  Ellipsis,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Pin,
  PinOff,
  Search,
  Settings,
  Trash2,
  UsersRound,
} from 'lucide-react'
import { AgentAvatar } from './AgentAvatar'
import { formatSessionTime } from '../lib/hermes'
import { sidebarPreview } from './sidebarPreview'
import { AGENT_STATUS, isWorking } from './agentStatus'
import type { AgentActivity } from './agentStatus'
import type { Agent } from './data'
import type { AgentGroup } from './agentGroups'
import { ModelMark } from './ModelMark'

interface AgentsSidebarProps {
  offline: boolean
  mobile: boolean
  inactive: boolean
  dark: boolean
  onTheme: () => void
  groups: AgentGroup[]
  progress: Record<string, string>
  onSelectGroup: (id: string) => void
  groupsTab: boolean
  onSwitch: (groups: boolean) => void
  compact: boolean
  onCreateAgent: () => void
  agents: Agent[]
  activity: Record<string, AgentActivity>
  previews: Record<string, string>
  selectedAgentId: string
  unreadAgents?: Record<string, boolean>
  onSelectAgent: (id: string) => void
  onReorderAgent: (sourceId: string, beforeId: string | null) => void
  onEditAgent: (id: string) => void
  onTogglePinned: (agent: Agent) => void
  onToggleHidden: (id: string) => void
  onRequestDeleteAgent: (agent: Agent) => void
  lastActivity: Record<string, number | undefined>
  onOpenSettings: () => void
}

interface MenuState {
  agent: Agent
  top: number
  left: number
}

interface DragRow {
  id: string
  top: number
  height: number
}

interface DragSession {
  id: string
  pointerId: number
  startX: number
  startY: number
  grabX: number
  grabY: number
  rect: DOMRect
  rows: DragRow[]
  sourceIndex: number
  insertIndex: number
  started: boolean
  ghost: HTMLElement | null
  button: HTMLButtonElement
}

const DRAG_THRESHOLD = 5

export function AgentsSidebar({
  mobile, inactive, offline, dark, onTheme,
  groupsTab, onSwitch,
  groups, progress, onSelectGroup,
  compact,
  onCreateAgent,
  agents,
  activity,
  previews,
  selectedAgentId,
  unreadAgents = {},
  onSelectAgent,
  onReorderAgent,
  onEditAgent,
  onTogglePinned,
  onToggleHidden,
  onRequestDeleteAgent,
  lastActivity,
  onOpenSettings,
}: AgentsSidebarProps) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const pager = useRef<HTMLElement>(null)
  useEffect(() => { setQuery(''); setMenu(null) }, [groupsTab])
  useEffect(() => {
    const node = pager.current
    if (!node || !mobile || inactive) return
    let start: Touch | undefined
    let time = 0
    let dragging = false
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    function reset() {
      start = undefined
      dragging = false
      node?.removeAttribute('data-paging')
      node?.style.removeProperty('--page-drag')
    }
    function begin(event: TouchEvent) {
      reset()
      if (event.touches.length !== 1 || (event.target as Element).closest('.agents-head,.agent-actions')) return
      start = event.touches[0]
      time = event.timeStamp
    }
    function move(event: TouchEvent) {
      if (!start || !node) return
      if (event.touches.length !== 1) return reset()
      const dx = event.touches[0].clientX - start.clientX
      const dy = event.touches[0].clientY - start.clientY
      if (!dragging) {
        if (Math.max(Math.abs(dx),Math.abs(dy)) < 8) return
        if (Math.abs(dy) * 1.25 > Math.abs(dx) || (groupsTab ? dx < 0 : dx > 0)) return reset()
        dragging = true
      }
      if (event.cancelable) event.preventDefault()
      const ratio = Math.min(1,Math.max(0,(groupsTab ? dx : -dx) / node.getBoundingClientRect().width))
      if (!reduced.matches) {
        node.dataset.paging = 'true'
        node.style.setProperty('--page-drag', (groupsTab ? 100 : -100) * ratio + '%')
      }
    }
    function end(event: TouchEvent) {
      if (start && dragging && node) {
        const distance = (event.changedTouches[0].clientX - start.clientX) * (groupsTab ? 1 : -1)
        if (distance > node.getBoundingClientRect().width * .28 ||
            (distance > 42 && distance / Math.max(1,event.timeStamp-time) > .42)) onSwitch(!groupsTab)
      }
      reset()
    }
    node.addEventListener('touchstart',begin,{passive:true})
    node.addEventListener('touchmove',move,{passive:false})
    node.addEventListener('touchend',end)
    node.addEventListener('touchcancel',reset)
    return () => {
      reset()
      node.removeEventListener('touchstart',begin)
      node.removeEventListener('touchmove',move)
      node.removeEventListener('touchend',end)
      node.removeEventListener('touchcancel',reset)
    }
  }, [mobile, inactive, groupsTab, onSwitch])
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [hiddenOpen, setHiddenOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const node = menuRef.current
    if (!node || !menu) return
    const scale = getUiScale()
    node.style.left = `${Math.max(8, Math.min(menu.left, window.innerWidth / scale - node.offsetWidth - 8))}px`
    node.style.top = `${Math.max(8, Math.min(menu.top, window.innerHeight / scale - node.offsetHeight - 8))}px`
  }, [menu])
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dropBoundary, setDropBoundary] = useState<number | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const dragRef = useRef<DragSession | null>(null)
  const dragRows = useRef<DragRow[]>([])
  const suppressClick = useRef(false)

  function measureRows(list: HTMLUListElement): DragRow[] {
    return [...list.children].flatMap((node) => {
      if (!(node instanceof HTMLElement)) return []
      const id = node.dataset.agentId
      if (!id) return []
      const rect = node.getBoundingClientRect()
      return [{ id, top: rect.top, height: rect.height }]
    })
  }

  function boundaryAt(rows: DragRow[], clientY: number) {
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index]
      if (clientY < row.top + row.height / 2) return index
    }
    return rows.length
  }

  /** Turn a boundary in the full row list into an index among the other rows. */
  function insertBoundary(
    sourceIndex: number,
    boundary: number,
    length: number,
  ) {
    const pinned = visible.filter(agent => agent.pinned).length
    const insert = boundary > sourceIndex ? boundary - 1 : boundary
    return sourceIndex < pinned
      ? Math.max(0, Math.min(insert, pinned - 1))
      : Math.max(pinned, Math.min(insert, length))
  }

  function makeGhost(row: HTMLElement, rect: DOMRect) {
    const clone = row.cloneNode(true) as HTMLElement
    clone.classList.add('agent-drag-ghost')
    clone.classList.remove(
      'is-drag-slot',
      'is-reorderable',
      'is-drop-marker',
      'is-drop-top',
      'is-drop-bottom',
    )
    clone.removeAttribute('data-agent-id')
    clone.setAttribute('aria-hidden', 'true')
    clone.inert = true
    for (const element of clone.querySelectorAll<HTMLElement>('[id]')) {
      element.removeAttribute('id')
    }
    const scale = getUiScale()
    clone.style.width = `${rect.width / scale}px`
    clone.style.height = `${rect.height / scale}px`
    document.body.appendChild(clone)
    return clone
  }

  function positionGhost(session: DragSession, clientX: number, clientY: number) {
    if (!session.ghost) return
    const scale = getUiScale()
    const left = (clientX - session.grabX) / scale
    const top = (clientY - session.grabY) / scale
    session.ghost.style.transform =
      `translate3d(${left}px, ${top}px, 0) scale(1.015)`
  }

  function startAgentDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    agent: Agent,
  ) {
    if (event.pointerType === 'touch' || event.button !== 0 || agent.hidden) return
    const list = listRef.current
    const row = event.currentTarget.closest<HTMLElement>('.agent-list > li')
    if (!list || !row || !list.contains(row)) return
    const rows = measureRows(list)
    const sourceIndex = rows.findIndex((item) => item.id === agent.id)
    if (sourceIndex < 0) return
    dragRows.current = rows
    dragRef.current = {
      id: agent.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      grabX: event.clientX - row.getBoundingClientRect().left,
      grabY: event.clientY - row.getBoundingClientRect().top,
      rect: row.getBoundingClientRect(),
      rows,
      sourceIndex,
      insertIndex: sourceIndex,
      started: false,
      ghost: null,
      button: event.currentTarget,
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      /* pointer may already be gone, e.g. a synthesized test event */
    }
  }

  function moveAgentDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const session = dragRef.current
    if (!session || session.pointerId !== event.pointerId) return

    if (!session.started) {
      const distance = Math.hypot(
        event.clientX - session.startX,
        event.clientY - session.startY,
      )
      if (distance < DRAG_THRESHOLD) return
      const row = session.button.closest<HTMLElement>('.agent-list > li')
      if (!row) return
      session.started = true
      session.ghost = makeGhost(row, session.rect)
      document.body.classList.add('is-agent-dragging')
      suppressClick.current = true
      setDraggingId(session.id)
      setDropBoundary(session.insertIndex)
    }

    event.preventDefault()
    positionGhost(session, event.clientX, event.clientY)
    const next = boundaryAt(session.rows, event.clientY)
    if (next !== session.insertIndex) {
      session.insertIndex = next
      setDropBoundary(next)
    }
  }

  function resetAgentDrag(button?: HTMLButtonElement) {
    const session = dragRef.current
    if (!session) return
    dragRef.current = null
    session.ghost?.remove()
    document.body.classList.remove('is-agent-dragging')
    dragRows.current = []
    setDraggingId(null)
    setDropBoundary(null)
    if (button?.hasPointerCapture(session.pointerId)) {
      button.releasePointerCapture(session.pointerId)
    }
  }

  function finishAgentDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const session = dragRef.current
    if (!session || session.pointerId !== event.pointerId) return
    if (session.started) {
      event.preventDefault()
      event.stopPropagation()
      const others = session.rows.filter((row) => row.id !== session.id)
      const insert = insertBoundary(
        session.sourceIndex,
        session.insertIndex,
        others.length,
      )
      if (insert !== session.sourceIndex) onReorderAgent(session.id, others[insert]?.id ?? null)
      window.setTimeout(() => {
        suppressClick.current = false
      }, 0)
    }
    resetAgentDrag(event.currentTarget)
  }

  function cancelAgentDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const session = dragRef.current
    if (!session || session.pointerId !== event.pointerId) return
    resetAgentDrag(event.currentTarget)
    suppressClick.current = false
  }

  useEffect(() => {
    if (!menu) return

    function onPointerDown(event: MouseEvent) {
      const target = event.target as HTMLElement
      if (!target.closest('.agent-menu')) setMenu(null)
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMenu(null)
      }
    }

    function onMove(event: Event) {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return
      setMenu(null)
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
    }
  }, [menu])

  useEffect(() => () => {
    dragRef.current?.ghost?.remove()
    document.body.classList.remove('is-agent-dragging')
    dragRef.current = null
  }, [])

  const q = compact ? '' : query.trim().toLowerCase()
  const matchingGroups = groups.filter(group => group.name.toLowerCase().includes(q) ||
    group.members.some(id => agents.find(agent => agent.id === id)?.name.toLowerCase().includes(q)))
  const plainPreviews = new Map(
    agents.map((agent) => [agent.id, sidebarPreview(previews[agent.id])]),
  )
  const matches = (agent: Agent) =>
    !q ||
    agent.name.toLowerCase().includes(q) ||
    agent.role.toLowerCase().includes(q) ||
    (plainPreviews.get(agent.id) ?? '').toLowerCase().includes(q)

  const visible = agents.filter((agent) => !agent.hidden && matches(agent))
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
  const featured = mobile && !q ? visible.find(a => a.pinned) : undefined
  // Read row positions only when the user changes the pin, never during streaming.
  const beforePin = useRef<Map<Element, number> | null>(null)
  function togglePin(agent: Agent) {
    if (mobile) {
      const body = bodyRef.current
      if (body && !q && body.scrollTop === 0 && listRef.current &&
          !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        beforePin.current = new Map(Array.from(listRef.current.children,
          row => [row, row.getBoundingClientRect().top]))
      }
      setQuery('')
      if (body) body.scrollTop = 0
    }
    onTogglePinned(agent)
  }

  useLayoutEffect(() => {
    const positions = beforePin.current
    beforePin.current = null
    if (!positions || !listRef.current) return
    const moves = Array.from(listRef.current.children, row => {
      const top = row.getBoundingClientRect().top
      return { row, offset: (positions.get(row) ?? top) - top }
    })
    for (const { row, offset } of moves) {
      if (!offset) continue
      row.animate?.([{ transform: `translateY(${offset}px)` }, { transform: 'none' }],
        { duration: 300, easing: 'cubic-bezier(.22,.74,.18,1)' })
    }
  }, [featured?.id])

  const hidden = agents.filter((agent) => agent.hidden && matches(agent))
  const hiddenCount = agents.filter((agent) => agent.hidden).length
  const hiddenExpanded = hiddenOpen || Boolean(q)
  const lastAgent = agents.length <= 1
  const lastVisible =
    agents.filter((agent) => !agent.hidden).length <= 1

  function openMenu(
    event: ReactMouseEvent<HTMLButtonElement>,
    agent: Agent,
  ) {
    event.preventDefault()
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    const scale = getUiScale()
    const keyboard = event.clientX === 0 && event.clientY === 0
    const x = keyboard ? rect.left / scale + 36 : event.clientX / scale
    const y = keyboard ? rect.top / scale + 18 : event.clientY / scale
    setMenu({ agent, top: y, left: x })
  }

  function rowOffset(index: number) {
    if (draggingId === null || dropBoundary === null) return 0
    const rows = dragRows.current
    if (rows.length !== visible.length) return 0
    const sourceIndex = rows.findIndex((row) => row.id === draggingId)
    if (sourceIndex < 0) return 0
    const insert = insertBoundary(sourceIndex, dropBoundary, rows.length - 1)
    let targetIndex = index
    if (index === sourceIndex) {
      targetIndex = insert
    } else if (index < sourceIndex) {
      targetIndex = index < insert ? index : index + 1
    } else {
      const withoutSource = index - 1
      targetIndex = withoutSource < insert ? withoutSource : withoutSource + 1
    }
    const target = rows[targetIndex]
    const current = rows[index]
    if (!target || !current) return 0
    return (target.top - current.top) / getUiScale()
  }

  function keyboardReorder(
    event: ReactKeyboardEvent<HTMLButtonElement>,
    agent: Agent,
    index: number,
  ) {
    if (!event.altKey) return
    const delta =
      event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (!delta) return
    event.preventDefault()
    const nextIndex = index + delta
    if (nextIndex < 0 || nextIndex >= visible.length) return
    if (Boolean(visible[nextIndex].pinned) !== Boolean(agent.pinned)) return
    const beforeId =
      delta < 0
        ? visible[nextIndex].id
        : (visible[nextIndex + 1]?.id ?? null)
    onReorderAgent(agent.id, beforeId)
    window.requestAnimationFrame(() => {
      for (const node of listRef.current?.children ?? []) {
        if (node instanceof HTMLElement && node.dataset.agentId === agent.id) {
          node.querySelector<HTMLElement>('.agent-item')?.focus()
          break
        }
      }
    })
  }

  function dropMarker() {
    if (draggingId === null || dropBoundary === null) return null
    const sourceIndex = visible.findIndex((agent) => agent.id === draggingId)
    if (sourceIndex < 0) return null
    const others = visible.filter((agent) => agent.id !== draggingId)
    const insert = insertBoundary(sourceIndex, dropBoundary, others.length)
    if (insert === sourceIndex) return null
    if (insert < others.length) {
      return { id: others[insert].id, edge: 'top' as const }
    }
    const last = others[others.length - 1]
    return last ? { id: last.id, edge: 'bottom' as const } : null
  }

  const marker = dropMarker()

  function renderAgent(agent: Agent, index: number, reorderable: boolean) {
    const status = activity[agent.id]?.status ?? 'idle'
    const working = isWorking(status)
    const unread = Boolean(unreadAgents[agent.id])
    const selected = selectedAgentId === agent.id
    const timestamp = lastActivity[agent.id]
    const dragging = draggingId === agent.id
    const preview = plainPreviews.get(agent.id) ?? ''
    const offset = reorderable ? rowOffset(index) : 0
    const markerClass =
      reorderable && marker?.id === agent.id
        ? `is-drop-marker is-drop-${marker.edge}`
        : ''
    const dragHandlers = reorderable ? {
      onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) =>
        startAgentDrag(event, agent),
      onPointerMove: moveAgentDrag,
      onPointerUp: finishAgentDrag,
      onPointerCancel: cancelAgentDrag,
      onLostPointerCapture: cancelAgentDrag,
      onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) =>
        keyboardReorder(event, agent, index),
    } : {}
    return (
      <li
        key={agent.id}
        data-agent-id={agent.id}
        className={[
          reorderable ? 'is-reorderable' : '',
          dragging ? 'is-drag-slot' : '',
          markerClass,
        ].filter(Boolean).join(' ') || undefined}
        style={reorderable && draggingId ? { transform: `translate3d(0, ${offset}px, 0)` } : undefined}
      >
        <button
          type="button"
          className={`agent-item${selected ? ' is-selected' : ''}${agent.hidden ? ' is-hidden-agent' : ''}`}
          title={compact ? agent.name : undefined}
          aria-label={compact ? agent.name : undefined}
          aria-current={selected ? 'page' : undefined}
          onClick={() => {
            if (suppressClick.current) {
              suppressClick.current = false
              return
            }
            setMenu(null)
            onSelectAgent(agent.id)
          }}
          onContextMenu={(event) => openMenu(event, agent)}
          {...dragHandlers}
        >
          <span className="agent-avatar-wrap" style={mobile ? { color: agent.mascot.color } : undefined}>
            <AgentAvatar
              agent={agent}
              activity={activity[agent.id]}
              size={mobile ? 48 : 42}
              followCursor={working ? undefined : 'row'}
            />
            {unread ? (
              <span
                className="agent-unread-dot"
                role="status"
                aria-label={`Unread message from ${agent.name}`}
                title="Unread message"
              />
            ) : null}
          </span>
          <span className="agent-item-main">
            <span className="agent-heading">
              <span className="agent-name-with-model">
                <span className="agent-name" title={agent.name}>{agent.name}</span>
                <ModelMark model={agent.currentModel} />
              </span>
              {timestamp ? (
                <time className="agent-last-time" dateTime={new Date(timestamp * 1000).toISOString()}>
                  {formatSessionTime(timestamp)}
                </time>
              ) : null}
            </span>
            <span className={`agent-line${working ? ' is-status is-live' : ''}`}>
              <span
                className="agent-line-text"
                key={working ? status : `${agent.id}:${preview}`}
              >
                {working ? AGENT_STATUS[status].label : preview}
              </span>
              {agent.pinned && <Pin className="agent-pin" size={12} aria-label="Pinned" />}
            </span>
          </span>
        </button>
        {!compact && (
          <button type="button" className="agent-actions" aria-label={`Actions for ${agent.name}`}
            aria-haspopup="menu" aria-expanded={menu?.agent.id === agent.id}
            onClick={event => openMenu(event, agent)}>
            <Ellipsis size={17} />
          </button>
        )}
      </li>
    )
  }

  return (
    <aside
      ref={pager}
      id="agents-sidebar"
      className="sidebar app-sidebar is-open"
      aria-label={groupsTab ? "Groups" : "Agents"} data-groups={groupsTab}
      inert={inactive}
    >
      {mobile && <div className="roster-head">
        <button className="float-control" aria-label="Settings" onClick={onOpenSettings}><Settings size={21}/></button>
        <button type="button" className="roster-title" aria-label={groupsTab ? 'Show agents' : 'Show groups'} onClick={() => onSwitch(!groupsTab)}>
          <span className="roster-titles"><strong>Agents</strong><strong>Groups</strong></span>
          <span className="page-dots" aria-hidden="true"><i/><i/></span>
        </button>
        <button className="float-control" aria-label={groupsTab ? 'Create group' : 'Create agent'} onClick={onCreateAgent}><Plus size={30} strokeWidth={1.6}/></button>
      </div>}
      <div className="sidebar-head" aria-hidden="true" />
      <div className="agents-head">
        {mobile && <button className="float-control" aria-label={dark ? 'Light theme' : 'Dark theme'} onClick={onTheme}>
          {dark ? <Sun size={21}/> : <Moon size={21}/>}
        </button>}
        <div className="field-wrap agent-search">
          <Search size={15} strokeWidth={1.5} />
          <input
            className="field field-sm"
            placeholder="Search"
            aria-label={groupsTab ? 'Search groups' : 'Search agents'}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>

      <div className="roster-pager">
      <div className="roster-pages">
      <div className="sidebar-body" ref={bodyRef} inert={groupsTab}>
        {featured && (
          <div className="featured-agent" key={featured.id}>
            <button type="button" className="featured-open" onClick={() => onSelectAgent(featured.id)}
              onContextMenu={event => openMenu(event, featured)}>
              <span className="featured-glow" style={{ color: featured.mascot.color }}><AgentAvatar agent={featured} activity={activity[featured.id]} size={96}/></span>
              <strong><span>{featured.name}</span><ModelMark model={featured.currentModel}/></strong>
              {unreadAgents[featured.id] && <span className="featured-unread" aria-label="Unread message"/>}
            </button>
            <button type="button" className="featured-star" aria-label={`Actions for ${featured.name}`}
              aria-haspopup="menu" aria-expanded={menu?.agent.id === featured.id}
              onClick={event => openMenu(event, featured)}>
              <Star size={13} fill="currentColor"/>
            </button>
          </div>
        )}
        {mobile && !q && (offline || !agents.length) && (
          <button type="button" className="roster-connect" onClick={offline ? onOpenSettings : onCreateAgent}>
            {offline ? 'Connect to Hermes' : 'Create agent'}
          </button>
        )}
        <ul className="agent-list" ref={listRef}>
          {visible.map((agent, index) => agent !== featured && renderAgent(agent, index, !mobile))}
        </ul>

        {hidden.length > 0 ? (
          <div className="side-section agent-hidden-section">
            <button
              type="button"
              className={`hidden-toggle${hiddenExpanded ? ' is-open' : ''}`}
              aria-expanded={hiddenExpanded}
              onClick={() => setHiddenOpen((current) => !current)}
            >
              <ChevronDown
                size={14}
                strokeWidth={1.75}
                className="tree-chevron hidden-chevron"
              />
              <span>Hidden agents</span>
              <span className="hidden-count tnum">
                {q ? hidden.length : hiddenCount}
              </span>
            </button>
            <div
              className={`agent-hidden-collapse${hiddenExpanded ? ' is-open' : ''}`}
              aria-hidden={!hiddenExpanded}
            >
              <div className="agent-hidden-collapse-inner">
                <ul className="agent-list agent-hidden-list" inert={!hiddenExpanded}>
                  {hidden.map((agent) => renderAgent(agent, -1, false))}
                </ul>
              </div>
            </div>
          </div>
        ) : null}

        {q && visible.length === 0 && hidden.length === 0 ? (
          <p className="t-caption side-empty">
            Nothing matches “{query.trim()}”.
          </p>
        ) : null}
      </div>
      <div className="sidebar-body group-page" inert={!groupsTab}>
        <div className="agent-groups">
          {matchingGroups.map(group => <button key={group.id} type="button" className="group-row"
            title={group.name} aria-current={selectedAgentId === group.id ? 'page' : undefined}
            onClick={() => onSelectGroup(group.id)}>
            <span className="group-icon"><UsersRound size={mobile ? 27 : 22} /></span>
            {!compact && <span>{group.name}<small>{progress[group.id] || previews[group.id] ||
              group.members.map(id => agents.find(agent => agent.id === id)?.name ?? '—').join(', ')}</small></span>}
            {unreadAgents[group.id] && <i aria-label="Unread message" />}
          </button>)}
          {mobile && !q && !matchingGroups.length ? <div className="mobile-groups-empty">
            <UsersRound size={52} strokeWidth={1.4}/>
            <strong>New group</strong>
            <p>Bring your agents together to work on one task.</p>
            <button type="button" className="roster-connect" onClick={onCreateAgent}>{offline ? 'Connect to Hermes' : 'Create a group'}</button>
          </div> : !matchingGroups.length && !compact && <p className="t-caption side-empty">
            {q ? 'No matching groups' : 'No groups yet'}
          </p>}
        </div>
      </div>
      </div>
      </div>


      <div className="side-foot">
        {compact && (
          <button type="button" className="side-link" aria-label={groupsTab ? 'Create group' : 'Create agent'} title={groupsTab ? 'Create group' : 'Create agent'} onClick={onCreateAgent}>
            <Plus size={19} strokeWidth={1.7} />
          </button>
        )}
        <button type="button" className="side-link agent-settings-link" title="Settings" aria-label="Settings" onClick={onOpenSettings}>
          <Settings size={17} strokeWidth={1.6} aria-hidden="true" />
          {!compact && 'Settings'}
        </button>
      </div>

      {menu ? createPortal(
        <div
          ref={menuRef}
          className="glass menu chat-menu agent-menu"
          role="menu"
          aria-label={`Actions for ${menu.agent.name}`}
        >
          <div className="t-eyebrow menu-label chat-menu-title">
            {menu.agent.name}
          </div>
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            onClick={() => {
              setMenu(null)
              onEditAgent(menu.agent.id)
            }}
          >
            <Pencil size={15} strokeWidth={1.5} />
            Edit agent
          </button>
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            onClick={() => {
              setMenu(null)
              togglePin(menu.agent)
            }}
          >
            {menu.agent.pinned ? <PinOff size={15} /> : <Pin size={15} />}
            {menu.agent.pinned ? 'Unpin agent' : 'Pin agent'}
          </button>
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            disabled={!menu.agent.hidden && lastVisible}
            title={
              !menu.agent.hidden && lastVisible
                ? 'Keep at least one visible agent'
                : undefined
            }
            onClick={() => {
              setMenu(null)
              onToggleHidden(menu.agent.id)
            }}
          >
            {menu.agent.hidden ? (
              <Eye size={15} strokeWidth={1.5} />
            ) : (
              <EyeOff size={15} strokeWidth={1.5} />
            )}
            {menu.agent.hidden ? 'Show agent' : 'Hide agent'}
          </button>
          <div className="menu-sep" />
          <button
            type="button"
            className="menu-item is-danger"
            role="menuitem"
            disabled={lastAgent || menu.agent.id === 'hermes'}
            title={
              menu.agent.id === 'hermes'
                ? 'Hermes is the built-in agent'
                : lastAgent
                  ? 'Keep at least one agent'
                  : undefined
            }
            onClick={() => {
              setMenu(null)
              onRequestDeleteAgent(menu.agent)
            }}
          >
            <Trash2 size={15} strokeWidth={1.5} />
            Delete agent
          </button>
        </div>,
        document.body,
      ) : null}
    </aside>
  )
}
