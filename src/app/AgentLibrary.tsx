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

function historicalEntries(session: string, rows: HermesHistoryMessage[]): ChatMessage[] {
  return rows.flatMap(row => {
    if (row.role !== 'user' || isHiddenGatewayMessage(row)) return []
    const text = visiblePrompt(cleanUserMessageText(row, textFromContent(row.content)))
    if (isSyntheticUserNotice(text)) return []
    const parts = Array.isArray(row.content) ? row.content : []
    const files = parts.filter(part => /^(image|image_url|input_image|file)$/.test(part?.type))
      .map(part => String(part.name || part.filename || 'Image'))
    return [{
      id: session + '/' + row.id, role: 'user',
      blocks: [{ kind: 'text', text: [text, ...files.map(name => '@file:' + name)].join('\n') }],
    }]
  })
}

export function AgentLibrary({ endpoint, profile, sessions, messages, onOpen }: {
  endpoint: HermesEndpoint | null
  profile: string
  sessions: string[]
  messages: ChatMessage[]
  onOpen: React.ComponentProps<typeof AttachmentChips>['onOpen']
}) {
  const [query, setQuery] = useState('')
  const [filesOnly, setFilesOnly] = useState(false)
  const [older, setOlder] = useState<ChatMessage[]>([])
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
  const items = [...messages].reverse().concat(older).flatMap(message => {
    if (message.role !== 'user') return []
    const text = message.blocks.map(block => block.kind === 'text' ? block.text : '').join('\n')
    if (sensitive(text)) return []
    const files = message.attachments ?? []
    const file = Boolean(files.length || /@file:|\[image\b/i.test(text))
    if (filesOnly && !file) return []
    if (!text && !files.length) return []
    if (![text, ...files.map(item => item.name)].some(value => value.toLowerCase().includes(needle))) return []
    return [<article key={message.id} className="ac-item ac-stack">
      <small>{file ? <FileText size={14} /> : <MessageSquare size={14} />} {file ? uiText('Files') : uiText('Message')}</small>
      {text && <p>{text}</p>}
      <AttachmentChips items={files} onOpen={onOpen} />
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
    {!items.length && !loading && <small>{needle ? uiText('Nothing found') : 'No library items yet'}</small>}
  </section>
}
