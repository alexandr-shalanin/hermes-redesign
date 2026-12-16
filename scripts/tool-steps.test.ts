import test from 'node:test'
import assert from 'node:assert/strict'
import { recordStep, slowAfter } from '../src/lib/toolSteps'

test('parallel tools keep independent times and report failures without leaking command arguments', () => {
  const a = { name: 'terminal', tool_id: 'a', args: { command: '/bin/python3 secret.py' } }
  const b = { name: 'terminal', tool_id: 'b', args: { command: 'secret.exe' } }
  let steps = recordStep([], 'tool.start', a, 1000)
  steps = recordStep(steps, 'tool.start', b, 1500)
  steps = recordStep(steps, 'tool.progress', { ...a, percent: 42 }, 25000)
  steps = recordStep(steps, 'tool.complete', { ...b, result: { exit_code: 1 } }, 3500)
  assert.equal(steps[0].start, 1000)
  assert.equal(steps[0].detail, 'python3')
  assert.equal(steps[1].seconds, 2)
  assert.equal(steps[1].failure, 'Command failed')
  steps = recordStep(steps, 'tool.complete', { ...a, result_text: 'ModuleNotFoundError: secret' }, 32000)
  assert.equal(steps[0].failure, 'Missing Python module')
  assert.equal(steps[0].seconds, 31)
  assert.doesNotMatch(JSON.stringify(steps), /secret/)
  const success = recordStep([], 'tool.complete', { ...a, result: { exit_code: 0, output: 'timed out' } }, 0)
  assert.equal(success[0].failure, undefined)
})

test('progress warns on a slow command but never during a stop', async () => {
  Object.defineProperty(globalThis, 'document', { value: { documentElement: { lang: 'en' } } })
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { TurnProgress } = await import('../src/app/TurnProgress')
  const startedAt = performance.now() - slowAfter - 1000
  const steps = recordStep([], 'tool.start', { name: 'terminal' }, startedAt)
  const render = (stage: string) => renderToStaticMarkup(createElement(TurnProgress,
    { run: { stage, startedAt, steps } as import('../src/app/data').ChatRun }))
  assert.match(render('Using tool'), /over 30 seconds/)
  assert.doesNotMatch(render('Stopping'), /over 30 seconds/)
})
