import type { ToolCallSummary } from '../ui/Chat'
import { isMemoryTool } from '../ui/Chat'
import { productLinks } from '../lib/products'
import type { HtmlArtifact } from '../lib/artifacts'
import type { ChatMessage, MessageBlock } from './data'

export type ToolGroup =
  | { kind: 'memory'; tools: ToolCallSummary[] }
  | { kind: 'tool'; tool: ToolCallSummary }

export type ChatToolBlock = Extract<MessageBlock, { kind: 'tool' }>

/** A piece of one assistant reply, in the order the model produced it. */
export type MessageSegment =
  | { kind: 'activity'; tools: ChatToolBlock[]; activeTool?: string }
  | { kind: 'text'; text: string }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'artifact'; artifact: HtmlArtifact }
  | { kind: 'user'; message: ChatMessage }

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

/**
 * Split a reply into ordered segments. Tool runs stay where they happened,
 * so the UI can freeze an activity line and start the next one after text.
 */
export function messageSegments(blocks: MessageBlock[]): MessageSegment[] {
  const segments: MessageSegment[] = []
  let tools: ChatToolBlock[] = []
  let text = ''

  const flushTools = () => {
    if (!tools.length) return
    segments.push({ kind: 'activity', tools })
    tools = []
  }
  const flushText = () => {
    if (!text) return
    segments.push({ kind: 'text', text })
    text = ''
  }

  for (const block of blocks) {
    if (block.kind === 'tool') {
      flushText()
      tools.push(block)
      continue
    }
    if (block.kind === 'text') {
      flushTools()
      text = text ? `${text}\n\n${block.text}` : block.text
      continue
    }
    flushTools()
    flushText()
    if (block.kind === 'products') {
      segments.push({ kind: 'text', text: productLinks(block.items) })
      continue
    }
    if (block.kind === 'artifact') {
      segments.push({ kind: 'artifact', artifact: block.artifact })
      continue
    }
    segments.push({ kind: 'code', language: block.language, code: block.code })
  }

  flushTools()
  flushText()
  return segments
}

/** A stored assistant fragment lists its text before the tool calls it made.
 *  Put the activity first so the reply reads: activity, then its text. */
function activityFirst(blocks: MessageBlock[]): MessageBlock[] {
  const tools: MessageBlock[] = []
  const content: MessageBlock[] = []
  for (const block of blocks) {
    if (block.kind === 'tool') tools.push(block)
    else content.push(block)
  }
  return [...tools, ...content]
}

/** Tool calls used to be emitted as separate assistant messages. Fold every
 *  consecutive assistant fragment of one turn into a single reply so the
 *  activity and the text read as one message, in order. */
export function mergeAssistantMessages(messages: ChatMessage[]): ChatMessage[] {
  const merged: ChatMessage[] = []

  for (const message of messages) {
    if (message.role !== 'assistant') {
      merged.push(message)
      continue
    }

    const next = message.error
      ? message
      : { ...message, blocks: activityFirst(message.blocks) }
    const previous = merged.at(-1)

    if (previous?.role === 'assistant' && !previous.error && !next.error && !previous.call && !next.call) {
      merged[merged.length - 1] = {
        ...previous,
        blocks: [...previous.blocks, ...next.blocks],
        time: previous.time ?? next.time,
        run: next.run ?? previous.run,
      }
      continue
    }
    merged.push(next)
  }

  return merged
}
