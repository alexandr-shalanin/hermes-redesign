import { isLoopbackUrl, normalizeUrl } from './hermes'
import type { HermesServerRequest } from './hermes'

const stepFields = ['phone', 'email', 'identifier', 'password'] as const
export type VaultField = typeof stepFields[number]
export type VaultKind = 'create' | 'unlock' | 'login' | 'replace' | 'code'
export interface VaultPrompt {
  id: string
  threadKey: string
  origin: string
  kind: VaultKind
  field?: VaultField
  respond: (value: string) => boolean
}

export function secureVaultEndpoint(url: string) {
  try {
    const target = new URL(normalizeUrl(url))
    return !target.username && !target.password &&
      (target.protocol === 'https:' || (target.protocol === 'http:' && isLoopbackUrl(target.href)))
  } catch { return false }
}

// Native browser_vault.save_login can expose the identifier as metadata.
// Accept only the separate plugin protocol. There is no message-text parser.
export function parseVaultRequest({ method, params }: HermesServerRequest) {
  let kind: VaultKind
  let origin: unknown
  let field: VaultField | undefined
  if (method === 'vault.save_login' && (params.site === 'desktop-vault/login' || params.site === 'desktop-vault/replace')) {
    kind = params.site === 'desktop-vault/login' ? 'login' : 'replace'
    origin = params.origin
  } else if (method === 'vault.save_login' && typeof params.site === 'string') {
    const marker = /^desktop-vault\/(replace-)?([a-z]+)$/.exec(params.site)
    field = stepFields.find(item => item === marker?.[2])
    if (!field) return null
    kind = marker?.[1] ? 'replace' : 'login'
    origin = params.origin
  } else if (method === 'vault.code' && params.hint === 'desktop-vault' && typeof params.site === 'string') {
    kind = 'code'
    origin = 'https://' + params.site
  } else if (method === 'vault.unlock_prompt' &&
      (params.backend === 'desktop-vault' || params.backend === 'desktop-vault-create')) {
    kind = params.backend === 'desktop-vault' ? 'unlock' : 'create'
    origin = params.display_name
  } else return null
  if (typeof origin !== 'string' || !origin.startsWith('https://')) return null
  try {
    if (new URL(origin).origin !== origin) return null
  } catch { return null }
  // Never show a legacy credential pair for the separate Telegram Web steps.
  if (origin === 'https://web.telegram.org' && (kind === 'login' || kind === 'replace') &&
      field !== 'phone' && field !== 'password') return null
  return field ? { kind, origin, field } : { kind, origin }
}

export function vaultValue(kind: VaultKind, data: FormData, field?: VaultField) {
  const value = String(data.get('secret') ?? '')
  if (kind === 'login' || kind === 'replace') {
    const identifier = String(data.get('identifier') ?? '').trim()
    if (field) {
      // The gateway requires the protected value in its password slot.
      // field tells the plugin which single field was actually requested.
      const secret = field === 'password' ? value : identifier
      if (!secret || secret.length > (field === 'password' ? 4096 : 320)) return null
      if (field === 'phone' && (!/^\+?[0-9 ()-]{5,32}$/.test(secret) ||
          !/^\d{5,15}$/.test(secret.replace(/\D/g, '')))) return null
      if (field === 'email' && !/^[^@\s]+@[^@\s]+$/.test(secret)) return null
      return JSON.stringify({ field, password: secret, once: kind === 'login' && data.has('once') })
    }
    // Older servers require identifier and will reject this variant without saving it.
    if (kind === 'login' && data.has('once')) {
      return identifier && value ? JSON.stringify({ onceIdentifier: identifier, password: value }) : null
    }
    return identifier && value ? JSON.stringify({ identifier, password: value }) : null
  }
  if (kind === 'create' && value !== data.get('repeat')) return null
  return value.trim() ? value : null
}
