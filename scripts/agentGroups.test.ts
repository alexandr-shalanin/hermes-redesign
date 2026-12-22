import test from 'node:test'
import assert from 'node:assert/strict'
import { groupHistory, groupMembers, groupPrompt, readGroups, groupPlan, publicStep, recentGroupWork } from '../src/app/agentGroups'
import type { Agent } from '../src/app/data'

const pair = ['Dave', 'Ave'].map(name => ({ name, id: name } as Agent))
const team = { id: 'group:1', name: 'Team', members: ['Dave', 'Ave'], lead: 'Ave', ordered: true }

test('only the final normal response is public even when the lead starts', () => {
  const first = { ...team, lead: 'Dave' }
  const plan = groupPlan(first, groupMembers(first, pair), 'mail@Ave.example')
  assert.deepEqual(plan.members.map(a => a.name), ['Dave', 'Ave', 'Dave'])
  assert.deepEqual(plan.members.map((_,index) => publicStep({
    ...plan, index, task: '', context: '[]', contributions: [],
  })), [false, false, true])
})

test('discussion replies are bounded and @ overrides either mode', () => {
  const discussion = { ...team, mode: 'discussion' as const }
  const plan = groupPlan(discussion, pair, 'Обсудите')
  assert.deepEqual(plan.members.map(a => a.name), ['Dave', 'Ave', 'Dave', 'Ave'])
  for (const group of [team, discussion]) {
    const direct = groupPlan(group, pair, 'Как считаешь, @dave? @Dave')
    assert.equal(direct.mode, 'direct')
    assert.deepEqual(direct.members, [pair[0]])
    assert.equal(groupPlan(group, pair, '@DaveMore').mode, group === discussion ? 'discussion' : 'normal')
  }
})

test('personal context only includes completed work from the actual participants', () => {
  const threads = { [team.id]: [
    { id: '1', role: 'user' as const, blocks: [{ kind: 'text' as const, text: '@Dave test' }] },
    { id: '2', role: 'assistant' as const, groupParticipants: ['Dave'], run: { status: 'Completed' as const, durationMs: 1 },
      blocks: [{ kind: 'text' as const, text: 'project note' }] },
  ] }
  assert.match(recentGroupWork('Dave', [team], threads), /project note/)
  assert.equal(recentGroupWork('Ave', [team], threads), '')
  assert.equal(recentGroupWork('Dave', [], threads), '')
})

test('group members hand their work to the selected lead without sharing profile instructions', () => {
  const group = { id: 'group:1', name: 'Team', members: ['writer', 'reader', 'reviewer'], lead: 'writer' }
  const agents = group.members.map(id => ({ id, name: id, role: 'test' } as Agent))
  const members = groupMembers(group, agents)
  assert.deepEqual(members.map(item => item.id), ['reader', 'reviewer', 'writer'])
  assert.equal(groupMembers(group, agents.slice(1)).length, 2)
  const task = 'Придумай тест'
  const first = groupPrompt({ members, index: 0, context: '[]', task, contributions: [] })
  assert.ok(first.includes(task) && first.includes('read-only'))
  const final = groupPrompt({ members, index: 2, context: '[]', task,
    contributions: [{ name: 'reader', text: 'facts' }, { name: 'reviewer', text: 'corrections' }] })
  assert.ok(final.includes(task) && final.includes('You are the lead'))
  assert.ok(final.includes('facts') && final.includes('corrections'))
  assert.equal(final.includes('Hermes Desktop preferences'), false)
})

test('group history bounds context, preserves authors and excludes failures and credentials', () => {
  const context = groupHistory([
    { id: '1', role: 'user', blocks: [{ kind: 'text', text: 'password: 12345678' }] },
    { id: '2', author: 'A', role: 'assistant', blocks: [{ kind: 'text', text: 'task result' }] },
    { id: '3', role: 'assistant', error: true, blocks: [{ kind: 'text', text: 'failed' }] },
    { id: '4', role: 'user', blocks: [{ kind: 'text', text: 'x'.repeat(30000) }] },
  ])
  assert.ok(context.length < 16000)
  assert.deepEqual(JSON.parse(context).map((row: { author?: string }) => row.author), ['A', undefined])
})

test('group storage rejects duplicate members and missing leads', () => {
  const valid = { id: 'group:abc', name: 'Team', members: ['a', 'b'], lead: 'b' }
  const storage = { getItem: () => JSON.stringify([
    valid, { ...valid, members: ['b', 'b'] }, { ...valid, lead: 'c' }, { ...valid, id: 'agent:b' },
  ]) }
  assert.deepEqual(readGroups('test', storage), [valid])
})
