import { useState } from 'react'
import { KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react'
import { vaultValue } from '../lib/serverVault'
import type { VaultPrompt } from '../lib/serverVault'

export function VaultCard({ prompt }: { prompt: VaultPrompt }) {
  const [error, setError] = useState('')
  const { kind, origin } = prompt
  const login = kind === 'login' || kind === 'replace'
  const code = kind === 'code'
  const creating = kind === 'create'
  const t = (en: string, ru: string) => navigator.language.startsWith('ru') ? ru : en
  const Icon = login ? KeyRound : code ? ShieldCheck : LockKeyhole
  const description = {
    create: t('Create a separate password for this profile’s server vault. It cannot be recovered.',
      'Создайте отдельный мастер-пароль серверного хранилища этого профиля. Восстановить его нельзя.'),
    unlock: t('Unlock this profile’s vault for this chat. It locks after 30 minutes of inactivity.',
      'Откройте хранилище профиля для этого чата. Через 30 минут бездействия оно закроется.'),
    login: t('Allow the agent to sign in here. The server saves your login and password. The tool returns only the status.',
      'Разрешите агенту вход на этот сайт. Сервер сохранит логин и пароль. Инструмент вернёт агенту только статус.'),
    replace: t('Replace the saved account and allow the agent to sign in here.',
      'Замените сохранённые данные и разрешите агенту вход на этот сайт.'),
    code: t('Approve this sign-in only. The server will delete the code after use.',
      'Подтвердите этот вход. Сервер удалит код после использования.'),
  }[kind]
  const action = {
    create: t('Create vault', 'Создать хранилище'), unlock: t('Unlock', 'Открыть'),
    login: t('Save and allow', 'Сохранить и разрешить'), replace: t('Replace', 'Заменить'),
    code: t('Confirm sign-in', 'Подтвердить вход'),
  }[kind]

  // Uncontrolled inputs stay out of chat state, drafts, history and telemetry.
  function finish(form: HTMLFormElement, value: string) {
    form.reset()
    if (!prompt.respond(value)) setError(t('Request expired. Nothing sent.', 'Запрос истёк. Данные не отправлены.'))
  }
  return <form className="server-vault" method="post" autoComplete="off" aria-label={origin}
    onKeyDown={event => event.stopPropagation()}
    onSubmit={event => {
      event.preventDefault()
      const form = event.currentTarget
      const value = vaultValue(kind, new FormData(form))
      if (value === null) {
        setError(creating ? t('Check both passwords.', 'Проверьте оба пароля.') : t('Check the fields.', 'Проверьте поля.'))
        return
      }
      finish(form, value)
    }}>
    <header>
      <span><Icon size={20} aria-hidden /></span>
      <div><small>{t('Server vault', 'Серверное хранилище')}</small><strong dir="ltr">{origin}</strong></div>
    </header>
    <p>{description}</p>
    {login && <label>{t('Login', 'Логин')}
      <input name="identifier" type="text" autoComplete="off" spellCheck={false} autoCapitalize="none" required maxLength={320} />
    </label>}
    <label>{code ? t('One-time code', 'Одноразовый код') : login ? t('Password', 'Пароль') : t('Master password', 'Мастер-пароль')}
      <input name="secret" type="password" autoComplete="new-password" required
        placeholder={creating ? t('At least 12 characters', 'Не менее 12 символов') : undefined}
        minLength={login || code ? 1 : 12} maxLength={code ? 64 : 4096} />
    </label>
    {creating && <label>{t('Repeat password', 'Повторите пароль')}
      <input name="repeat" type="password" autoComplete="new-password" minLength={12} maxLength={4096} required />
    </label>}
    {error && <small role="alert">{error}</small>}
    <footer>
      <button type="button" onClick={event => finish(event.currentTarget.form!, '')}>{t('Cancel', 'Отмена')}</button>
      <button type="submit">{action}</button>
    </footer>
  </form>
}
