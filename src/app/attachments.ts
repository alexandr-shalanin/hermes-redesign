import type { ChatAttachment } from './data'

export interface ComposerPayload {
  text: string
  files: File[]
}

/**
 * The one place that decides whether a composer submission is sendable.
 * A file-only message is valid; empty text with no files is not.
 */
export function composerPayload(text: string, files: File[]): ComposerPayload | null {
  const next = text.trim()
  if (!next && !files.length) return null
  return { text: next, files }
}

/** Snapshot picked files for the optimistic user bubble. */
export function toChatAttachments(files: File[]): ChatAttachment[] {
  return files.map((file) => ({
    name: file.name,
    type: file.type,
    size: file.size,
    file,
  }))
}
