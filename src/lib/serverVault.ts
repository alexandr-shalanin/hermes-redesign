import { isLoopbackUrl, normalizeUrl } from './hermes'
import type { HermesServerRequest } from './hermes'

export type VaultKind = 'create' | 'unlock' | 'login' | 'replace' | 'code'
export interface VaultPrompt {
  id: string
  threadKey: string
  origin: string
  kind: VaultKind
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
  if (method === 'vault.save_login' && (params.site === 'desktop-vault/login' || params.site === 'desktop-vault/replace')) {
    kind = params.site === 'desktop-vault/login' ? 'login' : 'replace'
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
  return { kind, origin }
}

export function vaultValue(kind: VaultKind, data: FormData) {
  const value = String(data.get('secret') ?? '')
  if (kind === 'login' || kind === 'replace') {
    const identifier = String(data.get('identifier') ?? '').trim()
    return identifier && value ? JSON.stringify({ identifier, password: value }) : null
  }
  if (kind === 'create' && value !== data.get('repeat')) return null
  return value.trim() ? value : null
}
