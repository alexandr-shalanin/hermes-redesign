import type { ChatMessage } from './data'

function signature(message:ChatMessage) {
  return JSON.stringify([message.blocks.filter(b=>b.kind!=='tool').map(b=>b.kind==='text'?b.text.trim():b),
    message.images ?? [],message.handoff?.to,message.attachments?.map(a=>a.name)])
}

// A real user prompt, including a repeated prompt, always starts a new turn.
export function cleanThread(messages:ChatMessage[]) {
  const result: ChatMessage[] = []
  let previous = ''
  for(const m of messages){
    if(m.call){ previous=''; result.push(m); continue }
    if(!m.handoff && !m.fromAgent && !m.images?.length && !m.attachments?.length &&
      !m.blocks.some(b=>b.kind!=='tool' && (b.kind!=='text'||b.text.trim()))) continue
    const key = m.role==='assistant' ? signature(m) : ''
    if(key && key===previous) continue
    previous=key
    result.push(m)
  }
  return result
}

// Match only the last server prompt. A completed earlier turn can have the
// same wording, so keep it if its response predates this new prompt.
function historyPrompt(thread:ChatMessage[],user:ChatMessage) {
  if(!user.timestamp) return -1
  for(let i=thread.length-1;i>=0;i--){
    const m=thread[i]
    if(m.role!=='user') continue
    if(!m.id.startsWith('u-') || !m.timestamp || Math.abs(m.timestamp-user.timestamp)>=2 ||
      signature(m)!==signature(user)) return -1
    const start=user.timestamp
    if(thread.slice(i+1).some(r=>r.role==='assistant' && r.timestamp && r.timestamp<start-0.1)) return -1
    return i
  }
  return -1
}

export function precedingHistory(history:ChatMessage[],user:ChatMessage) {
  const index=historyPrompt(history,user)
  if(index>=0) return history.slice(0,index)
  return history.filter(m=>!m.timestamp || !user.timestamp || m.timestamp<user.timestamp)
}

export function mergeTurn(thread:ChatMessage[],user:ChatMessage,response:ChatMessage[]) {
  let index=thread.findIndex(m=>m.id===user.id)
  const ids=new Set([user.id,user.id+'-stream',...response.map(m=>m.id)])
  if(index<0){
    index=historyPrompt(thread,user)
    if(index>=0){
      ids.add(thread[index].id)
      const answers=new Set(response.map(signature))
      for(const m of thread.slice(index+1)){
        if(m.role==='assistant' && answers.has(signature(m))) ids.add(m.id)
      }
    }
  }
  const next=thread.filter(m=>!ids.has(m.id) && !m.id.startsWith(user.id+'-stream-'))
  next.splice(index<0?next.length:index,0,user,...response)
  return next
}

// Preserve local quote, reaction ID and File objects, but never let client
// insertion order replace the sequence returned by the gateway.
export function reconcileHistory(saved:ChatMessage[], current:ChatMessage[]) {
  const local = current.filter(m=>/^(local-|steer-)/.test(m.id) && m.timestamp && !m.id.endsWith('-stream'))
  if (!local.length) return saved
  const used = new Set<string>()
  return saved.map(row=>{
    if (!row.timestamp) return row
    const match = local.find(m=>m.role===row.role && !used.has(m.id) &&
      Math.abs(m.timestamp!-row.timestamp!) < 12 &&
      (signature(m)===signature(row) || (m.role==='user' && !!m.attachments?.length &&
       m.blocks.every(b=>b.kind==='text' && row.blocks.some(r=>r.kind==='text' && r.text.startsWith(b.text))))))
    if (!match) return row
    used.add(match.id)
    return {...row,id:match.id,handoff:match.handoff ?? row.handoff,replyTo:match.replyTo,attachments:match.attachments,
      blocks:match.attachments?.length ? match.blocks : row.blocks,run:match.run}
  })
}
