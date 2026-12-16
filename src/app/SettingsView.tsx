import { uiText } from '../lib/language'
import { useState } from 'react'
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
  LockKeyhole,
} from 'lucide-react'
import { Button } from '../ui/Button'
import { TextField } from '../ui/Inputs'
import { StatusDot } from '../ui/Badge'
import type { Appearance } from '../lib/useAppearance'
import type { useWallpapers } from '../lib/useWallpapers'
import type { ResolvedTheme, ThemePref } from '../lib/useTheme'
import type { HermesEndpoint } from '../lib/hermes'
import { openExternalLink } from '../lib/links'
import { Vault } from './settings/Vault'
import { ModelsSection } from './settings/ModelsSection'
import { AgentsSection } from './settings/AgentsSection'
import { CapabilitiesSection } from './settings/CapabilitiesSection'
import { ServerSection } from './settings/ServerSection'
import { AdvancedSection } from './settings/AdvancedSection'
import { AppearanceSection } from './settings/AppearanceSection'
import { SettingsRow } from './settings/SettingsParts'
import type { IconComponent } from '../ui/types'

export type ConnectionState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'ok'; detail: string }
  | { kind: 'error'; message: string }

type SettingsSection =
  | 'connection'
  | 'models'
  | 'agents'
  | 'vault'
  | 'tools'
  | 'server'
  | 'advanced'
  | 'appearance'
  | 'about'

interface SettingsViewProps {
  directory: React.ReactNode
  openAgents: boolean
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
}

const SECTION_ITEMS: {
  id: SettingsSection
  label: string
  icon: IconComponent
  liveOnly?: boolean
}[] = [
  { id: 'connection', label: 'Connection', icon: Plug },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'vault', label: 'Vault', icon: LockKeyhole },
  { id: 'models', label: 'Models', icon: Cpu, liveOnly: true },
  { id: 'agents', label: 'Agents', icon: Users },
  { id: 'tools', label: 'Skills & tools', icon: SlidersHorizontal, liveOnly: true },
  { id: 'server', label: 'Server', icon: Server, liveOnly: true },
  { id: 'advanced', label: 'Advanced', icon: FileCode2, liveOnly: true },
  { id: 'about', label: 'About', icon: Info },
]

const SECTION_GROUPS: SettingsSection[][] = [
  ['connection', 'appearance'],
  ['models', 'agents', 'vault', 'tools', 'server', 'advanced'],
  ['about'],
]

const SECTION_COPY: Record<SettingsSection, string> = {
  connection: 'Point the desktop app at your Hermes backend.',
  appearance: 'Theme, app icon, type, scale and wallpapers.',
  models: 'Models, providers and auxiliary tasks.',
  vault: 'Encrypted logins, contacts and notes.',
  agents: 'Hermes profiles, models and SOUL files.',
  tools: 'Skills, MCP servers and toolsets.',
  server: 'Gateway health, usage and logs.',
  advanced: 'Raw config and environment variables.',
  about: 'Version, documentation and links.',
}

const REPO_URL = 'https://github.com/alexandr-shalanin/hermes-redesign'
const BUILD_STAMP = __BUILD_STAMP__.replace('T', ' ').slice(0, 16)

export function SettingsView({
  directory,
  openAgents,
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
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>(openAgents ? 'agents' : 'connection')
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
      .filter((item) => !needle || `${item.label} ${uiText(item.label)} ${SECTION_COPY[item.id]}`.toLowerCase().includes(needle)),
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
              {uiText("Back to app")}
            </button>

            <label className="settings-search">
              <Search size={15} strokeWidth={1.6} aria-hidden="true" />
              <input
                type="search"
                value={query}
                placeholder={uiText("Search")}
                aria-label={uiText("Search settings")}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>

            <nav className="settings-nav" aria-label={uiText("Settings sections")}>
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
                        <span>{uiText(item.label)}</span>
                        {disabled ? <span className="settings-nav-hint">{uiText("offline")}</span> : null}
                      </button>
                    )
                  })}
                </div>
              ))}
              {groups.length === 0 ? <p className="settings-nav-empty">{uiText("No settings found.")}</p> : null}
            </nav>

            <div className="settings-rail-foot">
              <span className="t-caption">Hermes Desktop · v{__APP_VERSION__}</span>
            </div>
          </aside>

          <main className="settings-content">
            <header className="settings-content-head">
              <div>
                <h1 className="settings-title">{uiText("Settings")}</h1>
                <p className="t-caption">
                  {uiText("Customize the connection, models, agents and the desktop shell.")}
                </p>
              </div>
            </header>

            <div className="settings-body">
              {section === 'connection' ? (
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
              ) : null}

              {section === 'models' ? (
                liveEndpoint ? (
                  <ModelsSection endpoint={liveEndpoint} />
                ) : (
                  <OfflinePanel section={uiText(activeSection.label)} onConnect={() => chooseSection('connection')} />
                )
              ) : null}

              {section === 'vault' && <Vault />}
              {section === 'agents' && <>
                {directory}
                {liveEndpoint && <AgentsSection endpoint={liveEndpoint} onDeleteProfile={onDeleteProfile} />}
              </>}

              {section === 'tools' ? (
                liveEndpoint ? (
                  <CapabilitiesSection endpoint={liveEndpoint} />
                ) : (
                  <OfflinePanel section={uiText(activeSection.label)} onConnect={() => chooseSection('connection')} />
                )
              ) : null}

              {section === 'server' ? (
                liveEndpoint ? (
                  <ServerSection endpoint={liveEndpoint} />
                ) : (
                  <OfflinePanel section={uiText(activeSection.label)} onConnect={() => chooseSection('connection')} />
                )
              ) : null}

              {section === 'advanced' ? (
                liveEndpoint ? (
                  <AdvancedSection endpoint={liveEndpoint} />
                ) : (
                  <OfflinePanel section={uiText(activeSection.label)} onConnect={() => chooseSection('connection')} />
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
        <h2 className="t-h3">{section} {uiText("needs a server")}</h2>
        <p className="t-caption">
          {uiText("Connect to your Hermes backend first. These settings are read from the server,\n          not from the local demo data.")}
        </p>
      </div>
      <Button size="sm" variant="secondary" onClick={onConnect}>
        {uiText("Open connection settings")}
      </Button>
    </section>
  )
}

function AboutPanel() {
  return (
    <section className="settings-card">
      <div className="settings-card-head">
        <h2 className="t-h3">Hermes Desktop</h2>
        <p className="t-caption">
          v{__APP_VERSION__} {uiText("· build")} {BUILD_STAMP} · Tauri 2 · React 19
        </p>
      </div>
      <div className="settings-row-list">
        <SettingsRow
          title={uiText("Documentation")}
          description={uiText("Install, connect a backend and develop locally.")}
          action={
            <a className="settings-link" href={`${REPO_URL}#readme`} target="_blank" rel="noreferrer" onClick={(event) => openExternalLink(event, `${REPO_URL}#readme`)}>
              README <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" />
            </a>
          }
        />
        <SettingsRow
          title={uiText("Releases")}
          description={uiText("macOS, Windows and Linux builds.")}
          action={
            <a className="settings-link" href={`${REPO_URL}/releases`} target="_blank" rel="noreferrer" onClick={(event) => openExternalLink(event, `${REPO_URL}/releases`)}>
              {uiText("GitHub releases")} <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" />
            </a>
          }
        />
        <SettingsRow
          title={uiText("Report an issue")}
          description={uiText("Bugs and feature requests.")}
          action={
            <a className="settings-link" href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer" onClick={(event) => openExternalLink(event, `${REPO_URL}/issues`)}>
              {uiText("Open an issue")} <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" />
            </a>
          }
        />
        <SettingsRow
          title={uiText("Design system")}
          description={uiText("Tokens, components and mascot status previews.")}
          action={
            <span className="settings-inline-links">
              <a className="settings-link" href="/styleguide">{uiText("Style guide")}</a>
              <a className="settings-link" href="/statuses">{uiText("Statuses")}</a>
            </span>
          }
        />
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
          <h2 className="t-h3">{uiText("Gateway")}</h2>
          <p className="t-caption">
            {uiText("The desktop app talks to the Hermes backend over REST and WebSocket.\n            The token is attached to every request and stays on this machine.")}
          </p>
        </div>

        <div className="settings-row-list">
          <SettingsRow
            title={uiText("Server address")}
            description={
              <>
                {uiText("The backend started by")} <code>hermes serve</code> {uiText("on 9119 or 9120.\n                A Tailscale address works too.")}
              </>
            }
            action={
              <TextField
                value={serverUrl}
                aria-label={uiText("Server address")}
                inputMode="url"
                spellCheck={false}
                autoComplete="off"
                placeholder="http://100.x.y.z:9120"
                onChange={(event) => onServerUrlChange(event.target.value)}
              />
            }
          />

          <SettingsRow
            title={uiText("Access token")}
            description={
              <>
                <code>HERMES_DASHBOARD_SESSION_TOKEN</code>{uiText(". On a loopback backend you\n                can leave it empty and let the app read the token from the server page.")}
              </>
            }
            action={
              <div className="field-action">
                <input
                  className="field"
                  type={showToken ? 'text' : 'password'}
                  value={token}
                  aria-label={uiText("Access token")}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={uiText("Paste a session token")}
                  onChange={(event) => onTokenChange(event.target.value)}
                />
                <button
                  type="button"
                  className="field-reveal"
                  aria-label={showToken ? uiText('Hide token') : uiText('Show token')}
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
              title={uiText("Dev proxy")}
              description={
                <>
                  {uiText("Vite forwards")} <code>/hermes</code> {uiText("to")} <code>{proxyTarget}</code>{uiText(", so the\n                  browser preview never makes a cross-origin call.")}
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
                  {usingProxy ? uiText('Using proxy') : uiText('Use proxy address')}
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
                {uiText("Checking…")}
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
                  ? uiText('Connected')
                  : connection.kind === 'error'
                    ? uiText('Connection failed')
                    : uiText('Not connected')}
              </StatusDot>
            )}
            <span className="t-caption">{statusDetail}</span>
            {savedAt ? <span className="settings-saved t-caption">{uiText("Saved ·")} {savedAt}</span> : null}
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
              {checking ? uiText('Testing…') : uiText('Test connection')}
            </Button>
            {live ? (
              <Button size="sm" variant="secondary" disabled={checking} onClick={onDisconnect}>
                {uiText("Disconnect")}
              </Button>
            ) : null}
            <Button size="sm" variant="primary" disabled={!canSave} onClick={onSave}>
              {uiText("Save")}
            </Button>
          </div>
        </div>
      </section>
    </>
  )
}
