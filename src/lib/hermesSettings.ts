/**
 * REST surface used by the Settings area of this client.
 *
 * Everything here is the management side of the Hermes dashboard: model
 * assignments, keys, profiles, skills, MCP, toolsets, status and usage. Chat
 * still goes through the JSON-RPC gateway in `hermes.ts`.
 */

import { request } from './hermes'
import type { HermesEndpoint } from './hermes'

export interface HermesConfig {
  model?: string
  providers?: Record<string, HermesProviderConfig>
  auxiliary?: Record<string, { provider?: string; model?: string }>
  toolsets?: string[]
  approvals?: { mode?: string }
  max_concurrent_sessions?: number | string
  [key: string]: unknown
}

export interface HermesProviderConfig {
  name?: string
  api?: string
  base_url?: string
  transport?: string
  default_model?: string
  models?: Record<string, { context_length?: number }> | string[]
  discover_models?: boolean
  [key: string]: unknown
}

export interface HermesEnvVar {
  is_set: boolean
  redacted_value: string | null
  description?: string
  url?: string | null
  category?: string
  is_password?: boolean
  provider?: string
  provider_label?: string
  provider_primary?: boolean
  custom?: boolean
  channel_managed?: boolean
  advanced?: boolean
  tools?: string[]
}

export interface HermesProfile {
  mobileDisplay?: Pick<import('../app/data').Agent, 'role' | 'mascot' | 'avatar' | 'workMode' | 'hidden'>
  name: string
  path: string
  is_default: boolean
  model?: string | null
  provider?: string | null
  has_env: boolean
  skill_count: number
  gateway_running: boolean
  description: string
  description_auto?: boolean
  display_name: string
  bot_title?: string
  distribution_name?: string | null
  distribution_version?: string | null
}

export interface HermesSkill {
  name: string
  description: string
  category: string
  locked: boolean
  enabled: boolean
  usage: number
  provenance?: string
}

export interface HermesMcpServer {
  name: string
  transport: string
  url?: string | null
  command?: string | null
  args?: string[]
  auth?: string | null
  enabled: boolean
  tools?: string[] | null
  source?: string
  plugin?: string | null
}

export interface HermesToolset {
  name: string
  label: string
  description: string
  platform?: string
  platform_label?: string
  enabled: boolean
  available: boolean
  configured: boolean
  tools: string[]
}

export interface HermesAuxTask {
  task: string
  provider: string
  model: string
  base_url?: string
  reasoning_effort?: string | null
  local_endpoint?: boolean
}

export interface HermesServerInfo {
  version?: string
  release_date?: string
  config_version?: number
  latest_config_version?: number
  gateway_running?: boolean
  gateway_state?: string
  gateway_busy?: boolean
  gateway_updated_at?: string
  active_agents?: number
  active_sessions?: number
  auth_required?: boolean
  auth_providers?: string[]
  profiles?: string[]
  hermes_home?: string
  config_path?: string
  env_path?: string
  overall?: string
  components?: Record<string, { status?: string; state?: string }>
  memory?: { pressure?: string; system_total_mb?: number | null; system_available_mb?: number | null }
  disk?: { total_mb?: number; free_mb?: number; used_percent?: number }
  gateway_platforms?: Record<string, { state?: string; needs_attention?: boolean }>
  [key: string]: unknown
}

export interface HermesSystemStats {
  os?: string
  platform?: string
  hostname?: string
  python_version?: string
  hermes_version?: string
  cpu_count?: number
  cpu_percent?: number
  load_avg?: number[]
  uptime_seconds?: number
  memory?: { total?: number; available?: number; used?: number; percent?: number }
  disk?: { total?: number; used?: number; free?: number; percent?: number }
  process?: { pid?: number; rss?: number; num_threads?: number }
}

export interface HermesUsageDay {
  day: string
  input_tokens?: number
  output_tokens?: number
  cache_read_tokens?: number
  reasoning_tokens?: number
  estimated_cost?: number
  actual_cost?: number
  sessions?: number
  api_calls?: number
}

export interface HermesUsageModel {
  model: string
  input_tokens?: number
  output_tokens?: number
  estimated_cost?: number
  sessions?: number
  api_calls?: number
}

export interface HermesUsage {
  daily?: HermesUsageDay[]
  by_model?: HermesUsageModel[]
  totals?: {
    total_input?: number
    total_output?: number
    total_cache_read?: number
    total_reasoning?: number
    total_estimated_cost?: number
    total_actual_cost?: number
    total_sessions?: number
    total_api_calls?: number
  }
  period_days?: number
}

export interface HermesLogs {
  file: string
  lines: string[]
}

export interface HermesMessagingPlatform {
  id: string
  name: string
  description?: string
  docs_url?: string
  enabled: boolean
  configured: boolean
  gateway_running?: boolean
  state?: string
  error_code?: string | null
  error_message?: string | null
}

export interface HermesMessaging {
  platforms: HermesMessagingPlatform[]
  available?: HermesMessagingPlatform[]
  gateway_start_command?: string
}

export interface HermesMemory {
  active: string
  providers: { id?: string; name?: string; configured?: boolean }[]
  builtin_files?: { memory?: number; user?: number }
}

export interface ModelAssignmentResult {
  ok: boolean
  scope?: string
  provider?: string
  model?: string
  confirm_required?: boolean
  confirm_message?: string
}

export interface RawConfig {
  yaml: string
  path?: string
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const fetchConfig = (endpoint: HermesEndpoint) =>
  request<HermesConfig>(endpoint, '/api/config')

export const fetchEnvVars = (endpoint: HermesEndpoint) =>
  request<Record<string, HermesEnvVar>>(endpoint, '/api/env')

export const saveEnvVar = (endpoint: HermesEndpoint, key: string, value: string) =>
  request<{ ok?: boolean }>(endpoint, '/api/env', json('PUT', { key, value }))

export const deleteEnvVar = (endpoint: HermesEndpoint, key: string) =>
  request<{ ok?: boolean; found?: boolean }>(endpoint, '/api/env', json('DELETE', { key }))

export const fetchProfiles = (endpoint: HermesEndpoint) =>
  request<{ profiles: HermesProfile[] }>(endpoint, '/api/profiles')

export const fetchSoul = (endpoint: HermesEndpoint, name: string) =>
  request<{ content: string; exists: boolean }>(
    endpoint,
    `/api/profiles/${encodeURIComponent(name)}/soul`,
  )

export const saveSoul = (endpoint: HermesEndpoint, name: string, content: string) =>
  request<{ ok: boolean }>(
    endpoint,
    `/api/profiles/${encodeURIComponent(name)}/soul`,
    json('PUT', { content }),
  )

export const saveProfileDescription = (
  endpoint: HermesEndpoint,
  name: string,
  description: string,
) =>
  request<{ ok: boolean; description: string }>(
    endpoint,
    `/api/profiles/${encodeURIComponent(name)}/description`,
    json('PUT', { description }),
  )

export const saveProfileModel = (
  endpoint: HermesEndpoint,
  name: string,
  provider: string,
  model: string,
) =>
  request<{ ok: boolean }>(
    endpoint,
    `/api/profiles/${encodeURIComponent(name)}/model`,
    json('PUT', { provider, model }),
  )

export const deleteProfile = (endpoint: HermesEndpoint, name: string) =>
  request<{ ok?: boolean }>(
    endpoint,
    `/api/profiles/${encodeURIComponent(name)}`,
    { method: 'DELETE' },
  )

export const fetchSkills = (endpoint: HermesEndpoint) =>
  request<HermesSkill[]>(endpoint, '/api/skills')

export const toggleSkill = (endpoint: HermesEndpoint, name: string, enabled: boolean) =>
  request<{ ok: boolean }>(endpoint, '/api/skills/toggle', json('PUT', { name, enabled }))

export const fetchMcpServers = (endpoint: HermesEndpoint) =>
  request<{ servers: HermesMcpServer[] }>(endpoint, '/api/mcp/servers')

export const setMcpEnabled = (endpoint: HermesEndpoint, name: string, enabled: boolean) =>
  request<{ ok: boolean }>(
    endpoint,
    `/api/mcp/servers/${encodeURIComponent(name)}/enabled`,
    json('PUT', { enabled }),
  )

export const fetchToolsets = (endpoint: HermesEndpoint) =>
  request<HermesToolset[]>(endpoint, '/api/tools/toolsets')

export const setToolsetEnabled = (endpoint: HermesEndpoint, name: string, enabled: boolean) =>
  request<{ ok: boolean }>(
    endpoint,
    `/api/tools/toolsets/${encodeURIComponent(name)}`,
    json('PUT', { enabled }),
  )

export const fetchAuxModels = (endpoint: HermesEndpoint) =>
  request<{ tasks: HermesAuxTask[] }>(endpoint, '/api/model/auxiliary')

export const setMainModel = (
  endpoint: HermesEndpoint,
  provider: string,
  model: string,
  confirmExpensive = false,
) =>
  request<ModelAssignmentResult>(
    endpoint,
    '/api/model/set',
    json('POST', {
      scope: 'main',
      provider,
      model,
      confirm_expensive_model: confirmExpensive,
    }),
  )

export const setAuxModel = (
  endpoint: HermesEndpoint,
  task: string,
  provider: string,
  model: string,
) =>
  request<ModelAssignmentResult>(
    endpoint,
    '/api/model/set',
    json('POST', { scope: 'auxiliary', task, provider, model }),
  )

export const fetchServerInfo = (endpoint: HermesEndpoint) =>
  request<HermesServerInfo>(endpoint, '/api/status')

export const fetchSystemStats = (endpoint: HermesEndpoint) =>
  request<HermesSystemStats>(endpoint, '/api/system/stats')

export const fetchUsage = (endpoint: HermesEndpoint, days = 30) =>
  request<HermesUsage>(endpoint, `/api/analytics/usage?days=${days}`)

export const fetchLogs = (endpoint: HermesEndpoint, file = 'agent', lines = 120) =>
  request<HermesLogs>(
    endpoint,
    `/api/logs?${new URLSearchParams({ file, lines: String(lines) })}`,
  )

export const restartGateway = (endpoint: HermesEndpoint) =>
  request<{ ok: boolean; pid?: number }>(endpoint, '/api/gateway/restart', {
    method: 'POST',
  })

export const fetchRawConfig = (endpoint: HermesEndpoint) =>
  request<RawConfig>(endpoint, '/api/config/raw')

export const saveRawConfig = (endpoint: HermesEndpoint, yaml: string) =>
  request<{ ok: boolean }>(endpoint, '/api/config/raw', json('PUT', { yaml_text: yaml }))

export const fetchMessaging = (endpoint: HermesEndpoint) =>
  request<HermesMessaging>(endpoint, '/api/messaging/platforms')

export const fetchMemory = (endpoint: HermesEndpoint) =>
  request<HermesMemory>(endpoint, '/api/memory')

export function formatBytes(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes)) return '—'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

export function formatMegabytes(megabytes?: number | null): string {
  if (typeof megabytes !== 'number' || !Number.isFinite(megabytes)) return '—'
  return formatBytes(megabytes * 1024 * 1024)
}

export function formatUptime(seconds?: number): string {
  if (!seconds || seconds <= 0) return '—'
  const days = Math.floor(seconds / 86_400)
  const hours = Math.floor((seconds % 86_400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (days) return `${days}d ${hours}h`
  if (hours) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

export function formatTokens(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}k`
  return String(Math.round(value))
}

export function formatCost(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  if (value === 0) return '$0'
  return value < 0.01 ? `$${value.toFixed(4)}` : `$${value.toFixed(2)}`
}

export function titleCaseTask(task: string): string {
  return task
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}
