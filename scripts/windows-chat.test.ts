import test from 'node:test'
import assert from 'node:assert/strict'
import type { ChatMessage } from '../src/app/data'

Object.defineProperty(globalThis, 'window', { value: { __TAURI_INTERNALS__: {}, setTimeout, clearTimeout } })
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Windows NT 10.0' } })
const { chatRequest, controlParams, generationOf, windowsDesktop } = await import('../src/lib/windowsChat')
const { HermesGateway } = await import('../src/lib/hermes')

test('a chat contains only its own text, including quotes and a bounded recent history', () => {
  const message = (role: 'user' | 'assistant', text: string): ChatMessage =>
    ({ role, id: text, blocks: [{ kind: 'text', text }] })
  const req = chatRequest([
    message('user', 'x'.repeat(40_000)),
    message('assistant', 'A'),
    { ...message('assistant', 'failure'), error: true },
    { ...message('user', 'B'), replyTo: { role: 'assistant', author: 'bot', id: '1', excerpt: 'quote' } },
  ])
  assert.deepEqual(JSON.parse(req.input), [{ role: 'assistant', text: 'A' }, { role: 'user', text: 'B', quote: 'quote' }])
  assert.ok(!('session_id' in req))
  assert.equal(JSON.parse(chatRequest([message('user', 'X'.repeat(45_000))]).input)[0].text.length, 45_000)
})

test('queued receipts have no generation until a start event, and controls retain the profile', () => {
  assert.equal(generationOf({ execution_generation: null }), undefined)
  assert.equal(generationOf({ payload: { execution_generation: 0 } }), 0)
  assert.equal(generationOf({ execution_generation: '4' }), undefined)
  const generation = generationOf({ execution_generation: 4, payload: { execution_generation: 2 } })
  assert.deepEqual(controlParams('s', 'agent', generation), { session_id: 's', profile: 'agent', execution_generation: 4 })
  assert.deepEqual(controlParams('s', 'default'), { session_id: 's' })
})

const sent: { method: string; params: Record<string, unknown> }[] = []
class TestSocket {
  static OPEN = 1
  readyState = 1
  onopen?: () => void
  onmessage?: (event: {data: string}) => void
  onclose?: () => void
  constructor() { queueMicrotask(() => this.onopen?.()) }
  close() { this.onclose?.() }
  send(data: string) {
    const frame = JSON.parse(data)
    sent.push(frame)
    if (frame.params.text === 'timeout') return
    const result = frame.method === 'session.resume' || frame.method === 'session.create'
      ? { session_id: 's', execution_generation: 0 } : { status: 'queued' }
    queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id: frame.id, result }) }))
  }
}
Object.defineProperty(globalThis, 'WebSocket', { value: TestSocket })
const endpoint = { url: 'http://localhost:9119', token: 'test' }

test('Windows gives canonical sends unique IDs and never replays a lost acknowledgement', async () => {
  assert.ok(windowsDesktop)
  const gateway = new HermesGateway(endpoint)
  await gateway.request('session.resume', { profile: 'agent', session_id: 's' })
  const params = { profile: 'agent', session_id: 's', text: 'hello' }
  await gateway.request('prompt.submit', params)
  await gateway.request('prompt.submit', params)
  await gateway.request('prompt.submit', { ...params, profile: 'other' })
  await assert.rejects(gateway.request('prompt.submit', { ...params, text: 'timeout' }, 15), /did not answer/)
  const sends = sent.filter(frame => frame.method === 'prompt.submit')
  assert.equal(sends.length, 4)
  assert.ok(sends[0].params.submission_id)
  assert.notEqual(sends[0].params.submission_id, sends[1].params.submission_id)
  assert.ok(!('submission_id' in sends[2].params))
  gateway.close()
})

test('closing a direct chat rejects its pending call without closing another socket', async () => {
  const chat = new HermesGateway(endpoint)
  const agent = new HermesGateway(endpoint)
  await Promise.all([chat.connect(), agent.connect()])
  const pending = chat.request('llm.oneshot', { text: 'timeout' })
  await new Promise(resolve => setImmediate(resolve))
  chat.close()
  await assert.rejects(pending, /closed/)
  assert.equal((await agent.request('session.steer', controlParams('s', 'agent', 9))).status, 'queued')
  agent.close()
})
