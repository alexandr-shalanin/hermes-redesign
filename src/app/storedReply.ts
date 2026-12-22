import { cleanUserMessageText, isHiddenGatewayMessage, isSyntheticUserNotice } from '../lib/gatewayHistory'
import { textFromContent, type HermesHistoryMessage } from '../lib/hermes'

// A session can contain several turns, including consecutive identical prompts.
// Never pick an earlier answer or a progress message followed by tool activity.
export function storedReply(messages: HermesHistoryMessage[], prompt: string, since: number) {
  const expected = cleanUserMessageText({}, prompt)
  if (!expected || !since) return []
  let matched = false
  let complete = false
  const replies: string[] = []
  for (const message of messages) {
    if (isHiddenGatewayMessage(message)) continue
    const text = textFromContent(message.content).trim()
    if (message.role === 'user') {
      const input = cleanUserMessageText(message, text)
      if (!input || isSyntheticUserNotice(input)) continue
      if (matched && message.display_kind === 'steer') {
        complete = false
        continue
      }
      if (matched) break
      matched = (message.timestamp ?? 0) >= since - 3 && input === expected
    } else if (matched && message.role === 'assistant') {
      complete = Boolean(text) && !(Array.isArray(message.tool_calls) ? message.tool_calls.length : message.tool_calls)
      if (complete) replies.push(text)
    } else if (matched && message.role === 'tool') {
      complete = false
    }
  }
  return complete ? replies : []
}
