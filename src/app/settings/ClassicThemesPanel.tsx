import { useState } from 'react'
import type { CSSProperties } from 'react'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { classicThemeStyle, randomThemeColor } from '../../lib/classicTheme'
import type { ClassicTheme } from '../../lib/classicTheme'
import { NIGHT_OWL_COLORS } from '../../lib/useAppearance'
import type { Appearance } from '../../lib/useAppearance'
import type { ResolvedTheme } from '../../lib/useTheme'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { ClassicThemeEditor } from './ClassicThemeEditor'

interface ClassicThemesPanelProps {
  appearance: Appearance
  resolved: ResolvedTheme
  onChange: (patch: Partial<Appearance>) => void
}

export function ClassicThemesPanel({ appearance, resolved, onChange }: ClassicThemesPanelProps) {
  const [editor, setEditor] = useState<{ theme: ClassicTheme; isNew: boolean } | null>(null)

  function startTheme() {
    const uuid = crypto.randomUUID?.() ?? `${Date.now()}-${crypto.getRandomValues(new Uint32Array(1))[0]}`
    setEditor({
      isNew: true,
      theme: {
        id: `classic-${uuid}`,
        name: '',
        color: randomThemeColor(),
        interfaceFont: '',
        messageFont: '',
      },
    })
  }

  function saveTheme(theme: ClassicTheme) {
    const isNew = editor?.isNew
    onChange({
      classicThemes: isNew
        ? [...appearance.classicThemes, theme]
        : appearance.classicThemes.map((item) => item.id === theme.id ? theme : item),
      ...(isNew ? { classicTheme: theme.id } : {}),
    })
    setEditor(null)
  }

  function deleteTheme(id: string) {
    onChange({
      classicThemes: appearance.classicThemes.filter((theme) => theme.id !== id),
      ...(appearance.classicTheme === id ? { classicTheme: 'default' } : {}),
    })
  }

  return (
    <section className="settings-card">
      <div className="appearance-heading">
        <div className="settings-card-head">
          <h3 className="t-h3">Classic themes</h3>
          <p className="t-caption">Pick a base color to generate a light and dark palette.</p>
        </div>
        <Button size="sm" variant="primary" icon={Plus} onClick={startTheme}>Create theme</Button>
      </div>
      <div className="appearance-theme-grid" role="group" aria-label="Classic theme">
        <ThemeChoice
          label="Default"
          theme="default"
          selected={appearance.classicTheme === 'default'}
          onSelect={() => onChange({ classicTheme: 'default' })}
        />
        <ThemeChoice
          label="Night Owl"
          theme="night-owl"
          swatches={NIGHT_OWL_COLORS.map((color) => `var(--owl-${color})`)}
          selected={appearance.classicTheme === 'night-owl'}
          onSelect={() => onChange({ classicTheme: 'night-owl' })}
        />
        {appearance.classicThemes.map((theme) => {
          const style = classicThemeStyle(theme, resolved)
          return (
            <div className="appearance-gallery-card" key={theme.id}>
              <ThemeChoice
                label={theme.name}
                theme="generated"
                swatches={['--bg', '--surface-2', '--classic-accent-fill', '--inverse-bg', '--text-1'].map((key) => style[key])}
                style={style as CSSProperties}
                selected={appearance.classicTheme === theme.id}
                onSelect={() => onChange({ classicTheme: theme.id })}
              />
              <div className="appearance-gallery-actions">
                <IconButton
                  small label={`Edit ${theme.name}`} title="Edit theme"
                  onClick={() => setEditor({ theme, isNew: false })}
                >
                  <Pencil size={14} aria-hidden="true" />
                </IconButton>
                <IconButton small label={`Remove ${theme.name}`} title="Remove theme" onClick={() => deleteTheme(theme.id)}>
                  <Trash2 size={14} aria-hidden="true" />
                </IconButton>
              </div>
            </div>
          )
        })}
      </div>
      {editor ? (
        <ClassicThemeEditor theme={editor.theme} isNew={editor.isNew} onSave={saveTheme} onCancel={() => setEditor(null)} />
      ) : null}
    </section>
  )
}

function ThemeChoice({ theme, label, swatches, style, selected, onSelect }: {
  theme: 'default' | 'night-owl' | 'generated'
  label: string
  swatches?: string[]
  style?: CSSProperties
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button className="appearance-choice" type="button" aria-pressed={selected} title={label} onClick={onSelect}>
      <span className="appearance-theme-sample" data-preview-theme={theme} style={style} aria-hidden="true">
        <span className="appearance-theme-type">Aa</span>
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
