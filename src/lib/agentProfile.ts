/**
 * A dedicated Hermes profile for agent conversations.
 *
 * The built-in Hermes conversation uses the `agent` profile. Desktop-created
 * agents get fresh profiles whose SOUL carries the same messenger rules.
 */
import { request } from './hermes'
import type { HermesEndpoint } from './hermes'
import type { HermesProfile } from './hermesSettings'

export const AGENT_PROFILE_NAME = 'agent'
export const AGENT_STYLE_HEADING = '## Как общаться'

export const AGENT_STYLE_SECTION = [
  AGENT_STYLE_HEADING,
  '- На простой вопрос отвечай сразу и коротко. Простую задачу выполняй сразу и сообщай результат.',
  '- Вызывай инструменты, когда без них нельзя ответить или выполнить задачу.',
  '- При долгой работе сообщай о значимом результате, блокере или нужном решении. Итог пиши после проверки результата.',
  '- Подробности и формат подбирай по запросу пользователя.',
].join('\n')

export const AGENT_PROFILE_DESCRIPTION = 'Agent conversations with short, messenger-style replies'

export async function provisionNamedAgent(
  endpoint: HermesEndpoint, profile: string, label: string, role: string,
) {
  const { profiles } = await request<ProfileListResponse>(endpoint, '/api/profiles')
  if (profiles.some((item) => item.name === profile)) return
  await request(endpoint, '/api/profiles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: profile,
      clone_from_default: false,
      description: label,
      soul: withAgentStyle(role.trim() ? `# ${label}\n\n${role.trim()}` : `# ${label}`),
    }),
  })
}

interface SoulResponse {
  content: string
  exists?: boolean
}

interface ProfileListResponse {
  profiles: HermesProfile[]
}

/** Profiles that are not conversational agents. Everything else gets the
 *  agent style section, including profiles created by the user. */
const NON_AGENT_PROFILES = new Set(['default', 'mac'])

function withAgentStyle(soul: string) {
  const start = soul.indexOf(AGENT_STYLE_HEADING)
  if (start >= 0) {
    const next = soul.indexOf('\n## ', start + AGENT_STYLE_HEADING.length)
    const before = soul.slice(0, start).trimEnd()
    const after = next >= 0 ? soul.slice(next + 1).trim() : ''
    return [before, AGENT_STYLE_SECTION, after].filter(Boolean).join('\n\n') + '\n'
  }
  const base = soul.trimEnd()
  return base ? `${base}\n\n${AGENT_STYLE_SECTION}\n` : `${AGENT_STYLE_SECTION}\n`
}

async function applyAgentStyle(endpoint: HermesEndpoint, name: string) {
  const soul = await request<SoulResponse>(
    endpoint,
    `/api/profiles/${encodeURIComponent(name)}/soul`,
  )
  const next = withAgentStyle(soul.content)
  if (next === soul.content) return
  await request(
    endpoint,
    `/api/profiles/${encodeURIComponent(name)}/soul`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: next }),
    },
  )
}

async function provisionAgentProfile(endpoint: HermesEndpoint) {
  const { profiles } = await request<ProfileListResponse>(endpoint, '/api/profiles')
  const agentProfiles = profiles.filter(
    (profile) => !profile.is_default && !NON_AGENT_PROFILES.has(profile.name),
  )

  // Keep the formatting rules in every agent profile, not just the built-in
  // one: server agents run with their own SOUL and otherwise ignore them.
  await Promise.allSettled(
    agentProfiles.map((profile) => applyAgentStyle(endpoint, profile.name)),
  )

  if (profiles.some((profile) => profile.name === AGENT_PROFILE_NAME)) return

  const baseSoul = await request<SoulResponse>(endpoint, '/api/profiles/default/soul')
    .then((result) => result.content)
    .catch(() => '')

  await request(endpoint, '/api/profiles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: AGENT_PROFILE_NAME,
      clone_from_default: true,
      description: AGENT_PROFILE_DESCRIPTION,
      soul: withAgentStyle(baseSoul),
    }),
  })
}

const tasks = new Map<string, Promise<void>>()

/** Idempotent: creates the agent profile once per server and keeps its style block. */
export function ensureAgentProfile(endpoint: HermesEndpoint): Promise<void> {
  const key = endpoint.url
  const running = tasks.get(key)
  if (running) return running
  const task = provisionAgentProfile(endpoint).catch((error) => {
    tasks.delete(key)
    throw error
  })
  tasks.set(key, task)
  return task
}
