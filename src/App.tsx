import { isTauri } from '@tauri-apps/api/core'
import StyleGuide from './pages/StyleGuide'
import StatusPreview from './pages/StatusPreview'
import { Workbench } from './app/Workbench'
import { WindowControls } from './app/WindowControls'

export default function App() {
  if (import.meta.env.MODE === 'web') return <Workbench />
  const path = window.location.pathname.replace(/\/+$/, '')
  const view = path === '/statuses' ? <StatusPreview /> : path === '/styleguide' ? <StyleGuide /> : <Workbench />
  return (
    <>
      {isTauri() ? <WindowControls /> : null}
      {view}
    </>
  )
}
