import { useState } from 'react'
import { Activity, AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react'
import { Button } from '../../ui/Button'
import { SelectField } from '../../ui/Inputs'
import { MonoTag, StatusDot } from '../../ui/Badge'
import { ConfirmDialog } from '../../ui/Dialog'
import type { HermesEndpoint } from '../../lib/hermes'
import { displayModelName } from '../../lib/models'
import {
  fetchLogs,
  fetchMessaging,
  fetchServerInfo,
  fetchSystemStats,
  fetchUsage,
  formatBytes,
  formatCost,
  formatMegabytes,
  formatTokens,
  formatUptime,
  restartGateway,
} from '../../lib/hermesSettings'
import type {
  HermesLogs,
  HermesMessaging,
  HermesServerInfo,
  HermesSystemStats,
  HermesUsage,
} from '../../lib/hermesSettings'
import {
  SettingsCard,
  SettingsError,
  SettingsLoading,
  SettingsMetric,
  SettingsNotice,
  SettingsRow,
  errorMessage,
  useAsyncResource,
} from './SettingsParts'

interface ServerSectionProps {
  endpoint: HermesEndpoint
}

export function ServerSection({ endpoint }: ServerSectionProps) {
  const info = useAsyncResource<HermesServerInfo>(
    () => fetchServerInfo(endpoint),
    [endpoint.url, endpoint.token],
  )
  const stats = useAsyncResource<HermesSystemStats>(
    () => fetchSystemStats(endpoint),
    [endpoint.url, endpoint.token],
  )
  const usage = useAsyncResource<HermesUsage>(
    () => fetchUsage(endpoint, 30),
    [endpoint.url, endpoint.token],
  )
  const messaging = useAsyncResource<HermesMessaging>(
    () => fetchMessaging(endpoint),
    [endpoint.url, endpoint.token],
  )
  const [logFile, setLogFile] = useState('agent')
  const logs = useAsyncResource<HermesLogs>(
    () => fetchLogs(endpoint, logFile, 120),
    [endpoint.url, endpoint.token, logFile],
  )

  const [confirmRestart, setConfirmRestart] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const [restartNotice, setRestartNotice] = useState('')

  const server = info.data
  const system = stats.data
  const overall = server?.overall ?? 'unknown'
  const gatewayState = server?.gateway_state ?? (server?.gateway_running ? 'running' : 'stopped')
  const diskPercent = server?.disk?.used_percent ?? system?.disk?.percent
  const memoryPercent = system?.memory?.percent
  const totals = usage.data?.totals

  async function doRestart() {
    setConfirmRestart(false)
    setRestarting(true)
    setRestartNotice('')
    try {
      await restartGateway(endpoint)
      setRestartNotice('Restart requested. The gateway reconnects in a few seconds.')
      window.setTimeout(() => {
        info.reload()
        stats.reload()
      }, 2500)
    } catch (reason) {
      setRestartNotice(errorMessage(reason))
    } finally {
      setRestarting(false)
    }
  }

  return (
    <>
      <SettingsCard
        title="Server"
        description="Live health of the Hermes gateway you are connected to."
        actions={
          <Button
            size="sm"
            variant="ghost"
            icon={RefreshCw}
            loading={info.loading || stats.loading}
            onClick={() => {
              info.reload()
              stats.reload()
            }}
          >
            Refresh
          </Button>
        }
      >
        {info.loading && !info.data ? <SettingsLoading /> : null}
        {info.error ? <SettingsError message={info.error} onRetry={info.reload} /> : null}
        {server ? (
          <>
            <div className="settings-status-line">
              <StatusDot
                tone={overall === 'ok' ? 'success' : overall === 'degraded' ? 'warning' : 'danger'}
              >
                {overall}
              </StatusDot>
              <span className="t-caption">
                Gateway {gatewayState} · Hermes {server.version ?? 'unknown'}
              </span>
              {server.auth_required ? <MonoTag>gated</MonoTag> : <MonoTag>session token</MonoTag>}
            </div>

            <div className="settings-metrics">
              <SettingsMetric label="Sessions" value={server.active_sessions ?? 0} detail="active now" />
              <SettingsMetric label="Agents" value={server.active_agents ?? 0} detail="working" />
              <SettingsMetric
                label="CPU"
                value={system?.cpu_percent != null ? `${Math.round(system.cpu_percent)}%` : '—'}
                detail={system?.cpu_count ? `${system.cpu_count} cores` : undefined}
              />
              <SettingsMetric
                label="Memory"
                value={memoryPercent != null ? `${Math.round(memoryPercent)}%` : '—'}
                detail={
                  system?.memory
                    ? `${formatBytes(system.memory.used)} / ${formatBytes(system.memory.total)}`
                    : undefined
                }
              />
              <SettingsMetric
                label="Disk"
                value={diskPercent != null ? `${Math.round(diskPercent)}%` : '—'}
                detail={server.disk?.free_mb ? `${formatMegabytes(server.disk.free_mb)} free` : undefined}
              />
              <SettingsMetric
                label="Uptime"
                value={formatUptime(system?.uptime_seconds)}
                detail={system?.hostname}
              />
            </div>

            <div className="settings-row-list">
              <SettingsRow
                title="Config"
                description={server.config_path || 'Hermes configuration file'}
                meta={<MonoTag>{server.config_version ?? '?'}</MonoTag>}
              />
              <SettingsRow
                title="Profiles"
                description={(server.profiles ?? []).join(', ') || 'default'}
              />
              <SettingsRow
                title="Platforms"
                description={
                  Object.entries(server.gateway_platforms ?? {})
                    .map(([name, value]) => `${name}: ${value.state ?? 'unknown'}`)
                    .join(' · ') || 'No messaging platforms connected.'
                }
              />
            </div>

            <div className="settings-actions">
              <Button
                size="sm"
                variant="secondary"
                icon={RotateCcw}
                disabled={restarting}
                onClick={() => setConfirmRestart(true)}
              >
                {restarting ? 'Restarting…' : 'Restart gateway'}
              </Button>
              {restartNotice ? <SettingsNotice tone="ok">{restartNotice}</SettingsNotice> : null}
            </div>
          </>
        ) : null}
      </SettingsCard>

      <SettingsCard
        title="Usage · 30 days"
        description="Tokens and costs recorded by the gateway."
        actions={
          <Button
            size="sm"
            variant="ghost"
            icon={RefreshCw}
            loading={usage.loading}
            onClick={usage.reload}
          >
            Refresh
          </Button>
        }
      >
        {usage.loading && !usage.data ? <SettingsLoading /> : null}
        {usage.error ? <SettingsError message={usage.error} onRetry={usage.reload} /> : null}
        {usage.data && totals ? (
          <>
            <div className="settings-metrics">
              <SettingsMetric label="Input" value={formatTokens(totals.total_input)} detail="tokens" />
              <SettingsMetric label="Output" value={formatTokens(totals.total_output)} detail="tokens" />
              <SettingsMetric label="Cache read" value={formatTokens(totals.total_cache_read)} detail="tokens" />
              <SettingsMetric label="Cost" value={formatCost(totals.total_estimated_cost)} detail="estimated" />
              <SettingsMetric label="Sessions" value={totals.total_sessions ?? 0} detail="in period" />
              <SettingsMetric label="API calls" value={totals.total_api_calls ?? 0} detail="in period" />
            </div>
            <div className="settings-row-list">
              {(usage.data.by_model ?? []).slice(0, 6).map((model) => (
                <SettingsRow
                  key={model.model}
                  title={<code className="settings-model-name">{displayModelName(model.model)}</code>}
                  meta={
                    <span className="settings-inline-metrics tnum">
                      <span>{formatTokens(model.input_tokens)} in</span>
                      <span>{formatTokens(model.output_tokens)} out</span>
                      <span>{formatCost(model.estimated_cost)}</span>
                    </span>
                  }
                />
              ))}
            </div>
          </>
        ) : null}
      </SettingsCard>

      <SettingsCard
        title="Channels"
        description="Messaging surfaces connected to this gateway."
        actions={
          <Button
            size="sm"
            variant="ghost"
            icon={RefreshCw}
            loading={messaging.loading}
            onClick={messaging.reload}
          >
            Refresh
          </Button>
        }
      >
        {messaging.loading && !messaging.data ? <SettingsLoading /> : null}
        {messaging.error ? <SettingsError message={messaging.error} onRetry={messaging.reload} /> : null}
        <div className="settings-row-list">
          {(messaging.data?.platforms ?? []).map((platform) => (
            <SettingsRow
              key={platform.id}
              title={
                <span className="settings-row-key">
                  {platform.name}
                  {platform.configured ? <MonoTag>configured</MonoTag> : <MonoTag>not set up</MonoTag>}
                </span>
              }
              description={platform.error_message || platform.description}
              meta={
                <StatusDot
                  tone={
                    platform.state === 'connected'
                      ? 'success'
                      : platform.enabled
                        ? 'warning'
                        : 'idle'
                  }
                >
                  {platform.state ?? (platform.enabled ? 'enabled' : 'off')}
                </StatusDot>
              }
            />
          ))}
          {(messaging.data?.platforms ?? []).length === 0 && !messaging.loading ? (
            <div className="settings-empty">No messaging platforms are configured.</div>
          ) : null}
        </div>
        <p className="settings-note">
          <Activity size={13} strokeWidth={1.5} /> Channel credentials live in the server's
          environment. Use <code>hermes channels</code> or the official dashboard to change them.
        </p>
      </SettingsCard>

      <SettingsCard
        title="Logs"
        description="The tail of the server's own log files."
        actions={
          <div className="settings-card-actions">
            <SelectField
              className="settings-log-select"
              value={logFile}
              aria-label="Log file"
              onChange={(event) => setLogFile(event.target.value)}
            >
              <option value="agent">agent</option>
              <option value="errors">errors</option>
              <option value="gateway">gateway</option>
              <option value="mcp">mcp</option>
            </SelectField>
            <Button
              size="sm"
              variant="ghost"
              icon={RefreshCw}
              loading={logs.loading}
              onClick={logs.reload}
            >
              Refresh
            </Button>
          </div>
        }
      >
        {logs.loading && !logs.data ? <SettingsLoading /> : null}
        {logs.error ? <SettingsError message={logs.error} onRetry={logs.reload} /> : null}
        {logs.data ? (
          <pre className="settings-logs" aria-label={`${logs.data.file} log`}>
            {logs.data.lines.length
              ? logs.data.lines.join('\n')
              : `No ${logs.data.file} log lines yet.`}
          </pre>
        ) : null}
        <p className="settings-note">
          <AlertTriangle size={13} strokeWidth={1.5} /> Logs can contain file paths and
          prompt fragments. They stay in this view only.
        </p>
      </SettingsCard>

      {confirmRestart ? (
        <ConfirmDialog
          title="Restart the gateway?"
          confirmLabel="Restart"
          confirmVariant="primary"
          onCancel={() => setConfirmRestart(false)}
          onConfirm={() => void doRestart()}
        >
          Running sessions are interrupted and reconnect automatically. The client will
          re-read the server state after the restart.
        </ConfirmDialog>
      ) : null}
    </>
  )
}
