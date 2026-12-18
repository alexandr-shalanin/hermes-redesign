import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agentReasoning, defaultAgentReasoning } from '../src/lib/agentMode'
import { AGENT_STYLE_SECTION, AGENT_TEMPLATE_DESCRIPTION, AGENT_TEMPLATE_NAME, ensureAgentProfile, provisionNamedAgent, withAgentStyle } from '../src/lib/agentProfile'
import { setTransportFetch } from '../src/lib/transport'

test('Auto uses low only for plainly conversational prompts', () => {
  for (const text of ['Привет, Мия!', 'привет мия скажи мне привет', 'Как дела?', 'Thanks!', 'Hi, how are you?']) {
    assert.equal(agentReasoning('auto', text, 'Мия', false), 'low', text)
  }
  for (const text of ['Привет, Мия! Проверь плейлист', 'Сделай отчёт', 'Проанализируй код', 'Что значит эта ошибка?', 'Привет, можешь найти музыку?']) {
    assert.equal(agentReasoning('auto', text, 'Мия', false), 'medium', text)
  }
  assert.equal(agentReasoning('auto', 'Привет', 'Мия', true), 'medium')
  assert.equal(agentReasoning('fast', 'Длинная задача', 'Мия', true), 'low')
  assert.equal(agentReasoning('deep', 'Hi', 'Мия', false), 'high')
  assert.equal(defaultAgentReasoning('auto'), 'medium')
})

test('messenger rule replacement preserves other SOUL sections and is idempotent', () => {
  const old = '# Persona\n\n## Как общаться\nOld rules\n\n## Specialist\nRemember this.\n'
  const updated = withAgentStyle(old)
  assert.ok(updated.includes('# Persona'))
  assert.ok(updated.includes(AGENT_STYLE_SECTION))
  assert.ok(updated.includes('## Specialist\nRemember this.'))
  assert.equal(withAgentStyle(updated), updated)
})

test('new profile selects the model at creation and uses only the sanitized template', async () => {
  const requests: { path: string; method: string; body: any }[] = []
  setTransportFetch(async (input, init) => {
    const path = new URL(String(input)).pathname
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    requests.push({ path, method, body })
    if (method === 'GET') return Response.json({ profiles: [{ name: AGENT_TEMPLATE_NAME, description: AGENT_TEMPLATE_DESCRIPTION }] })
    return Response.json({ ok: true, model_set: true })
  })
  await provisionNamedAgent({ url: 'http://example.test', token: 'test' }, 'agent-example', 'Mia', 'Music', {
    id: 'opencode-go/deepseek-v4.1-flash', provider: 'opencode-console',
  })
  const post = requests.find((entry) => entry.method === 'POST')
  assert.equal(post?.path, '/api/profiles')
  assert.equal(post?.body.clone_from, AGENT_TEMPLATE_NAME)
  assert.equal(post?.body.model, 'opencode-go/deepseek-v4.1-flash')
  assert.equal(post?.body.provider, 'opencode-console')
  assert.equal(post?.body.description, 'Mia — Music')
  assert.equal(requests.filter((entry) => entry.method === 'POST').length, 1)
})

test('a partially prepared template is never cloned', async () => {
  let payload: any
  setTransportFetch(async (_input, init) => {
    if (init?.method !== 'POST') return Response.json({ profiles: [{ name: AGENT_TEMPLATE_NAME, description: 'Unprepared' }] })
    payload = JSON.parse(String(init.body))
    return Response.json({ ok: true, model_set: true })
  })
  await provisionNamedAgent({ url: 'http://example.test', token: 'test' }, 'agent-example', 'Hermes', '', {
    id: 'model', provider: 'provider',
  })
  assert.equal(payload.clone_from, undefined)
  assert.equal(payload.clone_from_default, false)
})

test('connecting to a configured gateway never rewrites an existing SOUL', async () => {
  let writes = 0
  setTransportFetch(async (_input, init) => {
    if (init?.method && init.method !== 'GET') writes += 1
    return Response.json({ profiles: [{ name: 'agent' }, { name: 'mia' }] })
  })
  await ensureAgentProfile({ url: 'http://existing.test', token: 'test' })
  assert.equal(writes, 0)
})
