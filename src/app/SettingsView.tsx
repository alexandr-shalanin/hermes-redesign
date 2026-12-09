import { useState } from 'react'
import {
  Eye,
  EyeOff,
  LoaderCircle,
  Palette,
  Plug,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '../ui/Button'
import { FieldHint, TextField } from '../ui/Inputs'
import { MonoTag, StatusDot } from '../ui/Badge'
import { Segmented } from '../ui/Segmented'
import type { ResolvedTheme, ThemePref } from '../lib/useTheme'

export type ConnectionState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'ok'; detail: string }
  | { kind: 'error'; message: string }

interface SettingsViewProps {
  pref: ThemePref
  resolved: ResolvedTheme
  serverUrl: string
  token: string
  connection: ConnectionState
  savedAt: string | null
  live: boolean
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

export function SettingsView({
  pref,
  resolved,
  serverUrl,
  token,
  connection,
  savedAt,
  live,
  onPrefChange,
  onServerUrlChange,
  onTokenChange,
  onTest,
  onSave,
  onDisconnect,
}: SettingsViewProps) {
  const [showToken, setShowToken] = useState(false)
  const checking = connection.kind === 'checking'
  const canSave = serverUrl.trim().length > 0 && !checking

  const tag =
    connection.kind === 'ok'
      ? 'connected'
      : connection.kind === 'error'
        ? 'error'
        : checking
          ? 'checking'
          : 'offline'

  return (
    <div className="settings-view">
      <header className="settings-head">
        <div className="settings-head-inner">
          <div className="chat-head-main">
            <h1 className="t-h2">Settings</h1>
            <div className="t-caption">
              Local client ·{' '}
              {resolved === 'dark' ? 'dark theme' : 'light theme'}
            </div>
          </div>
          <MonoTag>{tag}</MonoTag>
        </div>
      </header>

      <div className="settings-scroll">
        <div className="settings-body">
          <section className="settings-card">
            <div className="settings-card-head">
              <h2 className="t-h3">Connection</h2>
              <p className="t-caption">
                Point the client at the Hermes backend. The token is attached
                to every request and stays in this browser for the preview.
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
                  placeholder="http://100.x.y.z:8642"
                  onChange={(event) => onServerUrlChange(event.target.value)}
                />
                <FieldHint>
                  The backend started by <code>hermes serve</code>, usually
                  port 9119. This client needs its WebSocket, not just REST.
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
                    placeholder="Paste the token from hermes auth"
                    onChange={(event) => onTokenChange(event.target.value)}
                  />
                  <button
                    type="button"
                    className="field-reveal"
                    aria-label={showToken ? 'Hide token' : 'Show token'}
                    aria-pressed={showToken}
                    onClick={() => setShowToken((value) => !value)}
                  >
                    {showToken ? (
                      <EyeOff size={15} strokeWidth={1.5} />
                    ) : (
                      <Eye size={15} strokeWidth={1.5} />
                    )}
                  </button>
                </div>
                <FieldHint>
                  Deployment session token. On a loopback backend leave it
                  empty: the token is read from the server page on every
                  connect. Remote tokens are saved in this browser for the
                  preview; the Rust build will use the OS keychain.
                </FieldHint>
              </div>
            </div>

            <div
              className={`conn-status${
                connection.kind === 'error' ? ' is-error' : ''
              }`}
              aria-live="polite"
            >
              {checking ? (
                <span className="status">
                  <LoaderCircle
                    size={13}
                    strokeWidth={1.5}
                    className="spin"
                  />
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
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={checking}
                  onClick={onDisconnect}
                >
                  Disconnect
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="primary"
                disabled={!canSave}
                onClick={onSave}
              >
                Save
              </Button>
            </div>

            <p className="settings-note">
              The browser calls the gateway directly. For local development,
              start it with{' '}
              <code>HERMES_DESKTOP_DEV_SERVER=http://localhost:5173</code> so
              CORS allows this page.
            </p>
          </section>

          <section className="settings-card">
            <div className="settings-card-head">
              <h2 className="t-h3">Appearance</h2>
              <p className="t-caption">
                System follows the OS. Light and Dark stay until you switch
                back.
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
                The gateway, the models and the transcripts live on your
                machine. The client never forwards a token to a third party.
              </p>
            </div>
          </section>

          <footer className="settings-foot">
            <span className="t-caption">Hermes 0.1 · front-end preview</span>
            <a className="settings-link" href="/styleguide">
              <Palette size={14} strokeWidth={1.5} />
              Design system
            </a>
          </footer>
        </div>
      </div>
    </div>
  )
}
