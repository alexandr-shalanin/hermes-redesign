import { uiText } from '../../lib/language'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Check, ImagePlus, ImageOff, Pencil, Trash2 } from 'lucide-react'
import { DEFAULT_WALLPAPER_EFFECTS } from '../../lib/useWallpapers'
import type { Wallpaper, WallpaperEffects, useWallpapers } from '../../lib/useWallpapers'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { Segmented } from '../../ui/Segmented'
import { WallpaperImage } from '../WallpaperImage'
import { AppearanceSlider } from './AppearanceSlider'

const FIT_OPTIONS = [
  { value: 'cover', label: 'Fill' },
  { value: 'contain', label: 'Fit' },
] as const

interface WallpapersPanelProps {
  library: ReturnType<typeof useWallpapers>
  selectedId: string | null
  onSelect: (id: string | null) => void
}

export function WallpapersPanel({ library, selectedId, onSelect }: WallpapersPanelProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [editor, setEditor] = useState<{ wallpaper: Wallpaper; isNew: boolean } | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    setError('')
    const createdAt = Date.now()
    setEditor({
      isNew: true,
      wallpaper: {
        id: `${createdAt}-${crypto.getRandomValues(new Uint32Array(1))[0]}`,
        name: file.name,
        image: file,
        createdAt,
        effects: DEFAULT_WALLPAPER_EFFECTS,
      },
    })
  }

  async function remove(wallpaper: Wallpaper) {
    setDeleting(true)
    setError('')
    try {
      await library.remove(wallpaper.id)
      if (selectedId === wallpaper.id) onSelect(null)
    } catch {
      setError('Couldn’t remove the wallpaper. Try again.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="settings-card">
      <div className="appearance-heading">
        <div className="settings-card-head">
          <h3 className="t-h3">{uiText("Wallpapers")}</h3>
          <p className="t-caption">{uiText("Set a background for Chats. Images are saved on this device.")}</p>
        </div>
        <Button
          variant="primary" size="sm" icon={ImagePlus}
          disabled={library.loading || deleting}
          onClick={() => fileInput.current?.click()}
        >
          {uiText("Add image")}
        </Button>
        <input ref={fileInput} hidden type="file" accept="image/*" onChange={chooseFile} />
      </div>

      {error || library.error ? <p className="appearance-error" role="alert">{error || library.error}</p> : null}
      {library.loading ? <p className="t-caption" role="status">{uiText("Loading wallpapers…")}</p> : (
        <div className="appearance-wallpaper-grid" role="group" aria-label={uiText("Saved wallpapers")}>
          <button type="button" className="appearance-choice" aria-pressed={!selectedId} onClick={() => onSelect(null)}>
            <span className="appearance-wallpaper-none" aria-hidden="true"><ImageOff size={23} strokeWidth={1.5} /></span>
            <span className="appearance-choice-label">
              <span>{uiText("No wallpaper")}</span>
              {!selectedId ? <Check size={16} aria-hidden="true" /> : null}
            </span>
          </button>
          {library.items.map((wallpaper) => {
            const selected = wallpaper.id === selectedId
            return (
              <div key={wallpaper.id} className="appearance-gallery-card">
                <button
                  type="button" className="appearance-choice" aria-pressed={selected}
                  title={wallpaper.name} disabled={deleting} onClick={() => onSelect(wallpaper.id)}
                >
                  <WallpaperImage wallpaper={wallpaper} lazy />
                  <span className="appearance-choice-label">
                    <span>{wallpaper.name}</span>
                    {selected ? <Check size={16} aria-hidden="true" /> : null}
                  </span>
                </button>
                <div className="appearance-gallery-actions">
                  <IconButton
                    small label={`Edit ${wallpaper.name}`} title={uiText("Edit wallpaper")} disabled={deleting}
                    onClick={() => setEditor({ wallpaper, isNew: false })}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </IconButton>
                  <IconButton
                    small label={`Remove ${wallpaper.name}`} title={uiText("Remove wallpaper")} disabled={deleting}
                    onClick={() => void remove(wallpaper)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </IconButton>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {editor ? (
        <WallpaperEditor
          wallpaper={editor.wallpaper}
          isNew={editor.isNew}
          onCancel={() => setEditor(null)}
          onSave={async (wallpaper) => {
            await library.save(wallpaper)
            if (editor.isNew) onSelect(wallpaper.id)
            setEditor(null)
          }}
        />
      ) : null}
    </section>
  )
}

function WallpaperEditor({ wallpaper, isNew, onSave, onCancel }: {
  wallpaper: Wallpaper
  isNew: boolean
  onSave: (wallpaper: Wallpaper) => Promise<void>
  onCancel: () => void
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [effects, setEffects] = useState(wallpaper.effects)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { element?.close() }
  }, [])

  function changeEffects(patch: Partial<WallpaperEffects>) {
    setEffects((current) => ({ ...current, ...patch }))
  }

  async function save() {
    setSaving(true)
    setError('')
    try {
      await onSave({ ...wallpaper, effects })
    } catch {
      setError('Couldn’t save the wallpaper. Check available storage and try again.')
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialog} className="wallpaper-editor" aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!saving) onCancel()
      }}
    >
      <div className="wallpaper-editor-inner">
        <div className="settings-card-head">
          <h3 className="t-h2" id={titleId}>{uiText("Edit wallpaper")}</h3>
          <p className="t-caption">{wallpaper.name}</p>
        </div>
        <div className="wallpaper-editor-preview">
          <WallpaperImage
            wallpaper={{ ...wallpaper, effects }}
            className="wallpaper-chat-layer"
            onLoad={() => setLoaded(true)}
            onError={() => {
              setLoaded(false)
              setError('This image couldn’t be opened. Try a different file.')
            }}
          />
          <div className="wallpaper-preview-prompt" aria-hidden="true">{uiText("What’s on your mind?")}</div>
          <p className="wallpaper-preview-reply" aria-hidden="true">{uiText("Let’s work through it together.")}</p>
        </div>
        <fieldset className="wallpaper-editor-controls" disabled={saving}>
          <AppearanceSlider label={uiText("Blur")} value={effects.blur} min={0} max={24} unit=" px" onChange={(blur) => changeEffects({ blur })} />
          <AppearanceSlider label={uiText("Darken")} value={effects.dim} min={0} max={80} onChange={(dim) => changeEffects({ dim })} />
          <AppearanceSlider label={uiText("Saturation")} value={effects.saturation} min={0} max={150} onChange={(saturation) => changeEffects({ saturation })} />
          <Segmented label={uiText("Image fit")} full options={FIT_OPTIONS} value={effects.fit} onChange={(fit) => changeEffects({ fit })} />
        </fieldset>
        {error ? <p role="alert" className="appearance-error">{error}</p> : null}
        <div className="wallpaper-editor-actions">
          <Button size="sm" variant="ghost" autoFocus disabled={saving} onClick={onCancel}>{uiText("Cancel")}</Button>
          <Button size="sm" variant="primary" disabled={!loaded || saving} onClick={() => void save()}>
            {saving ? uiText('Saving…') : isNew ? uiText('Save and apply') : uiText('Save changes')}
          </Button>
        </div>
      </div>
    </dialog>
  )
}
