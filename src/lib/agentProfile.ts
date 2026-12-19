/**
 * A dedicated Hermes profile for agent conversations.
 *
 * The built-in Hermes conversation uses the `agent` profile. Desktop-created
 * agents get fresh profiles whose SOUL carries the same messenger rules.
 */
import { request } from './hermes'
import type { HermesEndpoint, HermesGateway } from './hermes'
import type { HermesProfile } from './hermesSettings'
import type { ChatModel } from '../app/data'
import { saveProfileDescription, saveProfileModel, saveSoul } from './hermesSettings'
import { describeHermesError } from './hermes'
import { defaultAgentReasoning } from './agentMode'
import type { AgentWorkMode } from './agentMode'

export const AGENT_PROFILE_NAME = 'agent'
export const AGENT_TEMPLATE_NAME = 'desktop-agent-template'
export const AGENT_TEMPLATE_DESCRIPTION = 'Desktop agent template (private memory)'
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
  endpoint: HermesEndpoint, profile: string, label: string, role: string, model?: ChatModel,
) {
  const { profiles } = await request<ProfileListResponse>(endpoint, '/api/profiles')
  const existing = profiles.find((item) => item.name === profile)
  const template = profiles.some((item) =>
    item.name === AGENT_TEMPLATE_NAME && item.description === AGENT_TEMPLATE_DESCRIPTION)
  const description = role.trim() ? `${label} — ${role.trim()}` : label
  const soul = withAgentStyle(role.trim() ? `# ${label}\n\n${role.trim()}` : `# ${label}`)
  let created: { ok?: boolean; model_set?: boolean; model_error?: string } | undefined
  if (!existing) {
    try {
      created = await request(endpoint, '/api/profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: profile,
          ...(template ? { clone_from: AGENT_TEMPLATE_NAME } : { clone_from_default: false }),
          description,
          soul,
          ...(model?.provider ? { provider: model.provider, model: model.id } : {}),
        }),
      })
    } catch (reason) {
      // Creation can finish on the server even when the response is lost.
      // Retrying with the same profile id is safe.
      const verified = await request<ProfileListResponse>(endpoint, '/api/profiles').catch(() => undefined)
      if (!verified?.profiles.some((item) => item.name === profile)) throw reason
    }
  }
  if (model?.provider && !(created?.model_set || (existing?.model === model.id && existing.provider === model.provider))) {
    await saveProfileModel(endpoint, profile, model.provider, model.id).catch((reason) => {
      throw new Error(`The profile exists, but its model could not be saved. ${describeHermesError(reason)}`)
    })
  }
  if (model && !created) {
    // Completing a failed creation attempt should also honor edits the user made
    // before retrying. Calls that resume an existing agent omit the model.
    await saveProfileDescription(endpoint, profile, description)
    const current = await request<SoulResponse>(endpoint, `/api/profiles/${encodeURIComponent(profile)}/soul`)
    const styleStart = current.content.indexOf('You are Hermes Agent, built by Nous Research.')
    const preserved = styleStart >= 0 ? current.content.slice(styleStart) : ''
    await saveSoul(endpoint, profile, preserved ? soul + '\n' + preserved : soul)
  }
}

export async function setAgentProfileMode(
  gateway: Pick<HermesGateway, 'request'>, profile: string, workMode: AgentWorkMode, sessionId: string,
) {
  const effort = defaultAgentReasoning(workMode)
  const result = await gateway.request<{ value?: string }>('config.set', {
    profile, session_id: sessionId, key: 'reasoning', value: effort, scope: 'global',
  })
  if (result.value !== effort) throw new Error('Hermes did not confirm the reasoning setting for this profile.')
}

export async function provisionDesktopAgent(
  endpoint: HermesEndpoint, gateway: Pick<HermesGateway, 'request'>,
  profile: string, label: string, role: string, model: ChatModel, workMode: AgentWorkMode,
) {
  await provisionNamedAgent(endpoint, profile, label, role, model)
  // One idempotent desktop session even if the create dialog is retried.
  const session = await gateway.request<{ session_id: string; stored_session_id: string }>('session.create', {
    profile, source: 'gui', request_id: profile,
  })
  await setAgentProfileMode(gateway, profile, workMode, session.session_id)
  return session
}

interface SoulResponse {
  content: string
  exists?: boolean
}

interface ProfileListResponse {
  profiles: HermesProfile[]
}

export function withAgentStyle(soul: string) {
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

async function provisionAgentProfile(endpoint: HermesEndpoint) {
  const { profiles } = await request<ProfileListResponse>(endpoint, '/api/profiles')
  if (profiles.some((profile) => profile.name === AGENT_PROFILE_NAME)) return

  const baseSoul = await request<SoulResponse>(endpoint, '/api/profiles/default/soul')
    .then((result) => result.content)
    .catch(() => '')

  await request(endpoint, '/api/profiles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: AGENT_PROFILE_NAME,
      ...(profiles.some((profile) => profile.name === AGENT_TEMPLATE_NAME && profile.description === AGENT_TEMPLATE_DESCRIPTION)
        ? { clone_from: AGENT_TEMPLATE_NAME } : { clone_from_default: false }),
      description: AGENT_PROFILE_DESCRIPTION,
      soul: withAgentStyle(baseSoul),
    }),
  })
}

const tasks = new Map<string, Promise<void>>()

/** Idempotent: create the built-in agent profile once. Existing SOUL files belong to the server. */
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
