/**
 * Self-contained HTML pages that agents attach to a reply.
 *
 * The agent returns a complete document inside one ```html fence. The UI
 * lifts that fence out of the message bubble, shows a file-like card and
 * renders the page in the workspace viewer. The fence stays in the stored
 * reply, so history loads reproduce the same artifacts without server
 * changes.
 */

import { parseAgentMessage, type AgentMessage } from './agentMessages'
import { productParts, wantsProductLinks, type ProductBlock } from './products'

export interface HtmlArtifact {
  path?: string
  profile?: string
  sessionId?: string
  /** File-like name shown on the card, for example "AI automation brief.html". */
  name: string
  /** Human-readable page title from <title> or the first heading. */
  title: string
  /** Complete self-contained HTML document. */
  html: string
}

export type ArtifactTextPart =
  | ProductBlock
  | { kind: 'handoff'; message: AgentMessage }
  | { kind: 'text'; text: string }
  | { kind: 'artifact'; artifact: HtmlArtifact }

export const HTML_ARTIFACT_RULE_START = '[HERMES_DESKTOP_HTML_ARTIFACT_RULE]'
export const HTML_ARTIFACT_RULE_END = '[/HERMES_DESKTOP_HTML_ARTIFACT_RULE]'

/** Appended to agent prompts so every profile can produce HTML pages. */
export const HTML_ARTIFACT_RULE = [
  HTML_ARTIFACT_RULE_START,
  'Except for shopping offers and links-only requests, if the user asks for a report, brief, research summary, article, plan, comparison, guide or another structured deliverable, render it as one complete HTML page and append it at the very end of your final reply inside a single ```html fenced code block. Do not write it to a file and do not use any other artifact format.',
  'Put a short 2–4 sentence summary in the chat before the block. Start the document with <!DOCTYPE html>, include <meta charset="utf-8">, a responsive <meta name="viewport"> and a meaningful <title>. Return clean semantic HTML only: headings, paragraphs, lists, tables, blockquotes, links, and inline SVG when a diagram helps. Do not include <style> tags, style attributes, classes, custom fonts, colors, backgrounds, external libraries or assets — the desktop app renders the article in the same reading theme as the chat. Do not add commentary inside the block.',
  'When you send generated or saved images, put each image absolute path on its own line (or as MEDIA:<path>) in the reply; the desktop app renders them as pictures. A short 1–3 sentence caption appears under the pictures, while in a longer answer the pictures appear after the text.',
  HTML_ARTIFACT_RULE_END,
].join('\n')

const RULE_RE = /\[HERMES_DESKTOP_HTML_ARTIFACT_RULE\][\s\S]*?\[\/HERMES_DESKTOP_HTML_ARTIFACT_RULE\]\s*/g

export function withHtmlArtifactRule(text: string, productSkill = '', teamInstructions = ''): string {
  const skill = productSkill.replace(/^---\r?\n[\s\S]*?\n---\r?\n/, '').trim()
  const shopping = wantsProductLinks(text)
    ? 'Respect the requested plain link format. Check original shopping offers before sharing direct URLs. No cards, images or HTML.'
    : skill
  const instructions = [shopping, teamInstructions].filter(Boolean).join('\n')
  const rule = instructions
    ? HTML_ARTIFACT_RULE.replace(HTML_ARTIFACT_RULE_END, () => instructions + '\n' + HTML_ARTIFACT_RULE_END)
    : HTML_ARTIFACT_RULE
  return text ? text + '\n\n' + rule : rule
}

export function stripHtmlArtifactRule(text: string): string {
  return text.replace(RULE_RE, '').trim()
}

const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\n]*)$/
const ARTIFACT_LANG_RE = /^(?:html|htm|xhtml)(?:\s|$)/i

function closingFence(fence: string): RegExp {
  const char = fence[0] === '~' ? '~' : '`'
  return new RegExp(`^ {0,3}${char}{${fence.length},}[ \\t]*$`)
}

function looksLikeHtmlDocument(html: string): boolean {
  return /<!doctype\s+html|<html[\s>]|<body[\s>]/i.test(html)
}

function decodeEntities(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase()
    if (lower === 'amp') return '&'
    if (lower === 'lt') return '<'
    if (lower === 'gt') return '>'
    if (lower === 'quot') return '"'
    if (lower === 'apos' || lower === '#39') return "'"
    if (lower === 'nbsp') return ' '
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : match
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : match
    }
    return match
  })
}

function cleanText(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

function titleFromHtml(html: string): string {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]
  const heading = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1]
  return cleanText(title || heading || '').slice(0, 90)
}

function filenameFromInfo(info: string): string {
  const rest = info.replace(ARTIFACT_LANG_RE, '').trim()
  if (!rest) return ''
  const named = /(?:filename|file|name)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s]+))/i.exec(rest)
  const candidate = named?.[1] || named?.[2] || named?.[3]
    || (/^[^\s=]+\.(?:xhtml|html?)$/i.test(rest) ? rest : '')
  return candidate ? candidate.split(/[\\/]/).pop() || '' : ''
}

function sanitizeFilename(value: string): string {
  const cleaned = value
    .normalize('NFKC')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()
  const clipped = [...(cleaned || 'page')].slice(0, 64).join('').trim() || 'page'
  return /\.(?:xhtml|html?)$/i.test(clipped) ? clipped : `${clipped}.html`
}

function uniqueName(name: string, parts: ArtifactTextPart[]): string {
  const used = new Set(
    parts
      .filter((part): part is Extract<ArtifactTextPart, { kind: 'artifact' }> => part.kind === 'artifact')
      .map((part) => part.artifact.name.toLowerCase()),
  )
  if (!used.has(name.toLowerCase())) return name
  const ext = name.match(/\.(xhtml|html?)$/i)?.[0] ?? '.html'
  const base = name.slice(0, name.length - ext.length)
  for (let index = 2; ; index += 1) {
    const next = `${base}-${index}${ext}`
    if (!used.has(next.toLowerCase())) return next
  }
}

function buildArtifact(raw: string, info: string, existing: ArtifactTextPart[]): HtmlArtifact {
  const explicitFile = filenameFromInfo(info)
  const documentTitle = titleFromHtml(raw)
  const title = documentTitle
    || explicitFile.replace(/\.(?:xhtml|html?)$/i, '')
    || 'HTML page'
  const name = uniqueName(sanitizeFilename(explicitFile || title), existing)
  return { name, title, html: raw }
}

function rawDocument(text: string): string | null {
  const trimmed = text.trim()
  if (!/^(?:<!doctype\s+html|<html[\s>])/i.test(trimmed)) return null
  return /<\/html>\s*$/i.test(trimmed) ? trimmed : null
}

// Accept local paths in inline code, Markdown links and prose. Never turn
// the path portion of an ordinary web URL into a gateway file request.
const LOCAL_HTML = /\x60(?:file:\/\/)?(\/(?!\/)[^\x60\r\n?#<>]+?\.html?)\x60|\[[^\]]*\]\((?:file:\/\/)?(\/(?!\/)[^()\r\n?#<>]+?\.html?)\)|(?:^|(?<=[\s("'“]))(?:file:\/\/)?(\/(?!\/)[^\s\x60"'<>?#()]+?\.html?)(?=[.,;:!?)]?(?:\s|$)|["'”])/gi

export function htmlFilePath(value: unknown): string | undefined {
  if (typeof value !== 'string') return
  const path = value.replace(/^file:\/\//i, '')
  if (!/^\/(?!\/)[^?#<>\r\n\\]+\.html?$/i.test(path) || path.split('/').includes('..')) return
  return path
}

/** Split a reply into text and typed attachments, in original order. */
export function parseHtmlArtifacts(text: string, linksOnly = false): ArtifactTextPart[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  const raw = rawDocument(trimmed)
  if (raw) return [{ kind: 'artifact', artifact: buildArtifact(raw, 'html', []) }]
  const lines = text.split(/\r?\n/)
  const parts: ArtifactTextPart[] = []
  const buffer: string[] = []
  let changed = false

  const flushText = () => {
    const value = buffer.join('\n').trim()
    if (value) parts.push({ kind: 'text', text: value })
    buffer.length = 0
  }

  const seenPaths = new Set<string>()
  function addFile(path: string) {
    if (seenPaths.has(path)) return
    flushText()
    changed = true
    seenPaths.add(path)
    const name = path.split('/').pop() || 'File'
    parts.push({ kind: 'artifact', artifact: { name, title: name, path, html: '' } })
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const preview = /^\s*::preview\{\s*file\s*=\s*["'“](\/[^"'”\r\n]+)["'”]\s*\}\s*$/.exec(line)
    // Keep image tags in the existing inline gallery. Other MEDIA files
    // use the authenticated attachment viewer on demand.
    const media = /^\s*MEDIA:\s*["'<]?(\/[^<>"'\r\n]+?\.[a-z0-9]{1,12})[>"']?\s*$/i.exec(line)
    const file = preview ?? (media && !/\.(png|jpe?g|gif|webp|bmp|tiff?|svg)$/i.test(media[1]) ? media : null)
    if (file) {
      addFile(file[1])
      continue
    }
    const open = FENCE_OPEN_RE.exec(line)
    const fence = open?.[1]
    if (!fence) {
      const paths: string[] = []
      const caption = /^(?: {4}|\t)/.test(line) ? line : line.replace(LOCAL_HTML, (match, code, link, plain) => {
        const path = htmlFilePath(code || link || plain)
        if (!path) return match
        paths.push(path)
        return '`' + path.split('/').pop() + '`'
      })
      buffer.push(paths.length ? caption.replace(/(?:^\s*|(?:^|\s)(?:файл|file):\s*)`[^`]+\.html?`[.!]?\s*$/i, '') : line)
      paths.forEach(addFile)
      continue
    }
    const info = (open?.[2] ?? '').trim()
    const closeRe = closingFence(fence)
    const body: string[] = []
    let end = -1
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      if (closeRe.test(lines[cursor])) {
        end = cursor
        break
      }
      body.push(lines[cursor])
    }

    if (info.toLowerCase() === 'hermes-message') {
      changed = true
      flushText()
      const message = end >= 0 && !lines.slice(end + 1).some(line => line.trim()) &&
        parseAgentMessage(body.join('\n'))
      if (message) parts.push({ kind: 'handoff', message })
      else parts.push({ kind: 'text', text: 'Не удалось прочитать поручение. Сообщение не отправлено.' })
      index = end === -1 ? lines.length - 1 : end
      continue
    }

    if (info.toLowerCase() === 'hermes-products') {
      changed = true
      flushText()
      parts.push(...productParts(body.join('\n'), linksOnly))
      index = end === -1 ? lines.length - 1 : end
      continue
    }

    if (ARTIFACT_LANG_RE.test(info)) {
      const raw = body.join('\n').trim()
      if (looksLikeHtmlDocument(raw)) {
        changed = true
        flushText()
        parts.push({ kind: 'artifact', artifact: buildArtifact(raw, info, parts) })
        index = end === -1 ? lines.length - 1 : end
        continue
      }
    }

    // Leave every other fenced block untouched, including HTML snippets.
    const last = end === -1 ? lines.length - 1 : end
    for (let cursor = index; cursor <= last; cursor += 1) buffer.push(lines[cursor])
    index = last
  }
  flushText()

  if (changed) return parts

  return [{ kind: 'text', text: trimmed }]
}

/** Bridge injected into the sandboxed page so links open in the system browser. */
const ARTIFACT_BRIDGE = `<script>(function(){try{
function send(message){parent.postMessage(message,'*')}
document.addEventListener('click',function(event){
var target=event.target&&event.target.closest?event.target.closest('a[href]'):null;
if(!target)return;
var href=target.getAttribute('href')||'';
if(/^(https?:|mailto:|tel:)/i.test(href)){event.preventDefault();send({type:'hermes-artifact-link',href:href})}
},true);
document.addEventListener('keydown',function(event){
if(event.key==='Escape'){event.preventDefault();send({type:'hermes-artifact-close'})}
});
}catch(error){}})();</script>`

export interface ArtifactTheme {
  background: string
  text: string
  textMuted: string
  border: string
  borderStrong: string
  surface: string
  surfaceStrong: string
  fontMessage: string
  fontUi: string
  weightMessage: string
  weightHeading: string
  radiusSm: string
  radiusXs: string
  colorScheme: string
}

export const DEFAULT_ARTIFACT_THEME: ArtifactTheme = {
  background: '#232326',
  text: '#e8e2d4',
  textMuted: '#c6c0b2',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.14)',
  surface: '#2b2b2f',
  surfaceStrong: '#303035',
  fontMessage: 'Georgia, serif',
  fontUi: 'system-ui, sans-serif',
  weightMessage: '500',
  weightHeading: '650',
  radiusSm: '8px',
  radiusXs: '6px',
  colorScheme: 'dark',
}

/** Drop custom page CSS so the article uses the app's chat reading theme. */
function sanitizeArtifactHtml(html: string): string {
  return html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<link\b[^>]*>/gi, '')
    .replace(/<\/?font\b[^>]*>/gi, '')
    .replace(/\s(?:style|bgcolor|background|text|link|vlink|alink)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
}

function artifactThemeCss(theme: ArtifactTheme): string {
  return [
    '* { box-sizing: border-box; }',
    `html { background: ${theme.background}; color-scheme: ${theme.colorScheme}; }`,
    `body { margin: 0 auto; padding: 20px 24px 48px; max-width: 840px; min-height: 100vh; background: ${theme.background}; color: ${theme.text}; font-family: ${theme.fontUi}; font-size: 16px; font-weight: ${theme.weightMessage}; line-height: 1.65; overflow-wrap: anywhere; }`,
    'body > * { margin: 0; }',
    'body > * + * { margin-top: 14px; }',
    'body > :is(h1, h2, h3, h4, h5, h6) + :is(ul, ol), body > p + :is(ul, ol) { margin-top: 6px; }',
    'body :where(*) { font-family: inherit; }',
    'body :where(*:not(svg):not(svg *)) { color: inherit; background-color: transparent; box-shadow: none; }',
    'body h1 { font-size: 1.5em; }',
    `body :is(h1, h2, h3, h4, h5, h6) { font-weight: ${theme.weightHeading}; line-height: 1.35; }`,
    'body :is(h2, h3, h4, h5, h6) { font-size: 1.25em; }',
    'body :is(ul, ol) { padding-left: 1.45em; }',
    'body li + li { margin-top: 6px; }',
    `body blockquote { padding-left: 12px; border-left: 2px solid ${theme.borderStrong}; color: ${theme.textMuted}; }`,
    'body a { text-decoration: underline; text-underline-offset: 3px; }',
    `body :not(pre) > code { padding: 1px 5px; border-radius: ${theme.radiusXs}; background-color: ${theme.surface}; font-family: ${theme.fontUi}; font-size: 0.87em; }`,
    `body pre { padding: 12px; overflow-x: auto; border: 1px solid ${theme.border}; border-radius: ${theme.radiusSm}; background-color: ${theme.surface}; font-family: ${theme.fontUi}; font-size: 12px; line-height: 1.5; }`,
    'body pre code { padding: 0; background-color: transparent; }',
    'body table { width: 100%; border-collapse: collapse; font-size: 0.9375em; }',
    `body :is(th, td) { padding: 8px 12px; border: 1px solid ${theme.borderStrong}; text-align: left; }`,
    `body th { background-color: ${theme.surface}; font-weight: 600; }`,
    'body :is(img, svg, video, canvas) { max-width: 100%; height: auto; }',
    `body hr { border: 0; border-top: 1px solid ${theme.border}; }`,
  ].join('\n')
}

function injectHead(document: string, snippet: string): string {
  const headEnd = document.search(/<\/head\s*>/i)
  if (headEnd >= 0) return `${document.slice(0, headEnd)}${snippet}${document.slice(headEnd)}`
  const headOpen = /<head[^>]*>/i.exec(document)
  if (headOpen) {
    const at = headOpen.index + headOpen[0].length
    return `${document.slice(0, at)}${snippet}${document.slice(at)}`
  }
  const htmlOpen = /<html[^>]*>/i.exec(document)
  if (htmlOpen) {
    const at = htmlOpen.index + htmlOpen[0].length
    return `${document.slice(0, at)}<head>${snippet}</head>${document.slice(at)}`
  }
  return `<!DOCTYPE html><html><head>${snippet}</head><body>${document}</body></html>`
}

/** Build the srcdoc document rendered in the sandboxed artifact iframe. */
export function artifactDocument(html: string, theme: ArtifactTheme = DEFAULT_ARTIFACT_THEME): string {
  let document = sanitizeArtifactHtml(html)
  if (!/<html[\s>]/i.test(document)) {
    document = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>${document}</body></html>`
  }
  document = injectHead(document, `<style>${artifactThemeCss(theme)}</style>`)
  const lower = document.toLowerCase()
  const bodyEnd = lower.lastIndexOf('</body>')
  if (bodyEnd >= 0) {
    return `${document.slice(0, bodyEnd)}${ARTIFACT_BRIDGE}${document.slice(bodyEnd)}`
  }
  const htmlEnd = lower.lastIndexOf('</html>')
  if (htmlEnd >= 0) {
    return `${document.slice(0, htmlEnd)}${ARTIFACT_BRIDGE}${document.slice(htmlEnd)}`
  }
  return `${document}${ARTIFACT_BRIDGE}`
}
