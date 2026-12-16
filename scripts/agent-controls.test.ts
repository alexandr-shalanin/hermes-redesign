import test from 'node:test'
import assert from 'node:assert/strict'
import { agentPrompt, visiblePrompt } from '../src/app/agentPreferences'
import { credential, sensitive, storeItems, unlock } from '../src/lib/vault'

test('agent instructions stay outside the displayed chat and library text', () => {
  const request = 'Проверь объявления\n\n@file:example.txt'
  const prompt = agentPrompt('agent-123', 'Пиши "кратко".\nБез таблиц.', request)
  assert.ok(prompt.includes('[desktop:agent-123]'))
  assert.equal(visiblePrompt(prompt), request)
  assert.equal(visiblePrompt(request), request)
})

test('recognizes labelled credentials without flagging ordinary questions', () => {
  assert.equal(sensitive('Как сменить пароль?'), false)
  assert.equal(sensitive('Пароль: демо'), true)
  assert.equal(sensitive('password=sample'), true)
  const item = credential('https://example.net\nлогин: demo@example.net\nпароль: test;abc,def')
  assert.equal(item.name, 'example.net')
  assert.equal(item.account, 'demo@example.net')
  assert.equal(item.secret, 'test;abc,def')
})

test('credentials on a single line remain separate', () => {
  const item = credential('логин: demo пароль: abc123')
  assert.equal(item.account, 'demo')
  assert.equal(item.secret, 'abc123')
  const reversed = credential('password: abc123 login: demo')
  assert.equal(reversed.secret, 'abc123')
  assert.equal(reversed.account, 'demo')
  assert.equal(credential('пароль: secret@example.com').account, '')
})

test('vault encrypts records, rejects stale writes, wrong keys and tampering', async t => {
  let snapshot: string | null = null
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => snapshot,
    setItem: (_: string, value: string) => { snapshot = value },
  } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const password = 'demo-test-vault-only'
  const initial = await unlock(password, null)
  const entries = [credential('login: demo@example.net\npassword: demo-plaintext')]
  const saved = await storeItems(initial, entries)
  const encrypted = saved.snapshot!
  assert.ok(!encrypted.includes('demo@example.net') && !encrypted.includes('demo-plaintext'))
  await assert.rejects(storeItems(initial, []))
  assert.deepEqual((await unlock(password, encrypted)).items, entries)
  await assert.rejects(unlock('wrong password', encrypted))
  const damaged = JSON.parse(encrypted)
  damaged.data = (damaged.data[0] === 'a' ? 'b' : 'a') + damaged.data.slice(1)
  await assert.rejects(unlock(password, JSON.stringify(damaged)))
  const next = await storeItems(saved, entries)
  assert.notEqual(JSON.parse(next.snapshot!).iv, JSON.parse(encrypted).iv)
  const empty = await storeItems(next, [])
  assert.deepEqual((await unlock(password, empty.snapshot)).items, [])
})
