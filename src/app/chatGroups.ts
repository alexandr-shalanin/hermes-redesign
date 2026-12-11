import type { ToolCallSummary } from '../ui/Chat'
import { isMemoryTool } from '../ui/Chat'
import type { ChatMessage, MessageBlock } from './data'

export type ToolGroup =
  | { kind: 'memory'; tools: ToolCallSummary[] }
  | { kind: 'tool'; tool: ToolCallSummary }

export function groupToolCalls(tools: ToolCallSummary[]): ToolGroup[] {
  const groups: ToolGroup[] = []
  for (const tool of tools) {
    if (isMemoryTool(tool.name)) {
      const last = groups.at(-1)
      if (last?.kind === 'memory') last.tools.push(tool)
      else groups.push({ kind: 'memory', tools: [tool] })
      continue
    }
    groups.push({ kind: 'tool', tool })
  }
  return groups
}

/** One tool run per message: tool calls sit above the reply, text stays in the bubble. */
export function splitMessageParts(blocks: MessageBlock[]): {
  tools: ToolCallSummary[]
  content: Exclude<MessageBlock, { kind: 'tool' }>[]
} {
  const tools: ToolCallSummary[] = []
  const content: Exclude<MessageBlock, { kind: 'tool' }>[] = []
  for (const block of blocks) {
    if (block.kind === 'tool') tools.push(block)
    else content.push(block)
  }
  return { tools, content }
}

/** Tool-only assistant messages render as one quiet line, so fold them into
 *  the reply that follows and keep the activity next to the message. */
export function mergeToolOnlyMessages(messages: ChatMessage[]): ChatMessage[] {
  const merged: ChatMessage[] = []
  let carry: MessageBlock[] = []
  let carryId = ''
  let carryTime: string | undefined

  const flush = () => {
    if (!carry.length) return
    merged.push({ id: carryId || `tools-${merged.length}`, role: 'assistant', time: carryTime, blocks: carry })
    carry = []
  }

  for (const message of messages) {
    const toolOnly =
      message.role === 'assistant' &&
      message.blocks.length > 0 &&
      message.blocks.every((block) => block.kind === 'tool')

    if (toolOnly) {
      if (!carry.length) {
        carryId = message.id
        carryTime = message.time
      }
      carry = [...carry, ...message.blocks]
      continue
    }

    if (carry.length && message.role === 'assistant') {
      merged.push({ ...message, blocks: [...carry, ...message.blocks] })
      carry = []
      continue
    }

    flush()
    merged.push(message)
  }

  flush()
  return merged
}
