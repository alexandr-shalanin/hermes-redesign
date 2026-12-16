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

const { interruptAndWait, recordStep, slowAfter } = await import('../src/lib/windowsTurns')
const target = { runtime: 's', sessionProfile: 'agent', admissionId: 'ticket' }
const instant = async () => {}
function mockControl(...responses: object[]) {
  const calls: { method: string; params: unknown }[] = []
  const gateway = {
    async request<T>(method: string, params: unknown) {
      calls.push({ method, params })
      const response = responses.shift()
      if (response instanceof Error) throw response
      assert.ok(response)
      return response as T
    },
  }
  return { calls, gateway }
}

test('cancel a queued message by admission and preserve the profile', async () => {
  const { gateway, calls } = mockControl({ status: 'terminal' })
  assert.equal(await interruptAndWait(gateway, target, () => false, instant), true)
  assert.deepEqual(calls, [{ method: 'prompt.cancel', params: {
    session_id: 's', profile: 'agent', admission_id: 'ticket',
  } }])
})

test('a running acknowledgement is insufficient until the old worker has settled', async () => {
  const { gateway, calls } = mockControl({ interrupted: true, execution_state: 'running' },
    { status: 'started' }, { status: 'terminal' })
  assert.equal(await interruptAndWait(gateway, { ...target, generation: 7 }, () => false, instant), true)
  assert.deepEqual(calls.map(x => x.method), ['session.interrupt', 'prompt.receipt', 'prompt.receipt'])
  assert.deepEqual(calls[0].params, { session_id: 's', profile: 'agent', execution_generation: 7 })
})

test('a late completion permits replacement without more polling', async () => {
  let complete = false
  const { gateway, calls } = mockControl({ status: 'started' })
  assert.ok(await interruptAndWait(gateway, { ...target, generation: 1 }, () => complete,
    async () => { complete = true }))
  assert.equal(calls.length, 1)
})

test('refusal, stalled worker, changed generation and disconnect cannot authorize replacement', async () => {
  const running = { ...target, generation: 8 }
  for (const control of [mockControl({ interrupted: false }), mockControl(...Array(6).fill({ status: 'started' }))]) {
    assert.equal(await interruptAndWait(control.gateway, running, () => false, instant), false)
  }
  const changed = mockControl({ status: 'started' }, { running: false, execution_generation: 9 })
  assert.equal(await interruptAndWait(changed.gateway, { ...running, admissionId: undefined }, () => false, instant), false)
  await assert.rejects(interruptAndWait(mockControl(new Error('offline')).gateway, running, () => false, instant), /offline/)
})

test('parallel tools keep independent times and report failures without leaking command arguments', () => {
  const a = { name: 'terminal', tool_id: 'a', args: { command: '/bin/python3 secret.py' } }
  const b = { name: 'terminal', tool_id: 'b', args: { command: 'secret.exe' } }
  let steps = recordStep([], 'tool.start', a, 1000)
  steps = recordStep(steps, 'tool.start', b, 1500)
  steps = recordStep(steps, 'tool.progress', { ...a, percent: 42 }, 25000)
  steps = recordStep(steps, 'tool.complete', { ...b, result: { exit_code: 1 } }, 3500)
  assert.equal(steps[0].start, 1000)
  assert.equal(steps[0].detail, 'python3')
  assert.equal(steps[1].seconds, 2)
  assert.equal(steps[1].failure, 'Command failed')
  steps = recordStep(steps, 'tool.complete', { ...a, result_text: 'ModuleNotFoundError: secret' }, 32000)
  assert.equal(steps[0].failure, 'Missing Python module')
  assert.equal(steps[0].seconds, 31)
  assert.doesNotMatch(JSON.stringify(steps), /secret/)
  const success = recordStep([], 'tool.complete', { ...a, result: { exit_code: 0, output: 'timed out' } }, 0)
  assert.equal(success[0].failure, undefined)
})

test('progress warns on a slow command but never during a stop', async () => {
  Object.defineProperty(globalThis, 'document', { value: { documentElement: { lang: 'en' } } })
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { TurnProgress } = await import('../src/app/TurnProgress')
  const startedAt = performance.now() - slowAfter - 1000
  const steps = recordStep([], 'tool.start', { name: 'terminal' }, startedAt)
  const render = (stage: string) => renderToStaticMarkup(createElement(TurnProgress,
    { run: { stage, startedAt, steps } as import('../src/app/data').ChatRun }))
  assert.match(render('Using tool'), /Over 30 seconds/)
  assert.doesNotMatch(render('Stopping'), /Over 30 seconds/)
})
