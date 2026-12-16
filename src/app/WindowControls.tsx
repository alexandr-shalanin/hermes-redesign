import { uiText } from '../lib/language'
import { useEffect, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Copy, Minus, Square, X } from 'lucide-react'

export function WindowControls() {
  const [frameless, setFrameless] = useState(false)
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    const window = getCurrentWindow()
    const root = document.documentElement
    let active = true
    let unsubscribe: ReturnType<typeof window.onResized> | undefined
    async function updateMaximized() {
      try {
        const next = await window.isMaximized()
        if (active) setMaximized(next)
      } catch (error) {
        if (active) console.error('Could not read the window state', error)
      }
    }

    async function initialize() {
      if (await window.isDecorated() || !active) return
      root.classList.add('desktop-windows')
      setFrameless(true)
      unsubscribe = window.onResized(() => void updateMaximized())
      await updateMaximized()
    }

    void initialize().catch(console.error)
    return () => {
      active = false
      root.classList.remove('desktop-windows')
      void unsubscribe?.then((stop) => stop()).catch(console.error)
    }
  }, [])

  if (!frameless) return null

  const maximizeLabel = maximized ? 'Restore window' : 'Maximize window'
  const MaximizeIcon = maximized ? Copy : Square

  return (
    <>
      <div className="windows-drag-region" data-tauri-drag-region aria-hidden="true" />
      <div className="windows-controls" role="group" aria-label={uiText("Window controls")}>
        <button type="button" aria-label={uiText("Minimize window")} title={uiText("Minimize window")}
          onClick={() => void getCurrentWindow().minimize().catch(console.error)}>
          <Minus size={15} strokeWidth={1.5} aria-hidden="true" />
        </button>
        <button type="button" aria-label={maximizeLabel} title={maximizeLabel}
          onClick={() => void getCurrentWindow().toggleMaximize().catch(console.error)}>
          <MaximizeIcon size={13} strokeWidth={1.5} aria-hidden="true" />
        </button>
        <button type="button" className="windows-close" aria-label={uiText("Close window")} title={uiText("Close window")}
          onClick={() => void getCurrentWindow().close().catch(console.error)}>
          <X size={15} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
    </>
  )
}
