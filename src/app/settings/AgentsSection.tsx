import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { Button } from '../../ui/Button'
import { SelectField, TextArea, TextField } from '../../ui/Inputs'
import { MonoTag, StatusDot } from '../../ui/Badge'
import { fetchModelOptions } from '../../lib/hermes'
import type { HermesEndpoint, HermesModelOptions } from '../../lib/hermes'
import { displayModelName } from '../../lib/models'
import { isWebAgent, profileIdentity } from '../profileIdentity'
import { AGENT_PROFILE_NAME, AGENT_TEMPLATE_NAME } from '../../lib/agentProfile'
import {
  fetchProfiles,
  fetchSoul,
  saveProfileDescription,
  saveProfileModel,
  saveSoul,
} from '../../lib/hermesSettings'
import type { HermesProfile } from '../../lib/hermesSettings'
import {
  SettingsCard,
  SettingsError,
  SettingsLoading,
  SettingsNotice,
  errorMessage,
  useAsyncResource,
} from './SettingsParts'

export interface AgentProfileModelChange {
  profile: string
  provider: string
  model: string
}

interface AgentsSectionProps {
  endpoint: HermesEndpoint
  onAgentsChanged?: () => void
  onProfileModelChanged?: (change: AgentProfileModelChange) => void | Promise<void>
  onDeleteProfile?: (name: string) => Promise<void>
  onClearContext: (name: string) => Promise<string>
  initialProfile?: string
}

export function AgentsSection({ endpoint, onAgentsChanged, onProfileModelChanged, onDeleteProfile, onClearContext, initialProfile }: AgentsSectionProps) {
  const profiles = useAsyncResource<{ profiles: HermesProfile[] }>(
    () => fetchProfiles(endpoint),
    [endpoint.url, endpoint.token],
  )
  const models = useAsyncResource<HermesModelOptions>(
    () => fetchModelOptions(endpoint),
    [endpoint.url, endpoint.token],
  )
  const [expanded, setExpanded] = useState<string | null>(initialProfile ?? null)

  const list = (profiles.data?.profiles ?? []).filter(profile =>
    profile.name !== AGENT_TEMPLATE_NAME && ('__TAURI_INTERNALS__' in window ||
      (!profile.is_default && profile.name !== AGENT_PROFILE_NAME && isWebAgent(profile.name)))
  ).sort((a, b) => {
    if (a.is_default !== b.is_default) return a.is_default ? -1 : 1
    return a.name.localeCompare(b.name)
  })

  return (
    <SettingsCard
      title="Agents"
      description="Hermes profiles on the server. Each has its own SOUL, model and workspace."
      actions={
        <Button
          size="sm"
          variant="ghost"
          icon={RefreshCw}
          loading={profiles.loading || models.loading}
          onClick={() => {
            profiles.reload()
            models.reload()
          }}
        >
          Refresh
        </Button>
      }
    >
      {profiles.loading && !profiles.data ? <SettingsLoading /> : null}
      {profiles.error ? <SettingsError message={profiles.error} onRetry={profiles.reload} /> : null}
      {models.error ? <SettingsError message={models.error} onRetry={models.reload} /> : null}

      <div className="settings-row-list">
        {list.length === 0 && !profiles.loading ? (
          <div className="settings-empty">No Hermes profiles were found.</div>
        ) : null}
        {list.map((profile) => (
          <ProfileRow
            key={profile.name}
            endpoint={endpoint}
            profile={profile}
            providers={models.data?.providers ?? []}
            expanded={expanded === profile.name}
            onToggle={() => setExpanded(expanded === profile.name ? null : profile.name)}
            onSaved={async (savedModel) => {
              profiles.reload()
              if (savedModel) {
                await onProfileModelChanged?.({
                  profile: profile.name,
                  provider: savedModel.provider,
                  model: savedModel.model,
                })
              }
              onAgentsChanged?.()
            }}
            onDelete={!profile.is_default && onDeleteProfile
              ? async () => {
                  await onDeleteProfile(profile.name)
                  profiles.reload()
                  onAgentsChanged?.()
                }
              : undefined}
            onClearContext={() => onClearContext(profile.name)}
          />
        ))}
      </div>
    </SettingsCard>
  )
}

function ProfileRow({
  endpoint,
  profile,
  providers,
  expanded,
  onToggle,
  onSaved,
  onDelete,
  onClearContext,
}: {
  endpoint: HermesEndpoint
  profile: HermesProfile
  providers: HermesModelOptions['providers']
  expanded: boolean
  onToggle: () => void
  onSaved: (model?: { provider: string; model: string }) => void | Promise<void>
  onDelete?: () => Promise<void>
  onClearContext: () => Promise<string>
}) {
  const [model, setModel] = useState(() => profile.model ?? '')
  const [provider, setProvider] = useState(() => profile.provider ?? '')
  const [description, setDescription] = useState(profile.description ?? '')
  const [soul, setSoul] = useState<string | null>(null)
  const [soulError, setSoulError] = useState('')
  const [loadingSoul, setLoadingSoul] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [clearing, setClearing] = useState(false)

  async function clearContext() {
    setClearing(true)
    setError('')
    setNotice('')
    try {
      setNotice(await onClearContext())
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setClearing(false)
    }
  }

  const modelValue =
    providers
      .flatMap((item) => item.models.map((name) => ({ slug: item.slug, model: name })))
      .find((item) => item.model === model && (item.slug === provider || !provider)) ?? null
  const selectValue = modelValue ? `${modelValue.slug}\u0000${modelValue.model}` : ''

  async function openSoul() {
    if (soul !== null || loadingSoul) return
    setLoadingSoul(true)
    setSoulError('')
    try {
      const result = await fetchSoul(endpoint, profile.name)
      setSoul(result.content)
    } catch (reason) {
      setSoulError(errorMessage(reason))
    } finally {
      setLoadingSoul(false)
    }
  }

  async function save() {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      let savedModel: { provider: string; model: string } | undefined
      if (description.trim() !== (profile.description ?? '').trim()) {
        await saveProfileDescription(endpoint, profile.name, description.trim())
      }
      if (model && model !== profile.model) {
        const chosen = selectValue
          ? { provider: selectValue.split('\u0000')[0], model: selectValue.split('\u0000')[1] }
          : { provider, model }
        if (!chosen.provider) throw new Error('Choose a provider for this model.')
        await saveProfileModel(endpoint, profile.name, chosen.provider, chosen.model)
        savedModel = chosen
      }
      if (soul !== null) {
        await saveSoul(endpoint, profile.name, soul)
      }
      setNotice('Agent settings saved.')
      await onSaved(savedModel)
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!onDelete) return
    setDeleting(true)
    setError('')
    try {
      await onDelete()
    } catch (reason) {
      setError(errorMessage(reason))
      setDeleting(false)
      setConfirmDelete(false)
    }
  }

  return (
    <div className={`settings-profile${expanded ? ' is-open' : ''}`}>
      <button type="button" className="settings-profile-head" onClick={onToggle} aria-expanded={expanded}>
        <span className="settings-avatar" aria-hidden="true">
          {profileIdentity(profile).name.slice(0, 1).toUpperCase()}
        </span>
        <span className="settings-profile-name">
          <span>
            {profile.is_default ? 'Hermes' : profileIdentity(profile).name}
            {profile.name !== 'default' ? <MonoTag>{profile.name}</MonoTag> : null}
            {profile.is_default ? <MonoTag>default</MonoTag> : null}
          </span>
          <span className="t-caption">
            {profile.model ? displayModelName(profile.model) : 'No model set'}
            {profile.description ? ` · ${profile.description}` : ''}
          </span>
        </span>
        <StatusDot tone={profile.gateway_running ? 'success' : 'idle'}>
          {profile.gateway_running ? 'running' : 'idle'}
        </StatusDot>
        {expanded ? (
          <ChevronDown size={16} strokeWidth={1.5} />
        ) : (
          <ChevronRight size={16} strokeWidth={1.5} />
        )}
      </button>

      {expanded ? (
        <div className="settings-profile-body">
          <div className="settings-fields">
            <div className="settings-field">
              <label className="settings-label" htmlFor={`agent-model-${profile.name}`}>
                Model
              </label>
              <SelectField
                id={`agent-model-${profile.name}`}
                value={selectValue}
                onChange={(event) => {
                  const [nextProvider, nextModel] = event.target.value.split('\u0000')
                  setProvider(nextProvider)
                  setModel(nextModel)
                }}
              >
                {selectValue ? null : (
                  <option value="">
                    {model ? displayModelName(model) : 'Choose a model…'}
                  </option>
                )}
                {providers.map((item) => (
                  <optgroup key={item.slug} label={item.name || item.slug}>
                    {item.models.map((name) => (
                      <option key={`${item.slug}-${name}`} value={`${item.slug}\u0000${name}`}>
                        {displayModelName(name)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </SelectField>
            </div>

            <div className="settings-field">
              <label className="settings-label" htmlFor={`agent-description-${profile.name}`}>
                Description
              </label>
              <TextField
                id={`agent-description-${profile.name}`}
                value={description}
                placeholder="What this agent is for"
                onChange={(event) => setDescription(event.target.value)}
              />
              <p className="field-hint">
                Shown to Hermes when routing work between agents.
                {profile.description_auto ? ' This description was generated automatically.' : ''}
              </p>
            </div>

            <div className="settings-field">
              <div className="settings-label-row">
                <span className="settings-label">SOUL.md</span>
                <Button size="sm" variant="ghost" icon={Sparkles} onClick={() => void openSoul()}>
                  {soul === null ? 'Load' : 'Reload'}
                </Button>
              </div>
              {loadingSoul ? <SettingsLoading label="Reading SOUL.md…" /> : null}
              {soulError ? <SettingsError message={soulError} /> : null}
              {soul !== null ? (
                <TextArea
                  className="settings-soul"
                  value={soul}
                  spellCheck={false}
                  aria-label={`${profile.name} SOUL.md`}
                  onChange={(event) => setSoul(event.target.value)}
                />
              ) : (
                <p className="field-hint">
                  The system prompt for this agent. Load it to inspect or edit.
                </p>
              )}
            </div>

            <div className="settings-field">
              <div className="settings-label-row">
                <span className="settings-label">Контекст чата</span>
                <Button size="sm" variant="ghost" loading={clearing} onClick={() => void clearContext()}>
                  Очистить контекст
                </Button>
              </div>
              <p className="field-hint">Следующий ответ начнётся с чистого контекста. Переписка и личная память останутся.</p>
            </div>

            {notice ? <SettingsNotice tone="ok">{notice}</SettingsNotice> : null}
            {error ? <SettingsNotice tone="error">{error}</SettingsNotice> : null}

            <div className="settings-actions">
              {onDelete ? (
                confirmDelete ? (
                  <div className="settings-delete-confirm">
                    <span className="settings-row-danger">
                      Delete the {profile.name} profile and its agent memory?
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      icon={Trash2}
                      disabled={deleting}
                      onClick={() => void remove()}
                    >
                      {deleting ? 'Deleting…' : 'Delete agent'}
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Trash2}
                    onClick={() => setConfirmDelete(true)}
                  >
                    Delete agent
                  </Button>
                )
              ) : null}
              <Button size="sm" variant="ghost" onClick={onToggle}>
                Close
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={Check}
                disabled={saving}
                onClick={() => void save()}
              >
                {saving ? 'Saving…' : 'Save agent'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
