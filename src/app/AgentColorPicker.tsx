import { uiText } from '../lib/language'
import { useState } from 'react'
import type { PointerEvent } from 'react'
import { Droplet, Sun } from 'lucide-react'
import { AGENT_MONO_COLOR, AGENT_SWATCHES, agentColorLabel } from './agentLook'

interface Tone {
  hue: number
  saturation: number
  brightness: number
}

function fromHex(color: string): Tone {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  const sector = !delta ? 0
    : max === r ? (g - b) / delta
    : max === g ? 2 + (b - r) / delta
    : 4 + (r - g) / delta
  return {
    hue: (sector * 60 + 360) % 360,
    saturation: max ? delta / max : 0,
    brightness: max,
  }
}

function toHex({ hue, saturation, brightness }: Tone) {
  const channels = [5, 3, 1].map(offset => {
    const k = (offset + hue / 60) % 6
    const value = brightness * (1 - saturation * Math.max(0, Math.min(k, 4 - k, 1)))
    return Math.round(255 * value).toString(16).padStart(2, '0')
  })
  return '#' + channels.join('')
}

interface AgentColorPickerProps {
  color: string
  onChange: (hex: string) => void
}

export function AgentColorPicker({ color, onChange }: AgentColorPickerProps) {
  const mono = color === AGENT_MONO_COLOR
  const hex = mono ? '#ffffff' : color.toLowerCase()
  // Keep the original hue at zero saturation and the wheel position at black.
  const [picked, setPicked] = useState(() => fromHex(hex))
  const tone = toHex(picked) === hex ? picked : fromHex(hex)
  const [draft, setDraft] = useState<string | null>(null)
  const angle = tone.hue * Math.PI / 180

  function change(next: Tone) {
    setPicked(next)
    const value = toHex(next)
    if (value !== color) onChange(value)
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width * 2 - 1
    const y = (event.clientY - rect.top) / rect.height * 2 - 1
    const distance = Math.hypot(x, y)
    change({
      ...tone,
      hue: distance < 0.01 ? tone.hue : (Math.atan2(y, x) * 180 / Math.PI + 360) % 360,
      saturation: Math.min(1, distance),
    })
  }

  function applyHex(value: string) {
    const digits = value.trim().replace(/^#/, '')
    if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(digits)) return
    const full = digits.length === 3 ? digits.replace(/./g, '$&$&') : digits
    change(fromHex('#' + full))
  }

  return (
    <div className="agent-palette" role="group" aria-label={uiText("Color")}>
      <div className="agent-tone">
        <div
          className="agent-wheel"
          role="slider"
          tabIndex={0}
          aria-label={uiText("Hue")}
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={Math.round(tone.hue)}
          aria-valuetext={`${Math.round(tone.hue)}°`}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary) return
            event.currentTarget.setPointerCapture(event.pointerId)
            move(event)
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event)
          }}
          onKeyDown={(event) => {
            const step = event.shiftKey ? 10 : 1
            const keys: Record<string, number> = {
              ArrowRight: tone.hue + step, ArrowUp: tone.hue + step,
              ArrowLeft: tone.hue - step, ArrowDown: tone.hue - step,
              Home: 0, End: 359,
            }
            if (!(event.key in keys)) return
            event.preventDefault()
            change({ ...tone, hue: (keys[event.key] + 360) % 360 })
          }}
        >
          <span
            className="agent-wheel-pin"
            style={{
              left: `${50 + 50 * tone.saturation * Math.cos(angle)}%`,
              top: `${50 + 50 * tone.saturation * Math.sin(angle)}%`,
              background: color,
            }}
          />
        </div>
        <div className="agent-tone-fields">
          <label className="agent-hex">
            <span style={{ background: color }} />
            <input
              aria-label={uiText("Hex color")}
              spellCheck={false}
              autoComplete="off"
              maxLength={7}
              value={draft ?? (mono ? 'Auto' : hex.toUpperCase())}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => {
                const value = event.currentTarget.value
                setDraft(value)
                if (/^#?[0-9a-f]{6}$/i.test(value)) applyHex(value)
              }}
              onBlur={() => {
                if (draft !== null) applyHex(draft)
                setDraft(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
                if (event.key === 'Escape') {
                  event.stopPropagation()
                  setDraft(null)
                  event.currentTarget.select()
                }
              }}
            />
          </label>
          {(['saturation', 'brightness'] as const).map(key => {
            const title = key === 'saturation' ? 'Saturation' : 'Brightness'
            const Icon = key === 'saturation' ? Droplet : Sun
            const start = toHex({ ...tone, [key]: 0 })
            const end = toHex({ ...tone, [key]: 1 })
            return (
              <label className="agent-tone-slider" key={key} title={title}>
                <Icon size={16} aria-hidden="true" />
                <input
                  type="range"
                  aria-label={title}
                  min={0}
                  max={100}
                  value={Math.round(tone[key] * 100)}
                  style={{ backgroundImage: `linear-gradient(to right, ${start}, ${end})` }}
                  onChange={event => change({ ...tone, [key]: event.currentTarget.valueAsNumber / 100 })}
                />
              </label>
            )
          })}
        </div>
      </div>
      <div className="agent-swatches">
        {AGENT_SWATCHES.map(option => (
          <button
            key={option}
            type="button"
            className="agent-color"
            style={{ background: option }}
            aria-label={`Color ${agentColorLabel(option)}`}
            title={agentColorLabel(option)}
            aria-pressed={color === option}
            onClick={() => onChange(option)}
          />
        ))}
      </div>
    </div>
  )
}
