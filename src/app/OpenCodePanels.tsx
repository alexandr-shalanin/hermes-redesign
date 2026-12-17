import { useEffect, useState } from 'react'
import { ArrowLeft, FileText, Folder, RotateCw, X } from 'lucide-react'
import { openCodeRequest } from '../lib/openCode'
import type { OpenCodeEndpoint, OpenCodeFile, OpenCodeQuestion } from '../lib/openCode'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { TextField } from '../ui/Inputs'
import { SettingsCard, SettingsNotice, errorMessage } from './settings/SettingsParts'

export function OpenCodeConnectionPanel({ endpoint, onSave }: {
  endpoint: OpenCodeEndpoint
  onSave: (endpoint: OpenCodeEndpoint) => Promise<void>
}) {
  const [values, setValues] = useState(endpoint)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; message: string }>()
  async function submit() {
    setSaving(true)
    setNotice(undefined)
    try {
      await onSave(values)
      setNotice({ ok: true, message: 'Connected to OpenCode.' })
    } catch (reason) {
      setNotice({ ok: false, message: errorMessage(reason) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsCard title="OpenCode" description="Server connection for work chats and projects.">
      <form className="settings-field" onSubmit={(event) => { event.preventDefault(); void submit() }}>
        <label className="settings-label" htmlFor="open-code-url">Server address</label>
        <TextField id="open-code-url" type="url" required value={values.url}
          onChange={(event) => setValues({ ...values, url: event.target.value })} />
        <label className="settings-label" htmlFor="open-code-user">Username</label>
        <TextField id="open-code-user" autoComplete="username" value={values.username}
          onChange={(event) => setValues({ ...values, username: event.target.value })} />
        <label className="settings-label" htmlFor="open-code-password">Password</label>
        <TextField id="open-code-password" type="password" autoComplete="current-password" value={values.password}
          onChange={(event) => setValues({ ...values, password: event.target.value })} />
        {notice ? <SettingsNotice tone={notice.ok ? 'ok' : 'error'}>{notice.message}</SettingsNotice> : null}
        <div className="settings-actions"><Button type="submit" loading={saving}>Connect OpenCode</Button></div>
      </form>
    </SettingsCard>
  )
}

export function OpenCodeFolderDialog({ onSave, onClose }: {
  onSave: (name: string, path: string) => Promise<void>
  onClose: () => void
}) {
  const [path, setPath] = useState('')
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setSaving(true)
    setError('')
    try {
      await onSave(name.trim() || path.trim().split(/[\\/]/).filter(Boolean).at(-1) || 'Project', path)
      onClose()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-scrim" onMouseDown={(event) => {
      if (!saving && event.target === event.currentTarget) onClose()
    }}>
      <form className="glass modal" aria-label="Open a server project" role="dialog" aria-modal="true"
        onKeyDown={(event) => { if (!saving && event.key === 'Escape') onClose() }}
        onSubmit={(event) => { event.preventDefault(); void save() }}>
        <div className="modal-head"><h2 className="t-h3">Open a server project</h2></div>
        <div className="modal-body settings-field">
          <label className="settings-label" htmlFor="open-code-folder">Folder path on the OpenCode server</label>
          <TextField id="open-code-folder" autoFocus required value={path} placeholder="/home/user/projects/repository"
            onChange={(event) => setPath(event.target.value)} />
          <label className="settings-label" htmlFor="open-code-folder-name">Display name</label>
          <TextField id="open-code-folder-name" value={name} onChange={(event) => setName(event.target.value)} />
          {error ? <SettingsNotice tone="error">{error}</SettingsNotice> : null}
        </div>
        <div className="modal-foot">
          <Button size="sm" variant="ghost" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button size="sm" type="submit" loading={saving}>Open project</Button>
        </div>
      </form>
    </div>
  )
}

export function OpenCodeQuestionDialog({ question, onRespond }: {
  question: OpenCodeQuestion
  onRespond: (answers?: string[][]) => Promise<void>
}) {
  const [answers, setAnswers] = useState<Record<number, string[]>>({})
  const [custom, setCustom] = useState<Record<number, string>>({})
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const values = question.questions.map((_, index) => custom[index]?.trim() ? [custom[index].trim()] : answers[index] ?? [])
  async function respond(reply?: string[][]) {
    setSending(true)
    setError('')
    try {
      await onRespond(reply)
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="modal-scrim">
      <form className="glass modal" role="dialog" aria-label="OpenCode question" aria-modal="true"
        onSubmit={(event) => { event.preventDefault(); void respond(values) }}>
        <div className="modal-head"><h2 className="t-h3">OpenCode asks</h2></div>
        <div className="modal-body settings-field">
          {question.questions.map((item, index) => (
            <fieldset key={index} className="settings-field">
              <legend className="settings-label">{item.header}</legend>
              <p>{item.question}</p>
              {item.options.map((option) => (
                <label key={option.label}>
                  <input type={item.multiple ? 'checkbox' : 'radio'} name={`open-code-question-${index}`}
                    checked={Boolean(answers[index]?.includes(option.label))}
                    onChange={(event) => {
                      const checked = event.target.checked
                      setCustom((current) => ({ ...current, [index]: '' }))
                      setAnswers((current) => ({ ...current, [index]: item.multiple
                        ? checked ? [...(current[index] ?? []), option.label] : (current[index] ?? []).filter((entry) => entry !== option.label)
                        : [option.label] }))
                    }} /> {option.label}
                  {option.description ? <span className="field-hint"> {option.description}</span> : null}
                </label>
              ))}
              {item.custom !== false ? (
                <TextField aria-label={`Custom answer: ${item.header}`} value={custom[index] ?? ''} placeholder="Custom answer"
                  onChange={(event) => {
                    setCustom({ ...custom, [index]: event.target.value })
                    setAnswers({ ...answers, [index]: [] })
                  }} />
              ) : null}
            </fieldset>
          ))}
          {error ? <SettingsNotice tone="error">{error}</SettingsNotice> : null}
        </div>
        <div className="modal-foot">
          <Button size="sm" variant="ghost" disabled={sending} onClick={() => void respond()}>Dismiss</Button>
          <Button size="sm" type="submit" loading={sending} disabled={values.some((value) => !value.length)}>Send answers</Button>
        </div>
      </form>
    </div>
  )
}

export function OpenCodeFiles({ endpoint, directory, open, onClose }: {
  endpoint: OpenCodeEndpoint
  directory: string
  open: boolean
  onClose: () => void
}) {
  const [path, setPath] = useState('.')
  const [file, setFile] = useState<string>()
  const [entries, setEntries] = useState<OpenCodeFile[]>([])
  const [content, setContent] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!open || !directory) return
    const controller = new AbortController()
    setLoading(true)
    setError('')
    const query = { directory, query: { path: file ?? path }, signal: controller.signal }
    const request = file
      ? openCodeRequest<{ content: string; encoding?: string }>(endpoint, '/file/content', query)
          .then((response) => {
            if (!controller.signal.aborted) setContent(response.encoding === 'base64' ? 'Binary file' : response.content)
          })
      : openCodeRequest<OpenCodeFile[]>(endpoint, '/file', query).then((response) => {
          if (!controller.signal.aborted) setEntries(response)
        })
    request.catch((reason) => {
      if (!controller.signal.aborted) setError(errorMessage(reason))
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [endpoint, directory, open, file, path, revision])

  return (
    <>
      {open ? <div className="workspace-scrim" aria-hidden="true" onClick={onClose} /> : null}
      <aside id="chat-workspace" aria-label="OpenCode files" className="chat-workspace" data-open={open} inert={!open}>
        <div className="workspace-inner">
          <header className="workspace-head">
            <span className="workspace-file-path" title={directory}>{directory || 'Files'}</span>
            <IconButton small label="Refresh files" onClick={() => setRevision((value) => value + 1)}><RotateCw size={15} /></IconButton>
            <IconButton small label="Close workspace" onClick={onClose}><X size={17} /></IconButton>
          </header>
          <section className="workspace-section" aria-label="Files">
            {directory && (path !== '.' || file) ? <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={() => {
              if (file) setFile(undefined)
              else setPath(path.split('/').slice(0, -1).join('/') || '.')
            }}>Back</Button> : null}
            {error ? <p className="workspace-empty" role="alert">{error}</p> : loading ? (
              <p className="workspace-empty" role="status">Loading…</p>
            ) : file ? (
              <div className="workspace-file-preview"><div className="workspace-file-preview-head">{file}</div><pre>{content}</pre></div>
            ) : (
              <ul className="workspace-file-list">
                {entries.map((item) => (
                  <li key={item.path}><button type="button" onClick={() => item.type === 'directory' ? setPath(item.path) : setFile(item.path)}>
                    {item.type === 'directory' ? <Folder size={16} /> : <FileText size={16} />}
                    <span className="workspace-file-path">{item.name}</span>
                  </button></li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </aside>
    </>
  )
}
