import { randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { authorize, localAddresses } from './web-bridge.mjs'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createServer as createSecureServer } from 'node:https'
import { homedir, networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createProxyServer } from 'http-proxy-3'
import sirv from 'sirv'
import { join } from 'node:path'
import qrcode from 'qrcode-generator'

const dist = fileURLToPath(new URL('../dist-web/', import.meta.url))
if (!existsSync(dist + 'index.html')) throw new Error('Run npm run build:web first.')
const assets = sirv(dist, { etag: true })
const lan = process.argv.includes('--lan')
async function chooseAddress() {
  const options = localAddresses(networkInterfaces())
  if (!options.length) throw new Error('Connect to Wi-Fi or specify HERMES_WEB_HOST.')
  if (options.length === 1) return options[0].address
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  try {
    options.forEach(({ name, address }, i) => console.log(i + 1, name, address))
    const choice = Number(await prompt.question('Select the Wi-Fi network number: '))
    if (!options[choice - 1]) throw new Error('No network selected.')
    return options[choice - 1].address
  } finally {
    prompt.close()
  }
}

const host = process.env.HERMES_WEB_HOST || (lan ? await chooseAddress() : '127.0.0.1')
const port = Number(process.env.HERMES_WEB_PORT || 4173)
const { HERMES_WEB_CERT: cert, HERMES_WEB_KEY: key } = process.env
const tls = cert || key ? { cert: readFileSync(cert), key: readFileSync(key) } : null
const protocol = tls ? 'https:' : 'http:'
const gateway = process.argv.includes('--gateway')
const target = new URL(process.env.HERMES_SERVER || 'http://127.0.0.1:9119')
const secret = randomBytes(18).toString('base64url')
const proxy = createProxyServer({ target: target.origin, changeOrigin: true })

// Serve the UI independently. Only the optional bridge knows the dashboard token.
async function gatewayToken() {
  if (target.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)) {
    throw new Error('Use HTTPS for a remote gateway.')
  }
  if (process.env.HERMES_TOKEN) return process.env.HERMES_TOKEN
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)) {
    throw new Error('Set HERMES_TOKEN for a remote gateway.')
  }
  const response = await fetch(target.origin, { redirect: 'error', signal: AbortSignal.timeout(5000) })
  const token = (await response.text()).match(/SESSION_TOKEN__\s*=\s*"([^"]+)"/)?.[1]
  if (!token) throw new Error('Start hermes serve or set HERMES_TOKEN.')
  return token
}

const token = gateway ? await gatewayToken() : null
const bridge = { protocol, target, token, secret }

const server = tls ? createSecureServer(tls) : createServer()
server.on('request', (req, res) => {
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  if (req.url.startsWith('/hermes/')) {
    res.setHeader('Cache-Control', 'no-store')
    if (!authorize(req, false, bridge)) return res.writeHead(401).end()
    return proxy.web(req, res, {}, () => {
      if (!res.headersSent) res.writeHead(502)
      res.end()
    })
  }
  assets(req, res)
})
server.on('upgrade', (req, socket, head) => {
  if (!authorize(req, true, bridge)) return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
  proxy.ws(req, socket, head, {}, () => socket.destroy())
})

function writePairingPage(address) {
  const directory = join(process.env.LOCALAPPDATA || homedir(), 'Hermes Web')
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const file = join(directory, 'connect.html')
  const url = new URL(protocol + '//' + address + ':' + port + '/')
  const qr = qrcode(0, 'M')
  qr.addData(url.href + '#pair=' + secret)
  qr.make()
  writeFileSync(file, `<!doctype html><html lang="ru"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Hermes Web</title>
    <style>body{margin:6vh auto;padding:16px;max-width:740px;font:16px/1.5 system-ui;text-align:center;background:#232326;color:#e8e2d4}
    section{display:inline-block;margin:12px}svg{background:white;border-radius:16px;max-width:100%;height:auto}
    code{display:inline-block;user-select:all;color:white;font-size:18px}</style>
    <h1>Hermes Web</h1>
    <p>Подключите телефон к той же сети, отсканируйте код и нажмите <b>Save and connect</b>.</p>
    <section>${qr.createSvgTag(6, 24)}<p>${url.host}</p></section>
    <p>Ключ для ручного подключения</p><code>${secret}</code>
    <p>Не показывайте код и ключ другим людям. Они дают полный доступ к серверу Hermes до перезапуска сайта.</p>
    ${tls ? '' : '<p>Соединение по HTTP не зашифровано. Используйте только доверенную сеть.</p>'}
    </html>`, { mode: 0o600 })
  console.log('Open the private pairing page on this computer: ' + file)
}

server.listen(port, host, () => {
  console.log(protocol + '//' + host + ':' + port + '/')
  if (gateway) {
    if (!tls) console.warn('HTTP is unencrypted. Use only on a trusted network.')
    if (lan) writePairingPage(host)
    else console.log('Hermes Web access key (full gateway access until restart): ' + secret)
  }
})
