/**
 * Transport indirection for the desktop shell.
 *
 * In a browser we use the platform `fetch`. In Tauri, REST goes through the
 * Rust HTTP plugin so CORS and mixed-content rules do not apply.
 */

type FetchImpl = typeof fetch

let fetchImpl: FetchImpl | null = null

export function setTransportFetch(next: FetchImpl) {
  fetchImpl = next
}

export function transportFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  return (fetchImpl ?? fetch)(input, init)
}
