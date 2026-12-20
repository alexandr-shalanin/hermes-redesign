import { timingSafeEqual } from 'node:crypto'

export function localAddresses(interfaces) {
  return Object.entries(interfaces).flatMap(([name, list]) => (list ?? [])
    .filter(({ internal, family, address }) => !internal && family === 'IPv4' &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address))
    .map(({ address }) => ({ name, address })))
}

// Authenticate before replacing the browser's key with the server-only token.
// The dashboard root may itself contain a token, so only forward API routes.
export function authorize(req, ws, { token, secret, protocol, target }) {
  if (!token || !req.url.startsWith('/hermes/api/')) return false
  if ((ws || req.headers.origin) && req.headers.origin !== protocol + '//' + req.headers.host) return false
  const url = new URL(req.url, target)
  if (!url.pathname.startsWith('/hermes/api/') || (ws && url.pathname !== '/hermes/api/ws')) return false
  const supplied = ws ? url.searchParams.get('token') : req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
  if (!supplied || Buffer.byteLength(supplied) !== secret.length ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(secret))) return false
  if (ws) url.searchParams.set('token', token)
  req.url = url.pathname.slice('/hermes'.length) + url.search
  delete req.headers.cookie
  req.headers.authorization = 'Bearer ' + token
  req.headers.origin = target.origin
  req.headers.referer = target.origin + '/'
  return true
}
