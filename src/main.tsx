import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/jost'
import '@fontsource-variable/jost/wght-italic.css'
import '@fontsource-variable/manrope'
import '@fontsource-variable/source-sans-3'
import '@fontsource-variable/source-sans-3/wght-italic.css'
import '@fontsource-variable/source-serif-4'
import '@fontsource-variable/source-serif-4/wght-italic.css'
import '@fontsource/pt-serif/400.css'
import '@fontsource/pt-serif/400-italic.css'
import '@fontsource/pt-serif/700.css'
import '@fontsource/dongle/latin-400.css'
import '@fontsource/dongle/latin-700.css'
import './styles/index.css'
import App from './App'
import { setTransportFetch } from './lib/transport'

if ('__TAURI_INTERNALS__' in window) {
  const [{ fetch }, { installDesktopWebSocket }] = await Promise.all([
    import('@tauri-apps/plugin-http'),
    import('./lib/desktopWebSocket'),
  ])
  setTransportFetch(fetch as typeof globalThis.fetch)
  await installDesktopWebSocket()
  document.documentElement.classList.add('desktop-shell')
  if (/Macintosh|Mac OS X/.test(navigator.userAgent)) {
    document.documentElement.classList.add('desktop-macos')
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
