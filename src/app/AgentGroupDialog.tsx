import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Trash2, X } from 'lucide-react'
import { Button } from '../ui/Button'
import { ConfirmDialog } from '../ui/Dialog'
import { AgentAvatar } from './AgentAvatar'
import { groupMembers, newGroupId, type AgentGroup } from './agentGroups'
import type { Agent } from './data'

export function AgentGroupDialog({ group, agents, busy, onClose, onSave, onDelete }: {
  busy?: boolean
  group?: AgentGroup
  agents: Agent[]
  onClose: () => void
  onSave: (group: AgentGroup) => void
  onDelete: (group: AgentGroup) => void
}) {
  const [name, setName] = useState(group?.name ?? '')
  const [selected, setSelected] = useState(() => group ? groupMembers(group, agents).map(agent => agent.id) : [])
  const [mode, setMode] = useState(group?.mode ?? 'normal')
  const [lead, setLead] = useState(group?.lead ?? '')
  const [confirm, setConfirm] = useState(false)
  const members = selected.filter(id => agents.some(agent => agent.id === id))
  const leader = members.includes(lead) ? lead : members[0]
  const valid = !busy && members.length >= 2 && !!name.trim()
  function move(index: number, offset: number) {
    const next = [...members]
    const [item] = next.splice(index, 1)
    next.splice(index + offset, 0, item)
    setSelected(next)
  }
  useEffect(() => {
    if (confirm) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [confirm, onClose])

  if (group && confirm) return <ConfirmDialog title={'Delete group' + ' «' + group.name + '»?'}
    confirmLabel={'Delete'} cancelLabel={'Cancel'}
    onConfirm={() => onDelete(group)} onCancel={() => setConfirm(false)}>
    {'This removes the group and its history on all synced devices. Agents and their personal chats will stay.'}
  </ConfirmDialog>

  const editor = <form className={group ? 'group-editor group-panel' : 'glass modal group-editor'}
      role={group ? 'complementary' : 'dialog'} aria-modal={group ? undefined : true} aria-labelledby="group-title"
      onSubmit={event => {
        event.preventDefault()
        if (valid) onSave({ id: group?.id ?? newGroupId(), name: name.trim(), members, lead: leader,
          ordered: !!group, mode })
      }}>
      <h2 className="modal-head t-h3" id="group-title">{group ? 'Group settings' : 'Create group'}
        {group && <button type="button" aria-label="Close settings" onClick={onClose}><X size={18}/></button>}
      </h2>
      <div className="modal-body">
        {group && <label htmlFor="group-name">Group name</label>}
        <input id="group-name" className="field" placeholder="Group name" aria-label="Group name"
          autoFocus value={name} onChange={event => setName(event.target.value)} maxLength={70} />
        <div className="mode-switch" role="group" aria-label="Group mode">
          {(['normal','discussion'] as const).map(value => <button key={value} type="button"
            aria-pressed={mode === value} onClick={() => setMode(value)}>{value === 'normal' ? 'Normal' : 'Discussion'}</button>)}
        </div>
        <p>{mode === 'normal' ? 'The lead answers and involves others only when needed. Assign roles in chat.' :
          'Everyone speaks in two rounds. The lead closes the discussion.'} Use @name to ask someone directly.</p>
        {group ? <>
          <strong>{mode === 'normal' ? 'Lead and helpers' : 'Task order'}</strong>
          <p>{mode === 'normal' ? 'The lead goes first. Selected helpers work in the order below.' : 'First to last. The lead always gives the final answer.'}</p>
          <div className="group-order">{members.map((id,index) => {
            const agent = agents.find(a => a.id === id)!
            return <div className="group-option" key={id}>
              <small>{index+1}</small><AgentAvatar agent={agent} size={26}/>
              <span title={agent.name}>{agent.name}</span>
              <button type="button" aria-pressed={leader === id} onClick={() => setLead(id)}
                aria-label={'Make ' + agent.name + ' lead'}>{leader === id ? 'Lead' : 'Set lead'}</button>
              <button type="button" onClick={() => move(index,-1)} disabled={!index} aria-label={'Move ' + agent.name + ' up'}><ArrowUp size={14}/></button>
              <button type="button" onClick={() => move(index,1)} disabled={index === members.length-1} aria-label={'Move ' + agent.name + ' down'}><ArrowDown size={14}/></button>
            </div>
          })}</div>
          <strong>Members · {members.length}</strong>
        </> : <p>Select at least two agents and choose a lead.</p>}
        <div className="group-options" role="group" aria-label="Choose agents" tabIndex={0}>
          {agents.map(agent => {
            const checked = members.includes(agent.id)
            return <div className="group-option" key={agent.id}>
              <label>
                <input type="checkbox" checked={checked} onChange={() => setSelected(checked
                  ? members.filter(id => id !== agent.id) : [...members, agent.id])} />
                <AgentAvatar agent={agent} size={30} />
                <span>{agent.name}{agent.role && <small>{agent.role}</small>}</span>
              </label>
              {!group && checked && <button type="button" aria-pressed={leader === agent.id}
                onClick={() => setLead(agent.id)}>{leader === agent.id ? 'Lead' : 'Make lead'}</button>}
            </div>
          })}
        </div>
        {agents.length < 2 && <p>Connect in Settings or use + in Chats to add another agent.</p>}
        <p>Participants receive the task, files and recent group messages. Each uses their personal agent memory.</p>
      </div>
      <div className="modal-foot">
        {group && <Button variant="ghost" size="sm" aria-label={'Delete group'}
          disabled={busy} title={'Delete group'} onClick={() => setConfirm(true)}><Trash2 size={16}/></Button>}
        <Button size="sm" variant="ghost" onClick={onClose}>{'Cancel'}</Button>
        <Button size="sm" variant="primary" type="submit" disabled={!valid}>{group ? 'Save' : 'Create'}</Button>
      </div>
    </form>
  if (group) return editor
  return <div className="modal-scrim" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose()
  }}>{editor}</div>
}
