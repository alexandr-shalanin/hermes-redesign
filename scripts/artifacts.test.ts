import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  HTML_ARTIFACT_RULE,
  HTML_ARTIFACT_RULE_END,
  HTML_ARTIFACT_RULE_START,
  artifactDocument,
  parseHtmlArtifacts,
  stripHtmlArtifactRule,
  withHtmlArtifactRule,
} from '../src/lib/artifacts'
import { cleanUserMessageText } from '../src/lib/gatewayHistory'

test('a saved HTML file in a normal reply becomes a single preview card', () => {
  const path = '/root/.hermes/profiles/agent-123/cache/scratch/basketball-quiz.html'
  const reply = 'Готово. Файл: `' + path + '`.\n::preview{file="' + path + '"}'
  assert.deepEqual(parseHtmlArtifacts(reply), [
    { kind: 'text', text: 'Готово.' },
    { kind: 'artifact', artifact: { name: 'basketball-quiz.html', title: 'basketball-quiz.html', html: '', path } },
  ])
})

test('local HTML links, inline code and plain paths support spaces and punctuation', () => {
  const cards = parseHtmlArtifacts('[Открыть](file:///root/тест 1.html)\n`/root/тест 2.htm`\n/root/test.HTML.')
  assert.deepEqual(cards.flatMap(part => part.kind === 'artifact' ? [part.artifact.path] : []),
    ['/root/тест 1.html', '/root/тест 2.htm', '/root/test.HTML'])
})

test('web links and code examples never open a gateway file', () => {
  for (const text of ['https://site.test/a.html', '[link](https://site.test/a.html)', '//site.test/a.html',
    '/root/../x.html', '/root/x.html.bak', '    /root/a.html', '```sh\ncat /root/a.html\n```']) {
    assert.deepEqual(parseHtmlArtifacts(text), [{ kind: 'text', text: text.trim() }])
  }
})

const page = (title: string, body = '<h1>Report</h1>') =>
  `<!DOCTYPE html><html><head><title>${title}</title></head><body>${body}</body></html>`

test('lifts a fenced HTML document out of the reply text', () => {
  const reply = [
    'Вот краткий бриф по автоматизации.',
    '',
    '```html',
    page('AI Automation Brief', '<h1>Automation</h1><p>Details</p>'),
    '```',
  ].join('\n')

  const parts = parseHtmlArtifacts(reply)

  assert.equal(parts.length, 2)
  assert.deepEqual(parts[0], { kind: 'text', text: 'Вот краткий бриф по автоматизации.' })
  assert.equal(parts[1].kind, 'artifact')
  if (parts[1].kind !== 'artifact') return
  assert.equal(parts[1].artifact.title, 'AI Automation Brief')
  assert.equal(parts[1].artifact.name, 'AI Automation Brief.html')
  assert.match(parts[1].artifact.html, /<!DOCTYPE html>/)
})

test('keeps ordinary HTML snippets in the chat instead of turning them into pages', () => {
  const reply = [
    'Пример разметки:',
    '',
    '```html',
    '<div class="card">Hello</div>',
    '```',
  ].join('\n')

  assert.deepEqual(parseHtmlArtifacts(reply), [{
    kind: 'text',
    text: reply,
  }])
})

test('reads an explicit filename from the fence info string', () => {
  const reply = [
    'Готово.',
    '',
    '```html filename="research/brief.html"',
    page('Long Research Title'),
    '```',
  ].join('\n')

  const artifact = parseHtmlArtifacts(reply).find((part) => part.kind === 'artifact')
  assert.ok(artifact && artifact.kind === 'artifact')
  assert.equal(artifact.artifact.name, 'brief.html')
  assert.equal(artifact.artifact.title, 'Long Research Title')
})

test('accepts a raw full HTML document and deduplicates names', () => {
  const raw = parseHtmlArtifacts(page('Raw Page', '<h1>Raw</h1>'))
  assert.equal(raw.length, 1)
  assert.ok(raw[0].kind === 'artifact')

  const reply = [
    '```html',
    page('Same title'),
    '```',
    '```html',
    page('Same title'),
    '```',
  ].join('\n')
  const artifacts = parseHtmlArtifacts(reply).filter((part) => part.kind === 'artifact')
  assert.deepEqual(
    artifacts.map((part) => part.kind === 'artifact' ? part.artifact.name : ''),
    ['Same title.html', 'Same title-2.html'],
  )
})

test('wraps the prompt rule and strips it from stored user messages', () => {
  const wrapped = withHtmlArtifactRule('Сделай ресерч по автоматизации')
  assert.ok(wrapped.startsWith('Сделай ресерч по автоматизации'))
  assert.ok(wrapped.includes(HTML_ARTIFACT_RULE))
  assert.ok(wrapped.includes(HTML_ARTIFACT_RULE_START))
  assert.ok(wrapped.includes(HTML_ARTIFACT_RULE_END))
  assert.equal(stripHtmlArtifactRule(wrapped), 'Сделай ресерч по автоматизации')
  assert.equal(
    cleanUserMessageText({ display_kind: null }, wrapped),
    'Сделай ресерч по автоматизации',
  )
})

test('builds a sandbox bridge document for the viewer', () => {
  const full = artifactDocument(page('Page', '<p>Hi</p>'))
  assert.match(full, /<\/p><script>/)
  assert.match(full, /hermes-artifact-link/)
  assert.match(full, /hermes-artifact-close/)

  const fragment = artifactDocument('<h1>Fragment</h1>')
  assert.match(fragment, /^<!DOCTYPE html>/)
  assert.match(fragment, /<h1>Fragment<\/h1><script>/)
})


test('strips custom page styling and applies the chat reading theme', () => {
  const html = [
    '<!DOCTYPE html><html><head><style>body{background:#faf8f3;font-family:Georgia}</style>',
    '<link rel="stylesheet" href="https://example.com/bad.css"></head>',
    '<body style="font-family: BadFont; background: #fff">',
    '<font face="Comic Sans"><h1 style="color: red">Styled</h1></font>',
    '</body></html>',
  ].join('')
  const doc = artifactDocument(html, {
    background: '#101010',
    text: '#f0f0f0',
    textMuted: '#a0a0a0',
    border: 'rgba(255,255,255,.1)',
    borderStrong: 'rgba(255,255,255,.2)',
    surface: '#202020',
    surfaceStrong: '#303030',
    fontMessage: 'AppSerif',
    fontUi: 'AppSans',
    weightMessage: '500',
    weightHeading: '650',
    radiusSm: '8px',
    radiusXs: '6px',
    colorScheme: 'dark',
  })

  assert.ok(!doc.includes('#faf8f3'))
  assert.ok(!doc.includes('BadFont'))
  assert.ok(!doc.includes('Comic Sans'))
  assert.ok(!doc.includes('bad.css'))
  assert.ok(!doc.includes('color: red'))
  assert.match(doc, /background: #101010/)
  assert.match(doc, /font-family: AppSans/)
  assert.match(doc, /font-size: 16px/)
})

test('preview file directives become cards between paragraphs', () => {
  const parts=parseHtmlArtifacts('Before\n::preview{file="/root/cat-demo.html"}\nAfter')
  assert.deepEqual(parts.map(p=>p.kind),['text','artifact','text'])
  assert.equal(parts[1].kind==='artifact' && parts[1].artifact.name,'cat-demo.html')
})

test('gateway video cards keep captions, code and image handling', () => {
  const parts=parseHtmlArtifacts('Before\nMEDIA:/root/anim/kotyonok-i-myachik.mp4\nAfter')
  assert.deepEqual(parts.map(p=>p.kind),['text','artifact','text'])
  assert.equal(parts[1].kind==='artifact' && parts[1].artifact.path,'/root/anim/kotyonok-i-myachik.mp4')
  assert.equal(parseHtmlArtifacts('MEDIA:/root/pic.png')[0].kind,'text')
  assert.equal(parseHtmlArtifacts('MEDIA:"/root/a b.pdf"')[0].kind,'artifact')
})
