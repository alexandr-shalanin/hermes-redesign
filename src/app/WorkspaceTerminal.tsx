import { uiText } from '../lib/language'
import { useEffect, useRef, useState } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { describeHermesError, hostTerminalUrl } from '../lib/hermes'
import type { HermesEndpoint } from '../lib/hermes'

const META_PREFIX = '\0HERMES_TERMINAL_META:'

interface TerminalSession {
  endpoint: HermesEndpoint
  cwd?: string
}

interface TerminalState {
  phase: 'connecting' | 'open' | 'closed' | 'error'
  text: string
}

async function closeHostTerminal(endpoint: HermesEndpoint, terminalId: string) {
  const url = await hostTerminalUrl(endpoint, { attach: terminalId, action: 'close' })
  const socket = new WebSocket(url)
  const timeout = window.setTimeout(() => socket.close(), 5_000)
  socket.addEventListener('close', () => window.clearTimeout(timeout), { once: true })
}

export default function WorkspaceTerminal({ endpoint, cwd, visible, light }: {
  endpoint: HermesEndpoint | null
  cwd?: string
  visible: boolean
  light: boolean
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal>(null)
  const [session, setSession] = useState<TerminalSession | null>(null)
  const [status, setStatus] = useState<TerminalState>()

  useEffect(() => {
    if (session && session.endpoint !== endpoint) setSession(null)
  }, [session, endpoint])

  useEffect(() => {
    const host = hostRef.current
    if (!session || session.endpoint !== endpoint || !host) return

    const controller = new AbortController()
    const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
    const terminal = new Terminal({
      fontFamily: 'Cascadia Mono, Consolas, monospace',
      fontSize: Math.round(rootFontSize * 13 / 16),
      scrollback: 2500,
      disableStdin: true,
    })
    const fitter = new FitAddon()
    terminal.loadAddon(fitter)
    terminal.open(host)
    terminalRef.current = terminal
    const { endpoint: connectedEndpoint, cwd: directory } = session
    let socket: WebSocket | undefined
    let terminalId: string | undefined
    let ready = false
    let lastSize = ''

    const fit = () => {
      if (!host.clientWidth || !host.clientHeight) return
      fitter.fit()
      const size = `${terminal.cols};${terminal.rows}`
      if (ready && size !== lastSize && socket?.readyState === WebSocket.OPEN) {
        socket.send(`\u001b[RESIZE:${size}]`)
        lastSize = size
      }
    }
    const observer = new ResizeObserver(fit)
    observer.observe(host)
    fit()
    const input = terminal.onData((data) => {
      if (ready && socket?.readyState === WebSocket.OPEN) socket.send(data)
    })

    const timeout = window.setTimeout(() => {
      if (ready) return
      controller.abort()
      socket?.close()
      setStatus({ phase: 'error', text: 'Hermes did not start the terminal in time.' })
    }, 15_000)

    async function connect() {
      try {
        const parameters = { cols: String(terminal.cols), rows: String(terminal.rows), ...(directory ? { cwd: directory } : {}) }
        const url = await hostTerminalUrl(connectedEndpoint, parameters, controller.signal)
        if (controller.signal.aborted) return
        socket = new WebSocket(url)
        socket.binaryType = 'arraybuffer'
        socket.onmessage = ({ data }) => {
          if (controller.signal.aborted) return
          if (typeof data === 'string' && data.startsWith(META_PREFIX)) {
            try {
              const info = JSON.parse(data.slice(META_PREFIX.length)) as { terminalId?: string; cwd?: string; shell?: string }
              terminalId = info.terminalId
              window.clearTimeout(timeout)
              ready = true
              terminal.options.disableStdin = false
              setStatus({ phase: 'open', text: [info.shell, info.cwd].filter(Boolean).join(' · ') || 'Connected' })
              fit()
              if (host?.clientWidth && host.clientHeight) terminal.focus()
            } catch {
              socket?.close()
            }
          } else if (typeof data === 'string') {
            terminal.write(data)
          } else if (data instanceof ArrayBuffer) {
            terminal.write(new Uint8Array(data))
          }
        }
        socket.onclose = ({ code }) => {
          window.clearTimeout(timeout)
          if (controller.signal.aborted) return
          terminal.options.disableStdin = true
          setStatus(ready
            ? { phase: 'closed', text: 'Terminal disconnected.' }
            : { phase: 'error', text: code === 4401 || code === 4403
              ? 'Hermes refused access to the terminal.'
              : 'Unable to open the Hermes host terminal.' })
        }
      } catch (error) {
        window.clearTimeout(timeout)
        if (!controller.signal.aborted) setStatus({ phase: 'error', text: describeHermesError(error) })
      }
    }
    void connect()

    return () => {
      controller.abort()
      window.clearTimeout(timeout)
      observer.disconnect()
      input.dispose()
      socket?.close()
      terminal.dispose()
      terminalRef.current = null
      if (terminalId) void closeHostTerminal(connectedEndpoint, terminalId).catch(() => undefined)
    }
  }, [session, endpoint])

  useEffect(() => {
    const terminal = terminalRef.current
    const host = hostRef.current
    if (!terminal || !host) return
    const css = getComputedStyle(host)
    terminal.options.theme = {
      background: css.getPropertyValue('--bg').trim(),
      foreground: css.getPropertyValue('--text-1').trim(),
      cursor: css.getPropertyValue('--text-1').trim(),
    }
  }, [session, light, visible])

  if (!endpoint) return <p className="workspace-empty">{uiText("Connect to Hermes to open a terminal.")}</p>

  return (
    <>
      <div className="workspace-terminal-toolbar">
        <span role="status" title={status?.text}>{session ? status?.text : cwd || 'Hermes host terminal'}</span>
        {session && (status?.phase === 'open' || status?.phase === 'connecting') ? (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSession(null)}>{uiText("Close terminal")}</button>
        ) : (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => {
            setStatus({ phase: 'connecting', text: 'Opening terminal…' })
            setSession({ endpoint, cwd })
          }}>{session ? uiText('Retry') : 'Start terminal'}</button>
        )}
      </div>
      {session ? <div ref={hostRef} className="workspace-terminal-screen" aria-label={uiText("Terminal output")} /> : null}
    </>
  )
}
