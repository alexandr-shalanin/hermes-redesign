import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cleanThread,mergeTurn,precedingHistory,reconcileHistory} from '../src/app/mergeTurn'
import type {ChatMessage} from '../src/app/data'

const user:ChatMessage={role:'user',id:'local-1',blocks:[{kind:'text',text:'Hi'}],timestamp:100}
const reply:ChatMessage={role:'assistant',id:'local-1-reply-0',blocks:[{kind:'text',text:'Hey'}],timestamp:101}
const history=[{...user,id:'u-123'},{...reply,id:'a-456'}]

test('a stream, a final response and a replay form one pair',()=>{
  const stream=mergeTurn([],user,[{...reply,id:user.id+'-stream'}])
  const final=mergeTurn(stream,user,[reply])
  assert.deepEqual(mergeTurn(final,user,[reply]),[user,reply])
})
test('concurrent history and live delivery do not repeat a pair',()=>{
  assert.deepEqual(mergeTurn(history,user,[reply]),[user,reply])
  assert.deepEqual(precedingHistory(history,user),[])
})
test('blank resumed bubbles do not separate duplicate answers',()=>{
  assert.deepEqual(cleanThread([user,reply,{...user,id:'resume-2',blocks:[]},{...reply,id:'resume-2-reply-0'}]),[user,reply])
})
test('same prompt and answer in a new turn are preserved',()=>{
  const later={...user,timestamp:101.4}
  assert.deepEqual(cleanThread(mergeTurn(history,later,[reply])),[...history,later,reply])
  assert.deepEqual(precedingHistory(history,later),history)
})
test('file-only messages remain visible',()=>{
  const file={...user,blocks:[],attachments:[{name:'cat.html',size:10,type:'text/html'}]}
  assert.deepEqual(cleanThread([file]),[file])
})

test('server order wins after concurrent corrections and a delayed final answer',()=>{
  const steer:ChatMessage={...user,id:'steer-2',timestamp:102,blocks:[{kind:'text',text:'More'}]}
  const final:ChatMessage={...reply,id:'a-789',timestamp:103,blocks:[{kind:'text',text:'Done'}]}
  const saved=[...history,{...steer,id:'u-567'},final]
  const stale=[user,steer,reply,{...reply,id:user.id+'-stream-2'}]
  const merged=reconcileHistory(saved,stale)
  assert.deepEqual(merged.map(m=>m.id),[user.id,reply.id,steer.id,final.id])
  assert.deepEqual(reconcileHistory(saved,merged),merged)
})
test('identical corrections consume a local id at most once',()=>{
  const local={...user,id:'steer-a'}
  const repeated={...history[0],id:'u-999',timestamp:102}
  const merged=reconcileHistory([history[0],repeated],[local])
  assert.deepEqual(merged.map(m=>m.id),[local.id,repeated.id])
})
