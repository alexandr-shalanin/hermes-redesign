import { useEffect, useRef } from 'react'
import { fetchSessions, type HermesEndpoint } from '../lib/hermes'

// Live events are ephemeral. Check the stored session even when the stream is
// quiet: tools, background jobs and other clients can append messages directly.
export function useTranscriptSync(
  endpoint: HermesEndpoint | null,
  sessions: Record<string,string>,
  selected: string | null,
  refresh: (id:string, session:string, current:()=>boolean) => Promise<boolean>,
) {
  const view = useRef({sessions,selected,refresh})
  view.current = {sessions,selected,refresh}
  const wake = useRef<(id:string)=>void>(()=>{})
  useEffect(()=>{
    if (!endpoint?.token) return
    const source = endpoint
    const versions = new Map<string,string>()
    const pending = new Set<string>()
    const dirty = new Set<string>()
    const inFlight = new Set<string>()
    let cancelled = false
    let index = 0

    async function check(id:string) {
      const session = view.current.sessions[id]
      if (!session || !id.startsWith('agent-') || inFlight.has(id) || document.hidden) return
      inFlight.add(id)
      const current = () => !cancelled && view.current.sessions[id] === session
      try {
        const {sessions:list} = await fetchSessions(source, 100, id)
        if (!current()) return
        const info = list.find(item=>item.id===session)
        if (!info) return
        const version = JSON.stringify([session,info.message_count,info.last_active,info.transcript_revision])
        if (versions.get(id)===version && !dirty.has(id)) return
        dirty.delete(id)
        if (await view.current.refresh(id,session,current) && current()) {
          versions.set(id,version)
          if (!dirty.has(id)) pending.delete(id)
        } else if (current()) dirty.add(id)
      } catch {
        // Keep the previous revision so the next check retries.
        dirty.add(id)
      } finally { inFlight.delete(id) }
    }

    function tick() {
      if (document.hidden || cancelled) return
      const {sessions,selected} = view.current
      if (selected) void check(selected)
      for (const id of pending) {
        if (sessions[id]) void check(id)
        else { pending.delete(id); dirty.delete(id) }
      }
      const others = Object.keys(sessions).filter(id=>id!==selected && id.startsWith('agent-'))
      if (others.length) void check(others[index++ % others.length])
    }
    wake.current = id => {
      pending.add(id)
      dirty.add(id)
      void check(id)
    }
    const timer=window.setInterval(tick, 3500)
    window.addEventListener('online',tick)
    window.addEventListener('focus',tick)
    document.addEventListener('visibilitychange',tick)
    return ()=>{
      cancelled=true
      wake.current=()=>{}
      window.clearInterval(timer)
      window.removeEventListener('online',tick)
      window.removeEventListener('focus',tick)
      document.removeEventListener('visibilitychange',tick)
    }
  },[endpoint?.url,endpoint?.token])
  const session=selected && sessions[selected]
  useEffect(()=>{
    if (selected && session) wake.current(selected)
  },[selected,session,endpoint?.url,endpoint?.token])
  return wake
}
