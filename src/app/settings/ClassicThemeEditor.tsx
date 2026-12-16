import { uiText } from '../../lib/language'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Shuffle } from 'lucide-react'
import { classicThemeStyle, normalizeFontFamily, normalizeThemeColor, randomThemeColor } from '../../lib/classicTheme'
import type { ClassicTheme } from '../../lib/classicTheme'
import { browserFontCatalog, nativeFontCatalog, systemFontFamilies } from '../../lib/systemFonts'
import { Button } from '../../ui/Button'

interface ClassicThemeEditorProps {
  theme: ClassicTheme
  isNew: boolean
  onSave: (theme: ClassicTheme) => void
  onCancel: () => void
}

export function ClassicThemeEditor({ theme, isNew, onSave, onCancel }: ClassicThemeEditorProps) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(theme.name)
  const [color, setColor] = useState(theme.color)
  const [interfaceFont, setInterfaceFont] = useState(theme.interfaceFont)
  const [messageFont, setMessageFont] = useState(theme.messageFont)
  const [fonts, setFonts] = useState<string[]>([])
  const [loadingFonts, setLoadingFonts] = useState(nativeFontCatalog)
  const [fontError, setFontError] = useState('')
  const seed = normalizeThemeColor(color)
  const draft = { ...theme, name, color: seed ?? theme.color, interfaceFont, messageFont }

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { element?.close() }
  }, [])

  useEffect(() => {
    if (!nativeFontCatalog) return
    let active = true
    void systemFontFamilies()
      .then((result) => { if (active) setFonts(result) })
      .catch(() => { if (active) setFontError('Couldn’t load system fonts. Enter a font family below.') })
      .finally(() => { if (active) setLoadingFonts(false) })
    return () => { active = false }
  }, [])

  async function loadBrowserFonts() {
    setLoadingFonts(true)
    setFontError('')
    try {
      setFonts(await systemFontFamilies())
    } catch {
      setFontError('Couldn’t load system fonts. Enter a font family below.')
    } finally {
      setLoadingFonts(false)
    }
  }

  return (
    <dialog
      ref={dialog} className="classic-theme-editor" aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
    >
      <form className="classic-theme-form" onSubmit={(event) => {
        event.preventDefault()
        if (seed && name.trim()) {
          onSave({
            ...draft,
            name: name.trim(),
            interfaceFont: normalizeFontFamily(interfaceFont),
            messageFont: normalizeFontFamily(messageFont),
          })
        }
      }}>
        <h3 className="t-h2" id={titleId}>{isNew ? uiText('Create classic theme') : uiText('Edit classic theme')}</h3>
        <label className="classic-theme-field">
          <span>{uiText("Name")}</span>
          <input required autoFocus value={name} onChange={(event) => setName(event.currentTarget.value)} />
        </label>

        <fieldset className="classic-theme-fieldset">
          <legend>{uiText("Base color")}</legend>
          <div className="classic-theme-color">
            <input type="color" aria-label={uiText("Choose base color")} value={draft.color} onChange={(event) => setColor(event.currentTarget.value)} />
            <input aria-label={uiText("Hex color")} aria-invalid={!seed} value={color}
              onChange={(event) => setColor(event.currentTarget.value)} />
            <Button icon={Shuffle} size="sm" onClick={() => setColor(randomThemeColor())}>
              {uiText("Shuffle color")}
            </Button>
          </div>
          {!seed ? <p className="appearance-error">{uiText("Enter a six-digit hex color, such as #8064b4.")}</p> : null}
        </fieldset>

        <div className="classic-theme-details">
          <FontField label={uiText("Interface font")} value={interfaceFont} fonts={fonts} onChange={setInterfaceFont} />
          <FontField label={uiText("Message font")} value={messageFont} fonts={fonts} onChange={setMessageFont} />
        </div>
        {loadingFonts ? <p className="t-caption" role="status">{uiText("Loading system fonts…")}</p> : null}
        {fontError ? <p className="appearance-error" role="status">{fontError}</p> : null}
        {!nativeFontCatalog && browserFontCatalog && !fonts.length ? (
          <Button size="sm" onClick={() => void loadBrowserFonts()} disabled={loadingFonts}>{uiText("Use system fonts")}</Button>
        ) : null}

        <div className="classic-theme-details" aria-label={uiText("Palette preview")}>
          {(['light', 'dark'] as const).map((mode) => (
            <div className="classic-theme-preview" key={mode} style={classicThemeStyle(draft, mode) as CSSProperties}>
              <span className="classic-theme-preview-label">{mode === 'light' ? uiText('Light') : uiText('Dark')}</span>
              <p>Hi. Привет!</p>
            </div>
          ))}
        </div>

        <div className="classic-theme-form-actions">
          <Button size="sm" variant="ghost" onClick={onCancel}>{uiText("Cancel")}</Button>
          <Button type="submit" size="sm" variant="primary" disabled={!seed || !name.trim()}>
            {isNew ? uiText('Save and apply') : uiText('Save changes')}
          </Button>
        </div>
      </form>
    </dialog>
  )
}

function FontField({ label, value, fonts, onChange }: {
  label: string
  value: string
  fonts: string[]
  onChange: (value: string) => void
}) {
  return (
    <label className="classic-theme-field">
      <span>{label}</span>
      {fonts.length ? (
        <select value={value} onChange={(event) => onChange(event.currentTarget.value)}>
          <option value="">{uiText("Default app font")}</option>
          {value && !fonts.includes(value) ? <option value={value}>{value}</option> : null}
          {fonts.map((family) => <option key={family} value={family}>{family}</option>)}
        </select>
      ) : (
        <input value={value} placeholder={uiText("Default app font")} onChange={(event) => onChange(event.currentTarget.value)} />
      )}
    </label>
  )
}
