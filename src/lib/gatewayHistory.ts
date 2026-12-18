import type { HermesHistoryMessage } from './hermes'
import { stripHtmlArtifactRule } from './artifacts'

const HIDDEN_DISPLAY_KINDS = new Set([
  'hidden',
  'process_complete',
  'internal_notification',
  'async_delegation_complete',
  'auto_continue',
  'model_switch',
  'personality_switch',
])

const SYNTHETIC_NOTICE_PATTERNS = [
  /^\[IMPORTANT:\s*Background process\b/i,
  /^\[Background process\s+\S+\s+heartbeat #\d+\b/i,
  /^\[IMPORTANT:\s*\d+\s+background process results? arrived\b/i,
  /^\[IMPORTANT:\s*The user has invoked\b/i,
  /^\[ASYNC DELEGATION COMPLETE\b/i,
]

/** Gateway scaffolding rows (runtime notices, hidden turns) that must not
 *  appear as chat bubbles from the user. */
export function isHiddenGatewayMessage(
  message: Pick<HermesHistoryMessage, 'display_kind'>,
): boolean {
  const kind = message.display_kind
  return typeof kind === 'string' && HIDDEN_DISPLAY_KINDS.has(kind)
}

/** Older gateways omit display_kind, so recognize their status notices by text. */
export function isSyntheticUserNotice(text: string): boolean {
  const trimmed = text.trimStart()
  return SYNTHETIC_NOTICE_PATTERNS.some((pattern) => pattern.test(trimmed))
}

const OUT_OF_BAND_RE =
  /^\[OUT-OF-BAND USER MESSAGE[^\]]*\]([\s\S]*?)\[\/OUT-OF-BAND USER MESSAGE\]\s*$/i

/** Cross-platform messages arrive wrapped with gateway metadata. Keep only
 *  what the person actually wrote. */
export function cleanUserMessageText(
  message: Pick<HermesHistoryMessage, 'display_kind'>,
  text: string,
): string {
  const trimmed = stripHtmlArtifactRule(text.trim())
  if (
    message.display_kind !== 'steer' &&
    !/^\[OUT-OF-BAND USER MESSAGE\b/i.test(trimmed)
  ) {
    return trimmed
  }
  const match = OUT_OF_BAND_RE.exec(trimmed)
  if (!match) return trimmed
  let body = match[1]
  if (/^\s*Gateway message origin\b/i.test(body)) {
    const separator = body.indexOf('\n\n')
    body = separator === -1 ? '' : body.slice(separator + 2)
  }
  return stripHtmlArtifactRule(body.trim())
}
