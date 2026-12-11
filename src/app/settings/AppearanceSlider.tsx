import { useId } from 'react'

interface AppearanceSliderProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (value: number) => void
}

export function AppearanceSlider({ label, value, min, max, step = 1, unit = '%', onChange }: AppearanceSliderProps) {
  const id = useId()
  return (
    <div className="appearance-slider">
      <label htmlFor={id}>{label}</label>
      <span aria-hidden="true">{value}{unit}</span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={`${value}${unit}`}
        onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
      />
    </div>
  )
}
