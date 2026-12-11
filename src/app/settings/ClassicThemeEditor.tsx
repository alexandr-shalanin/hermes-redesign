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
        <h3 className="t-h2" id={titleId}>{isNew ? 'Create classic theme' : 'Edit classic theme'}</h3>
        <label className="classic-theme-field">
          <span>Name</span>
          <input required autoFocus value={name} onChange={(event) => setName(event.currentTarget.value)} />
        </label>

        <fieldset className="classic-theme-fieldset">
          <legend>Base color</legend>
          <div className="classic-theme-color">
            <input type="color" aria-label="Choose base color" value={draft.color} onChange={(event) => setColor(event.currentTarget.value)} />
            <input aria-label="Hex color" aria-invalid={!seed} value={color}
              onChange={(event) => setColor(event.currentTarget.value)} />
            <Button icon={Shuffle} size="sm" onClick={() => setColor(randomThemeColor())}>
              Shuffle color
            </Button>
          </div>
          {!seed ? <p className="appearance-error">Enter a six-digit hex color, such as #8064b4.</p> : null}
        </fieldset>

        <div className="classic-theme-details">
          <FontField label="Interface font" value={interfaceFont} fonts={fonts} onChange={setInterfaceFont} />
          <FontField label="Message font" value={messageFont} fonts={fonts} onChange={setMessageFont} />
        </div>
        {loadingFonts ? <p className="t-caption" role="status">Loading system fonts…</p> : null}
        {fontError ? <p className="appearance-error" role="status">{fontError}</p> : null}
        {!nativeFontCatalog && browserFontCatalog && !fonts.length ? (
          <Button size="sm" onClick={() => void loadBrowserFonts()} disabled={loadingFonts}>Use system fonts</Button>
        ) : null}

        <div className="classic-theme-details" aria-label="Palette preview">
          {(['light', 'dark'] as const).map((mode) => (
            <div className="classic-theme-preview" key={mode} style={classicThemeStyle(draft, mode) as CSSProperties}>
              <span className="classic-theme-preview-label">{mode === 'light' ? 'Light' : 'Dark'}</span>
              <p>Hi. Привет!</p>
            </div>
          ))}
        </div>

        <div className="classic-theme-form-actions">
          <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
          <Button type="submit" size="sm" variant="primary" disabled={!seed || !name.trim()}>
            {isNew ? 'Save and apply' : 'Save changes'}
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
          <option value="">Default app font</option>
          {value && !fonts.includes(value) ? <option value={value}>{value}</option> : null}
          {fonts.map((family) => <option key={family} value={family}>{family}</option>)}
        </select>
      ) : (
        <input value={value} placeholder="Default app font" onChange={(event) => onChange(event.currentTarget.value)} />
      )}
    </label>
  )
}
