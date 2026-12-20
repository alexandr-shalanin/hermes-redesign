import test from 'node:test'
import assert from 'node:assert/strict'
import { authorize, localAddresses } from './web-bridge.mjs'

const bridge = { target: new URL('http://127.0.0.1:9119'), secret: 'site-key', token: 'upstream', protocol: 'https:' }
const headers = { host: 'example.test', origin: 'https://example.test', authorization: 'Bearer site-key' }

test('LAN choices exclude public, loopback and virtual link-local addresses', () => {
  const values = ['10.0.0.2', '127.0.0.1', '172.20.10.2', '169.254.1.1', '192.168.10.45', '203.0.113.1', '172.32.0.2']
  const result = localAddresses({ wifi: values.map(address => ({ family: 'IPv4', address })) })
  assert.deepEqual(result.map(item => item.address), [values[0], values[2], values[4]])
})

test('gateway refuses missing keys, mismatched origins, non-API paths and static-only mode', () => {
  const url = '/hermes/api/profiles'
  for (const other of [{ authorization: '' }, { authorization: 'Bearer site-bad' }, { origin: 'https://other.test' }]) {
    assert.equal(authorize({ url, headers: { ...headers, ...other } }, false, bridge), false)
  }
  for (const path of ['/hermes/', '/hermes/api/../', '/hermes/api/%2e%2e/', '/api/profiles']) {
    assert.equal(authorize({ url: path, headers }, false, bridge), false)
  }
  assert.equal(authorize({ url, headers }, false, { ...bridge, token: null }), false)
})

test('REST forwards the profile and replaces web credentials without forwarding cookies', () => {
  const req = { url: '/hermes/api/sessions?profile=agent', headers: { ...headers, cookie: 'a=1' } }
  assert.ok(authorize(req, false, bridge))
  assert.equal(req.url, '/api/sessions?profile=agent')
  assert.equal(req.headers.authorization, 'Bearer upstream')
  assert.equal(req.headers.origin, bridge.target.origin)
  assert.equal(req.headers.cookie, undefined)
})

test('only same-origin gateway WebSockets with a matching site key are accepted', () => {
  const url = '/hermes/api/ws?token=site-key'
  assert.equal(authorize({ url, headers: { host: headers.host } }, true, bridge), false)
  assert.equal(authorize({ url: '/hermes/api/ws?token=wrong', headers }, true, bridge), false)
  assert.equal(authorize({ url: '/hermes/api/other?token=site-key', headers }, true, bridge), false)
  const req = { url, headers: { ...headers } }
  assert.ok(authorize(req, true, bridge))
  assert.equal(req.url, '/api/ws?token=upstream')
})
