import { uiText } from '../lib/language'
import { lazy, Suspense, useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, ExternalLink, FileText, Files, Globe, RotateCw, SquareTerminal, X } from 'lucide-react'
import { basename, describeHermesError, readWorkspaceFile } from '../lib/hermes'
import type { HermesEndpoint } from '../lib/hermes'
import { openExternalLink } from '../lib/links'
import { IconButton } from '../ui/IconButton'
import { AttachmentPreview } from './FileAttachment'
import type { ChatAttachment } from './data'
import type { WorkspaceFile } from './workspaceFiles'

const WorkspaceTerminal = lazy(() => import('./WorkspaceTerminal'))
const tabs = [
  { id: 'files', label: 'Files', icon: Files },
  { id: 'browser', label: 'Browser', icon: Globe },
  { id: 'terminal', label: 'Terminal', icon: SquareTerminal },
] as const
type WorkspaceTab = typeof tabs[number]['id']

export function workspaceUrl(value: string) {
  const input = value.trim()
  if (!input) return
  const local = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?=[:/]|$)/i.test(input)
  const candidate = local ? `http://${input}` : /^[a-z][\w+.-]*:/i.test(input) ? input : `https://${input}`
  try {
    const url = new URL(candidate)
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password) return url.href
  } catch {
    return undefined
  }
}

function WorkspaceFiles({
  files,
  endpoint,
  attachments,
  attachmentIndex,
  onSelectAttachment,
  onClearAttachment,
  keyboard,
}: {
  files: WorkspaceFile[]
  endpoint: HermesEndpoint | null
  attachments?: ChatAttachment[] | null
  attachmentIndex: number
  onSelectAttachment?: (index: number) => void
  onClearAttachment?: () => void
  keyboard?: boolean
}) {
  const [selected, setSelected] = useState<string>()
  const [content, setContent] = useState<{ path: string; text?: string; error?: string }>()
  const file = files.find((entry) => entry.path === selected)
  const attachment = attachments?.[attachmentIndex] ?? attachments?.[0] ?? null
  const attachmentKey = attachment ? `${attachment.name}:${attachment.size}:${attachment.file?.lastModified ?? ''}:${attachmentIndex}` : ''

  useEffect(() => {
    if (attachmentKey) setSelected(undefined)
  }, [attachmentKey])

  useEffect(() => {
    if (!endpoint || !file || file.diff || file.status === 'Deleted') return
    const controller = new AbortController()
    setContent(undefined)
    readWorkspaceFile(endpoint, file.path, controller.signal).then((text) => {
      if (!controller.signal.aborted) setContent({ path: file.path, text })
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setContent({ path: file.path, error: describeHermesError(error) })
    })
    return () => controller.abort()
  }, [endpoint, file])

  if (!files.length && !attachments?.length) return <p className="workspace-empty">{uiText("Files edited by the agent in this chat will appear here.")}</p>

  return (
    <>
      {files.length ? (
      <ul className="workspace-file-list" aria-label={uiText("Edited files")}>
        {[...files].reverse().map(({ path, status }) => (
          <li key={path}>
            <button type="button" aria-pressed={path === selected} title={path} onClick={() => {
              setSelected(path)
              onClearAttachment?.()
            }}>
              <FileText size={16} strokeWidth={1.5} />
              <span className="workspace-file-path">{basename(path) || path}</span>
              <span className="workspace-file-status" data-status={status}>{status}</span>
            </button>
          </li>
        ))}
      </ul>
      ) : null}
      {attachments?.length && !file ? (
        <AttachmentPreview
          items={attachments}
          index={attachmentIndex}
          onSelect={onSelectAttachment}
          keyboard={keyboard}
        />
      ) : null}
      {file ? (
        <div className="workspace-file-preview">
          <div className="workspace-file-preview-head" title={file.path}>{file.path}</div>
          {file.diff ? <pre>{file.diff}</pre>
            : file.status === 'Deleted' ? <p className="workspace-empty">{uiText("This file was deleted.")}</p>
              : content?.path === file.path ? (content.error
                ? <p className="workspace-empty" role="status">{content.error}</p>
                : <pre>{content.text || 'Empty file'}</pre>)
                : <p className="workspace-empty" role="status">{endpoint ? 'Opening file…' : 'File preview is unavailable.'}</p>}
        </div>
      ) : null}
    </>
  )
}

function WorkspaceBrowser({ agentUrl }: { agentUrl?: string }) {
  const [draft, setDraft] = useState('')
  const [history, setHistory] = useState<{ urls: string[]; index: number }>({ urls: [], index: -1 })
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const address = history.urls[history.index]

  function navigate(value: string) {
    const url = workspaceUrl(value)
    if (!url) {
      setError('Enter an HTTP or HTTPS address.')
      return
    }
    setDraft(url)
    setError('')
    if (address === url) {
      setRevision((current) => current + 1)
      return
    }
    setHistory({ urls: [...history.urls.slice(0, history.index + 1), url], index: history.index + 1 })
  }

  function move(direction: number) {
    const index = history.index + direction
    const url = history.urls[index]
    if (!url) return
    setHistory({ ...history, index })
    setDraft(url)
    setError('')
  }

  return (
    <>
      <form className="workspace-browser-toolbar" onSubmit={(event) => {
        event.preventDefault()
        navigate(draft)
      }}>
        <IconButton small label={uiText("Back")} disabled={history.index < 1} onClick={() => move(-1)}><ArrowLeft size={15} /></IconButton>
        <IconButton small label={uiText("Forward")} disabled={history.index + 1 >= history.urls.length} onClick={() => move(1)}><ArrowRight size={15} /></IconButton>
        <IconButton small label={uiText("Reload page")} disabled={!address} onClick={() => setRevision((current) => current + 1)}><RotateCw size={14} /></IconButton>
        <input aria-label={uiText("Browser address")} className="field field-sm" placeholder={uiText("Enter a URL")} inputMode="url" autoComplete="off" type="text" spellCheck={false} value={draft} onChange={(event) => setDraft(event.target.value)} />
        <IconButton small type="submit" label={uiText("Open address")} disabled={!draft.trim()}><ArrowRight size={16} /></IconButton>
        {address ? (
          <a className="icon-btn icon-btn-sm" href={address} target="_blank" rel="noopener noreferrer" title={uiText("Open in a new tab")} aria-label={uiText("Open in a new tab")} onClick={(event) => openExternalLink(event, address)}>
            <ExternalLink size={15} />
          </a>
        ) : null}
      </form>
      {error ? <p className="workspace-browser-error" role="alert">{error}</p> : null}
      {agentUrl && agentUrl !== address ? (
        <button type="button" className="workspace-agent-url" onClick={() => navigate(agentUrl)} title={agentUrl}>
          <Globe size={15} /> <span>{uiText("Open agent preview")}</span>
        </button>
      ) : null}
      {address ? (
        <iframe key={`${address}:${revision}`} className="workspace-browser-frame" title={uiText("Workspace browser")} src={address}
          sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" />
      ) : null}
    </>
  )
}

interface ChatWorkspaceProps {
  open: boolean
  chatId: string
  cwd?: string
  files: WorkspaceFile[]
  attachments?: ChatAttachment[] | null
  attachmentIndex?: number
  onSelectAttachment?: (index: number) => void
  onClearAttachment?: () => void
  agentUrl?: string
  endpoint: HermesEndpoint | null
  light: boolean
  onClose: () => void
}

export function ChatWorkspace({ open, chatId, cwd, files, attachments, attachmentIndex = 0, onSelectAttachment, onClearAttachment, agentUrl, endpoint, light, onClose }: ChatWorkspaceProps) {
  const [tab, setTab] = useState<WorkspaceTab>('files')
  const [terminalVisited, setTerminalVisited] = useState(false)
  const attachment = attachments?.[attachmentIndex] ?? attachments?.[0]
  const attachmentKey = attachment ? `${attachment.name}:${attachment.size}:${attachment.file?.lastModified ?? ''}:${attachmentIndex}` : ''

  useEffect(() => {
    if (attachmentKey) setTab('files')
  }, [attachmentKey])

  return (
    <>
      {open ? <div className="workspace-scrim" aria-hidden="true" onClick={onClose} /> : null}
      <aside id="chat-workspace" aria-label={uiText("Chat workspace")} className="chat-workspace" data-open={open} inert={!open}>
        <div className="workspace-inner">
          <header className="workspace-head">
            <div className="workspace-tabs" role="group" aria-label={uiText("Workspace views")}>
              {tabs.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" aria-pressed={tab === id} onClick={() => {
                  setTab(id)
                  if (id === 'terminal') setTerminalVisited(true)
                }}>
                  <Icon size={15} strokeWidth={1.6} />{label}
                  {id === 'files' && files.length ? <span className="workspace-file-count">{files.length}</span> : null}
                </button>
              ))}
            </div>
            <IconButton small label={uiText("Close workspace")} title={uiText("Close workspace")} onClick={onClose}><X size={17} strokeWidth={1.6} /></IconButton>
          </header>
          <section className="workspace-section" aria-label={uiText("Files")} hidden={tab !== 'files'}>
            <WorkspaceFiles key={chatId} files={files} endpoint={endpoint} attachments={attachments} attachmentIndex={attachmentIndex} onSelectAttachment={onSelectAttachment} onClearAttachment={onClearAttachment} keyboard={open && tab === 'files'} />
          </section>
          <section className="workspace-section" aria-label={uiText("Browser")} hidden={tab !== 'browser'}>
            <WorkspaceBrowser agentUrl={agentUrl} />
          </section>
          <section className="workspace-section" aria-label={uiText("Terminal")} hidden={tab !== 'terminal'}>
            {terminalVisited ? (
              <Suspense fallback={<p className="workspace-empty" role="status">{uiText("Loading terminal…")}</p>}>
                <WorkspaceTerminal endpoint={endpoint} cwd={cwd} light={light} visible={open && tab === 'terminal'} />
              </Suspense>
            ) : null}
          </section>
        </div>
      </aside>
    </>
  )
}
