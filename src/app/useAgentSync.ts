import { useEffect, useRef } from 'react'
import { transportFetch } from '../lib/transport'
import type { HermesEndpoint } from '../lib/hermes'
import type { Agent } from './data'

type Fields = Partial<Pick<Agent, 'name'|'role'|'tagline'|'greeting'|'hidden'|'workMode'|'mascot'>> & { avatar?: string | null }
type Change = { id?: string; patch?: Fields; remove?: boolean; roster?: boolean; order?: string[]; pin?: string }
interface State {
  revision: string
  agents: Record<string, Fields>
  order: string[]
  pin: string | null
  removed: string[]
  rosterVersion: number
}

export const sharedAgent = (id: string) => /^agent-[a-zA-Z0-9_-]+$/.test(id)

// Keep the same server allowlist when the web client uses Vite's local proxy.
export function supportsAgentSync(base?: string) {
  const host = 'https://virtual-petal-sztkhm.mycloudvps.de'
  const target = typeof __HERMES_PROXY_TARGET__ === 'string' && typeof window !== 'undefined' &&
    base === window.location.origin + '/hermes' ? __HERMES_PROXY_TARGET__ : base
  return target === host || target === host + '/mobile'
}

export function useAgentSync(endpoint: HermesEndpoint | null, apply: (data: State, refresh: boolean) => void) {
  const receive = useRef(apply)
  receive.current = apply
  const send = useRef<(change:Change)=>void>(()=>{})
  useEffect(() => {
    const base = endpoint?.url.replace(/\/+$/, '')
    if (!endpoint?.token || !supportsAgentSync(base)) return
    const url = base+'/api/agent-sync'
    const headers = { Authorization:'Bearer '+endpoint.token, 'Content-Type':'application/json' }
    const storage = 'hermes-sync-outbox:'+base
    let queue: Change[] = []
    try { queue = JSON.parse(localStorage.getItem(storage) || '[]') } catch { /* private browsing */ }
    const controller = new AbortController()
    const signal = controller.signal
    const pause = () => new Promise(resolve => setTimeout(resolve, 3000))
    let writing = false
    function persist() {
      try {
        if (queue.length) localStorage.setItem(storage, JSON.stringify(queue))
        else localStorage.removeItem(storage)
      } catch { /* keep retrying in memory */ }
    }
    async function flush() {
      if (writing) return
      writing = true
      while (queue.length && !signal.aborted) {
        try {
          const res = await transportFetch(url, {method:'PATCH', headers, signal, body:JSON.stringify(queue[0])})
          if (!res.ok && ![400,413].includes(res.status)) throw Error()
          if (!res.ok) console.warn('Agent change rejected', res.status)
          queue.shift()
          persist()
        } catch { if (!signal.aborted) await pause() }
      }
      writing = false
    }
    send.current = change => {
      if (change.id && !sharedAgent(change.id)) return
      queue.push(change)
      persist()
      void flush()
    }
    async function watch() {
      let revision = ''
      let roster: number | undefined
      while (!signal.aborted) {
        try {
          const res = await transportFetch(url+'?since='+revision, {headers,signal,cache:'no-store'})
          if (res.status === 204) continue
          if (!res.ok) throw Error()
          const state: State = await res.json()
          if (!state.revision || !state.agents) throw Error()
          if (queue.length) { await new Promise(resolve=>setTimeout(resolve,350)); continue }
          if (signal.aborted) return
          receive.current(state, roster !== undefined && roster !== state.rosterVersion)
          revision = state.revision
          roster = state.rosterVersion
        } catch { if (!signal.aborted) await pause() }
      }
    }
    void flush()
    void watch()
    return () => { controller.abort(); send.current = ()=>{} }
  }, [endpoint?.url,endpoint?.token])
  return (change:Change) => send.current(change)
}
