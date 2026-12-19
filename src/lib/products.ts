export interface Product {
  title: string
  url: string
  price: string
  images: string[]
  brand: string
  seller: string
  summary: string
  description: string
  details: [string, string][]
}

export type ProductBlock = { kind: 'products'; items: Product[] }

export const PRODUCT_FENCE = /^ {0,3}(?:`{3,}|~{3,})[ \t]*hermes-products[ \t]*\r?$/im

export function wantsProductLinks(request: string): boolean {
  const text = request.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim()
  if (/(?:^| )(?:не только ссыл|не (?:просто )?ссыл[а-я]* а карточ|not just links|cards and links)/.test(text)) return false
  return [
    /(?:^| )(?:без карточ|не (?:надо |нужны |присылай |показывай )?карточ)/,
    /(?:^| )(?:только|просто?|одни|чисто|обычные|голые|простые) (?:мне )?(?:ссыл|линк|url)/,
    /^(?:(?:кинь|скинь|дай|пришли|покажи) (?:мне )?)?(?:ссылки|линки)$/,
    /ссылками|(?:ссылки|линки) а не карточ/,
    /\b(?:(?:only|just|plain) (?:the )?(?:links?|urls?)|(?:links?|urls?) only|(?:no|without) (?:product )?cards?)\b/,
  ].some(pattern => pattern.test(text))
}

export function productLinks(items: Product[]): string {
  return items.map(item => item.url).join('\n\n')
}

function field(value: unknown, limit = 160): string {
  return typeof value === 'string' ? value.trim().slice(0, limit) : ''
}

function publicUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > 4096 || !/^https:\/\//i.test(value)) return ''
  try {
    const url = new URL(value)
    const host = url.hostname.replace(/\.$/, '')
    if (url.username || url.password || !host.includes('.') ||
      /(?:\.(?:localhost|local|internal|home|lan)|\.\d+)$|^\[/i.test(host)) return ''
    return url.href
  } catch {
    return ''
  }
}

// Only called for an explicitly typed attachment. A missing photo or price
// degrades to a listing link, never an unrelated stock photo.
export function productParts(body: string, linksOnly = false): (ProductBlock | { kind: 'text'; text: string })[] {
  const items: Product[] = []
  const links: string[] = []
  const seen = new Set<string>()
  let rows: unknown
  try {
    if (body.length <= 256_000) rows = JSON.parse(body)
  } catch {
    // Don't expose the wire format in a broken or interrupted reply.
  }
  if (Array.isArray(rows)) {
    for (const row of rows.slice(0, 24)) {
      const url = publicUrl(row?.url)
      if (!url || seen.has(url)) continue
      seen.add(url)
      const title = field(row.title)
      const price = field(row.price, 60)
      const extra = Array.isArray(row.images) ? row.images : []
      const images = [...new Set([row.image, ...extra].map(publicUrl).filter(Boolean))].slice(0, 8)
      if (linksOnly || !images.length || !title || !price) {
        links.push(url)
        continue
      }
      const details: Product['details'] = []
      if (row.details && typeof row.details === 'object' && !Array.isArray(row.details)) {
        for (const [label, value] of Object.entries(row.details).slice(0, 16)) {
          if (field(label) && field(value)) details.push([field(label, 60), field(value, 300)])
        }
      }
      items.push({
        url, title, price, images, details,
        brand: field(row.brand), seller: field(row.seller),
        summary: field(row.summary, 300), description: field(row.description, 2500),
      })
    }
  }
  const parts: (ProductBlock | { kind: 'text'; text: string })[] = []
  if (items.length) parts.push({ kind: 'products', items })
  if (links.length) parts.push({ kind: 'text', text: links.join('\n\n') })
  if (!parts.length) parts.push({ kind: 'text', text: 'Не удалось прочитать подборку. Попросите агента прислать ссылки.' })
  return parts
}
