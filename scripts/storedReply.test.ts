import test from 'node:test'
import assert from 'node:assert/strict'
import { withHtmlArtifactRule } from '../src/lib/artifacts'
import { storedReply } from '../src/app/storedReply'

const user = {id: 1, role: 'user', content: withHtmlArtifactRule('same prompt'), timestamp: 100}
const answer = {id: 2, role: 'assistant', content: 'done', timestamp: 120}

test('find the answer saved while the client was offline', () => {
  assert.deepEqual(storedReply([user,answer], 'same prompt', 99), ['done'])
})

test('exclude earlier turns and stop at the next question', () => {
  assert.deepEqual(storedReply([user,answer], 'same prompt', 160), [])
  assert.deepEqual(storedReply([user,answer], 'different', 99), [])
  const other = {...user, content:'other', id:3, timestamp:125}
  assert.deepEqual(storedReply([user,other,answer], 'same prompt', 99), [])
})

test('a tool call or a progress update is not a completed reply', () => {
  const progress = {...answer, tool_calls:[{}]}
  const tool = {role:'tool',id:3,content:'data'}
  assert.deepEqual(storedReply([user,progress], 'same prompt', 100), [])
  assert.deepEqual(storedReply([user,answer,tool], 'same prompt', 100), [])
  assert.deepEqual(storedReply([user,progress,tool,answer], 'same prompt', 100), ['done'])
})
