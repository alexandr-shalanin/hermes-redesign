import { useState } from 'react'
import { KeyRound, LockKeyhole, Phone, ShieldCheck } from 'lucide-react'
import { vaultValue } from '../lib/serverVault'
import type { VaultPrompt } from '../lib/serverVault'

export function VaultCard({ prompt }: { prompt: VaultPrompt }) {
  const [error, setError] = useState('')
  const { kind, origin, field } = prompt
  const login = kind === 'login' || kind === 'replace'
  const code = kind === 'code'
  const creating = kind === 'create'
  const t = (en: string, ru: string) => navigator.language.startsWith('ru') ? ru : en
  const telegram = origin === 'https://web.telegram.org'
  const phone = field === 'phone'
  const email = field === 'email'
  const password = field === 'password'
  const identifierLabel = phone ? t('Phone number', 'Номер телефона')
    : email ? t('Email address', 'Электронная почта') : t('Login', 'Логин')
  const passwordLabel = telegram && password ? t('Cloud password', 'Облачный пароль') : t('Password', 'Пароль')
  const Icon = phone ? Phone : login ? KeyRound : code ? ShieldCheck : LockKeyhole
  const stepDescription = phone
    ? t('Include the country code. The server will enter your number on the site.',
        'Введите номер с кодом страны. Сервер подставит его на сайте.')
    : password
      ? t('The site asks for a password. The server will fill it in for you.',
          'Сайт запросил пароль. Сервер подставит его за вас.')
      : t('The server will fill this field for the agent. The tool returns only the status.',
          'Сервер заполнит это поле для агента. Инструмент вернёт только статус.')
  const description = {
    create: t('Create the server vault’s master password. It cannot be recovered.',
      'Создайте мастер-пароль серверного хранилища. Восстановить его нельзя.'),
    unlock: t('Unlock this profile’s vault for this chat. It locks after 30 minutes of inactivity.',
      'Откройте хранилище профиля для этого чата. Через 30 минут бездействия оно закроется.'),
    login: field ? stepDescription : t('Allow this agent to sign in on this site. By default the server saves the login. The tool returns only the status.',
      'Разрешите этому агенту вход на сайт. По умолчанию сервер сохранит данные. Агент получит только статус.'),
    replace: field && !password
      ? t('Changing the account will clear its saved password.', 'При смене аккаунта сохранённый пароль будет удалён.')
      : t('Replace the saved account and allow the agent to sign in here.',
      'Замените сохранённые данные и разрешите агенту вход на этот сайт.'),
    code: t('Approve this sign-in only. The server will delete the code after use.',
      'Подтвердите этот вход. Сервер удалит код после использования.'),
  }[kind]
  const action = {
    create: t('Create vault', 'Создать хранилище'), unlock: t('Unlock', 'Открыть'),
    login: t('Allow access', 'Разрешить доступ'), replace: t('Replace', 'Заменить'),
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
      const value = vaultValue(kind, new FormData(form), field)
      if (value === null) {
        setError(phone ? t('Check the phone number and country code.', 'Проверьте номер и код страны.')
          : creating ? t('Check both passwords.', 'Проверьте оба пароля.') : t('Check the fields.', 'Проверьте поля.'))
        return
      }
      finish(form, value)
    }}>
    <header>
      <span><Icon size={20} aria-hidden /></span>
      <div><small>{telegram ? 'Telegram Web' : t('Server vault', 'Серверное хранилище')}</small><strong dir="ltr">{origin}</strong></div>
    </header>
    <p>{description}</p>
    {login && !password && <label>{identifierLabel}
      <input name="identifier" type={phone ? 'tel' : email ? 'email' : 'text'}
        dir={phone ? 'ltr' : undefined} placeholder={phone ? '+7 000 000 00 00' : undefined} autoComplete="off" spellCheck={false} autoCapitalize="none" required maxLength={320} />
    </label>}
    {(!field || password) && <label>{code ? t('One-time code', 'Одноразовый код') : login ? passwordLabel : t('Master password', 'Мастер-пароль')}
      <input name="secret" type="password" autoComplete="new-password" required
        placeholder={creating ? t('At least 12 characters', 'Не менее 12 символов') : undefined}
        minLength={login || code ? 1 : 12} maxLength={code ? 64 : 4096} />
    </label>}
    {creating && <label>{t('Repeat password', 'Повторите пароль')}
      <input name="repeat" type="password" autoComplete="new-password" minLength={12} maxLength={4096} required />
    </label>}
    {kind === 'login' && <label className="vault-once">
      <input type="checkbox" name="once" />
      {t('Use once without saving', 'Использовать один раз без сохранения')}
    </label>}
    {error && <small role="alert">{error}</small>}
    <footer>
      <button type="button" onClick={event => finish(event.currentTarget.form!, '')}>{t('Cancel', 'Отмена')}</button>
      <button type="submit">{action}</button>
    </footer>
  </form>
}
