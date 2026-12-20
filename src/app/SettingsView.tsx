import { useEffect, useState } from 'react'
import { fetchToolsets, setToolsetEnabled } from '../lib/hermesSettings'
import { secureVaultEndpoint } from '../lib/serverVault'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Cpu,
  Eye,
  EyeOff,
  FileCode2,
  Info,
  LoaderCircle,
  Palette,
  Plug,
  Search,
  Server,
  SlidersHorizontal,
  Users,
} from 'lucide-react'
import { Button } from '../ui/Button'
import { TextField } from '../ui/Inputs'
import { StatusDot } from '../ui/Badge'
import type { Appearance } from '../lib/useAppearance'
import type { useWallpapers } from '../lib/useWallpapers'
import type { ResolvedTheme, ThemePref } from '../lib/useTheme'
import type { HermesEndpoint } from '../lib/hermes'
import { openExternalLink } from '../lib/links'
import { ModelsSection } from './settings/ModelsSection'
import { AgentsSection } from './settings/AgentsSection'
import type { AgentProfileModelChange } from './settings/AgentsSection'
import { CapabilitiesSection } from './settings/CapabilitiesSection'
import { ServerSection } from './settings/ServerSection'
import { AdvancedSection } from './settings/AdvancedSection'
import { AppearanceSection } from './settings/AppearanceSection'
import { SettingsRow } from './settings/SettingsParts'
import type { IconComponent } from '../ui/types'

const desktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
const appName = desktop ? 'Hermes Desktop' : 'Hermes Web'

export type ConnectionState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'ok'; detail: string }
  | { kind: 'error'; message: string }

type SettingsSection =
  | 'connection'
  | 'models'
  | 'agents'
  | 'tools'
  | 'server'
  | 'advanced'
  | 'appearance'
  | 'about'

interface SettingsViewProps {
  pref: ThemePref
  resolved: ResolvedTheme
  appearance: Appearance
  wallpapers: ReturnType<typeof useWallpapers>
  onAppearanceChange: (patch: Partial<Appearance>) => void
  serverUrl: string
  token: string
  connection: ConnectionState
  savedAt: string | null
  live: boolean
  endpoint: HermesEndpoint | null
  proxyTarget: string
  proxyUrl: string
  envToken: string
  onPrefChange: (pref: ThemePref) => void
  onServerUrlChange: (value: string) => void
  onTokenChange: (value: string) => void
  onTest: () => void
  onSave: () => void
  onDisconnect: () => void
  onBackToApp: () => void
  onDeleteProfile: (name: string) => Promise<void>
  onProfileModelChanged?: (change: AgentProfileModelChange) => void | Promise<void>
  onClearAgentContext: (name: string) => Promise<string>
  initialAgentProfile?: string
}

const SECTION_ITEMS: {
  id: SettingsSection
  label: string
  icon: IconComponent
  liveOnly?: boolean
}[] = [
  { id: 'connection', label: 'Connection', icon: Plug },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'models', label: 'Models', icon: Cpu, liveOnly: true },
  { id: 'agents', label: 'Agents', icon: Users, liveOnly: true },
  { id: 'tools', label: 'Skills & tools', icon: SlidersHorizontal, liveOnly: true },
  { id: 'server', label: 'Server', icon: Server, liveOnly: true },
  { id: 'advanced', label: 'Advanced', icon: FileCode2, liveOnly: true },
  { id: 'about', label: 'About', icon: Info },
]

const SECTION_GROUPS: SettingsSection[][] = [
  ['connection', 'appearance'],
  ['models', 'agents', 'tools', 'server', 'advanced'],
  ['about'],
]

const SECTION_COPY: Record<SettingsSection, string> = {
  connection: 'Point the desktop app at your Hermes backend.',
  appearance: 'Theme, app icon, type, scale and wallpapers.',
  models: 'Models, providers and auxiliary tasks.',
  agents: 'Hermes profiles, models and SOUL files.',
  tools: 'Skills, MCP servers and toolsets.',
  server: 'Gateway health, usage and logs.',
  advanced: 'Raw config and environment variables.',
  about: 'Version, documentation and links.',
}

const REPO_URL = 'https://github.com/alexandr-shalanin/hermes-redesign'
const BUILD_STAMP = __BUILD_STAMP__.replace('T', ' ').slice(0, 16)

export function SettingsView({
  pref,
  resolved,
  appearance,
  wallpapers,
  onAppearanceChange,
  serverUrl,
  token,
  connection,
  savedAt,
  live,
  endpoint,
  proxyTarget,
  proxyUrl,
  envToken,
  onPrefChange,
  onServerUrlChange,
  onTokenChange,
  onTest,
  onSave,
  onDisconnect,
  onBackToApp,
  onDeleteProfile,
  onProfileModelChanged,
  onClearAgentContext,
  initialAgentProfile,
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>(initialAgentProfile ? 'agents' : 'connection')
  const [showToken, setShowToken] = useState(false)
  const [query, setQuery] = useState('')
  const checking = connection.kind === 'checking'
  const canSave = serverUrl.trim().length > 0 && !checking
  const liveEndpoint = live ? endpoint : null
  const activeSection = SECTION_ITEMS.find((item) => item.id === section) ?? SECTION_ITEMS[0]

  const needle = query.trim().toLowerCase()
  const groups = SECTION_GROUPS.map((ids) =>
    ids
      .map((id) => SECTION_ITEMS.find((item) => item.id === id))
      .filter((item): item is (typeof SECTION_ITEMS)[number] => Boolean(item))
      .filter((item) => !needle || `${item.label} ${SECTION_COPY[item.id]}`.toLowerCase().includes(needle)),
  ).filter((items) => items.length > 0)

  function chooseSection(id: SettingsSection) {
    setSection(id)
    document.querySelector<HTMLElement>('.settings-scroll')?.scrollTo({ top: 0 })
  }

  return (
    <div className="settings-view">
      <div className="settings-scroll">
        <div className="settings-page">
          <aside className="settings-rail">
            <button type="button" className="settings-back" onClick={onBackToApp}>
              <ArrowLeft size={15} strokeWidth={1.6} aria-hidden="true" />
              Back to app
            </button>

            <label className="settings-search">
              <Search size={15} strokeWidth={1.6} aria-hidden="true" />
              <input
                type="search"
                value={query}
                placeholder="Search"
                aria-label="Search settings"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>

            <nav className="settings-nav" aria-label="Settings sections">
              {groups.map((items, index) => (
                <div className="settings-nav-group" key={index}>
                  {items.map((item) => {
                    const Icon = item.icon
                    const disabled = Boolean(item.liveOnly && !liveEndpoint)
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`settings-nav-item${section === item.id ? ' is-active' : ''}`}
                        aria-current={section === item.id ? 'page' : undefined}
                        disabled={disabled}
                        onClick={() => chooseSection(item.id)}
                      >
                        <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                        <span>{item.label}</span>
                        {disabled ? <span className="settings-nav-hint">offline</span> : null}
                      </button>
                    )
                  })}
                </div>
              ))}
              {groups.length === 0 ? <p className="settings-nav-empty">No settings found.</p> : null}
            </nav>

            <div className="settings-rail-foot">
              <span className="t-caption">{appName} · v{__APP_VERSION__}</span>
            </div>
          </aside>

          <main className="settings-content">
            <header className="settings-content-head">
              <div>
                <h1 className="settings-title">Settings</h1>
                <p className="t-caption">
                  Customize the connection, models, agents and appearance.
                </p>
              </div>
            </header>

            <div key={section} className="settings-body">
              {section === 'connection' ? (
                <>
                  <ConnectionPanel
                    serverUrl={serverUrl}
                    token={token}
                    showToken={showToken}
                    checking={checking}
                    connection={connection}
                    savedAt={savedAt}
                    live={live}
                    proxyTarget={proxyTarget}
                    proxyUrl={proxyUrl}
                    canSave={canSave}
                    onShowToken={() => setShowToken((value) => !value)}
                    onServerUrlChange={onServerUrlChange}
                    onTokenChange={onTokenChange}
                    onTest={onTest}
                    onSave={onSave}
                    onDisconnect={onDisconnect}
                    onUseProxy={() => {
                      onServerUrlChange(proxyUrl)
                      onTokenChange(envToken)
                    }}
                  />
                  {liveEndpoint && <VaultSetup endpoint={liveEndpoint} target={liveEndpoint.url === proxyUrl ? proxyTarget : liveEndpoint.url} />}
                </>
              ) : null}

              {section === 'models' ? (
                liveEndpoint ? (
                  <ModelsSection endpoint={liveEndpoint} />
                ) : (
                  <OfflinePanel section={activeSection.label} onConnect={() => chooseSection('connection')} />
                )
              ) : null}

              {section === 'agents' ? (
                liveEndpoint ? (
                  <AgentsSection endpoint={liveEndpoint} onDeleteProfile={onDeleteProfile}
                    onProfileModelChanged={onProfileModelChanged}
                    onClearContext={onClearAgentContext}
                    initialProfile={initialAgentProfile} />
                ) : (
                  <OfflinePanel section={activeSection.label} onConnect={() => chooseSection('connection')} />
                )
              ) : null}

              {section === 'tools' ? (
                liveEndpoint ? (
                  <CapabilitiesSection endpoint={liveEndpoint} />
                ) : (
                  <OfflinePanel section={activeSection.label} onConnect={() => chooseSection('connection')} />
                )
              ) : null}

              {section === 'server' ? (
                liveEndpoint ? (
                  <ServerSection endpoint={liveEndpoint} />
                ) : (
                  <OfflinePanel section={activeSection.label} onConnect={() => chooseSection('connection')} />
                )
              ) : null}

              {section === 'advanced' ? (
                liveEndpoint ? (
                  <AdvancedSection endpoint={liveEndpoint} />
                ) : (
                  <OfflinePanel section={activeSection.label} onConnect={() => chooseSection('connection')} />
                )
              ) : null}

              {section === 'appearance' ? (
                <AppearanceSection
                  pref={pref}
                  resolved={resolved}
                  onPrefChange={onPrefChange}
                  appearance={appearance}
                  onAppearanceChange={onAppearanceChange}
                  wallpapers={wallpapers}
                />
              ) : null}

              {section === 'about' ? <AboutPanel /> : null}
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}

function OfflinePanel({ section, onConnect }: { section: string; onConnect: () => void }) {
  return (
    <section className="settings-card settings-offline">
      <Plug size={22} strokeWidth={1.5} />
      <div>
        <h2 className="t-h3">{section} needs a server</h2>
        <p className="t-caption">
          Connect to your Hermes backend first. These settings are read from the server,
          not from the local demo data.
        </p>
      </div>
      <Button size="sm" variant="secondary" onClick={onConnect}>
        Open connection settings
      </Button>
    </section>
  )
}

function AboutPanel() {
  return (
    <section className="settings-card">
      <div className="settings-card-head">
        <h2 className="t-h3">{appName}</h2>
        <p className="t-caption">
          v{__APP_VERSION__} · build {BUILD_STAMP}{desktop && ' · Tauri 2'} · React 19
        </p>
      </div>
      <div className="settings-row-list">
        <SettingsRow
          title="Documentation"
          description="Install, connect a backend and develop locally."
          action={
            <a className="settings-link" href={`${REPO_URL}#readme`} target="_blank" rel="noreferrer" onClick={(event) => openExternalLink(event, `${REPO_URL}#readme`)}>
              README <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" />
            </a>
          }
        />
        <SettingsRow
          title="Releases"
          description="macOS, Windows and Linux builds."
          action={
            <a className="settings-link" href={`${REPO_URL}/releases`} target="_blank" rel="noreferrer" onClick={(event) => openExternalLink(event, `${REPO_URL}/releases`)}>
              GitHub releases <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" />
            </a>
          }
        />
        <SettingsRow
          title="Report an issue"
          description="Bugs and feature requests."
          action={
            <a className="settings-link" href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer" onClick={(event) => openExternalLink(event, `${REPO_URL}/issues`)}>
              Open an issue <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" />
            </a>
          }
        />
        {desktop && <SettingsRow
          title="Design system"
          description="Tokens, components and mascot status previews."
          action={
            <span className="settings-inline-links">
              <a className="settings-link" href="/styleguide">Style guide</a>
              <a className="settings-link" href="/statuses">Statuses</a>
            </span>
          }
        />}
      </div>
    </section>
  )
}

function ConnectionPanel({
  serverUrl,
  token,
  showToken,
  checking,
  connection,
  savedAt,
  live,
  proxyTarget,
  proxyUrl,
  canSave,
  onShowToken,
  onServerUrlChange,
  onTokenChange,
  onTest,
  onSave,
  onDisconnect,
  onUseProxy,
}: {
  serverUrl: string
  token: string
  showToken: boolean
  checking: boolean
  connection: ConnectionState
  savedAt: string | null
  live: boolean
  proxyTarget: string
  proxyUrl: string
  canSave: boolean
  onShowToken: () => void
  onServerUrlChange: (value: string) => void
  onTokenChange: (value: string) => void
  onTest: () => void
  onSave: () => void
  onDisconnect: () => void
  onUseProxy: () => void
}) {
  const usingProxy = Boolean(proxyUrl) && serverUrl.replace(/\/+$/, '') === proxyUrl
  const statusDetail = checking
    ? `Trying ${serverUrl.trim() || 'the address'}…`
    : connection.kind === 'ok'
      ? connection.detail
      : connection.kind === 'error'
        ? connection.message
        : 'No check has run in this session.'

  return (
    <>
      <section className="settings-card settings-connection">
        <div className="settings-card-head">
          <h2 className="t-h3">Gateway</h2>
          <p className="t-caption">
            {desktop
              ? 'The desktop app talks to the Hermes backend over REST and WebSocket. The token is attached to every request and stays on this machine.'
              : 'Connect to your Hermes server. Saving stores the address and access token in this browser.'}
          </p>
        </div>

        <div className="settings-row-list">
          <SettingsRow
            title="Server address"
            description={
              <>
                {desktop ? <>The backend started by <code>hermes serve</code> on 9119 or 9120. A Tailscale address works too.</>
                  : 'Keep the default address for the local bridge or use your own HTTPS gateway.'}
              </>
            }
            action={
              <TextField
                value={serverUrl}
                aria-label="Server address"
                inputMode="url"
                spellCheck={false}
                autoComplete="off"
                placeholder="http://100.x.y.z:9120"
                onChange={(event) => {
                  if (!desktop && token) onTokenChange('')
                  onServerUrlChange(event.target.value)
                }}
              />
            }
          />

          <SettingsRow
            title="Access token"
            description={
              <>
                {desktop ? <><code>HERMES_DASHBOARD_SESSION_TOKEN</code>. On a loopback backend you
                  can leave it empty and let the app read the token from the server page.</>
                  : 'Use the access key shown when Hermes Web starts, or your gateway token for a direct connection.'}
              </>
            }
            action={
              <div className="field-action">
                <input
                  className="field"
                  type={showToken ? 'text' : 'password'}
                  value={token}
                  aria-label="Access token"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Paste a session token"
                  onChange={(event) => onTokenChange(event.target.value)}
                />
                <button
                  type="button"
                  className="field-reveal"
                  aria-label={showToken ? 'Hide token' : 'Show token'}
                  aria-pressed={showToken}
                  onClick={onShowToken}
                >
                  {showToken ? (
                    <EyeOff size={15} strokeWidth={1.5} />
                  ) : (
                    <Eye size={15} strokeWidth={1.5} />
                  )}
                </button>
              </div>
            }
          />

          {proxyTarget ? (
            <SettingsRow
              title="Dev proxy"
              description={
                <>
                  Vite forwards <code>/hermes</code> to <code>{proxyTarget}</code>, so the
                  browser preview never makes a cross-origin call.
                </>
              }
              action={
                <Button
                  size="sm"
                  variant={usingProxy ? 'secondary' : 'primary'}
                  icon={usingProxy ? Check : Plug}
                  disabled={usingProxy}
                  onClick={onUseProxy}
                >
                  {usingProxy ? 'Using proxy' : 'Use proxy address'}
                </Button>
              }
            />
          ) : null}
        </div>

        <div className="settings-connection-foot">
          <div className="settings-connection-status">
            {checking ? (
              <span className="status">
                <LoaderCircle size={13} strokeWidth={1.5} className="spin" />
                Checking…
              </span>
            ) : (
              <StatusDot
                tone={
                  connection.kind === 'ok'
                    ? 'success'
                    : connection.kind === 'error'
                      ? 'danger'
                      : 'idle'
                }
              >
                {connection.kind === 'ok'
                  ? 'Connected'
                  : connection.kind === 'error'
                    ? 'Connection failed'
                    : 'Not connected'}
              </StatusDot>
            )}
            <span className="t-caption">{statusDetail}</span>
            {savedAt ? <span className="settings-saved t-caption">Saved · {savedAt}</span> : null}
          </div>
          <div className="settings-actions">
            <Button
              size="sm"
              variant="secondary"
              icon={checking ? LoaderCircle : Plug}
              aria-busy={checking}
              disabled={checking}
              onClick={onTest}
            >
              {checking ? 'Testing…' : 'Test connection'}
            </Button>
            {live ? (
              <Button size="sm" variant="secondary" disabled={checking} onClick={onDisconnect}>
                Disconnect
              </Button>
            ) : null}
            <Button size="sm" variant="primary" disabled={!canSave} onClick={onSave}>
              {desktop ? 'Save' : 'Save and connect'}
            </Button>
          </div>
        </div>
      </section>
    </>
  )
}

function VaultSetup({ endpoint, target }: { endpoint: HermesEndpoint; target: string }) {
  const [state, setState] = useState<'checking' | 'enabled' | 'disabled' | 'missing' | 'error'>('checking')
  const [revision, retry] = useState(0)
  const secure = secureVaultEndpoint(target) && secureVaultEndpoint(endpoint.url)
  useEffect(() => {
    if (!secure) return
    let cancelled = false
    setState('checking')
    void fetchToolsets(endpoint).then(tools => {
      if (cancelled) return
      const vault = tools.find(t => t.name === 'desktop_vault')
      setState(!vault?.available ? 'missing' : vault.enabled ? 'enabled' : 'disabled')
    }).catch(() => { if (!cancelled) setState('error') })
    return () => { cancelled = true }
  }, [endpoint, revision, secure])

  const messages = {
    checking: 'Checking server tools…',
    enabled: 'The server reports desktop_vault is enabled. Ask an agent to sign in.',
    disabled: 'The server plugin is installed. Enable it for the connected profile.',
    missing: 'Ask the server owner to install or update the Desktop vault integration, then check again.',
    error: 'Could not verify the server plugin.',
  }
  async function enable() {
    setState('checking')
    try {
      await setToolsetEnabled(endpoint, 'desktop_vault', true)
      retry(n => n + 1)
    } catch { setState('error') }
  }
  return <section className="settings-card">
    <SettingsRow title="Server vault"
      description={secure ? messages[state] : 'Connect through HTTPS to use the server vault.'}
      action={secure && state !== 'checking' && state !== 'enabled' ? (
        <Button size="sm" variant="secondary" onClick={state === 'disabled' ? enable : () => retry(n => n + 1)}>
          {state === 'disabled' ? 'Enable' : 'Check again'}
        </Button>
      ) : null} />
  </section>
}
