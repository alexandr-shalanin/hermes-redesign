import { uiText } from '../lib/language'
import { useEffect, useState } from 'react'
import { FileText, MessageSquare, Search } from 'lucide-react'
import type { ChatMessage } from './data'
import type { HermesEndpoint, HermesHistoryMessage } from '../lib/hermes'
import { fetchHistory, textFromContent } from '../lib/hermes'
import { cleanUserMessageText, isHiddenGatewayMessage, isSyntheticUserNotice } from '../lib/gatewayHistory'
import { sensitive } from '../lib/vault'
import { visiblePrompt } from './agentPreferences'
import { AttachmentChips } from './FileAttachment'

type Entry = ChatMessage & { source?: string; rowId?: string }

function imageData(row: HermesHistoryMessage) {
  const parts = Array.isArray(row.content) ? row.content : [row.content]
  return parts.flatMap(part => {
    const src = typeof part === 'string' ? part : part?.image_url?.url ?? part?.image_url ?? part?.url
    if (typeof src !== 'string') return []
    // Never initiate requests to URLs found in a conversation.
    return src.match(/data:image\/(?:jpeg|png|gif|webp);base64,[A-Za-z0-9+/=]+/gi) || []
  })
}

function historicalEntries(session: string, rows: HermesHistoryMessage[]): Entry[] {
  return rows.flatMap(row => {
    if (row.role !== 'user' || isHiddenGatewayMessage(row)) return []
    const text = visiblePrompt(cleanUserMessageText(row, textFromContent(row.content)))
    if (isSyntheticUserNotice(text)) return []
    const parts = Array.isArray(row.content) ? row.content : []
    const files = parts.filter(part => /^(image|image_url|input_image|file)$/.test(part?.type))
      .map(part => String(part.name || part.filename || 'Image'))
    return [{
      id: session + '/' + row.id, role: 'user', source: session, rowId: String(row.id),
      blocks: [{ kind: 'text', text: [text, ...files.map(name => '@file:' + name)].join('\n') }],
    }]
  })
}

export function AgentLibrary({ endpoint, profile, sessions, current, messages, onOpen }: {
  endpoint: HermesEndpoint | null
  profile: string
  sessions: string[]
  current?: string
  messages: ChatMessage[]
  onOpen: React.ComponentProps<typeof AttachmentChips>['onOpen']
}) {
  const [query, setQuery] = useState('')
  const [filesOnly, setFilesOnly] = useState(false)
  const [older, setOlder] = useState<Entry[]>([])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const sessionKey = JSON.stringify(sessions)
  useEffect(() => {
    if (!endpoint) return
    let disposed = false
    const queue: string[] = JSON.parse(sessionKey)
    setOlder([])
    setLoading(true)
    setFailed(false)
    async function load(source: HermesEndpoint) {
      for (const id of queue) {
        try {
          const history = await fetchHistory(source, id, profile)
          if (disposed) return
          setOlder(previous => [...previous, ...historicalEntries(id, history.messages).reverse()])
        } catch {
          if (disposed) return
          setFailed(true)
        }
      }
      if (!disposed) setLoading(false)
    }
    void load(endpoint)
    return () => { disposed = true }
  }, [sessionKey, endpoint, profile])

  const needle = query.trim().toLowerCase()
  const entries: Entry[] = [...messages].reverse().concat(older)
  const items = entries.flatMap(message => {
    if (message.role !== 'user') return []
    const text = message.blocks.map(block => block.kind === 'text' ? block.text : '').join('\n')
    if (sensitive(text)) return []
    const files = message.attachments ?? []
    const image = /@image:|\[(?:image|screenshot)\b/i.test(text)
    const source = message.source || current
    const rowId = message.rowId ?? (message.id.startsWith('u-') ? message.id.slice(2) : undefined)
    const file = Boolean(files.length || image || /@file:/i.test(text))
    if (filesOnly && !file) return []
    if (!text && !files.length) return []
    if (![text, ...files.map(item => item.name)].some(value => value.toLowerCase().includes(needle))) return []
    return [<article key={message.id} className="ac-item ac-stack">
      <small>{file ? <FileText size={14} /> : <MessageSquare size={14} />} {file ? uiText('Files') : uiText('Message')}</small>
      {text && <p>{text}</p>}
      <AttachmentChips items={files} onOpen={onOpen} />
      {image && !files.length && endpoint && source && rowId &&
        <HistoryImages source={source} rowId={rowId} endpoint={endpoint} profile={profile} />}
    </article>]
  })
  return <section className="agent-controls">
    <label className="ac-line"><Search size={16} /><input type="search" placeholder={uiText("Search library")}
      value={query} onChange={event => setQuery(event.target.value)} /></label>
    <div className="ac-actions ac-line">
      <button aria-pressed={!filesOnly} onClick={() => setFilesOnly(false)}>{uiText("All")}</button>
      <button aria-pressed={filesOnly} onClick={() => setFilesOnly(true)}>{uiText("Files")}</button>
      <small>{items.length}</small>
    </div>
    {items}
    {loading && <small>{uiText("Loading…")}</small>}
    {failed && <small role="alert">{uiText("Some history could not be loaded.")}</small>}
    {!items.length && !loading && <small>{needle ? uiText('Nothing found') : uiText('No library items yet')}</small>}
  </section>
}

function HistoryImages({ source, rowId, endpoint, profile }: {
  source: string; rowId: string; endpoint: HermesEndpoint; profile: string
}) {
  const [images, setImages] = useState<string[]>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function load() {
    setBusy(true)
    setFailed(false)
    try {
      const history = await fetchHistory(endpoint, source, profile, true)
      const row = history.messages.find(item => String(item.id) === rowId && item.role === 'user')
      setImages(row ? imageData(row) : [])
    } catch { setFailed(true) }
    finally { setBusy(false) }
  }
  return <>
    <button disabled={busy} onClick={() => images ? setImages(undefined) : void load()}>
      {uiText(busy ? 'Loading…' : images ? 'Hide images' : 'Load images')}
    </button>
    {failed && <small role="alert">{uiText('Some history could not be loaded.')}</small>}
    {images?.length === 0 && <small>{uiText('No inline images available.')}</small>}
    {images?.map((src, index) => <img key={index} loading="lazy" src={src}
      style={{ maxWidth: '100%', borderRadius: 10 }} alt={uiText('Attached files')} />)}
  </>
}

