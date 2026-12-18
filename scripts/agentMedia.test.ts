import assert from 'node:assert/strict'
import { test } from 'node:test'
import { extractImageRefs, isShortImageCaption } from '../src/lib/agentMedia'
import { readGatewayImage } from '../src/lib/hermes'

test('extracts MEDIA tags and bare image paths from a reply', () => {
  const reply = [
    'Вот картинка — пользуйся.',
    'MEDIA:/home/hermes/.hermes/cache/scratch/chart.png',
    'Ещё одна: ~/.hermes/images/photo.jpg',
  ].join('\n')
  const result = extractImageRefs(reply)

  assert.equal(result.text, 'Вот картинка — пользуйся.\nЕщё одна:')
  assert.deepEqual(result.images.map((image) => image.path), [
    '/home/hermes/.hermes/cache/scratch/chart.png',
    '~/.hermes/images/photo.jpg',
  ])
})

test('extracts markdown images, HTML images and file URLs, ignoring code', () => {
  const reply = [
    'Text with ![alt](/tmp/a.png) and <img src="/tmp/b.webp" alt="b">.',
    '',
    'Inline `/tmp/ignored.png` stays.',
    '',
    '```',
    '/tmp/code-block.png',
    '```',
    '![file](file:///Users/me/Pictures/space%20cat.png)',
    'MEDIA:<~/cache/c.gif>',
  ].join('\n')
  const result = extractImageRefs(reply)

  assert.deepEqual(result.images.map((image) => image.path), [
    '/tmp/a.png',
    '/tmp/b.webp',
    '/Users/me/Pictures/space cat.png',
    '~/cache/c.gif',
  ])
  assert.match(result.text, /Inline `\/tmp\/ignored\.png` stays\./)
  assert.match(result.text, /\/tmp\/code-block\.png/)
  assert.ok(!result.text.includes('/tmp/a.png'))
})

test('keeps external markdown image URLs inline and deduplicates paths', () => {
  const result = extractImageRefs(
    '![x](https://example.com/pic.png) ![](https://example.com/pic.png)\n/media/a.png /media/a.png',
  )
  assert.equal(result.images.length, 2)
  assert.equal(result.images[0].url, 'https://example.com/pic.png')
  assert.equal(result.images[1].path, '/media/a.png')
})

test('classifies short image captions separately from long answers', () => {
  assert.equal(isShortImageCaption('Вот картинка — пользуйся.'), true)
  assert.equal(isShortImageCaption(''), true)
  assert.equal(isShortImageCaption('Первое предложение. Второе предложение. Третье.'), true)
  assert.equal(isShortImageCaption('Очень длинный ответ '.repeat(30)), false)
  assert.equal(isShortImageCaption('Раз.\n\nДва.\n\nТри.'), false)
})

test('readGatewayImage falls back to the fs bridge when /api/media refuses a path', async () => {
  const calls: string[] = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    calls.push(url)
    if (url.includes('/api/media')) {
      return new Response(JSON.stringify({ detail: 'Path outside media roots' }), { status: 403 })
    }
    if (url.includes('/api/fs/read-data-url')) {
      return new Response(JSON.stringify({ dataUrl: 'data:image/png;base64,AAAA' }), { status: 200 })
    }
    return new Response('not found', { status: 404 })
  }) as typeof fetch
  try {
    const result = await readGatewayImage({ url: 'http://gateway.test', token: 'secret' }, '/work/chart.png', 'agent')
    assert.equal(result, 'data:image/png;base64,AAAA')
    assert.ok(calls[0].includes('/api/media?'))
    assert.ok(calls[0].includes('profile=agent'))
    assert.ok(calls[1].includes('/api/fs/read-data-url?'))
  } finally {
    globalThis.fetch = originalFetch
  }
})
