import { windowsDesktop } from './windowsChat'
/**
 * Browser-WebSocket-compatible shim over @tauri-apps/plugin-websocket.
 *
 * The app already speaks the browser WebSocket API; Tauri's plugin has a
 * promise-based connect/send/disconnect API. This adapter lets the same code
 * run in the desktop shell without branching in the gateway.
 */

type BrowserWebSocket = typeof WebSocket

class DesktopWebSocket {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3

  readyState = DesktopWebSocket.CONNECTING
  url: string
  onopen: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  onclose: ((event: CloseEvent) => void) | null = null

  private socket: Awaited<ReturnType<typeof connect>> | null = null
  private unlisten: (() => void) | null = null
  private closeEmitted = false

  constructor(url: string) {
    this.url = url
    void this.open(url)
  }

  private async open(url: string) {
    try {
      const plugin = await import('@tauri-apps/plugin-websocket')
      const socket = await plugin.default.connect(url)
      if (windowsDesktop && this.closeEmitted) {
        await socket.disconnect().catch(() => undefined)
        return
      }
      this.socket = socket
      this.readyState = DesktopWebSocket.OPEN
      this.unlisten = socket.addListener((message) => {
        if (message.type === 'Text') {
          this.onmessage?.(
            new MessageEvent('message', { data: message.data }),
          )
        } else if (message.type === 'Binary') {
          this.onmessage?.(
            new MessageEvent('message', {
              data: Uint8Array.from(message.data).buffer,
            }),
          )
        } else if (message.type === 'Close') {
          this.emitClose(message.data?.code, message.data?.reason)
        }
      })
      this.onopen?.(new Event('open'))
    } catch (error) {
      this.readyState = DesktopWebSocket.CLOSED
      this.onerror?.(new Event('error'))
      this.onclose?.(
        new CloseEvent('close', {
          code: 1006,
          reason: error instanceof Error ? error.message : 'WebSocket failed',
        }),
      )
    }
  }

  private emitClose(code = 1000, reason = '') {
    if (this.closeEmitted) return
    this.closeEmitted = true
    this.readyState = DesktopWebSocket.CLOSED
    this.unlisten?.()
    this.unlisten = null
    this.onclose?.(new CloseEvent('close', { code, reason }))
  }

  send(data: string | ArrayBufferLike | Blob | ArrayBufferView) {
    if (!this.socket || this.readyState !== DesktopWebSocket.OPEN) return
    if (typeof data === 'string') {
      const sent = this.socket.send(data)
      if (windowsDesktop) void sent.catch(() => {
        this.emitClose(1006, 'The gateway could not receive the message.')
        void this.socket?.disconnect().catch(() => undefined)
      })
      return
    }
    if (data instanceof Blob) {
      void data.arrayBuffer().then((buffer) => {
        void this.socket?.send(Array.from(new Uint8Array(buffer)))
      })
      return
    }
    if (data instanceof ArrayBuffer) {
      void this.socket.send(Array.from(new Uint8Array(data)))
      return
    }
    if (ArrayBuffer.isView(data)) {
      void this.socket.send(
        Array.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)),
      )
    }
  }

  close(code = 1000, reason = '') {
    if (this.readyState >= DesktopWebSocket.CLOSING) return
    this.readyState = DesktopWebSocket.CLOSING
    if (!this.socket) {
      this.emitClose(code, reason)
      return
    }
    if (windowsDesktop) {
      this.emitClose(code, reason)
      void this.socket.disconnect().catch(() => undefined)
    } else {
      void this.socket.disconnect().finally(() => this.emitClose(code, reason))
    }
  }
}

async function connect(url: string) {
  const plugin = await import('@tauri-apps/plugin-websocket')
  return plugin.default.connect(url)
}

export async function installDesktopWebSocket() {
  // Keep the browser's static constants and constructor shape.
  ;(globalThis as unknown as { WebSocket: BrowserWebSocket }).WebSocket =
    DesktopWebSocket as unknown as BrowserWebSocket
}
