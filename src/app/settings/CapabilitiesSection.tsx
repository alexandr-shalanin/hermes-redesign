import { uiText } from '../../lib/language'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '../../ui/Button'
import { SearchField } from '../../ui/Inputs'
import { Switch } from '../../ui/Controls'
import { MonoTag, StatusDot } from '../../ui/Badge'
import type { HermesEndpoint } from '../../lib/hermes'
import {
  fetchMcpServers,
  fetchMemory,
  fetchSkills,
  fetchToolsets,
  setMcpEnabled,
  setToolsetEnabled,
  toggleSkill,
} from '../../lib/hermesSettings'
import type { HermesMcpServer, HermesSkill, HermesToolset } from '../../lib/hermesSettings'
import {
  SettingsCard,
  SettingsError,
  SettingsLoading,
  SettingsRow,
  errorMessage,
  useAsyncResource,
} from './SettingsParts'

interface CapabilitiesSectionProps {
  endpoint: HermesEndpoint
}

export function CapabilitiesSection({ endpoint }: CapabilitiesSectionProps) {
  return (
    <>
      <SkillsCard endpoint={endpoint} />
      <ToolsetsCard endpoint={endpoint} />
      <McpCard endpoint={endpoint} />
      <MemoryCard endpoint={endpoint} />
    </>
  )
}

function SkillsCard({ endpoint }: { endpoint: HermesEndpoint }) {
  const skills = useAsyncResource<HermesSkill[]>(
    () => fetchSkills(endpoint),
    [endpoint.url, endpoint.token],
  )
  const [query, setQuery] = useState('')
  const [onlyEnabled, setOnlyEnabled] = useState(false)

  const list = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (skills.data ?? [])
      .filter((skill) => !onlyEnabled || skill.enabled)
      .filter(
        (skill) =>
          !needle ||
          skill.name.toLowerCase().includes(needle) ||
          skill.description.toLowerCase().includes(needle) ||
          skill.category.toLowerCase().includes(needle),
      )
      .sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name))
  }, [skills.data, query, onlyEnabled])

  const enabled = (skills.data ?? []).filter((skill) => skill.enabled).length

  return (
    <SettingsCard
      title={uiText("Skills")}
      description={
        skills.data
          ? `${enabled} of ${skills.data.length} skills enabled. Changes apply to new sessions.`
          : 'Enable or disable the skills Hermes can use.'
      }
      actions={
        <Button
          size="sm"
          variant="ghost"
          icon={RefreshCw}
          loading={skills.loading}
          onClick={skills.reload}
        >
          {uiText("Refresh")}
        </Button>
      }
    >
      {skills.loading && !skills.data ? <SettingsLoading /> : null}
      {skills.error ? <SettingsError message={skills.error} onRetry={skills.reload} /> : null}

      {skills.data ? (
        <>
          <div className="settings-filter-row">
            <SearchField
              value={query}
              placeholder={uiText("Search skills")}
              aria-label={uiText("Search skills")}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Switch label={uiText("Enabled only")} checked={onlyEnabled} onChange={setOnlyEnabled} />
          </div>
          <div className="settings-row-list is-scrollable">
            {list.length === 0 ? <div className="settings-empty">{uiText("No skills match that filter.")}</div> : null}
            {list.map((skill) => (
              <ToggleRow
                key={skill.name}
                name={skill.name}
                title={
                  <span className="settings-row-key">
                    {skill.name}
                    <MonoTag>{skill.category}</MonoTag>
                    {skill.provenance === 'bundled' ? <MonoTag>{uiText("bundled")}</MonoTag> : null}
                  </span>
                }
                description={skill.description}
                checked={skill.enabled}
                disabled={skill.locked}
                label={skill.locked ? 'Locked by the server' : undefined}
                onToggle={async (next) => {
                  await toggleSkill(endpoint, skill.name, next)
                  skills.reload()
                }}
              />
            ))}
          </div>
        </>
      ) : null}
    </SettingsCard>
  )
}

function ToolsetsCard({ endpoint }: { endpoint: HermesEndpoint }) {
  const toolsets = useAsyncResource<HermesToolset[]>(
    () => fetchToolsets(endpoint),
    [endpoint.url, endpoint.token],
  )
  const list = (toolsets.data ?? []).filter((toolset) => toolset.platform !== 'gateway')

  return (
    <SettingsCard
      title={uiText("Tools")}
      description={uiText("Tool groups available in chat. Disable a group to keep its tools out of the prompt.")}
      actions={
        <Button
          size="sm"
          variant="ghost"
          icon={RefreshCw}
          loading={toolsets.loading}
          onClick={toolsets.reload}
        >
          {uiText("Refresh")}
        </Button>
      }
    >
      {toolsets.loading && !toolsets.data ? <SettingsLoading /> : null}
      {toolsets.error ? <SettingsError message={toolsets.error} onRetry={toolsets.reload} /> : null}
      <div className="settings-row-list">
        {list.map((toolset) => (
          <ToggleRow
            key={toolset.name}
            name={toolset.label}
            title={
              <span className="settings-row-key">
                {toolset.label}
                {toolset.platform_label ? <MonoTag>{toolset.platform_label}</MonoTag> : null}
              </span>
            }
            description={toolset.description}
            meta={
              <span className="settings-tool-list">
                {toolset.tools.slice(0, 4).map((tool) => (
                  <code key={tool}>{tool}</code>
                ))}
              </span>
            }
            checked={toolset.enabled}
            disabled={!toolset.available}
            label={!toolset.available ? 'Not available on this server' : undefined}
            onToggle={async (next) => {
              await setToolsetEnabled(endpoint, toolset.name, next)
              toolsets.reload()
            }}
          />
        ))}
      </div>
    </SettingsCard>
  )
}

function McpCard({ endpoint }: { endpoint: HermesEndpoint }) {
  const mcp = useAsyncResource<{ servers: HermesMcpServer[] }>(
    () => fetchMcpServers(endpoint),
    [endpoint.url, endpoint.token],
  )
  const list = mcp.data?.servers ?? []

  return (
    <SettingsCard
      title={uiText("MCP servers")}
      description={uiText("Model Context Protocol connections. Toggling takes effect on the next session.")}
      actions={
        <Button
          size="sm"
          variant="ghost"
          icon={RefreshCw}
          loading={mcp.loading}
          onClick={mcp.reload}
        >
          {uiText("Refresh")}
        </Button>
      }
    >
      {mcp.loading && !mcp.data ? <SettingsLoading /> : null}
      {mcp.error ? <SettingsError message={mcp.error} onRetry={mcp.reload} /> : null}
      <div className="settings-row-list">
        {list.length === 0 && !mcp.loading ? (
          <div className="settings-empty">{uiText("No MCP servers are configured on this server.")}</div>
        ) : null}
        {list.map((server) => (
          <ToggleRow
            key={server.name}
            name={server.name}
            title={
              <span className="settings-row-key">
                {server.name}
                <MonoTag>{server.transport}</MonoTag>
                {server.source ? <MonoTag>{server.source}</MonoTag> : null}
              </span>
            }
            description={server.url || server.command || undefined}
            meta={
              server.tools && server.tools.length ? (
                <span className="t-caption">{server.tools.length} {uiText("tools")}</span>
              ) : server.plugin ? (
                <span className="t-caption">plugin: {server.plugin}</span>
              ) : undefined
            }
            checked={server.enabled}
            disabled={Boolean(server.plugin)}
            label={server.plugin ? 'Provided by a plugin' : undefined}
            onToggle={async (next) => {
              await setMcpEnabled(endpoint, server.name, next)
              mcp.reload()
            }}
          />
        ))}
      </div>
    </SettingsCard>
  )
}

function MemoryCard({ endpoint }: { endpoint: HermesEndpoint }) {
  const memory = useAsyncResource<{
    active: string
    providers: { id?: string; name?: string; configured?: boolean }[]
    builtin_files?: { memory?: number; user?: number }
  }>(() => fetchMemory(endpoint), [endpoint.url, endpoint.token])

  return (
    <SettingsCard
      title={uiText("Memory")}
      description={uiText("What Hermes remembers between sessions.")}
      actions={
        <Button
          size="sm"
          variant="ghost"
          icon={RefreshCw}
          loading={memory.loading}
          onClick={memory.reload}
        >
          {uiText("Refresh")}
        </Button>
      }
    >
      {memory.loading && !memory.data ? <SettingsLoading /> : null}
      {memory.error ? <SettingsError message={memory.error} onRetry={memory.reload} /> : null}
      {memory.data ? (
        <div className="settings-fields">
          <SettingsRow
            title={uiText("Provider")}
            description={
              memory.data.active
                ? `Using ${memory.data.active}`
                : 'Built-in files only. Configure a memory provider in Hermes to extend it.'
            }
            meta={
              <StatusDot tone={memory.data.active ? 'success' : 'idle'}>
                {memory.data.active || 'built-in'}
              </StatusDot>
            }
          />
          <SettingsRow
            title={uiText("Built-in memory files")}
            description={uiText("Size of MEMORY.md and USER.md on the server.")}
            meta={
              <span className="settings-inline-metrics tnum">
                <span>{(memory.data.builtin_files?.memory ?? 0).toLocaleString()} B memory</span>
                <span>{(memory.data.builtin_files?.user ?? 0).toLocaleString()} B user</span>
              </span>
            }
          />
          {memory.data.providers.length ? (
            <SettingsRow
              title={uiText("Available providers")}
              meta={
                <span className="settings-tool-list">
                  {memory.data.providers.map((provider) => (
                    <MonoTag key={provider.id || provider.name}>{provider.name || provider.id}</MonoTag>
                  ))}
                </span>
              }
            />
          ) : null}
        </div>
      ) : null}
    </SettingsCard>
  )
}

function ToggleRow({
  name,
  title,
  description,
  meta,
  checked,
  disabled,
  label,
  onToggle,
}: {
  name?: string
  title: ReactNode
  description?: ReactNode
  meta?: ReactNode
  checked: boolean
  disabled?: boolean
  label?: string
  onToggle: (next: boolean) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  return (
    <SettingsRow
      title={title}
      description={
        <>
          {description || null}
          {label ? <span className="settings-row-hint">{label}</span> : null}
          {error ? <span className="settings-row-danger">{error}</span> : null}
        </>
      }
      meta={meta}
      action={
        <Switch
          label={`Toggle ${name ?? 'setting'}`}
          hideLabel
          checked={checked}
          disabled={disabled || busy}
          onChange={(next) => {
            setBusy(true)
            setError('')
            onToggle(next)
              .catch((reason) => setError(errorMessage(reason)))
              .finally(() => setBusy(false))
          }}
        />
      }
    />
  )
}
