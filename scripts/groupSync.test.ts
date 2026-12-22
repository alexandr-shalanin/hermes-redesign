import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeGroupMessages } from '../src/app/groupSync'
import type { ChatMessage } from '../src/app/data'

test('two devices converge without replacing local attachments on replay', () => {
  const local: ChatMessage = {id:'group:1-u-b',role:'user',timestamp:1,blocks:[],
    attachments:[{name:'test.txt',type:'text/plain',size:2,file:new File(['ok'],'test.txt')}]}
  const peer: ChatMessage = {id:'group:1-u-a',role:'user',timestamp:1,blocks:[]}
  const reply: ChatMessage = {id:'group:1-u-b-member-0',role:'assistant',timestamp:2,author:'Dave',
    blocks:[{kind:'text',text:'Done'}]}
  const merged = mergeGroupMessages([local],[reply,peer,{...local,attachments:[]}])
  assert.deepEqual(merged,[peer,local,reply])
  assert.deepEqual(mergeGroupMessages([peer],[local,reply]),merged)
  assert.equal(mergeGroupMessages(merged,[peer,reply]),merged)
})
