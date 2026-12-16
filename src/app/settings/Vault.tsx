import { uiText } from '../../lib/language'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, Eye, EyeOff, KeyRound, LockKeyhole, NotebookText, Plus, Search, User, X } from 'lucide-react'
import { credential, storeItems, unlock, vaultKey } from '../../lib/vault'
import type { ItemKind, Unlocked, VaultItem } from '../../lib/vault'
import { SettingsCard } from './SettingsParts'

const kinds = { login: 'Logins', contact: 'Contacts', note: 'Notes' }
const icons = { login: KeyRound, contact: User, note: NotebookText }

export function Vault({ incoming, onSaved }: { incoming?: string; onSaved?: () => void }) {
  const [vault, setVault] = useState<Unlocked>()
  const [editor, setEditor] = useState<VaultItem>()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<ItemKind | 'all'>('all')
  const [reveal, setReveal] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const epoch = useRef(0)
  const password = useRef<HTMLInputElement>(null)
  let snapshot: string | null
  let available = Boolean(window.crypto?.subtle)
  try { snapshot = localStorage.getItem(vaultKey) } catch { available = false; snapshot = null }
  const creating = snapshot === null
  function lock() {
    ++epoch.current
    setVault(undefined)
    setEditor(undefined)
    setSearch('')
    setReveal(false)
    setBusy(false)
    setError('')
  }

  useEffect(() => {
    let timer = 0
    function reset() {
      clearTimeout(timer)
      timer = window.setTimeout(lock, 5 * 60 * 1000)
    }
    function sync(event: StorageEvent) { if (!event.key || event.key === vaultKey) lock() }
    window.addEventListener('storage', sync)
    window.addEventListener('keydown', reset)
    window.addEventListener('pointerdown', reset)
    window.addEventListener('pagehide', lock)
    reset()
    return () => {
      clearTimeout(timer)
      window.removeEventListener('storage', sync)
      window.removeEventListener('keydown', reset)
      window.removeEventListener('pointerdown', reset)
      window.removeEventListener('pagehide', lock)
    }
  }, [])

  async function open(form: HTMLFormElement) {
    const pass = password.current!.value
    if (creating && pass !== new FormData(form).get('repeat')) {
      setError(uiText('Passwords do not match.'))
      return
    }
    const version = epoch.current
    setBusy(true)
    setError('')
    try {
      let next = await unlock(pass, snapshot)
      if (version !== epoch.current) return
      if (creating) next = await storeItems(next, [])
      if (version !== epoch.current) return
      form.reset()
      setVault(next)
      if (incoming) setEditor(credential(incoming))
    } catch { setError(creating ? uiText('Unable to create the vault.') : uiText('Wrong password or damaged vault.')) }
    finally { setBusy(false) }
  }

  async function save(items: VaultItem[]) {
    if (!vault) return
    setBusy(true)
    const version = epoch.current
    try {
      const updated = await storeItems(vault, items)
      if (version !== epoch.current) return
      setVault(updated)
      setEditor(undefined)
      setReveal(false)
      setError('')
      onSaved?.()
    } catch { setError(uiText('Could not save. Check browser storage and unlock again.')) }
    finally { setBusy(false) }
  }

  const items = vault?.items ?? []
  const visible = items.filter(item => (filter === 'all' || filter === item.kind) &&
    (item.name + ' ' + item.account).toLowerCase().includes(search.trim().toLowerCase()))
  const existing = items.some(item => item.id === editor?.id)
  return <SettingsCard title={uiText("Vault")} actions={vault &&
    <button className="ac-line" onClick={lock}><LockKeyhole size={15} />{uiText("Lock")}</button>}>
    <div className="agent-controls vault">
      {incoming && <small>{uiText("Review the detected login. Saving removes the draft without sending it to Hermes.")}</small>}
      {!available ? <small role="alert">{uiText("Use HTTPS or localhost with browser storage enabled.")}</small> :
      !vault ? <form className="ac-stack" onSubmit={event => { event.preventDefault(); void open(event.currentTarget) }}>
        <small>{uiText("Encrypted in this browser only. Clearing site data or losing your password makes the contents unrecoverable.")}</small>
        <label>{uiText("Vault password")}<input type="password" autoComplete={creating ? 'new-password' : 'current-password'}
          ref={password} required minLength={12} placeholder={uiText("At least 12 characters")} /></label>
        {creating && <label>{uiText("Confirm password")}<input type="password" name="repeat" autoComplete="new-password" required /></label>}
        <button type="submit" disabled={busy}>{creating ? uiText('Create vault') : uiText('Unlock')}</button>
      </form> : editor ? <form className="ac-stack" autoComplete="off" onSubmit={event => {
        event.preventDefault()
        if (!editor.name.trim()) return
        void save([editor, ...items.filter(item => item.id !== editor.id)])
      }}>
        <label>{uiText("Category")}<select value={editor.kind} disabled={Boolean(incoming)}
          onChange={event => setEditor({ ...editor, kind: event.target.value as ItemKind })}>
          {Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{uiText(label)}</option>)}
        </select></label>
        <label>{uiText("Name")}<input value={editor.name} required maxLength={150} placeholder="example.com"
          onChange={event => setEditor({ ...editor, name: event.target.value })} /></label>
        <label>{uiText("Login or contact")}<input value={editor.account} autoComplete="off" maxLength={300}
          onChange={event => setEditor({ ...editor, account: event.target.value })} /></label>
        <label>{editor.kind === 'login' ? uiText('Password') : uiText('Private details')}
          <span className="ac-line"><input autoComplete="new-password" type={reveal ? 'text' : 'password'}
            required={editor.kind !== 'contact'} value={editor.secret} maxLength={8000}
            onChange={event => setEditor({ ...editor, secret: event.target.value })} />
            <button type="button" aria-label={uiText("Show password")} aria-pressed={reveal} onClick={() => setReveal(!reveal)}>
              {reveal ? <EyeOff size={16}/> : <Eye size={16}/>}
            </button>
          </span>
        </label>
        <div className="ac-actions ac-line">
          <button type="submit" disabled={busy}>{uiText("Save")}</button>
          {!incoming && <button type="button" onClick={() => { setEditor(undefined); setReveal(false) }}>{uiText("Cancel")}</button>}
          {existing && <button type="button" disabled={busy} onClick={() => {
            if (window.confirm(uiText('Delete item?') + ' ' + editor.name)) void save(items.filter(item => item.id !== editor.id))
          }}>{uiText("Delete")}</button>}
        </div>
      </form> : <>
        <div className="ac-actions ac-line">
          {(['all','login','contact','note'] as const).map(kind =>
            <button key={kind} aria-pressed={filter === kind} onClick={() => setFilter(kind)}>
              {kind === 'all' ? uiText('All') : uiText(kinds[kind])} {items.filter(item => kind === 'all' || item.kind === kind).length}
            </button>)}
          <button onClick={() => setEditor({ id: crypto.randomUUID(), name: '', kind: filter === 'all' ? 'login' : filter, account: '', secret: '' })}>
            <Plus size={14} />{uiText("Add item")}
          </button>
        </div>
        <div className="ac-line"><Search size={16} /><input placeholder={uiText("Search vault")} value={search}
          onChange={event => setSearch(event.target.value)} /></div>
        <div className="vault-list">
          {!visible.length && <small>{uiText("Nothing found")}</small>}
          {visible.map(item => {
            const Icon = icons[item.kind]
            return <button key={item.id} onClick={() => setEditor(item)}>
              <Icon size={18}/><span>{item.name}<small>{item.account}</small></span><ChevronRight size={16}/>
            </button>
          })}
        </div>
      </>}
      {error && <small role="alert">{error}</small>}
    </div>
  </SettingsCard>
}

export function VaultOffer({ text, onCancel, onSaved, onSend }: {
  text: string; onCancel: () => void; onSaved: () => void; onSend: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return createPortal(<dialog className="vault-offer" ref={ref} onCancel={onCancel} aria-label={uiText("Vault")}>
    <button aria-label={uiText("Close")} onClick={onCancel}><X size={18} /></button>
    <Vault incoming={text} onSaved={onSaved} />
    <button onClick={onSend}>{uiText("Send to Hermes without saving")}</button>
  </dialog>, document.body)
}
