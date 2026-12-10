import type { ElementContent, Root } from 'hast'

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
