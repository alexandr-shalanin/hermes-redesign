import { useEffect, useRef } from 'react'
import { transportFetch } from '../lib/transport'
import type { HermesEndpoint } from '../lib/hermes'
import type { ChatMessage } from './data'

import type { MessageSegment } from './chatGroups'
type Step = Extract<MessageSegment,{kind:'text'|'user'}>
type Turn = {threadKey:string; chatId:string; userMessage:ChatMessage; text:string; segments?:MessageSegment[]; followupFor?:string}
type Update = {client:string; key:string; session:string; user:ChatMessage; text:string; replies?:ChatMessage[]; steps?:Step[]; followupFor?:string}

export function useMessageSync(endpoint:HermesEndpoint|null, apply:(u:Update)=>void) {
  const receive = useRef(apply)
  receive.current = apply
  const send = useRef<(turn:Turn, replies?:ChatMessage[])=>void>(()=>{})
  useEffect(()=>{
    const base = endpoint?.url.replace(/\/+$/, '')
    if (!endpoint?.token || !/^https:\/\/virtual-petal-sztkhm\.mycloudvps\.de(\/mobile)?$/.test(base || '')) return
    const url = base+'/api/agent-sync?stream=1'
    const headers = {Authorization:'Bearer '+endpoint.token,'Content-Type':'application/json'}
    const client = crypto.randomUUID()
    const controller = new AbortController()
    const signal = controller.signal
    const pending = new Map<string,Update>()
    const last = new WeakMap<Turn,{text:string; steps:number}>()
    let busy = false
    const pause = (ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))
    async function flush(){
      if(busy) return
      busy=true
      while(pending.size && !signal.aborted){
        const [id,event] = pending.entries().next().value!
        try {
          const res = await transportFetch(url,{method:'PATCH',headers,signal,body:JSON.stringify(event)})
          if(res.status>=500) throw Error()
          if(pending.get(id)===event) pending.delete(id)
          await pause(150)
        } catch {await pause(1200)}
      }
      busy=false
    }
    send.current=(turn,replies)=>{
      if(turn.userMessage.id.startsWith('resume-') || !turn.threadKey.startsWith('agent:agent-')) return
      const prior=last.get(turn)
      const count=turn.segments?.length ?? 0
      if (!replies && prior?.text===turn.text && prior.steps===count) return
      last.set(turn,{text:turn.text,steps:count})
      const steps=!replies && turn.segments?.some(s=>s.kind==='user' || s.kind==='activity')
        ? turn.segments.filter((s):s is Step=>s.kind==='user'||s.kind==='text') : undefined
      const {id,role,blocks,timestamp,replyTo,fromAgent} = turn.userMessage
      pending.set(id,{client,steps,followupFor:turn.followupFor,key:turn.threadKey,session:turn.chatId,user:{id,role,blocks:fromAgent ? [] : blocks,timestamp,replyTo,fromAgent},
        text:replies?'':turn.text,replies:replies?.map(({id,role,blocks,timestamp,time,images,error,handoff})=>({id,role,blocks,timestamp,time,images,error,handoff:handoff && {...handoff,state:"archived" as const}}))})
      void flush()
    }
    async function listen(){
      let since=''
      const completed=new Set<string>()
      while(!signal.aborted){
        try {
          const res=await transportFetch(url+'&since='+since,{headers,signal,cache:'no-store'})
          if(res.status===204) continue
          if(!res.ok) throw Error()
          const data=await res.json() as {revision:string;events:Update[]}
          if(signal.aborted) return
          if(!Array.isArray(data.events)) throw Error()
          for(const event of data.events){
            if(event.client===client || completed.has(event.user.id)) continue
            receive.current(event)
            if(event.replies){
              completed.add(event.user.id)
              if(completed.size>128) completed.delete(completed.values().next().value!)
            }
          }
          since=data.revision
        } catch {await pause(1500)}
      }
    }
    void listen()
    return ()=>{controller.abort();send.current=()=>{}}
  },[endpoint?.url,endpoint?.token])
  return send
}
