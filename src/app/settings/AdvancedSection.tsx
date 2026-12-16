import { uiText } from '../../lib/language'
import { useEffect, useState } from 'react'
import { FileCode2, RefreshCw, Save } from 'lucide-react'
import { Button } from '../../ui/Button'
import { ConfirmDialog } from '../../ui/Dialog'
import { TextArea } from '../../ui/Inputs'
import type { HermesEndpoint } from '../../lib/hermes'
import { fetchRawConfig, saveRawConfig } from '../../lib/hermesSettings'
import type { RawConfig } from '../../lib/hermesSettings'
import {
  SettingsCard,
  SettingsError,
  SettingsLoading,
  SettingsNotice,
  errorMessage,
  useAsyncResource,
} from './SettingsParts'

interface AdvancedSectionProps {
  endpoint: HermesEndpoint
}

export function AdvancedSection({ endpoint }: AdvancedSectionProps) {
  const raw = useAsyncResource<RawConfig>(
    () => fetchRawConfig(endpoint),
    [endpoint.url, endpoint.token],
  )
  const [draft, setDraft] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    if (raw.data && !dirty) setDraft(raw.data.yaml)
  }, [raw.data, dirty])

  const value = draft ?? raw.data?.yaml ?? ''

  async function save() {
    setConfirm(false)
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await saveRawConfig(endpoint, value)
      setDirty(false)
      setNotice('config.yaml saved. New sessions pick up the change.')
      raw.reload()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsCard
      title={uiText("Advanced config")}
      description={uiText("The server's config.yaml. Use this for settings the cards above do not cover.")}
      actions={
        <div className="settings-card-actions">
          <Button
            size="sm"
            variant="ghost"
            icon={RefreshCw}
            loading={raw.loading}
            disabled={saving}
            onClick={() => {
              setDirty(false)
              setDraft(null)
              setNotice('')
              setError('')
              raw.reload()
            }}
          >
            {uiText("Reload")}
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={Save}
            disabled={saving || !dirty}
            onClick={() => setConfirm(true)}
          >
            {saving ? uiText('Saving…') : uiText('Save YAML')}
          </Button>
        </div>
      }
    >
      {raw.loading && !raw.data ? <SettingsLoading label={uiText("Reading config.yaml…")} /> : null}
      {raw.error ? <SettingsError message={raw.error} onRetry={raw.reload} /> : null}

      {raw.data ? (
        <>
          <div className="settings-status-line">
            <FileCode2 size={14} strokeWidth={1.5} />
            <code className="settings-path">{raw.data.path || 'config.yaml'}</code>
            {dirty ? <span className="settings-dirty">{uiText("unsaved changes")}</span> : null}
          </div>
          <TextArea
            className="settings-yaml"
            value={value}
            spellCheck={false}
            aria-label="config.yaml"
            onChange={(event) => {
              setDraft(event.target.value)
              setDirty(true)
              setNotice('')
            }}
          />
          <p className="settings-note">
            {uiText("Saving replaces the whole file. Hermes validates that it is a YAML mapping;\r\n            invalid YAML is rejected and the file is left untouched.")}
          </p>
          {notice ? <SettingsNotice tone="ok">{notice}</SettingsNotice> : null}
          {error ? <SettingsNotice tone="error">{error}</SettingsNotice> : null}
        </>
      ) : null}

      {confirm ? (
        <ConfirmDialog
          title={uiText("Save config.yaml?")}
          confirmLabel={uiText("Save file")}
          confirmVariant="primary"
          onCancel={() => setConfirm(false)}
          onConfirm={() => void save()}
        >
          {uiText("This replaces the server's config file. A malformed mapping is rejected, but a\r\n          valid-looking change can still break a running setup. Hermes applies it to new\r\n          sessions.")}
        </ConfirmDialog>
      ) : null}
    </SettingsCard>
  )
}
