import { uiText } from '../lib/language'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, Folder, FolderPlus, X } from 'lucide-react'
import { Button } from '../ui/Button'
import { Segmented } from '../ui/Segmented'

export interface CreateProjectInput {
  name: string
  path: string
  location: 'cloud' | 'device'
  runtime: 'server' | 'mac'
}

interface ProjectCreateDialogProps {
  onClose: () => void
  onCreate: (input: CreateProjectInput) => Promise<void>
}

type DirHandle = FileSystemDirectoryHandle

function directoryPicker() {
  return (window as Window & {
    showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<DirHandle>
  }).showDirectoryPicker
}

function canPickFolders() {
  return typeof directoryPicker() === 'function'
}

function joinPath(parent: string, name: string) {
  const base = parent.replace(/[\\/]+$/, '')
  if (!base) return name
  const sep = base.includes('\\') || /^[A-Za-z]:/.test(base) ? '\\' : '/'
  return `${base}${sep}${name}`
}

function parentPath(value: string) {
  const trimmed = value.replace(/[\\/]+$/, '')
  const index = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'))
  return index <= 0 ? trimmed : trimmed.slice(0, index)
}

async function listFolders(handle: DirHandle) {
  const folders: { name: string; handle: DirHandle }[] = []
  for await (const [name, entry] of handle.entries()) {
    if (entry.kind === 'directory') folders.push({ name, handle: entry as DirHandle })
  }
  folders.sort((a, b) => a.name.localeCompare(b.name))
  return folders
}

export function ProjectCreateDialog({ onClose, onCreate }: ProjectCreateDialogProps) {
  const [name, setName] = useState('')
  const [location, setLocation] = useState<'cloud' | 'device'>('device')
  const [runtime, setRuntime] = useState<'server' | 'mac'>('server')
  const [path, setPath] = useState('')
  const [pathDirty, setPathDirty] = useState(false)
  const [stack, setStack] = useState<{ name: string; handle: DirHandle }[]>([])
  const [folders, setFolders] = useState<{ name: string; handle: DirHandle }[]>([])
  const [listing, setListing] = useState(false)
  const [newFolder, setNewFolder] = useState('')
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef(0)
  const trimmed = name.trim()
  const current = stack.at(-1)
  const trail = stack.map((entry) => entry.name).join('\\')
  const deviceReady = location === 'cloud' || Boolean(path.trim())

  useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current)
  }, [])

  useEffect(() => {
    if (!pathDirty) setPath(trail)
  }, [pathDirty, trail])

  useEffect(() => {
    const handle = current?.handle
    if (!handle) {
      setFolders([])
      return
    }
    let cancelled = false
    setListing(true)
    listFolders(handle).then((next) => {
      if (!cancelled) setFolders(next)
    }).catch(() => {
      if (!cancelled) setError('Couldn’t read this folder.')
    }).finally(() => {
      if (!cancelled) setListing(false)
    })
    return () => {
      cancelled = true
    }
  }, [current?.handle])

  function requestClose() {
    if (closing || submitting) return
    setClosing(true)
    closeTimer.current = window.setTimeout(onClose, 180)
  }

  function rememberChild(folderName: string) {
    if (pathDirty) setPath((currentPath) => joinPath(currentPath, folderName))
  }

  async function browse() {
    if (!canPickFolders()) {
      setError('This browser can’t open a folder picker. Type the full path instead.')
      return
    }
    setError('')
    try {
      const pick = directoryPicker()
      if (!pick) return
      const picked = await pick({ mode: 'readwrite', id: 'hermes-project' })
      setPathDirty(false)
      setStack([{ name: picked.name, handle: picked }])
      setPath(picked.name)
      setNewFolder('')
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      setError('Couldn’t open that folder.')
    }
  }

  function openFolder(entry: { name: string; handle: DirHandle }) {
    setError('')
    setStack((currentStack) => [...currentStack, entry])
    rememberChild(entry.name)
  }

  function goUp() {
    setError('')
    setStack((currentStack) => currentStack.slice(0, -1))
    if (pathDirty) setPath((currentPath) => parentPath(currentPath))
  }

  async function createFolder() {
    const folderName = newFolder.trim()
    const parent = current?.handle
    if (!parent) {
      setError('Choose a folder first, then create the new one inside it.')
      return
    }
    if (!folderName || /[\\/]/.test(folderName) || folderName === '.' || folderName === '..') {
      setError('Enter a folder name without slashes.')
      return
    }
    setCreatingFolder(true)
    setError('')
    try {
      const created = await parent.getDirectoryHandle(folderName, { create: true })
      setStack((currentStack) => [...currentStack, { name: folderName, handle: created }])
      rememberChild(folderName)
      setNewFolder('')
    } catch {
      setError('Couldn’t create that folder.')
    } finally {
      setCreatingFolder(false)
    }
  }

  async function submit() {
    if (!trimmed || !deviceReady || submitting || closing) return
    setSubmitting(true)
    setError('')
    try {
      await onCreate({
        name: trimmed,
        location,
        path: location === 'device' ? path.trim() : '',
        runtime: location === 'device' ? runtime : 'server',
      })
      setClosing(true)
      closeTimer.current = window.setTimeout(onClose, 180)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Couldn’t create the project.')
      setSubmitting(false)
    }
  }

  return (
    <div
      className={`modal-scrim${closing ? ' is-closing' : ''}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose()
      }}
    >
      <form
        className={`glass modal project-create${closing ? ' is-closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-project-title"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            requestClose()
          }
        }}
      >
        <div className="modal-head project-create-head">
          <h2 className="t-h3" id="create-project-title">{uiText("New project")}</h2>
          <button type="button" className="head-circle" aria-label={uiText("Close")} onClick={requestClose}>
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
        <div className="modal-body">
          <div className="project-create-field">
            <span>{uiText("Where")}</span>
            <Segmented
              full
              label={uiText("Project location")}
              value={location}
              onChange={setLocation}
              options={[
                { value: 'cloud', label: 'Server' },
                { value: 'device', label: 'This device' },
              ]}
            />
          </div>
          {location === 'device' ? (
            <div className="project-create-field">
              <span>{uiText("Runs on")}</span>
              <Segmented
                full
                label={uiText("Project runtime")}
                value={runtime}
                onChange={setRuntime}
                options={[
                  { value: 'server', label: 'Server' },
                  { value: 'mac', label: 'Mac' },
                ]}
              />
              <span className="field-hint project-create-note">
                {uiText("Mac routes terminal and file tools to the Mac over SSH; chats and memory stay on the server.")}
              </span>
            </div>
          ) : null}
          <label className="project-create-field">
            <span>{uiText("Name")}</span>
            <input
              className="field"
              value={name}
              autoFocus
              required
              placeholder={uiText("Project name")}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {location === 'cloud' ? (
            <p className="field-hint project-create-note">
              {uiText("Creates")} <code>~/User_Projects/{trimmed || '<name>'}</code> {uiText("on the Hermes\r\n              server. Chats and tools run on the server. If that folder already\r\n              exists, the project is not created.")}
            </p>
          ) : (
            <div className="project-create-field">
              <span>{uiText("Folder")}</span>
              <div className="project-folder-path">
                <input
                  className="field"
                  value={path}
                  placeholder="C:\work\app"
                  spellCheck={false}
                  aria-label={uiText("Project folder")}
                  onChange={(event) => {
                    setPathDirty(true)
                    setPath(event.target.value)
                  }}
                />
                <button type="button" className="project-folder-browse" onClick={() => void browse()}>
                  {uiText("Choose")}
                </button>
              </div>
              {current ? (
                <div className="project-folder-browser">
                  <div className="project-folder-bar">
                    <button type="button" onClick={goUp} disabled={stack.length < 2}>
                      <ChevronLeft size={14} strokeWidth={1.7} />
                      {uiText("Back")}
                    </button>
                    <span title={stack.map((entry) => entry.name).join('\\')}>{current.name}</span>
                  </div>
                  <ul className="project-folder-list" aria-label={uiText("Folders")}>
                    {listing ? <li className="project-folder-empty">{uiText("Opening…")}</li> : null}
                    {!listing && !folders.length ? <li className="project-folder-empty">{uiText("No folders inside")}</li> : null}
                    {folders.map((entry) => (
                      <li key={entry.name}>
                        <button type="button" onClick={() => openFolder(entry)}>
                          <Folder size={14} strokeWidth={1.6} />
                          <span>{entry.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="project-folder-create">
                    <input
                      className="field"
                      value={newFolder}
                      placeholder={uiText("New folder")}
                      aria-label={uiText("New folder name")}
                      onChange={(event) => setNewFolder(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          void createFolder()
                        }
                      }}
                    />
                    <button type="button" onClick={() => void createFolder()} disabled={creatingFolder || !newFolder.trim()}>
                      <FolderPlus size={14} strokeWidth={1.7} />
                      {creatingFolder ? 'Creating…' : uiText('Create')}
                    </button>
                  </div>
                </div>
              ) : (
                <span className="field-hint">{uiText("Choose a folder, open one inside it, or create a new folder there. Edit the path if it should include the drive.")}</span>
              )}
              <span className="field-hint project-create-note">
                {uiText("A path on your Mac works as a logical project key: chats and memory live on the\r\n                server, your files stay on the Mac. File tools need a mounted/synced copy.")}
              </span>
            </div>
          )}
          {error ? <p className="project-create-error" role="alert">{error}</p> : null}
        </div>
        <div className="modal-foot">
          <Button size="sm" variant="ghost" onClick={requestClose} disabled={submitting}>{uiText("Cancel")}</Button>
          <Button size="sm" type="submit" disabled={!trimmed || !deviceReady || submitting}>
            {submitting ? 'Creating…' : uiText('Create')}
          </Button>
        </div>
      </form>
    </div>
  )
}
