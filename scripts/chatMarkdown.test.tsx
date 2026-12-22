import assert from 'node:assert/strict'
import React from 'react'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { registerHooks } from 'node:module'

// Node does not load the styles imported by the mention component.
const hook = registerHooks({
  load(url, context, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true }
    return next(url, context)
  },
})
const { default: ChatMarkdown } = await import('../src/app/ChatMarkdown')
hook.deregister()

test('short numeric answers stay in the message body instead of turning into list markers', () => {
  for (const text of ['24921.', '0.', '42)']) {
    const html = renderToStaticMarkup(<ChatMarkdown text={text} />)
    assert.ok(html.includes('<p>' + text + '</p>'))
    assert.doesNotMatch(html, /<ol/)
  }
})

test('real ordered lists keep the starting number and room for long markers', () => {
  const html = renderToStaticMarkup(<ChatMarkdown text={'24921. First\n24922. Second'} />)
  assert.match(html, /<ol start="24921"/)
  assert.match(html, /padding-inline-start:7ch/)
  assert.match(html, /<li>First<\/li>/)
})
