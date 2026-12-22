import { createGroups } from './group-sync.mjs'
import { readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const validId = id => typeof id === 'string' && /^agent-[a-zA-Z0-9_-]{1,120}$/.test(id)
function validate(key, v) {
  switch (key) {
    case 'name': case 'role': case 'tagline': case 'greeting':
      return typeof v === 'string' && v.length <= 16384
    case 'avatar':
      return v === null || (typeof v === 'string' && /^data:image\/(png|jpeg|webp|gif|avif);base64,/.test(v) && v.length < 8_000_000)
    case 'hidden': return typeof v === 'boolean'
    case 'workMode': return ['fast','auto','deep'].includes(v)
    case 'mascot': return v && typeof v === 'object' && typeof v.shape === 'string' &&
      typeof v.color === 'string' && /^(#[\da-f]{6}|var\(--agent-mono\))$/i.test(v.color) &&
      v.eyeGeometry && JSON.stringify(v).length < 8192
    default: return false
  }
}

export function createSync(directory, seed) {
  const file = join(directory, 'agents.json')
  let state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) :
    { revision: randomUUID(), agents: seed, order: [], pin: null, removed: [], rosterVersion: 0 }
  const waiting = new Set()
  function send(res) {
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(state))
  }
  let groups
  const messages = createMessages()
  async function handle(req, res) {
    const params = new URL(req.url,'http://localhost').searchParams
    if(params.get('groups')==='1') return (groups ??= createGroups(directory))(req,res,params)
    if(params.get('stream')==='1') return messages(req,res,params)
    if (req.method === 'GET') {
      if (new URL(req.url,'http://localhost').searchParams.get('since') !== state.revision) return send(res)
      const timer = setTimeout(()=>res.writeHead(204).end(), 15000)
      waiting.add(res)
      res.once('close',()=>{ clearTimeout(timer); waiting.delete(res) })
      return
    }
    if(req.method !== 'PATCH') return res.writeHead(405).end()
    try {
      const parts = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if(size > 12000000) return res.writeHead(413).end()
        parts.push(chunk)
      }
      const {id, patch, order, pin, remove, roster} = JSON.parse(Buffer.concat(parts).toString())
      const next = {...state, agents:{...state.agents}, revision:randomUUID()}
      if (order !== undefined) {
        if(!Array.isArray(order) || !order.every(validId)) throw Error()
        next.order = order
      }
      if (pin !== undefined) {
        if(pin !== '' && !validId(pin)) throw Error()
        next.pin = pin
      }
      if (patch || remove) {
        if(!validId(id)) throw Error()
        if(remove) {
          delete next.agents[id]
          next.removed = [...new Set([...state.removed,id])]
        } else {
          if(!Object.entries(patch).every(([k,v])=>validate(k,v))) throw Error()
          next.agents[id] = {...next.agents[id],...patch}
        }
        if((remove || patch.hidden) && next.pin===id) next.pin=''
      }
      if (roster || remove) next.rosterVersion++
      writeFileSync(file+'.new', JSON.stringify(next), {mode:0o600})
      renameSync(file+'.new',file)
      state = next
      res.writeHead(204).end()
      for(const listener of waiting) send(listener)
      waiting.clear()
    } catch (e) {
      res.writeHead(e.code ? 500 : 400).end()
    }
  }
  return {handle, display:()=>state.agents}
}
function createMessages() {
  const waiting = new Set()
  const turns = new Map()
  const epoch = randomUUID()
  let seq = 0
  function reply(res,since) {
    const events = [...turns.values()].filter(item=>since===null ? !item.event.replies : item.seq>since)
      .map(item=>item.event)
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({revision:epoch+'_'+seq,events}))
  }
  return async function messages(req,res,params) {
    if(req.method==='GET'){
      const [version,cursor] = (params.get('since')||'').split('_')
      if(version!==epoch) return reply(res,null)
      if(Number(cursor)!==seq) return reply(res,Number(cursor))
      const wake=()=>reply(res,Number(cursor))
      const timer=setTimeout(()=>res.writeHead(204).end(),15000)
      waiting.add(wake)
      res.once('close',()=>{clearTimeout(timer);waiting.delete(wake)})
      return
    }
    if(req.method!=='PATCH') return res.writeHead(405).end()
    try {
      const parts=[]
      let size=0
      for await(const chunk of req){
        size+=chunk.length
        if(size>2000000) return res.writeHead(413).end()
        parts.push(chunk)
      }
      const event=JSON.parse(Buffer.concat(parts).toString())
      if(typeof event.key!=='string'||!event.key.startsWith('agent:')||!validId(event.key.slice(6))||
        typeof event.session!=='string'||typeof event.user?.id!=='string'||event.user.role!=='user'||
        !Array.isArray(event.user.blocks)||typeof event.text!=='string'||
        (event.replies!==undefined&&(!Array.isArray(event.replies)||!event.replies.every(m=>Array.isArray(m.blocks)))))
        return res.writeHead(400).end()
      const key=event.client+':'+event.user.id
      clearTimeout(turns.get(key)?.timer)
      turns.delete(key)
      const timer=setTimeout(()=>turns.delete(key),event.replies?120000:600000)
      timer.unref()
      turns.set(key,{event,seq:++seq,timer})
      if(turns.size>40){
        const first=turns.keys().next().value
        clearTimeout(turns.get(first).timer)
        turns.delete(first)
      }
      res.writeHead(204).end()
      for(const wake of waiting) wake()
      waiting.clear()
    } catch {res.writeHead(400).end()}
  }
}
