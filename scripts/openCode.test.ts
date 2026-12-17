import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  openCodeApproval,
  openCodeMessages,
  openCodeModels,
  openCodePermissionReply,
  openCodeRequest,
} from '../src/lib/openCode'
import { setTransportFetch } from '../src/lib/transport'

test('OpenCode requests preserve a remote base path, project directory and encoded credentials', async () => {
  setTransportFetch(async (input, init) => {
    const url = new URL(String(input))
    assert.equal(url.pathname, '/api-root/session')
    assert.equal(url.searchParams.get('directory'), '/srv/hello world')
    assert.equal(new Headers(init?.headers).get('authorization'), 'Basic ' + Buffer.from('opencode:påss').toString('base64'))
    assert.equal(init?.method, 'POST')
    assert.equal(init?.body, '{}')
    return Response.json({ id: 'ses_test' })
  })
  assert.deepEqual(await openCodeRequest({
    url: 'https://work.example/api-root/', username: 'opencode', password: 'påss',
  }, '/session', { directory: '/srv/hello world', method: 'POST', body: {} }), { id: 'ses_test' })
})

test('OpenCode reports rejected credentials and recognizes an empty response', async () => {
  const endpoint = { url: 'http://127.0.0.1:4096', username: 'opencode', password: '' }
  setTransportFetch(async () => new Response(null, { status: 401 }))
  await assert.rejects(openCodeRequest(endpoint, '/session'), /username or password/)
  setTransportFetch(async () => new Response(null, { status: 204 }))
  assert.equal(await openCodeRequest(endpoint, '/session/test/prompt_async'), undefined)
})

test('OpenCode history keeps tool steps and hides synthetic and reasoning parts', () => {
  const log = openCodeMessages([{
    info: { id: 'msg_a', role: 'assistant', time: { created: 1_000 } },
    parts: [
      { id: 'prt_1', type: 'text', text: 'injected', synthetic: true },
      { id: 'prt_2', type: 'reasoning', text: 'internal' },
      { id: 'prt_3', type: 'tool', tool: 'bash', state: { status: 'completed', title: 'Run tests', time: { start: 0, end: 100 } } },
      { id: 'prt_4', type: 'text', text: 'Passed' },
    ],
  }])
  assert.deepEqual(log[0].blocks, [
    { kind: 'tool', name: 'bash', duration: '0.1s', result: 'Run tests' },
    { kind: 'text', text: 'Passed' },
  ])
})

test('OpenCode renders connected providers and translates approval choices', () => {
  const selection = openCodeModels({
    all: [
      { id: 'offline', name: 'Offline', models: {} },
      { id: 'online', name: 'Online', models: { m: { id: 'm', name: 'Model' } } },
    ],
    connected: ['online'],
    default: { online: 'm' },
  })
  assert.deepEqual(selection.model, { id: 'm', label: 'Model', provider: 'online' })
  const approval = openCodeApproval({ id: 'per_1', permission: 'bash', sessionID: 'ses_1', patterns: ['npm test'] })
  assert.equal(approval.command, 'npm test')
  assert.equal(approval.kind, 'command')
  assert.deepEqual(approval.choices.map(openCodePermissionReply), ['once', 'always', 'reject'])
})
