import React from 'react'
import assert from 'node:assert/strict'
import { test } from 'node:test'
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
    assert.equal(html.match(/<input/g)?.length, ['unlock', 'code'].includes(kind) ? 1 : 2)
    assert.equal(html.match(/type="password"/g)?.length, kind === 'create' ? 2 : 1)
    assert.doesNotMatch(html, / value=/)
  }
})

test('submission preserves leading zeroes, spaces and special characters', () => {
  const data = new FormData()
  data.set('identifier', ' user ')
  data.set('secret', '  a=b#c\" ')
  assert.deepEqual(JSON.parse(vaultValue('login', data)!), { identifier: 'user', password: '  a=b#c" ' })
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
