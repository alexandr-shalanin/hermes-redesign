import type { ChatMessage, ChatAttachment } from './data'
import type { AgentGroup } from './agentGroups'
import type { HermesEndpoint } from '../lib/hermes'
import { transportFetch } from '../lib/transport'

type WireAttachment = Omit<ChatAttachment, 'file'> & { data?: string }
type WireMessage = Omit<ChatMessage, 'attachments'> & { attachments?: WireAttachment[] }
type Change = {seq: number; id: string; mid: string; value: AgentGroup | WireMessage | null}
type Pending = Record<string, {group: AgentGroup; remove: boolean}>
type Local = {groups: AgentGroup[]; threads: Record<string,ChatMessage[]>}

export function mergeGroupMessages(before: ChatMessage[], incoming: ChatMessage[]) {
  const all = new Map(before.map(m => [m.id, m]))
  for (const m of incoming) if (!all.has(m.id)) all.set(m.id,m)
  if (all.size === before.length) return before
  return [...all.values()].sort((a,b) => (a.timestamp ?? 0) - (b.timestamp ?? 0) || a.id.localeCompare(b.id))
}

async function encode(message: ChatMessage): Promise<WireMessage> {
  let remaining = 8_000_000
  const attachments = await Promise.all((message.attachments ?? []).map(async ({file,name,size,type}) => {
    if (!file || file.size > remaining) return {name,size,type}
    remaining -= file.size
    const data = await new Promise<string>((resolve,reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
    return {name,size,type,data}
  }))
  return {...message, attachments}
}

function decode(message: WireMessage): ChatMessage {
  const attachments = message.attachments?.map(({name,size,type,data}) => {
    const file = data === undefined ? undefined :
      new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name, {type})
    return {name,size,type,file}
  })
  return {...message,attachments}
}

export function openGroupSync(key: string, endpoint: HermesEndpoint, local: () => Local,
  allowed: (message: ChatMessage) => boolean,
  apply: (definitions: Map<string, AgentGroup | null>, messages: Map<string,ChatMessage[]>) => void,
  status: (error:string) => void) {
  const url = endpoint.url.replace(/\/+$/, '') + '/api/agent-sync?groups=1'
  const headers = {Authorization:'Bearer '+endpoint.token,'Content-Type':'application/json'}
  const controller = new AbortController()
  const {signal} = controller
  const outbox = key + ':edits'
  let pending: Pending = {}
  try { pending = JSON.parse(localStorage.getItem(outbox) || '{}') } catch { /* private browsing */ }
  function persist() {
    try { localStorage.setItem(outbox,JSON.stringify(pending)) }
    catch { status('Group changes are only queued in memory.') }
  }

  const known = new Set<string>()
  const deleted = new Set<string>()
  let cursor = 0
  async function pull() {
    const definitions = new Map<string, AgentGroup | null>()
    const messages = new Map<string,ChatMessage[]>()
    let after = cursor
    for (;;) {
      const res = await transportFetch(url+'&since='+after, {headers,signal,cache:'no-store'})
      if (!res.ok) throw Error()
      const {rows,more}: {rows:Change[];more:boolean} = await res.json()
      if (!Array.isArray(rows) || signal.aborted) throw Error()
      for (const {seq,id,mid,value} of rows) {
        after = seq
        known.add(mid || id)
        if (!mid && !value) {
          deleted.add(id)
          delete pending[id]
          persist()
          definitions.set(id,null)
          messages.delete(id)
        } else if (!mid) {
          if (!pending[id]) definitions.set(id,value as AgentGroup)
        } else if (!pending[id]?.remove) {
          if (!messages.has(id)) messages.set(id,[])
          messages.get(id)!.push(decode(value as WireMessage))
        }
      }
      if (!more) break
    }
    for (const id of Object.keys(pending)) {
      definitions.delete(id)
      if (pending[id].remove) messages.delete(id)
    }
    if (definitions.size || messages.size) apply(definitions,messages)
    cursor = after
  }

  async function patch(group: AgentGroup, messages: WireMessage[], edit = false, remove = false) {
    const res = await transportFetch(url,{method:'PATCH',headers,signal,
      body:JSON.stringify({id:group.id,group,messages,edit,remove})})
    if (signal.aborted) throw Error()
    if (res.status === 410) { deleted.add(group.id); return }
    if (res.status !== 204) throw Error()
    known.add(group.id)
    for (const m of messages) known.add(m.id)
  }
  async function push() {
    for (const item of Object.values(pending)) {
      await patch(item.group,[],true,item.remove)
      if (item.remove) deleted.add(item.group.id)
      if (pending[item.group.id] === item) delete pending[item.group.id]
      persist()
    }
    const {groups,threads} = local()
    for (const group of groups) {
      const id = group.id
      if (deleted.has(id) || pending[id]) continue
      // Import only missing rows. An old offline copy must never rename a remote group.
      const missing = (threads[id] ?? []).filter(m => !known.has(m.id) && allowed(m))
      if (!missing.length && !known.has(id)) await patch(group,[])
      let batch: WireMessage[] = [], bytes = 0
      for (const message of missing) {
        const wire = await encode(message)
        const size = new Blob([JSON.stringify(wire)]).size
        if (batch.length && bytes + size > 1_000_000) {
          await patch(group,batch)
          batch = []
          bytes = 0
        }
        bytes += size
        batch.push(wire)
      }
      if (batch.length) await patch(group,batch)
    }
  }

  let timer: ReturnType<typeof setTimeout>, busy = false, again = false
  async function run() {
    if (signal.aborted) return
    if (busy) { again = true; return }
    busy = true
    clearTimeout(timer)
    let delay = document.hidden ? 20000 : 3000
    try {
      await pull()
      await push()
      if (!signal.aborted) status('')
    } catch {
      if (!signal.aborted) status('Group sync interrupted. Retrying…')
      delay = 6000
    } finally {
      busy = false
      if (!signal.aborted) timer = setTimeout(run,again ? 100 : delay)
      again = false
    }
  }
  document.addEventListener('visibilitychange',run)
  window.addEventListener('online',run)
  void run()
  return {
    wake: run,
    edit(group: AgentGroup, remove: boolean) {
      pending[group.id] = {group,remove}
      persist()
      void run()
    },
    close() {
      controller.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange',run)
      window.removeEventListener('online',run)
    }
  }
}
