import { uiText } from '../lib/language'
import type { MascotLook } from '../mascot/mascot-types'
import { AgentPortrait } from './AgentPortrait'
import { Ban } from 'lucide-react'

const choices = [
  [undefined, 'None'], ['glasses', 'Round glasses'], ['shades', 'Sunglasses'],
  ['hat', 'Fedora'], ['crown', 'Crown'],
] as const

export function Accessories({ look, onChange }: { look: MascotLook; onChange: (look: MascotLook) => void }) {
  return <div className="accessories" role="group" aria-label={uiText("Accessories")}>
    {choices.map(([accessory, label]) => (
      <button key={label} type="button" title={uiText(label)} aria-label={uiText(label)}
        aria-pressed={look.accessory === accessory} onClick={() => onChange({ ...look, accessory })}>
        {accessory ? <AgentPortrait look={{ ...look, accessory }} size={42} thumbnail /> : <Ban size={18} />}
      </button>
    ))}
  </div>
}
