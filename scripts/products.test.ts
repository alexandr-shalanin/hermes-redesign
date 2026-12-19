import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseHtmlArtifacts, stripHtmlArtifactRule, withHtmlArtifactRule } from '../src/lib/artifacts'
import { productLinks, wantsProductLinks } from '../src/lib/products'
import { extractImageRefs } from '../src/lib/agentMedia'

const offer = {
  title: 'Телефон', url: 'https://market.example/item/7', price: '750 BYN',
  image: 'https://images.example/main.jpg',
  images: ['https://images.example/main.jpg', 'https://images.example/side.jpg'],
  details: { 'Память': '128 ГБ' },
}
const second = { ...offer, url: 'https://shop.example/goods/23', price: '239 €' }
const block = (rows: unknown[]) => ['```hermes-products', JSON.stringify(rows), '```'].join('\n')

test('a typed attachment can mix stores without duplicating listings or photos', () => {
  const parts = parseHtmlArtifacts('Подборка\n' + block([offer, second, offer]) + '\nКонец')
  assert.deepEqual(parts.map(p => p.kind), ['text', 'products', 'text'])
  const products = parts[1]
  assert.ok(products.kind === 'products')
  assert.equal(productLinks(products.items), offer.url + '\n\n' + second.url)
  assert.deepEqual(products.items[0].images, offer.images)
  assert.deepEqual(products.items[0].details, [['Память', '128 ГБ']])
  assert.equal(products.items[1].price, '239 €')
})

test('links, ordinary photos and examples in Markdown stay ordinary', () => {
  const photo = '![Телефон](' + offer.image + ')'
  const text = [photo, offer.url, '````md', block([offer]), '````', '```json', JSON.stringify([offer]), '```'].join('\n')
  assert.deepEqual(parseHtmlArtifacts(text), [{ kind: 'text', text }])
  const mixed = parseHtmlArtifacts(photo + '\n' + block([second]))
  assert.ok(mixed[0].kind === 'text')
  assert.equal(extractImageRefs(mixed[0].text).images[0].url, offer.image)
  assert.equal(mixed[1].kind, 'products')
})

test('explicit links-only requests win even if an agent sent cards', () => {
  for (const request of ['мне только ссылки', 'не карточки а прост ссылки', 'без карточек', 'ссылками', 'Links only', 'just URLs']) {
    assert.ok(wantsProductLinks(request), request)
    assert.deepEqual(parseHtmlArtifacts(block([offer, second]), wantsProductLinks(request)), [
      { kind: 'text', text: offer.url + '\n\n' + second.url },
    ])
  }
  for (const request of ['покажи мне карточки', 'не только ссылки, но и карточки', 'подбери телефон', 'не ссылки а карточки']) {
    assert.equal(wantsProductLinks(request), false, request)
  }
})

test('bad destinations are dropped and incomplete offers degrade to plain links', () => {
  const parts = parseHtmlArtifacts(block([
    { ...offer, url: 'javascript:alert(1)' },
    { ...offer, url: 'https://name:password@market.example/' },
    { ...offer, url: 'https://127.0.0.1/item' },
    { ...offer, image: 'file:///temp/x', images: ['https://localhost/photo'] },
    { ...second, price: '' },
  ]))
  assert.deepEqual(parts, [{ kind: 'text', text: offer.url + '\n\n' + second.url }])
  const malformed = parseHtmlArtifacts('```hermes-products\n[{"url":')
  assert.ok(malformed[0].kind === 'text' && !malformed[0].text.includes('{"url"'))
})

test('skill instructions stay out of user history and respect plain links', () => {
  const skill = readFileSync(new URL('../skills/product-cards/SKILL.md', import.meta.url), 'utf8')
  const prompt = withHtmlArtifactRule('Подбери телефон', skill)
  assert.match(prompt, /hermes-products/)
  assert.equal(stripHtmlArtifactRule(prompt), 'Подбери телефон')
  const links = withHtmlArtifactRule('только ссылки', skill)
  assert.doesNotMatch(links, /hermes-products/)
  assert.equal(stripHtmlArtifactRule(links), 'только ссылки')
})
