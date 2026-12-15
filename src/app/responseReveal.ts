import type { ElementContent, Root } from 'hast'

let graphemes: Intl.Segmenter | undefined

// After the opening wave, reveal whole words to keep long streams inexpensive.
export function waveReveal() {
  if (!Intl.Segmenter) return responseReveal()
  const segmenter = graphemes ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  return (tree: Root) => {
    let order = 0
    function part(value: string): ElementContent {
      if (!value.trim()) return { type: 'text', value }
      const delay = Math.min(order * 26, 270 + order * 4, 540)
      order++
      return {
        type: 'element',
        tagName: 'span',
        properties: { className: ['atlantic-letter'], style: `--wave-delay:${delay}ms` },
        children: [{ type: 'text', value }],
      }
    }

    function reveal(children: ElementContent[]): ElementContent[] {
      return children.flatMap((child): ElementContent[] => {
        if (child.type === 'element') {
          if (!['pre', 'code', 'kbd'].includes(child.tagName)) child.children = reveal(child.children)
          return [child]
        }
        if (child.type !== 'text') return [child]
        const out: ElementContent[] = []
        let offset = 0
        if (order < 120) {
          for (const { segment } of segmenter.segment(child.value)) {
            out.push(part(segment))
            offset += segment.length
            if (order === 120) break
          }
        }
        for (const word of child.value.slice(offset).matchAll(/\s+|\S+/gu)) {
          out.push(part(word[0]))
        }
        return out
      })
    }
    for (const block of tree.children) {
      if (block.type === 'element' && block.tagName !== 'pre') block.children = reveal(block.children)
    }
  }
}

// Keep existing words in sibling order so extending a text node reuses the visible spans.
export function responseReveal() {
  return (tree: Root) => {
    function reveal(children: ElementContent[]) {
      let wordIndex = 0
      return children.flatMap((child): ElementContent[] => {
        if (child.type === 'element') {
          if (child.tagName !== 'pre') child.children = reveal(child.children)
          return [child]
        }
        if (child.type !== 'text') return [child]
        return Array.from(child.value.matchAll(/\s+|\S+/gu), (part): ElementContent => {
          if (!part[0].trim()) return { type: 'text', value: part[0] }
          return {
            type: 'element',
            tagName: 'span',
            properties: {
              className: ['reveal-word'],
              dataRevealOffset: (child.position?.start.offset ?? 0) + part.index,
              style: `--reveal-order:${Math.min(Math.floor(wordIndex++ / 2), 8)}`,
            },
            children: [{ type: 'text', value: part[0] }],
          }
        })
      })
    }

    for (const child of tree.children) {
      if (child.type === 'element' && child.tagName !== 'pre') child.children = reveal(child.children)
    }
  }
}
