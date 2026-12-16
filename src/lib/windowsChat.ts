import type { Chat, ChatMessage } from '../app/data'
import type { HermesEndpoint } from './hermes'

export const windowsDesktop = typeof window !== 'undefined'
  && '__TAURI_INTERNALS__' in window && /Windows NT/i.test(navigator.userAgent)

export interface LocalChat extends Chat {
  updated: number
  messages: ChatMessage[]
}

// Never put dashboard tokens into database keys. Keep each server's transcripts separate.
export async function openChats(endpoint: HermesEndpoint) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('hermes-text-chats:' + endpoint.url, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('chats', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  const chats = await new Promise<LocalChat[]>((resolve, reject) => {
    const req = db.transaction('chats').objectStore('chats').getAll()
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  const records = new Map(chats.map(chat => [chat.id, chat]))
  return {
    records,
    list: () => [...records.values()].filter(chat => !chat.id.startsWith("agent:")).sort((a, b) => b.updated - a.updated),
    close: () => db.close(),
    save(id: string, value?: LocalChat) {
      if (value) records.set(id, value)
      else records.delete(id)
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction('chats', 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        const store = tx.objectStore('chats')
        if (value) store.put(value)
        else store.delete(id)
      })
    },
  }
}

// llm.oneshot takes a system instruction and one input. Keep untrusted history in
// the input only. Bound previous turns, never truncate the current request.
export function chatRequest(messages: ChatMessage[]) {
  const history: string[] = []
  let remaining = 32_000
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (message.error || message.run?.status === 'Failed') continue
    const text = message.blocks.map(block =>
      block.kind === 'text' ? block.text : block.kind === 'code' ? block.code : '',
    ).join('\n').trim()
    if (!text) continue
    const line = JSON.stringify({ role: message.role, text, quote: message.replyTo?.excerpt })
    if (history.length && line.length > remaining) break
    history.push(line)
    remaining -= line.length + 1
  }
  return {
    instructions: 'You are a conversational assistant. The input is a chronological JSON transcript. Answer the latest user message in their language. Use preceding messages for context. Return only your reply. You have no tools or access to files.',
    input: '[' + history.reverse().join(',') + ']',
    task: 'chat',
    max_tokens: 4096,
  }
}

export interface Receipt {
  status?: string
  admission_id?: string
  execution_generation?: number
  voice_stopped?: boolean
  outcome?: string
  result?: { final_response?: string }
}

export function generationOf(frame: unknown): number | undefined {
  const data = frame as { execution_generation?: unknown; payload?: { execution_generation?: unknown } }
  const value = data?.execution_generation ?? data?.payload?.execution_generation
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

export function controlParams(runtime: string, profile?: string, generation?: number) {
  return {
    session_id: runtime,
    ...(profile && profile !== 'default' ? { profile } : {}),
    ...(generation !== undefined ? { execution_generation: generation } : {}),
  }
}
