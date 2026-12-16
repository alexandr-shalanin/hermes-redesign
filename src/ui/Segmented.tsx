import { uiText } from '../lib/language'
interface SegmentedOption<T extends string> {
  value: T
  label: string
}

interface SegmentedProps<T extends string> {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  full?: boolean
}

/**
 * Equal-width segments with a sliding thumb. The thumb is positioned with
 * percentages, so no layout measurement is needed.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  full,
}: SegmentedProps<T>) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  )
  const width = `calc((100% - 6px) / ${options.length})`

  return (
    <div
      className={`seg${full ? ' seg-full' : ''}`}
      role="group"
      aria-label={label}
    >
      <span
        className="seg-thumb"
        aria-hidden="true"
        style={{ width, transform: `translateX(${index * 100}%)` }}
      />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="seg-item"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {uiText(option.label)}
        </button>
      ))}
    </div>
  )
}
