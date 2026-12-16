export type ItemKind = 'login' | 'contact' | 'note'
export interface VaultItem {
  id: string
  kind: ItemKind
  name: string
  account: string
  secret: string
}

export const vaultKey = 'hermes.browser-vault.v1'
const encoder = new TextEncoder()
const encode = (data: Uint8Array) => {
  let binary = ''
  for (const byte of data) binary += String.fromCharCode(byte)
  return btoa(binary)
}
const decode = (data: string) => Uint8Array.from(atob(data), c => c.charCodeAt(0))

export async function unlock(password: string, snapshot: string | null) {
  const box = snapshot === null ? null : JSON.parse(snapshot)
  if (snapshot !== null && !box?.salt) throw new Error('Invalid vault')
  const salt = box ? decode(box.salt) : crypto.getRandomValues(new Uint8Array(16))
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, material,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
  const items: VaultItem[] = box ? JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(box.iv) }, key, decode(box.data),
  ))) : []
  if (!Array.isArray(items)) throw new Error('Invalid vault')
  return { key, salt: encode(salt), snapshot, items }
}

export type Unlocked = Awaited<ReturnType<typeof unlock>>

export async function storeItems(vault: Unlocked, items: VaultItem[]): Promise<Unlocked> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, vault.key, encoder.encode(JSON.stringify(items)))
  const snapshot = JSON.stringify({ salt: vault.salt, iv: encode(iv), data: encode(new Uint8Array(cipher)) })
  if (localStorage.getItem(vaultKey) !== vault.snapshot) throw new Error('Vault changed')
  localStorage.setItem(vaultKey, snapshot)
  return { ...vault, items, snapshot }
}

// Only labelled credentials. Never silently send a detected password to the model.
const passwordPattern = /(?:^|[\s,;])(?:пароль|password|passwd|pass|pwd|api[ _-]?key|токен|token)[ \t]*[:=][ \t]*([^\r\n]+)/iu
export function sensitive(text: string) {
  return passwordPattern.test(text) || /(?:^|\s)(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|-----BEGIN .*PRIVATE KEY-----)/i.test(text)
}

export function credential(text: string): VaultItem {
  const match = text.match(passwordPattern)
  const secret = match
    ? match[1].split(/(?:[ \t]+|[,;][ \t]*)(?=(?:логин|login|user(?:name)?|почта|email)[ \t]*[:=])/iu)[0].trim()
    : text.trim()
  // Keep the secret out of the visible title and account, even if it looks like an email or URL.
  const metadata = match ? text.slice(0, match.index) + '\n' + text.slice(match.index! + match[0].length)
    + '\n' + match[1].slice(match[1].indexOf(secret) + secret.length) : ''
  const account = metadata.match(/(?:^|[\s,;])(?:логин|login|user(?:name)?|почта|email)\s*[:=]\s*([^\s,;]+)/iu)?.[1]
    || metadata.match(/[\w.+-]+@[\w.-]+\.\w+/)?.[0] || ''
  const name = metadata.match(/https?:\/\/([^/\s,;]+)/i)?.[1] || account.split('@')[1] || ''
  return { id: crypto.randomUUID(), kind: 'login', name, account, secret }
}
