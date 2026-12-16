import type { CSSProperties } from 'react'
import { Check } from 'lucide-react'

interface ThemeChoiceProps {
  theme: string
  label: string
  swatches?: string[]
  style?: CSSProperties
  selected: boolean
  onSelect: () => void
}

export function ThemeChoice({ theme, label, swatches, style, selected, onSelect }: ThemeChoiceProps) {
  return (
    <button className="appearance-choice" type="button" aria-pressed={selected} title={label}
      aria-label={theme === 'command-98' ? `${label} Beta` : undefined} onClick={onSelect}>
      <span className="appearance-theme-sample" data-preview-theme={theme} style={style} aria-hidden="true">
        <span className="appearance-theme-type">Aa</span>
        {theme === 'command-98' && <span className="command-98-beta">BETA</span>}
        {swatches ? (
          <span className="appearance-swatches">
            {swatches.map((color, index) => (
              <span key={index} style={{ '--swatch': color } as CSSProperties} />
            ))}
          </span>
        ) : null}
      </span>
      <span className="appearance-choice-label">
        <span>{label}</span>
        {selected ? <Check size={16} aria-hidden="true" /> : null}
      </span>
    </button>
  )
}
