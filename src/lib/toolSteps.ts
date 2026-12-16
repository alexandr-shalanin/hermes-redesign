export type Step = {
  id: string
  name: string
  detail?: string
  start: number
  seconds?: number
  percent?: number
  failure?: string
}

export const slowAfter = 30_000

// Never surface raw shell arguments, tool output, environment variables or URLs.
function describe(payload: Record<string, unknown>) {
  const args = payload.args as Record<string, unknown> | undefined
  if (payload.name === 'terminal' && typeof args?.command === 'string') {
    const exe = args.command.trim().split(/\s/)[0].split(/[\\/]/).at(-1)
    if (exe && /^(?:python[\d.]*|node|npm|npx|git|curl|wget|bash|sh|pwsh|powershell|pip\d*|cargo|rg|ls|cat|ffmpeg)(?:\.exe)?$/i.test(exe)) return exe
  }
  if (typeof args?.action === 'string' && /^(list|create|get|update|delete|pause|resume|run|read|write|search|open|edit|patch|check)$/.test(args.action)) return args.action
}

function failureOf(payload: Record<string, unknown>) {
  const result = payload.result as Record<string, unknown> | undefined
  const exit = result?.exit_code
  if ((exit === 0 || result?.success === true) && !result?.error && !payload.error && payload.success !== false) return
  const text = [result?.error, result?.output, payload.summary, payload.result_text, payload.result]
    .filter(x => typeof x === 'string').join(' ')
  if (/ModuleNotFoundError/.test(text)) return 'Missing Python module'
  if (/requires a 'name'|needs a 'name'|invalid_params/.test(text)) return 'Invalid tool parameters'
  if (/timed out|timeout exceeded/i.test(text)) return 'Timed out'
  if (typeof exit === 'number' && exit !== 0) return 'Command failed'
  if (result?.success === false || result?.error || payload.error || payload.success === false) return 'Tool error'
}

export function recordStep(steps: Step[] = [], type: string, payload: Record<string, unknown>, now: number): Step[] {
  const name = typeof payload.name === 'string' && /^[\w.:-]{1,70}$/.test(payload.name) ? payload.name : 'tool'
  const id = typeof payload.tool_id === 'string' && payload.tool_id ? payload.tool_id : undefined
  const index = steps.findIndex(step => id ? step.id === id : step.name === name && step.seconds === undefined)
  const previous = steps[index]
  if (previous?.seconds !== undefined) return steps
  const step: Step = previous ? { ...previous } : { id: id ?? String(steps.length), start: now, name, detail: describe(payload) }
  if (type === 'tool.complete') {
    step.seconds = typeof payload.duration_s === 'number' ? Math.max(0, payload.duration_s) : (now - step.start) / 1000
    step.failure = failureOf(payload)
  } else if (typeof payload.percent === 'number') {
    step.percent = Math.min(100, Math.max(0, payload.percent))
  }
  if (index < 0) return [...steps, step]
  return steps.map((old, i) => i === index ? step : old)
}
