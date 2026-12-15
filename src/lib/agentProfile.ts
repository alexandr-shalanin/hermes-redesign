/**
 * A dedicated Hermes profile for agent conversations.
 *
 * Chats stay on `default`; agent turns run on `agent`, whose SOUL carries the
 * messenger-style rules. The profile mirrors the default config/skills so the
 * agent keeps its identity and tools.
 */
import { request } from './hermes'
import type { HermesEndpoint } from './hermes'
import type { HermesProfile } from './hermesSettings'

export const AGENT_PROFILE_NAME = 'agent'
export const AGENT_STYLE_HEADING = '## Как общаться'

export const AGENT_STYLE_SECTION = [
  AGENT_STYLE_HEADING,
  '- Это чат в мессенджере, а не отчёт. Пиши как живой сотрудник: коротко и по делу.',
  '- По умолчанию — не больше 3 коротких предложений. Подробный разбор — только по прямой просьбе.',
  '- Таблицы запрещены всегда, даже для сравнений и списков. Вместо таблицы — короткий текст или до 3 пунктов.',
  '- Никаких заголовков, нумерованных списков и markdown-разметки. Если без перечисления не обойтись — до 3 коротких пунктов.',
  '- Без извинений и финальных резюме.',
  '- Если просят что-то сделать: первым сообщением коротко подтверди, что берёшься, и назови первый шаг — без пересказа запроса. Только потом начинай работу.',
  '- Не отчитывайся о каждом шаге, инструменте или промежуточной мысли. Пиши только когда есть значимый результат, возник блокер или нужно решение пользователя.',
  '- Не пересказывай свои размышления, планы и процесс поиска. Пользователю нужен результат, а не ход мыслей.',
  '- Долгую работу сопровождай редкими короткими вехами — не чаще, чем раз в несколько действий.',
  '- Итог отправляй отдельным сообщением, когда работа действительно завершена.',
].join('\n')

export const AGENT_PROFILE_DESCRIPTION = 'Agent conversations with short, messenger-style replies'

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
