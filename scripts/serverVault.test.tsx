import React from 'react'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import { HermesGateway } from '../src/lib/hermes'
import { parseVaultRequest, secureVaultEndpoint, vaultValue } from '../src/lib/serverVault'
import { VaultCard } from '../src/app/VaultCard'

const origin = 'https://example.test:9443'
const login = { id: 'login', method: 'vault.save_login', params: { origin, site: 'desktop-vault/login' } }

test('only marked server prompts for exact HTTPS sites can open cards', () => {
  assert.deepEqual(parseVaultRequest(login), { kind: 'login', origin })
  assert.equal(parseVaultRequest({ ...login, params: { origin, site: 'example.test' } }), null)
  for (const bad of ['http://example.test', 'https://host@other.test', origin + '/', origin + '?q=1', origin + '#test', 'https://']) {
    assert.equal(parseVaultRequest({ ...login, params: { ...login.params, origin: bad } }), null)
  }
  assert.equal(parseVaultRequest({ ...login, method: 'message' }), null)
  assert.deepEqual(parseVaultRequest({ id: 'otp', method: 'vault.code',
    params: { site: 'example.test:9443', hint: 'desktop-vault' } }), { kind: 'code', origin })
  assert.deepEqual(parseVaultRequest({ id: 'master', method: 'vault.unlock_prompt',
    params: { backend: 'desktop-vault-create', display_name: origin } }), { kind: 'create', origin })
})

test('remote cleartext and URL credentials are rejected', () => {
  for (const url of ['127.0.0.1:9119', 'http://localhost:9120', 'http://[::1]:9119', origin]) {
    assert.ok(secureVaultEndpoint(url))
  }
  for (const url of ['http://192.168.1.1', 'http://localhost.example.com', 'https://me:pass@remote.test', '']) {
    assert.equal(secureVaultEndpoint(url), false)
  }
})

test('cards have only the expected fields, no plaintext password or prefilled values', () => {
  for (const kind of ['create', 'unlock', 'login', 'replace', 'code'] as const) {
    const html = renderToStaticMarkup(<VaultCard prompt={{ kind, origin, id: 'test', threadKey: 'chat:1', respond: () => true }} />)
    assert.ok(html.includes(origin))
    assert.equal(html.match(/<input/g)?.length, kind === 'login' ? 3 : ['unlock', 'code'].includes(kind) ? 1 : 2)
    assert.equal(html.match(/type="password"/g)?.length, kind === 'create' ? 2 : 1)
    assert.doesNotMatch(html, / value=/)
  }
})

test('submission preserves leading zeroes, spaces and special characters', () => {
  const data = new FormData()
  data.set('identifier', ' user ')
  data.set('secret', '  a=b#c\" ')
  assert.deepEqual(JSON.parse(vaultValue('login', data)!), { identifier: 'user', password: '  a=b#c" ' })
  data.set('once', 'on')
  const once = JSON.parse(vaultValue('login', data)!)
  assert.equal(once.onceIdentifier, 'user')
  assert.equal(once.identifier, undefined)
  assert.equal(vaultValue('create', data), null)
  data.set('secret', '001230')
  assert.equal(vaultValue('code', data), '001230')
})

test('the gateway sends a single JSON-RPC response, never a message or retry', async t => {
  const frames: any[] = []
  class Socket {
    static OPEN = 1
    readyState = 1
    onopen?: () => void
    onmessage?: (event: { data: string }) => void
    constructor() { queueMicrotask(() => this.onopen?.()) }
    send(data: string) {
      const frame = JSON.parse(data)
      frames.push(frame)
      if (frame.method === 'client.capabilities') {
        this.onmessage?.({ data: JSON.stringify({ id: frame.id, result: {} }) })
      }
    }
    close() { this.readyState = 3 }
  }
  const old = { window: globalThis.window, WebSocket: globalThis.WebSocket }
  Object.assign(globalThis, { window: globalThis, WebSocket: Socket })
  t.after(() => { Object.assign(globalThis, old) })
  const gateway = new HermesGateway({ url: origin, token: '' })
  await gateway.connect()
  const respond = gateway.vaultResponder('srq-1')
  assert.ok(respond('001230'))
  assert.ok(!respond('001230'))
  const cancelled = gateway.vaultResponder('srq-2')
  gateway.forgetServerRequest('srq-2')
  assert.ok(!cancelled('never'))
  const stale = gateway.vaultResponder('srq-3')
  gateway.close()
  await gateway.connect()
  gateway.vaultResponder('srq-3')
  assert.ok(!stale('never'))
  gateway.close()
  assert.deepEqual(frames.filter(frame => frame.method !== 'client.capabilities'),
    [{ jsonrpc: '2.0', id: 'srq-1', result: { value: '001230' } }])
})

test('overlapping resumes share one request and retry only a timed out resume', async t => {
  class Socket {
    static OPEN = 1
    readyState = 1
    onopen?: () => void
    onmessage?: (event: { data: string }) => void
    constructor() { queueMicrotask(() => this.onopen?.()) }
    send(data: string) {
      const frame = JSON.parse(data)
      this.onmessage?.({ data: JSON.stringify({ id: frame.id, result: {} }) })
    }
    close() { this.readyState = 3 }
  }
  const old = { window: globalThis.window, WebSocket: globalThis.WebSocket }
  Object.assign(globalThis, { window: globalThis, WebSocket: Socket })
  t.after(() => { Object.assign(globalThis, old) })
  const gateway = new HermesGateway({ url: origin, token: '' })
  await gateway.connect()
  let calls = 0
  gateway.request = async <T,>(method: string, params = {}) => {
    assert.equal(method, 'session.resume')
    assert.deepEqual(params, { session_id: 's', profile: 'qa', omit_messages: true })
    if (!calls++) throw new Error('The gateway did not answer session.resume.')
    if (calls > 2) throw new Error('permission_denied')
    return 'ok' as T
  }
  const first = gateway.resumeSession('s', 'qa')
  assert.equal(first, gateway.resumeSession('s', 'qa'))
  assert.equal(await first, 'ok')
  assert.equal(calls, 2)
  await assert.rejects(gateway.resumeSession('s', 'qa'), /permission_denied/)
  assert.equal(calls, 3)
  gateway.close()
})

test('Telegram Web cards follow the visible step, never a generic login pair', () => {
  const origin = 'https://web.telegram.org'
  const card = (site: string) => parseVaultRequest({ ...login, params: { site, origin } })
  for (const suffix of ['login', 'replace', 'email', 'identifier', 'phone/password', 'not-a-field']) {
    assert.equal(card('desktop-vault/' + suffix), null)
  }
  const phone = card('desktop-vault/phone')!
  const password = card('desktop-vault/password')!
  const code = parseVaultRequest({ id: 'otp', method: 'vault.code',
    params: { site: 'web.telegram.org', hint: 'desktop-vault' } })!
  for (const step of [phone, password, code]) {
    const html = renderToStaticMarkup(<VaultCard prompt={{ ...step, id: '1', threadKey: 'chat:1', respond: () => true }} />)
    assert.match(html, /Telegram Web/)
    if (step !== code) assert.match(html, /type="submit">(Allow access|Разрешить доступ)<\/button>/)
    assert.equal(html.match(/required=""/g)?.length, 1)
    if (step === phone) {
      assert.match(html, /type="tel"/)
      assert.doesNotMatch(html, /name="secret"|type="password"/)
    } else {
      assert.match(html, /type="password"/)
      assert.doesNotMatch(html, /name="identifier"/)
      assert.match(html, step === code ? /One-time code|Одноразовый код/ : /Cloud password|Облачный пароль/)
    }
  }
  const form = new FormData()
  for (const bad of ['', 'username', '+999', '-----']) {
    form.set('identifier', bad)
    assert.equal(vaultValue('login', form, 'phone'), null)
  }
  form.set('identifier', '+12025550123')
  assert.deepEqual(JSON.parse(vaultValue('login', form, 'phone')!), { field: 'phone', password: '+12025550123', once: false })
  form.set('once', 'on')
  assert.equal(JSON.parse(vaultValue('login', form, 'phone')!).once, true)
  assert.equal(vaultValue('login', form, 'password'), null)
  form.set('secret', '  abc  ')
  assert.deepEqual(JSON.parse(vaultValue('login', form, 'password')!), { field: 'password', password: '  abc  ', once: true })
  assert.equal(card('desktop-vault/replace-phone')?.kind, 'replace')
})

test('steering passes the exact execution generation and refuses an unbound request', async () => {
  const gateway = new HermesGateway({ url: origin, token: '' })
  const calls: unknown[] = []
  gateway.request = async <T,>(method: string, params = {}) => {
    calls.push([method, params])
    return { status: 'queued' } as T
  }
  await assert.rejects(gateway.steerSession('s', 'p', 'test'), /Wait/)
  await gateway.steerSession('s', 'p', 'test', 7)
  assert.deepEqual(calls, [['session.steer', { session_id: 's', profile: 'p', text: 'test', execution_generation: 7 }]])
})

test('Telegram-specific field selection on QR, phone, code and password pages', () => {
  const origin = 'https://web.telegram.org'
  const source = readFileSync(new URL('../integrations/desktop-vault/controls.js', import.meta.url), 'utf8')
  function probe(step: 'qr' | 'phone' | 'code' | 'password', action = 'login') {
    const window: { location: { origin: string }; top?: unknown } = { location: { origin } }
    window.top = window
    const input = {
      tagName: step === 'phone' ? 'DIV' : 'INPUT', type: step === 'password' ? 'password' : 'text',
      offsetWidth: 100, offsetHeight: 40, isContentEditable: step === 'phone',
      checkVisibility: () => true, setAttribute() {},
      getRootNode: () => ({ getElementById: () => null }),
      getAttribute: (name: string) => name === 'inputmode' && step === 'phone' ? 'decimal' : '',
      matches: (selector: string) => selector === 'input,textarea,[contenteditable]' ||
        (selector === 'input,textarea' && step !== 'phone') || selector.includes('inputmode=decimal') ||
        selector.includes('input:not([type=password])'),
      closest: (selector: string) => (step === 'phone' && selector.includes('.page-sign')) ||
        (step === 'code' && selector.includes('.page-authCode')) || null,
    }
    const document = {
      querySelectorAll: () => step === 'qr' ? [] : step === 'phone' ? [
        { ...input, tagName: 'INPUT', id: 'sign-in-phone-code',
          getAttribute: (name: string) => name === 'id' ? 'sign-in-phone-code' : '' },
        { ...input, tagName: 'INPUT', id: 'sign-in-phone-number',
          getAttribute: (name: string) => name === 'id' ? 'sign-in-phone-number' : '' },
      ] : [input],
      querySelector: (selector: string) => step === 'qr' && selector.includes('.page-signQR canvas'),
    }
    return runInNewContext(source.replace('__ORIGIN__', JSON.stringify(origin))
      .replace('__ARGS__', JSON.stringify({ action, phase: 'probe', slot: 'test' })),
      { window, document, setTimeout() {} })
  }
  assert.equal(probe('qr').status, 'phone_login_required')
  assert.equal(probe('phone').kinds, 'phone')
  assert.equal(probe('code').status, 'code_required')
  assert.equal(probe('code', 'code').kinds, 'code')
  assert.equal(probe('password').kinds, 'password')
})
