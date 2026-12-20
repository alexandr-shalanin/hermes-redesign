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
import '@fontsource/andika/400.css'
import '@fontsource/andika/700.css'
import './styles/index.css'
import './styles/mobile.css'
import { trackViewport } from './lib/viewport'
import App from './App'
import { setTransportFetch } from './lib/transport'
import { setProvisionedOpenCodeEndpoint } from './lib/openCode'
import type { OpenCodeEndpoint } from './lib/openCode'

if (import.meta.env.MODE !== 'web' && '__TAURI_INTERNALS__' in window) {
  await import('./styles/desktop-themes.css')
  const [{ fetch }, { installDesktopWebSocket }, { invoke }] = await Promise.all([
    import('@tauri-apps/plugin-http'),
    import('./lib/desktopWebSocket'),
    import('@tauri-apps/api/core'),
  ])
  setTransportFetch(fetch as typeof globalThis.fetch)
  await Promise.all([
    installDesktopWebSocket(),
    invoke<OpenCodeEndpoint | null>('read_opencode_connection').then((connection) => {
      if (connection) setProvisionedOpenCodeEndpoint(connection)
    }).catch(() => undefined),
  ])
  document.documentElement.classList.add('desktop-shell')
  if (/Macintosh|Mac OS X/.test(navigator.userAgent)) {
    document.documentElement.classList.add('desktop-macos')
  }
} else {
  trackViewport()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
