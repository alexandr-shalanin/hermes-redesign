import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'

const appVersion = (() => {
  try {
    if (process.env.TAURI_ENV_PLATFORM === 'windows') {
      return JSON.parse(readFileSync(new URL('./src-tauri/tauri.windows.conf.json', import.meta.url), 'utf8')).version
    }
    const pkg = JSON.parse(
      readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
    ) as { version?: string }
    return pkg.version || '0.0.0'
  } catch {
    return '0.0.0'
  }
})()

/**
 * The browser talks to Hermes through a same-origin dev proxy by default.
 *
 * Hermes only answers cross-origin requests from origins it was started with,
 * and its WebSocket gate rejects a foreign Origin too. Proxying `/hermes` from
 * Vite removes both problems: the page stays on localhost:5173, Vite forwards
 * REST and WS to HERMES_SERVER, and the server sees its own origin.
 *
 * Put the values in `.env.local` (gitignored):
 *   HERMES_SERVER=http://100.x.y.z:9120
 *   HERMES_TOKEN=<dashboard session token>
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = (env.HERMES_SERVER || '').trim().replace(/\/+$/, '')
  let origin = target
  try {
    origin = new URL(target).origin
  } catch {
    /* an empty or malformed target leaves the proxy off */
  }

  const proxy = target
    ? {
        '/hermes': {
          target,
          changeOrigin: true,
          ws: true,
          secure: false,
          rewrite: (path: string) => path.replace(/^\/hermes/, '') || '/',
          configure: (proxyServer: {
            on: (
              event: string,
              handler: (request: { setHeader: (name: string, value: string) => void }) => void,
            ) => void
          }) => {
            // The gateway checks Host *and* Origin (HTTP and WS). Make both
            // look like the request was made by the server's own page.
            proxyServer.on('proxyReq', (request) => {
              request.setHeader('origin', origin)
              request.setHeader('referer', `${origin}/`)
            })
            proxyServer.on('proxyReqWs', (request) => {
              request.setHeader('origin', origin)
            })
          },
        },
      }
    : undefined

  return {
    plugins: [react(), tailwindcss()],
    define: {
      __HERMES_PROXY_TARGET__: JSON.stringify(target),
      __HERMES_DEFAULT_TOKEN__: JSON.stringify((env.HERMES_TOKEN || '').trim()),
      __APP_VERSION__: JSON.stringify(appVersion),
      __BUILD_STAMP__: JSON.stringify(new Date().toISOString()),
    },
    server: {
      port: 5173,
      strictPort: true,
      proxy,
    },
    preview: {
      port: 4173,
      strictPort: true,
      proxy,
    },
  }
})
