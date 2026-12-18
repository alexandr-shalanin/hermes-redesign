/** Integration check against an explicitly supplied Hermes Gateway. Creates
 * and deletes one disposable profile. Read the token from standard input. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HermesGateway, request, textFromContent } from '../src/lib/hermes'
import { fetchProfiles, deleteProfile } from '../src/lib/hermesSettings'
import { agentReasoning } from '../src/lib/agentMode'
import { provisionDesktopAgent } from '../src/lib/agentProfile'

const url = process.env.HERMES_TEST_URL
if (!url) throw new Error('Set HERMES_TEST_URL and provide the gateway token on stdin.')
const endpoint = { url, token: readFileSync(0, 'utf8').trim() }
if (!endpoint.token) throw new Error('No gateway token supplied.')
// HermesGateway uses window timers in the actual desktop app.
Object.defineProperty(globalThis, 'window', { value: globalThis })
const gateway = new HermesGateway(endpoint)
const profile = `agent-e2e-${Date.now()}`
const model = {
  id: process.env.HERMES_TEST_MODEL || 'opencode-go/deepseek-v4.1-flash',
  provider: process.env.HERMES_TEST_PROVIDER || 'opencode-console',
}
let created = false
let runtime: { session_id: string; stored_session_id: string } | undefined
const start = performance.now()

async function measure(text: string, effort: 'low' | 'medium' | 'high') {
  assert.ok(runtime)
  const id = runtime.session_id
  const setting = await gateway.request<{ value: string }>('config.set', {
    session_id: id, profile, key: 'reasoning', value: effort, scope: 'session',
  })
  assert.equal(setting.value, effort)
  const start = performance.now()
  let firstText: number | undefined
  let tools = 0
  let off = () => {}
  let timer: ReturnType<typeof setTimeout>
  try {
    const done = new Promise<{ status: string; text: string }>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('No completion within 60 seconds')), 60_000)
      off = gateway.onEvent((event) => {
        if (event.session_id !== id) return
        if (event.type === 'message.delta' && event.payload?.text && firstText === undefined) {
          firstText = Math.round(performance.now() - start)
        }
        if (event.type === 'tool.start') tools++
        if (event.type === 'message.complete') resolve({
          status: String(event.payload?.status ?? 'complete'),
          text: textFromContent(event.payload?.text),
        })
        if (event.type === 'error') reject(new Error('Gateway delivered a turn error'))
      })
    })
    await gateway.request('prompt.submit', { session_id: id, profile, text }, 60_000)
    const result = await done
    assert.equal(result.status, 'complete')
    assert.ok(result.text.trim(), 'Expected a non-empty assistant response')
    console.log(JSON.stringify({ effort, elapsedMs: Math.round(performance.now() - start), firstTextMs: firstText, tools }))
    return result.text
  } finally {
    off()
    clearTimeout(timer!)
  }
}

try {
  assert.ok(!(await fetchProfiles(endpoint)).profiles.some((item) => item.name === profile))
  created = true
  await provisionDesktopAgent(endpoint, gateway, profile, 'Desktop integration probe', 'Temporary test profile', model, 'auto')
  const actual = (await fetchProfiles(endpoint)).profiles.find((item) => item.name === profile)
  assert.ok(actual, 'Profile must appear in server list')
  assert.equal(actual.model, model.id)
  assert.equal(actual.provider, model.provider)
  const memory = await request<{ active: string; builtin_files: Record<string, number> }>(
    endpoint, `/api/memory?profile=${encodeURIComponent(profile)}`)
  assert.equal(memory.active, 'scoped-memory')
  assert.ok(Object.values(memory.builtin_files).every((size) => size === 0), 'New profile inherited private memory')
  console.log(`Created ${profile} with the chosen model and empty scoped memory in ${Math.round(performance.now() - start)}ms`)
  runtime = await gateway.request('session.create', {
    profile, source: 'desktop', hidden: true, title: 'Temporary desktop integration probe', reasoning_effort: 'medium',
  })
  const greeting = 'Привет'
  assert.equal(agentReasoning('auto', greeting, 'Desktop integration probe', false), 'low')
  await measure(greeting, 'low')
  const task = 'Ответь одним предложением: почему 2 + 2 = 4?'
  assert.equal(agentReasoning('auto', task, 'Desktop integration probe', false), 'medium')
  await measure(task, 'medium')
  assert.match(await measure('Вычисли 17×19. Ответь только числом.', 'high'), /\b323\b/)
  console.log('Fast/Auto/Deep reasoning and responses confirmed by the live Gateway')
} finally {
  if (runtime) {
    await gateway.request('session.close', { profile, session_id: runtime.session_id }, 20_000).catch(() => undefined)
    await gateway.request('session.delete', { profile, session_id: runtime.stored_session_id }, 20_000).catch(() => undefined)
  }
  gateway.close()
  if (created) {
    const profiles = await fetchProfiles(endpoint)
    if (profiles.profiles.some((item) => item.name === profile)) await deleteProfile(endpoint, profile)
    console.log('Temporary profile removed')
  }
}
