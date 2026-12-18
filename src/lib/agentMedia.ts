/**
 * Agent-written images that Hermes includes as file paths in a reply.
 *
 * Hermes gateway conventions: absolute/home paths ending in an image
 * extension, `MEDIA:<path>` tags, markdown images and <img src>. The gateway
 * strips them before showing the text on messaging platforms; this parser
 * does the same for chat bubbles and hands the paths to the image loader.
 */

export interface AgentImage {
  /** Local gateway path, or the original URL for inline images. */
  path: string
  /** Direct URL/data URL that needs no gateway fetch. */
  url?: string
  alt?: string
}

export interface ExtractedImages {
  text: string
  images: AgentImage[]
}

const IMAGE_EXT = 'png|jpe?g|gif|webp|bmp|tiff?|svg'
const IMAGE_EXT_RE = new RegExp(`\\.(?:${IMAGE_EXT})$`, 'i')
const MD_IMAGE_RE = /!\[([^\]]*)\]\(([^)\n]+)\)/g
const HTML_IMAGE_RE = /<img\b[^>]*>/gi
const IMG_SRC_RE = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i
const IMG_ALT_RE = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i
const MEDIA_RE = new RegExp(
  'MEDIA:\\s*(?:<([^>]+)>|"([^"]+)"|\'([^\']+)\'|([^\\s<>()"\']+?\\.(?:' + IMAGE_EXT + ')))(?=$|[\\s.,;:!?\\]})"\'])',
  'gi',
)
const BARE_PATH_RE = new RegExp(
  '(^|[\\s("\'\\[<])((?:[A-Za-z]:[\\\\/]|~?/)[^\\s<>"\'`()]+?\\.(?:' + IMAGE_EXT + '))(?=$|[\\s.,;:!?\\]})"\'`])',
  'gim',
)
const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})/
const FENCE_CLOSE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/
const INLINE_CODE_RE = /(`+[^`\n]*`+)/g

function hasImageExtension(value: string): boolean {
  return IMAGE_EXT_RE.test(value.replace(/[?#].*$/, ''))
}

function fileUrlToPath(value: string): string {
  try {
    const url = new URL(value)
    let pathname = decodeURIComponent(url.pathname)
    if (/^\/[A-Za-z]:\//.test(pathname)) pathname = pathname.slice(1)
    return pathname
  } catch {
    return value.replace(/^file:\/\//i, '')
  }
}

function decodeLocalPath(value: string): string {
  if (!value.includes('%')) return value
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function parseTarget(raw: string, alt?: string): AgentImage | null {
  let value = raw.trim()
  if (!value) return null
  if ((value.startsWith('<') && value.endsWith('>')) || (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1).trim()
  } else {
    value = value.replace(/\s+["'][^"']*["']\s*$/, '').trim()
  }
  if (!value) return null

  if (/^data:image\//i.test(value)) return { path: value, url: value, ...(alt ? { alt } : {}) }
  if (/^https?:\/\//i.test(value)) return { path: value, url: value, ...(alt ? { alt } : {}) }
  if (/^file:\/\//i.test(value)) value = fileUrlToPath(value)
  if (!hasImageExtension(value)) return null
  if (!/^(?:[A-Za-z]:[\\/]|~?\/)/.test(value)) return null
  return { path: decodeLocalPath(value), ...(alt ? { alt } : {}) }
}

function parseHtmlImage(tag: string): AgentImage | null {
  const src = IMG_SRC_RE.exec(tag)
  if (!src) return null
  const url = src[1] ?? src[2] ?? src[3] ?? ''
  const alt = IMG_ALT_RE.exec(tag)
  return parseTarget(url, alt?.[1] ?? alt?.[2] ?? alt?.[3] ?? undefined)
}

function processSegment(
  segment: string,
  images: AgentImage[],
  seen: Set<string>,
): { value: string; changed: boolean } {
  let changed = false
  const add = (image: AgentImage | null): boolean => {
    if (!image) return false
    changed = true
    const key = image.url ?? image.path
    if (!seen.has(key)) {
      seen.add(key)
      images.push(image)
    }
    return true
  }

  let value = segment.replace(MD_IMAGE_RE, (match, alt: string, target: string) => {
    const image = parseTarget(target, alt || undefined)
    return image && add(image) ? '' : match
  })
  value = value.replace(HTML_IMAGE_RE, (match) => {
    const image = parseHtmlImage(match)
    return image && add(image) ? '' : match
  })
  value = value.replace(MEDIA_RE, (match, angle?: string, dquote?: string, squote?: string, plain?: string) => {
    const candidate = angle ?? dquote ?? squote ?? plain ?? ''
    const image = parseTarget(candidate)
    return image && add(image) ? '' : match
  })
  value = value.replace(BARE_PATH_RE, (match, prefix: string, path: string) => {
    const image = parseTarget(path)
    return image && add(image) ? prefix : match
  })

  if (changed) {
    value = value.replace(/\(\s*\)|\[\s*\]|<\s*>/g, '')
    if (/^[\s\-–—:•*]+$/.test(value)) value = ''
  }
  return { value, changed }
}

function processLine(line: string, images: AgentImage[], seen: Set<string>): string {
  const parts = line.split(INLINE_CODE_RE)
  let changed = false
  const next = parts.map((part) => {
    if (/^`+[^`]*`+$/.test(part)) return part
    const result = processSegment(part, images, seen)
    if (result.changed) changed = true
    return result.value
  }).join('')
  return changed ? next.replace(/[ \t]+$/, '') : line
}

/** Remove image references from reply prose and collect the image list. */
export function extractImageRefs(text: string): ExtractedImages {
  if (!text.trim()) return { text: '', images: [] }
  const images: AgentImage[] = []
  const seen = new Set<string>()
  const lines = text.split(/\r?\n/)
  const output: string[] = []
  let fence: { char: string; length: number } | null = null
  let changed = false

  for (const line of lines) {
    if (fence) {
      output.push(line)
      const close = FENCE_CLOSE_RE.exec(line)
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) fence = null
      continue
    }
    const open = FENCE_OPEN_RE.exec(line)
    if (open) {
      fence = { char: open[1][0], length: open[1].length }
      output.push(line)
      continue
    }
    const before = images.length
    const next = processLine(line, images, seen)
    if (next !== line || images.length > before) changed = true
    if (next === '' && line.trim() !== '') continue
    output.push(next)
  }

  if (!changed) return { text: text.trim(), images: [] }
  const cleaned = output.join('\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return { text: cleaned, images }
}

/** Short replies with images read as a media caption above the text (Telegram style). */
export function isShortImageCaption(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return true
  if (trimmed.length > 320) return false
  const paragraphs = trimmed.split(/\n\s*\n/).filter((part) => part.trim())
  if (paragraphs.length > 2) return false
  const sentences = trimmed.split(/[.!?…]+(?:\s+|$)/u).filter((part) => part.trim()).length
  return sentences <= 3
}
