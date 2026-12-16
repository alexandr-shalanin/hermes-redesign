import { uiText } from '../../lib/language'
import { useState } from 'react'
import type { CSSProperties } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { classicThemeStyle, randomThemeColor } from '../../lib/classicTheme'
import type { ClassicTheme } from '../../lib/classicTheme'
import { NIGHT_OWL_COLORS } from '../../lib/useAppearance'
import type { Appearance } from '../../lib/useAppearance'
import type { ResolvedTheme } from '../../lib/useTheme'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { ClassicThemeEditor } from './ClassicThemeEditor'
import { ThemeChoice } from './ThemeChoice'

interface ClassicThemesPanelProps {
  appearance: Appearance
  resolved: ResolvedTheme
  onChange: (patch: Partial<Appearance>) => void
}

export function ClassicThemesPanel({ appearance, resolved, onChange }: ClassicThemesPanelProps) {
  const [editor, setEditor] = useState<{ theme: ClassicTheme; isNew: boolean } | null>(null)
  const activeTheme = appearance.customTheme ? null : appearance.classicTheme

  function selectTheme(classicTheme: string) {
    onChange({ classicTheme, customTheme: null })
  }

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
      ...(isNew ? { classicTheme: theme.id, customTheme: null } : {}),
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
          <h3 className="t-h3">{uiText("Classic themes")}</h3>
          <p className="t-caption">{uiText("Pick a base color to generate a light and dark palette.")}</p>
        </div>
        <Button size="sm" variant="primary" icon={Plus} onClick={startTheme}>{uiText("Create theme")}</Button>
      </div>
      <div className="appearance-theme-grid" role="group" aria-label={uiText("Classic theme")}>
        <ThemeChoice
          label={uiText("Default")}
          theme="default"
          selected={activeTheme === 'default'}
          onSelect={() => selectTheme('default')}
        />
        <ThemeChoice
          label="Night Owl"
          theme="night-owl"
          swatches={NIGHT_OWL_COLORS.map((color) => `var(--owl-${color})`)}
          selected={activeTheme === 'night-owl'}
          onSelect={() => selectTheme('night-owl')}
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
                selected={activeTheme === theme.id}
                onSelect={() => selectTheme(theme.id)}
              />
              <div className="appearance-gallery-actions">
                <IconButton
                  small label={`Edit ${theme.name}`} title={uiText("Edit theme")}
                  onClick={() => setEditor({ theme, isNew: false })}
                >
                  <Pencil size={14} aria-hidden="true" />
                </IconButton>
                <IconButton small label={`Remove ${theme.name}`} title={uiText("Remove theme")} onClick={() => deleteTheme(theme.id)}>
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
