import { uiText } from '../../lib/language'
import { useMemo, useState } from 'react'
import { Check, KeyRound, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from '../../ui/Button'
import { SelectField, TextField } from '../../ui/Inputs'
import { MonoTag } from '../../ui/Badge'
import { fetchModelOptions } from '../../lib/hermes'
import type { HermesEndpoint, HermesModelOptions } from '../../lib/hermes'
import { displayModelName } from '../../lib/models'
import {
  deleteEnvVar,
  fetchAuxModels,
  fetchConfig,
  fetchEnvVars,
  saveEnvVar,
  setAuxModel,
  setMainModel,
  titleCaseTask,
} from '../../lib/hermesSettings'
import type { HermesAuxTask, HermesConfig, HermesEnvVar } from '../../lib/hermesSettings'
import {
  SettingsCard,
  SettingsError,
  SettingsLoading,
  SettingsNotice,
  SettingsRow,
  errorMessage,
  useAsyncResource,
} from './SettingsParts'
import type { AsyncResource } from './SettingsParts'

interface ModelsSectionProps {
  endpoint: HermesEndpoint
}

export function ModelsSection({ endpoint }: ModelsSectionProps) {
  const models = useAsyncResource<HermesModelOptions>(
    () => fetchModelOptions(endpoint),
    [endpoint.url, endpoint.token],
  )
  const config = useAsyncResource<HermesConfig>(
    () => fetchConfig(endpoint),
    [endpoint.url, endpoint.token],
  )
  const aux = useAsyncResource<{ tasks: HermesAuxTask[] }>(
    () => fetchAuxModels(endpoint),
    [endpoint.url, endpoint.token],
  )
  const env = useAsyncResource<Record<string, HermesEnvVar>>(
    () => fetchEnvVars(endpoint),
    [endpoint.url, endpoint.token],
  )

  const [savingMain, setSavingMain] = useState(false)
  const [mainNotice, setMainNotice] = useState('')
  const [mainError, setMainError] = useState('')
  const [confirm, setConfirm] = useState<{ provider: string; model: string; message: string } | null>(
    null,
  )

  const providers = models.data?.providers ?? []
  const currentModel = config.data?.model ?? ''

  const mainValue = useMemo(() => {
    for (const provider of providers) {
      const match = provider.models.find((model) => model === currentModel)
      if (match) return `${provider.slug}\u0000${match}`
    }
    return ''
  }, [providers, currentModel])

  async function saveMain(provider: string, model: string, confirmed = false) {
    setSavingMain(true)
    setMainError('')
    setMainNotice('')
    try {
      const result = await setMainModel(endpoint, provider, model, confirmed)
      if (result.confirm_required) {
        setConfirm({ provider, model, message: result.confirm_message ?? 'This model is expensive.' })
        return
      }
      setConfirm(null)
      setMainNotice(`Default model saved. New sessions will use ${displayModelName(model)}.`)
      config.reload()
      models.reload()
    } catch (reason) {
      setMainError(errorMessage(reason))
    } finally {
      setSavingMain(false)
    }
  }

  return (
    <>
      <SettingsCard
        title={uiText("Default model")}
        description={uiText("The model new Hermes sessions start with. Existing chats keep their own model.")}
        actions={
          <Button
            size="sm"
            variant="ghost"
            icon={RefreshCw}
            loading={config.loading || models.loading}
            onClick={() => {
              config.reload()
              models.reload()
            }}
          >
            {uiText("Refresh")}
          </Button>
        }
      >
        {config.loading && !config.data ? <SettingsLoading /> : null}
        {models.loading && !models.data ? <SettingsLoading /> : null}
        {config.error ? <SettingsError message={config.error} onRetry={config.reload} /> : null}
        {models.error ? <SettingsError message={models.error} onRetry={models.reload} /> : null}

        {!config.error &&
        !models.error &&
        !(config.loading && !config.data) &&
        !(models.loading && !models.data) ? (
          <div className="settings-fields">
            <div className="settings-field">
              <label className="settings-label" htmlFor="default-model">
                {uiText("Main model")}
              </label>
              <SelectField
                id="default-model"
                value={mainValue}
                disabled={savingMain}
                onChange={(event) => {
                  const [provider, model] = event.target.value.split('\u0000')
                  if (provider && model) void saveMain(provider, model)
                }}
              >
                {mainValue ? null : (
                  <option value="">
                    {currentModel ? displayModelName(currentModel) : 'Choose a model…'}
                  </option>
                )}
                {providers.map((provider) => (
                  <optgroup key={provider.slug} label={provider.name || provider.slug}>
                    {provider.models.map((model) => (
                      <option key={`${provider.slug}-${model}`} value={`${provider.slug}\u0000${model}`}>
                        {displayModelName(model)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </SelectField>
              <p className="field-hint">
                {currentModel ? (
                  <>
                    {uiText("Current:")} <code>{displayModelName(currentModel)}</code>
                  </>
                ) : (
                  'No default model is set on the server.'
                )}
              </p>
            </div>

            {confirm ? (
              <div className="settings-confirm">
                <p className="t-body-2">{confirm.message}</p>
                <div className="settings-actions">
                  <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                    {uiText("Cancel")}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={savingMain}
                    onClick={() => void saveMain(confirm.provider, confirm.model, true)}
                  >
                    {uiText("Use this model")}
                  </Button>
                </div>
              </div>
            ) : null}

            {mainNotice ? <SettingsNotice tone="ok">{mainNotice}</SettingsNotice> : null}
            {mainError ? <SettingsNotice tone="error">{mainError}</SettingsNotice> : null}
          </div>
        ) : null}
      </SettingsCard>

      <SettingsCard
        title={uiText("Auxiliary models")}
        description={uiText("Small helper tasks. Auto follows the main model.")}
        actions={
          <Button
            size="sm"
            variant="ghost"
            icon={RefreshCw}
            loading={aux.loading}
            onClick={aux.reload}
          >
            {uiText("Refresh")}
          </Button>
        }
      >
        {aux.loading && !aux.data ? <SettingsLoading /> : null}
        {aux.error ? <SettingsError message={aux.error} onRetry={aux.reload} /> : null}
        {aux.data ? (
          <div className="settings-row-list">
            {aux.data.tasks.map((task) => (
              <AuxTaskRow key={task.task} endpoint={endpoint} task={task} onSaved={aux.reload} models={providers} />
            ))}
          </div>
        ) : null}
      </SettingsCard>

      <ProviderKeysCard endpoint={endpoint} env={env} />
    </>
  )
}

function AuxTaskRow({
  endpoint,
  task,
  models,
  onSaved,
}: {
  endpoint: HermesEndpoint
  task: HermesAuxTask
  models: HermesModelOptions['providers']
  onSaved: () => void
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const value = task.provider === 'auto' || !task.model ? 'auto' : `${task.provider}\u0000${task.model}`

  async function change(next: string) {
    if (next === 'auto') {
      setSaving(true)
      setError('')
      try {
        await setAuxModel(endpoint, task.task, 'auto', '')
        onSaved()
      } catch (reason) {
        setError(errorMessage(reason))
      } finally {
        setSaving(false)
      }
      return
    }
    const [provider, model] = next.split('\u0000')
    if (!provider || !model) return
    setSaving(true)
    setError('')
    try {
      await setAuxModel(endpoint, task.task, provider, model)
      onSaved()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsRow
      title={titleCaseTask(task.task)}
      description={task.provider === 'auto' || !task.model ? 'Auto · main model' : `${task.provider} · ${displayModelName(task.model)}`}
      action={
        <SelectField
          className="settings-row-select"
          value={value}
          disabled={saving}
          aria-label={`${titleCaseTask(task.task)} model`}
          onChange={(event) => void change(event.target.value)}
        >
          <option value="auto">{uiText("Auto")}</option>
          {models.map((provider) => (
            <optgroup key={provider.slug} label={provider.name || provider.slug}>
              {provider.models.map((model) => (
                <option key={`${provider.slug}-${model}`} value={`${provider.slug}\u0000${model}`}>
                  {displayModelName(model)}
                </option>
              ))}
            </optgroup>
          ))}
        </SelectField>
      }
      meta={error ? <span className="settings-row-danger">{error}</span> : null}
    />
  )
}

function ProviderKeysCard({
  endpoint,
  env,
}: {
  endpoint: HermesEndpoint
  env: AsyncResource<Record<string, HermesEnvVar>>
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [adding, setAdding] = useState(false)
  const [showOther, setShowOther] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const rows = Object.entries(env.data ?? {})
  const setKeys = rows.filter(([, item]) => item.is_set && item.category === 'provider')
  const otherKeys = rows.filter(([, item]) => item.is_set && item.category !== 'provider')
  const shownKeys = showOther ? [...setKeys, ...otherKeys] : setKeys
  const available = rows.filter(
    ([, item]) =>
      !item.is_set &&
      !item.channel_managed &&
      item.category === 'provider' &&
      item.provider_primary,
  )

  async function save(key: string, next: string) {
    if (!next.trim()) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await saveEnvVar(endpoint, key, next.trim())
      setEditing(null)
      setValue('')
      setAdding(false)
      setNotice(`${key} saved. The gateway picks it up on the next session.`)
      env.reload()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  async function remove(key: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await deleteEnvVar(endpoint, key)
      setNotice(`${key} removed.`)
      env.reload()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsCard
      title={uiText("Provider keys")}
      description={uiText("Credentials in the server's .env. Values are write-only; only a redacted preview is shown.")}
      actions={
        <Button size="sm" variant="secondary" icon={Plus} onClick={() => setAdding((open) => !open)}>
          {uiText("Add key")}
        </Button>
      }
    >
      {env.loading && !env.data ? <SettingsLoading /> : null}
      {env.error ? <SettingsError message={env.error} onRetry={env.reload} /> : null}

      {adding ? (
        <div className="settings-inline-form">
          <SelectField
            aria-label={uiText("Key to add")}
            value={editing ?? ''}
            onChange={(event) => setEditing(event.target.value)}
          >
            <option value="">{uiText("Choose a key…")}</option>
            {available.map(([key, item]) => (
              <option key={key} value={key}>
                {item.provider_label || key}
              </option>
            ))}
          </SelectField>
          <TextField
            aria-label={uiText("Key value")}
            type="password"
            value={value}
            placeholder={uiText("Paste the key")}
            autoComplete="off"
            onChange={(event) => setValue(event.target.value)}
          />
          <Button
            size="sm"
            variant="primary"
            disabled={!editing || !value.trim() || busy}
            onClick={() => editing && void save(editing, value)}
          >
            {uiText("Save")}
          </Button>
        </div>
      ) : null}

      {notice ? <SettingsNotice tone="ok">{notice}</SettingsNotice> : null}
      {error ? <SettingsNotice tone="error">{error}</SettingsNotice> : null}

      <div className="settings-row-list">
        {shownKeys.length === 0 && !env.loading ? (
          <div className="settings-empty">
            {uiText("No provider keys are stored in .env yet. Providers that authenticate through\r\n            a command or OAuth do not need one here.")}
          </div>
        ) : null}
        {shownKeys.map(([key, item]) => (
          <SettingsRow
            key={key}
            title={
              <span className="settings-row-key">
                {item.provider_label || item.provider || key}
                <MonoTag>{key}</MonoTag>
              </span>
            }
            description={item.description}
            meta={<code className="settings-redacted">{item.redacted_value ?? 'set'}</code>}
            action={
              editing === key ? null : (
                <div className="settings-row-buttons">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditing(key)
                      setAdding(false)
                      setValue('')
                    }}
                  >
                    {uiText("Replace")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Trash2}
                    aria-label={`Remove ${key}`}
                    disabled={busy}
                    onClick={() => void remove(key)}
                  />
                </div>
              )
            }
          />
        ))}
      </div>

      {editing && setKeys.some(([key]) => key === editing) ? (
        <div className="settings-inline-form">
          <TextField
            aria-label={`New value for ${editing}`}
            type="password"
            value={value}
            autoFocus
            placeholder={`New value for ${editing}`}
            autoComplete="off"
            onChange={(event) => setValue(event.target.value)}
          />
          <Button
            size="sm"
            variant="primary"
            icon={Check}
            disabled={!value.trim() || busy}
            onClick={() => void save(editing, value)}
          >
            {uiText("Save")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
            {uiText("Cancel")}
          </Button>
        </div>
      ) : null}

      {otherKeys.length ? (
        <button
          type="button"
          className="settings-link settings-env-toggle"
          aria-expanded={showOther}
          onClick={() => setShowOther((value) => !value)}
        >
          {showOther ? uiText('Hide') : uiText('Show')} {uiText("other .env keys (")}{otherKeys.length})
        </button>
      ) : null}

      <p className="settings-note">
        <KeyRound size={13} strokeWidth={1.5} /> {uiText("Keys live on the server, not in this\r\n        browser. This client only sends the new value to the gateway.")}
      </p>
    </SettingsCard>
  )
}
