import { useState } from 'react'
import {
  Check,
  Cpu,
  Eye,
  EyeOff,
  FileCode2,
  LoaderCircle,
  Palette,
  Plug,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
} from 'lucide-react'
import { Button } from '../ui/Button'
import { FieldHint, TextField } from '../ui/Inputs'
import { MonoTag, StatusDot } from '../ui/Badge'
import { Segmented } from '../ui/Segmented'
import type { ResolvedTheme, ThemePref } from '../lib/useTheme'
import type { HermesEndpoint } from '../lib/hermes'
import { ModelsSection } from './settings/ModelsSection'
import { AgentsSection } from './settings/AgentsSection'
import { CapabilitiesSection } from './settings/CapabilitiesSection'
import { ServerSection } from './settings/ServerSection'
import { AdvancedSection } from './settings/AdvancedSection'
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
  | 'tools'
  | 'server'
  | 'advanced'
  | 'appearance'

interface SettingsViewProps {
  pref: ThemePref
  resolved: ResolvedTheme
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
}

const THEME_OPTIONS = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const

const SECTION_ITEMS: {
  id: SettingsSection
  label: string
  icon: IconComponent
  liveOnly?: boolean
}[] = [
  { id: 'connection', label: 'Connection', icon: Plug },
  { id: 'models', label: 'Models', icon: Cpu, liveOnly: true },
  { id: 'agents', label: 'Agents', icon: Users, liveOnly: true },
  { id: 'tools', label: 'Skills & tools', icon: SlidersHorizontal, liveOnly: true },
  { id: 'server', label: 'Server', icon: Server, liveOnly: true },
  { id: 'advanced', label: 'Advanced', icon: FileCode2, liveOnly: true },
  { id: 'appearance', label: 'Appearance', icon: Palette },
]

export function SettingsView({
  pref,
  resolved,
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
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>('connection')
  const [showToken, setShowToken] = useState(false)
  const checking = connection.kind === 'checking'
  const canSave = serverUrl.trim().length > 0 && !checking
  const liveEndpoint = live ? endpoint : null
  const activeSection = SECTION_ITEMS.find((item) => item.id === section) ?? SECTION_ITEMS[0]

  const tag =
    connection.kind === 'ok'
      ? 'connected'
      : connection.kind === 'error'
        ? 'error'
        : checking
          ? 'checking'
          : 'offline'

  function chooseSection(id: SettingsSection) {
    setSection(id)
    document.querySelector<HTMLElement>('.settings-scroll')?.scrollTo({ top: 0 })
  }

  return (
    <div className="settings-view">
      <header className="settings-head">
        <div className="settings-head-inner">
          <div className="chat-head-main">
            <h1 className="t-h2">Settings</h1>
            <div className="t-caption">
              {live && connection.kind === 'ok'
                ? connection.detail
                : `Local client · ${resolved === 'dark' ? 'dark theme' : 'light theme'}`}
            </div>
          </div>
          <MonoTag>{tag}</MonoTag>
        </div>
      </header>

      <div className="settings-scroll">
        <div className="settings-layout">
          <nav className="settings-nav" aria-label="Settings sections">
            {SECTION_ITEMS.map((item) => {
              const Icon = item.icon
              const disabled = item.liveOnly && !liveEndpoint
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`settings-nav-item${section === item.id ? ' is-active' : ''}`}
                  aria-current={section === item.id ? 'page' : undefined}
                  disabled={disabled}
                  onClick={() => chooseSection(item.id)}
                >
                  <Icon size={16} strokeWidth={1.5} />
                  <span>{item.label}</span>
                  {disabled ? <span className="settings-nav-hint">offline</span> : null}
                </button>
              )
            })}
          </nav>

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
                envToken={envToken}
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
                <OfflinePanel section={activeSection.label} onConnect={() => chooseSection('connection')} />
              )
            ) : null}

            {section === 'agents' ? (
              liveEndpoint ? (
                <AgentsSection endpoint={liveEndpoint} />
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
              <>
                <section className="settings-card">
                  <div className="settings-card-head">
                    <h2 className="t-h3">Appearance</h2>
                    <p className="t-caption">
                      System follows the OS. Light and Dark stay until you switch back.
                    </p>
                  </div>
                  <Segmented
                    label="Theme"
                    full
                    options={THEME_OPTIONS}
                    value={pref}
                    onChange={onPrefChange}
                  />
                </section>

                <section className="settings-card settings-security">
                  <ShieldCheck size={18} strokeWidth={1.5} />
                  <div>
                    <h2 className="t-h3">Local first</h2>
                    <p className="t-caption">
                      The gateway, the models and the transcripts live on your machine.
                      This client talks to your server directly and never forwards the
                      token anywhere else.
                    </p>
                  </div>
                </section>

                <footer className="settings-foot">
                  <span className="t-caption">Hermes desktop · front-end preview</span>
                  <a className="settings-link" href="/styleguide">
                    <Palette size={14} strokeWidth={1.5} />
                    Design system
                  </a>
                </footer>
              </>
            ) : null}
          </div>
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
  envToken,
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
  envToken: string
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

  return (
    <>
      {proxyTarget ? (
        <section className="settings-card settings-proxy">
          <div className="settings-proxy-head">
            <MonoTag>dev proxy</MonoTag>
            <code>{proxyTarget}</code>
          </div>
          <p className="t-caption">
            The dev server forwards <code>/hermes</code> to this address, so the browser
            never makes a cross-origin call. This is the easiest way to reach a home
            server over Tailscale.
          </p>
          <div className="settings-actions">
            <Button
              size="sm"
              variant={usingProxy ? 'secondary' : 'primary'}
              icon={usingProxy ? Check : Plug}
              disabled={usingProxy}
              onClick={onUseProxy}
            >
              {usingProxy ? 'Using proxy' : 'Use proxy address'}
            </Button>
            <span className="t-caption">
              {envToken ? 'A token from HERMES_TOKEN is ready to use.' : 'Token: set HERMES_TOKEN or paste one below.'}
            </span>
          </div>
        </section>
      ) : null}

      <section className="settings-card">
        <div className="settings-card-head">
          <h2 className="t-h3">Connection</h2>
          <p className="t-caption">
            Point the client at the Hermes backend. The token is attached to every
            request and stays on this machine.
          </p>
        </div>

        <div className="settings-fields">
          <div className="settings-field">
            <label className="settings-label" htmlFor="server-url">
              Server address
            </label>
            <TextField
              id="server-url"
              value={serverUrl}
              inputMode="url"
              spellCheck={false}
              autoComplete="off"
              placeholder="http://100.x.y.z:9120"
              onChange={(event) => onServerUrlChange(event.target.value)}
            />
            <FieldHint>
              The backend started by <code>hermes serve</code> (9119) or the webapp
              listener (9120). A Tailscale address works. This client needs the
              WebSocket, not just REST.
            </FieldHint>
          </div>

          <div className="settings-field">
            <label className="settings-label" htmlFor="access-token">
              Access token
            </label>
            <div className="field-action">
              <input
                id="access-token"
                className="field"
                type={showToken ? 'text' : 'password'}
                value={token}
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste the dashboard session token"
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
            <FieldHint>
              <code>HERMES_DASHBOARD_SESSION_TOKEN</code> from the server's{' '}
              <code>.env</code>. On a loopback backend you can leave it empty: the app
              reads the per-process token from the server page. Remote tokens stay in
              this browser for the preview.
            </FieldHint>
          </div>
        </div>

        <div
          className={`conn-status${connection.kind === 'error' ? ' is-error' : ''}`}
          aria-live="polite"
        >
          {checking ? (
            <span className="status">
              <LoaderCircle size={13} strokeWidth={1.5} className="spin" />
              Checking the gateway…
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
          <p className="conn-detail">
            {checking
              ? `Trying ${serverUrl.trim() || 'the address'}…`
              : connection.kind === 'ok'
                ? connection.detail
                : connection.kind === 'error'
                  ? connection.message
                  : 'No check has run in this session. The client keeps showing demo data until a gateway answers.'}
          </p>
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
          <span className="settings-saved t-caption">
            {savedAt ? `Saved · ${savedAt}` : ''}
          </span>
          {live ? (
            <Button size="sm" variant="secondary" disabled={checking} onClick={onDisconnect}>
              Disconnect
            </Button>
          ) : null}
          <Button size="sm" variant="primary" disabled={!canSave} onClick={onSave}>
            Save
          </Button>
        </div>

        <p className="settings-note">
          <Sparkles size={13} strokeWidth={1.5} /> Direct browser calls only work when
          the backend trusts this page's origin (
          <code>HERMES_DESKTOP_DEV_SERVER=http://localhost:5173</code>). With the dev
          proxy above that is not needed.
        </p>
      </section>
    </>
  )
}
