import { uiText } from '../lib/language'
import { useState } from 'react'
import { Brain, CheckCircle2, ChevronRight, Images, Pencil, SquareTerminal, Wrench } from 'lucide-react'
import { isMemoryTool, MemoryActivity, MemoryLine } from '../ui/Chat'
import type { ToolCallSummary } from '../ui/Chat'
import { groupToolCalls } from './chatGroups'

export function toolIcon(name: string) {
  if (isMemoryTool(name)) return Brain
  if (/(?:terminal|shell|command|execute|exec)/i.test(name)) return SquareTerminal
  if (/(?:image|vision|screenshot)/i.test(name)) return Images
  if (/(?:edit|patch|write|replace)/i.test(name)) return Pencil
  return Wrench
}

function toolLabel(name: string) {
  return name.replace(/[_-]+/g, ' ').trim() || 'tool'
}

/**
 * One quiet activity line for a whole turn. It tracks the tool currently
 * running and expands into the full list of calls on click.
 */
export function ToolRun({
  tools,
  activeTool,
}: {
  tools: ToolCallSummary[]
  activeTool?: string
}) {
  const [open, setOpen] = useState(false)

  if (!tools.length && !activeTool) return null

  const activeMemory = activeTool && isMemoryTool(activeTool) ? activeTool : undefined
  const allMemory = tools.length > 0 && tools.every((tool) => isMemoryTool(tool.name))
  const Icon = toolIcon(activeTool ?? tools.at(-1)?.name ?? '')
  const summary = activeTool
    ? activeMemory
      ? null
      : `Using ${toolLabel(activeTool)}…`
    : allMemory
      ? null
      : tools.length === 1
        ? toolLabel(tools[0].name)
        : `${tools.length} tool calls`

  return (
    <div className={`tool-run${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="tool-run-head"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <ChevronRight className="tool-run-chevron" size={16} strokeWidth={1.5} aria-hidden="true" />
        {activeMemory ? (
          <MemoryActivity name={activeMemory} />
        ) : allMemory && !activeTool ? (
          <MemoryLine tools={tools} />
        ) : (
          <>
            <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
            <span className="tool-run-label">{summary}</span>
          </>
        )}
      </button>

      {open ? (
        <div className="tool-run-list">
          {groupToolCalls(tools).map((group, index) => {
            if (group.kind === 'memory') {
              return <MemoryLine key={index} tools={group.tools} />
            }
            const ItemIcon = toolIcon(group.tool.name)
            return (
              <div className="tool-run-item" key={index}>
                <ItemIcon size={14} strokeWidth={1.6} aria-hidden="true" />
                <span className="tool-run-item-name">{toolLabel(group.tool.name)}</span>
                {group.tool.duration ? (
                  <span className="tool-run-item-meta tnum">{group.tool.duration}</span>
                ) : null}
                <CheckCircle2 className="tool-run-item-status" size={13} strokeWidth={1.6} aria-hidden="true" />
              </div>
            )
          })}
          {activeTool ? (
            activeMemory ? (
              <MemoryActivity name={activeMemory} />
            ) : (
              <div className="tool-run-item is-active">
                <Icon size={14} strokeWidth={1.6} aria-hidden="true" />
                <span className="tool-run-item-name">{toolLabel(activeTool)}</span>
                <span className="tool-run-item-meta">{uiText("running…")}</span>
              </div>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
