/**
 * Plain-text preview for the agent sidebar. Chat messages keep their markdown
 * everywhere else; here formatting markers are dropped so the sidebar line
 * reads as plain text, including while a reply is still streaming.
 */
export function sidebarPreview(source: string | undefined | null): string {
  if (!source) return ''

  let text = source.replace(/\r\n?/g, '\n')

  // Fenced code blocks keep their contents, minus the fence lines.
  text = text.replace(/^[ \t]*(?:```|~~~)[^\n]*$/gm, '')

  // Images and links become their labels; autolinks keep the URL.
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  text = text.replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
  text = text.replace(/<((?:https?|mailto):[^>]+)>/gi, '$1')
  text = text.replace(/<\/?[a-zA-Z][^>]*>/g, '')

  // Table separators and cell dividers.
  text = text
    .split('\n')
    .filter((line) => !(/^[ \t|:-]+$/.test(line) && line.includes('-')))
    .join('\n')
  text = text.replace(/\|/g, ' ')

  // Line-level markers: headings, quotes, lists, horizontal rules.
  text = text
    .split('\n')
    .map((line) => {
      if (/^[ \t]*(?:[-*_][ \t]*){3,}$/.test(line)) return ''
      return line
        .replace(/^[ \t]*#{1,6}[ \t]*/, '')
        .replace(/^[ \t]*(?:>[ \t]?)+/, '')
        .replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/, '')
    })
    .join(' ')

  // Inline code ticks.
  text = text.replace(/`+/g, '')

  // Paired emphasis markers.
  text = text.replace(/\*\*\*([\s\S]*?)\*\*\*/g, '$1')
  text = text.replace(/\*\*([\s\S]*?)\*\*/g, '$1')
  text = text.replace(/\*([^*\n]+?)\*/g, '$1')
  text = text.replace(/(^|[\s(])___(?=\S)([\s\S]*?\S)___(?=$|[\s).,!?:;])/g, '$1$2')
  text = text.replace(/(^|[\s(])__(?=\S)([\s\S]*?\S)__(?=$|[\s).,!?:;])/g, '$1$2')
  text = text.replace(/(^|[\s(])_(?=\S)([^_\n]*?\S)_(?=$|[\s).,!?:;])/g, '$1$2')
  text = text.replace(/~~([\s\S]*?)~~/g, '$1')

  // Stray formatting symbols, including partial markers while streaming.
  text = text.replace(/[*~]/g, '')
  text = text.replace(/_{2,}/g, '')
  text = text.replace(/(^|\s)_+(?=\S)/g, '$1')
  text = text.replace(/(\S)_+(?=$|\s)/g, '$1')

  // Basic entities that markdown source may contain.
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")

  return text.replace(/\s+/g, ' ').trim()
}
