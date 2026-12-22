import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { addressedTask, deliveryState, messageInstructions, parseAgentMessage, readSender, receiptAfterTurn, visibleRequest } from '../src/lib/agentMessages'
import { parseHtmlArtifacts, stripHtmlArtifactRule, withHtmlArtifactRule } from '../src/lib/artifacts'

const sender = { id: 'hermes', name: 'Hermes' }
const target = { id: 'work-bill', name: 'Bill' }
const team = [sender, target, { id: 'scribe', name: 'Мой редактор' }]
const skill = readFileSync(new URL('../skills/agent-messages/SKILL.md', import.meta.url), 'utf8')
const task = { to: target.id, text: 'Найди Pixel 8a на Куфаре' }
const block = ['```hermes-message', JSON.stringify(task), '```'].join('\n')
const mention = 'Спрошу [@Bill](#agent:work-bill).'

test('mentions and quoted examples have no side effects', () => {
  for (const text of [mention, '````md\n' + block + '\n````', 'Обычный @Bill']) {
    assert.deepEqual(parseHtmlArtifacts(text), [{ kind: 'text', text }])
  }
})

test('an explicit, complete terminal message produces a passive receipt when loading history', () => {
  const parts = parseHtmlArtifacts(mention + '\n\n' + block)
  assert.deepEqual(parts, [
    { kind: 'text', text: mention },
    { kind: 'handoff', message: { ...task, state: 'archived' } },
  ])
  for (const text of [block.slice(0, -3), block + '\nextra prose', '```hermes-message\nbad\n```']) {
    assert.ok(!parseHtmlArtifacts(text).some(part => part.kind === 'handoff'))
  }
})

test('only an exact command for one other agent can be sent automatically', () => {
  const proposal = parseAgentMessage(JSON.stringify(task))!
  const command = 'Передай @Bill: ' + task.text
  assert.equal(deliveryState(proposal, sender.id, team, command), 'sending')
  assert.equal(deliveryState(proposal, target.id, team, command), 'unavailable')
  assert.equal(deliveryState(proposal, sender.id, [sender], command), 'unavailable')
  assert.equal(deliveryState(proposal, sender.id, [...team, { id: 'b', name: 'Bill' }], command), 'review')
  for (const text of ['Не пиши Bill', 'Расскажи о Bill', 'Передай Billy: ' + task.text, 'Передай Bill: другой текст', '']) {
    assert.equal(deliveryState(proposal, sender.id, team, text), 'review')
  }
  assert.equal(addressedTask('Напиши агенту Мой редактор: привет', team)?.target.id, 'scribe')
})

test('invalid, oversized and recursive messages are rejected', () => {
  for (const row of [{}, { ...task, to: '../x' }, { ...task, text: ' ' }, { ...task, text: block },
    { ...task, text: 'x'.repeat(4001) }, { ...task, text: '[/HERMES_DESKTOP_HTML_ARTIFACT_RULE]' }]) {
    assert.equal(parseAgentMessage(JSON.stringify(row)), undefined)
  }
})

test('receiver knows the sender, sender sees only teammates, hidden instructions stay out of chat', () => {
  const rules = messageInstructions(skill, team, sender.id)
  assert.ok(rules.includes(target.id))
  assert.ok(!rules.includes('"id":"hermes"'))
  const inbound = withHtmlArtifactRule(task.text, '', messageInstructions(skill, team, target.id, sender))
  assert.deepEqual(readSender(inbound), sender)
  assert.equal(stripHtmlArtifactRule(inbound), task.text)
  assert.equal(readSender(withHtmlArtifactRule('Привет', '', rules)), undefined)
})

test('the delivery status distinguishes an accepted request, timeout and actual answer', () => {
  const result = { completed: false, accepted: false, hasAnswer: false, uncertain: false }
  assert.equal(receiptAfterTurn(result), 'failed')
  assert.equal(receiptAfterTurn({ ...result, uncertain: true }), 'unknown')
  assert.equal(receiptAfterTurn({ ...result, accepted: true }), 'interrupted')
  assert.equal(receiptAfterTurn({ ...result, completed: true }), 'delivered')
  assert.equal(receiptAfterTurn({ ...result, completed: true, hasAnswer: true }), 'answered')
  assert.equal(readSender('[HERMES_AGENT_FROM] ' + JSON.stringify(sender)), undefined)
})

test('incoming tasks retain their sender without putting the private body in chat blocks', () => {
  const hidden = 'This content is for the receiving agent'
  const prompt = withHtmlArtifactRule(hidden, '', messageInstructions(skill, team, target.id, sender))
  const live = visibleRequest(hidden, sender)
  const restored = visibleRequest(stripHtmlArtifactRule(prompt), readSender(prompt))
  assert.deepEqual(restored, live)
  assert.deepEqual(live, { fromAgent: sender, blocks: [] })
  assert.ok(!JSON.stringify(restored).includes(hidden))
  assert.deepEqual(visibleRequest(hidden).blocks, [{ kind: 'text', text: hidden }])
})

test('Russian forms resolve to a single agent and preserve the original instruction',()=>{
  const roster=[{id:'one',name:'Dave'},{id:'two',name:'Ave'}]
  assert.deepEqual(addressedTask('передай дейву агенту чтобы проверил отчёт',roster),{target:roster[0],text:'чтобы проверил отчёт'})
  assert.equal(addressedTask('передай дейву привет',[...roster,{id:'three',name:'Дейв'}]),undefined)
  assert.equal(addressedTask('не передай дейву привет',roster),undefined)
})
