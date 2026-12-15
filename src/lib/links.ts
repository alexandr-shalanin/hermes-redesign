import { isTauri } from '@tauri-apps/api/core'
import { openUrl } from '@tauri-apps/plugin-opener'
import type { MouseEvent as ReactMouseEvent } from 'react'

const EXTERNAL_HREF = /^(?:https?:\/\/|mailto:|tel:)/i

export function isExternalHref(href?: string | null): href is string {
  return Boolean(href && EXTERNAL_HREF.test(href))
}

/** Open an http(s), mailto or tel link in the system browser. */
export async function openExternal(href: string) {
  if (isExternalHref(href) && isTauri()) {
    try {
      await openUrl(href)
      return
    } catch {
      /* Fall through to window.open below. */
    }
  }
  window.open(href, '_blank', 'noopener,noreferrer')
}

export function openExternalLink(
  event: ReactMouseEvent<HTMLAnchorElement>,
  href?: string | null,
) {
  if (!isExternalHref(href)) return
  event.preventDefault()
  void openExternal(href)
}
