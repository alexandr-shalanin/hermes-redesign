import { textFromContent } from '../lib/hermes'
import type { HermesHistoryMessage } from '../lib/hermes'

export interface WorkspaceFile {
  path: string
  status: 'Updated' | 'Added' | 'Deleted'
  diff?: string
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function parseRecord(value: unknown) {
  if (typeof value !== 'string') return record(value)
  try {
    return record(JSON.parse(value))
  } catch {
    return {}
  }
}

function pathOf(value: unknown) {
  if (typeof value !== 'string') return ''
  const path = value.trim()
  return path && path !== '/dev/null' && !/[\r\n\0]/.test(path) ? path : ''
}

export function mergeWorkspaceFiles(files: WorkspaceFile[], changes: WorkspaceFile[]) {
  const byPath = new Map(files.map((file) => [file.path, file]))
  for (const change of changes) {
    byPath.delete(change.path)
    byPath.set(change.path, change)
  }
  return [...byPath.values()]
}

export function filesFromTool(payload: Record<string, unknown>): WorkspaceFile[] {
  const result = parseRecord(payload.result ?? payload.result_text)
  if (result.error || result.success === false || result.no_change === true) return []

  const diff = [payload.inline_diff, result.diff].find((value): value is string => typeof value === 'string' && Boolean(value.trim()))
    ?.slice(0, 100_000)
  const diffs = new Map<string, string>()
  if (diff) {
    for (const section of diff.split(/(?=^diff --git |^--- [^\n]+\n\+\+\+ )/m)) {
      const after = section.match(/^\+\+\+\s+([^\t\n]+)/m)?.[1]
      const before = section.match(/^---\s+([^\t\n]+)/m)?.[1]
      const path = pathOf(after === '/dev/null' ? before : after).replace(/^[ab]\//, '')
      if (path) diffs.set(path, section.trim())
    }
  }

  const files = new Map<string, WorkspaceFile>()
  const reported = [
    [result.files_modified, 'Updated'],
    [result.files_created, 'Added'],
    [result.files_deleted, 'Deleted'],
  ] as const
  for (const [paths, status] of reported) {
    if (!Array.isArray(paths)) continue
    for (const entry of paths) {
      const path = pathOf(entry)
      if (path) files.set(path, { path, status })
    }
  }

  const tool = typeof payload.name === 'string' ? payload.name : ''
  if (!files.size && /^(?:write_file|edit_file|patch|apply_patch)$/.test(tool)) {
    const args = parseRecord(payload.args)
    const path = pathOf(result.resolved_path) || pathOf(result.path) || pathOf(args.path)
    if (path && (result.success === true || typeof result.bytes_written === 'number' || diff)) {
      files.set(path, { path, status: 'Updated' })
    }
  }
  if (!files.size && diffs.size) {
    for (const path of diffs.keys()) files.set(path, { path, status: 'Updated' })
  }

  return [...files.values()].map((file) => {
    const normalized = file.path.replace(/\\/g, '/')
    const matchingDiff = [...diffs].find(([path]) => normalized === path || normalized.endsWith(`/${path}`))?.[1]
    return { ...file, diff: matchingDiff ?? (files.size === 1 ? diff : undefined) }
  })
}

export function filesFromHistory(messages: HermesHistoryMessage[]) {
  const calls = new Map<string, { name: unknown; args: unknown }>()
  const changes: WorkspaceFile[] = []
  for (const message of messages) {
    if (Array.isArray(message.tool_calls)) {
      for (const entry of message.tool_calls) {
        const call = record(entry)
        const details = record(call.function)
        if (typeof call.id === 'string') calls.set(call.id, { name: details.name, args: details.arguments })
      }
    }
    if (message.role === 'tool') {
      const call = message.tool_call_id ? calls.get(message.tool_call_id) : undefined
      changes.push(...filesFromTool({ name: message.tool_name ?? call?.name, args: call?.args, result: textFromContent(message.content) }))
    }
  }
  return mergeWorkspaceFiles([], changes)
}
