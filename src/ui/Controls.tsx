import { Check } from 'lucide-react'

interface SwitchProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  hideLabel?: boolean
}

export function Switch({ label, checked, onChange, disabled, hideLabel }: SwitchProps) {
  return (
    <label className="control-row">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="switch" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
      {hideLabel ? null : <span>{label}</span>}
    </label>
  )
}

interface CheckboxProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}

export function Checkbox({
  label,
  checked,
  onChange,
  disabled,
}: CheckboxProps) {
  return (
    <label className="control-row">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="check" aria-hidden="true">
        <Check size={12} strokeWidth={2.5} />
      </span>
      <span>{label}</span>
    </label>
  )
}

interface RadioProps {
  label: string
  name: string
  checked: boolean
  onChange: () => void
  disabled?: boolean
}

export function Radio({
  label,
  name,
  checked,
  onChange,
  disabled,
}: RadioProps) {
  return (
    <label className="control-row">
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
      <span className="radio" aria-hidden="true" />
      <span>{label}</span>
    </label>
  )
}
