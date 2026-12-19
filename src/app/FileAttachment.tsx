import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, FileText, FileMusic, FileVideo, ImageIcon, X } from 'lucide-react'
import type { ChatAttachment } from './data'

const TEXT_NAME = /\.(?:txt|md|markdown|json|jsonc|csv|tsv|ts|tsx|js|jsx|mjs|cjs|css|scss|html|xml|ya?ml|py|rs|go|java|c|h|cpp|hpp|toml|log|sh|ps1|rb|php|sql|svg)$/i

type PreviewKind = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'file'

interface SharedObjectUrl {
  url: string
  refs: number
  timer: number
}

const OBJECT_URL_LINGER_MS = 1500
const sharedObjectUrls = new Map<string, SharedObjectUrl>()

/** Stable identity for a picked file, used to share one object URL between
 *  renders and remounts instead of revoking and recreating it on every pass. */
function objectUrlKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}:${file.type}`
}

function scheduleObjectUrlRevoke(key: string) {
  const entry = sharedObjectUrls.get(key)
  if (!entry || entry.refs > 0) return
  if (entry.timer) window.clearTimeout(entry.timer)
  entry.timer = window.setTimeout(() => {
    const current = sharedObjectUrls.get(key)
    if (!current || current.refs > 0) return
    URL.revokeObjectURL(current.url)
    sharedObjectUrls.delete(key)
  }, OBJECT_URL_LINGER_MS)
}

function useFileUrl(file: File | undefined, enabled: boolean) {
  const key = file && enabled ? objectUrlKey(file) : undefined
  const url = useMemo(() => {
    if (!file || !key) return undefined
    let entry = sharedObjectUrls.get(key)
    if (!entry) {
      try {
        entry = { url: URL.createObjectURL(file), refs: 0, timer: 0 }
      } catch {
        return undefined
      }
      sharedObjectUrls.set(key, entry)
    }
    if (entry.timer) {
      window.clearTimeout(entry.timer)
      entry.timer = 0
    }
    scheduleObjectUrlRevoke(key)
    return entry.url
  }, [file, key])

  useEffect(() => {
    if (!key || !url) return
    const entry = sharedObjectUrls.get(key)
    if (!entry) return
    if (entry.timer) {
      window.clearTimeout(entry.timer)
      entry.timer = 0
    }
    entry.refs += 1
    return () => {
      const current = sharedObjectUrls.get(key)
      if (!current) return
      current.refs = Math.max(0, current.refs - 1)
      if (current.refs === 0) scheduleObjectUrlRevoke(key)
    }
  }, [key, url])

  return url
}

function previewKind(name: string, type: string): PreviewKind {
  if (type.startsWith('image/') || /\.(?:png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(name)) return 'image'
  if (type.startsWith('video/') || /\.(?:mp4|webm|mov|ogv)$/i.test(name)) return 'video'
  if (type.startsWith('audio/') || /\.(?:mp3|wav|ogg|m4a|flac|aac)$/i.test(name)) return 'audio'
  if (type === 'application/pdf' || name.toLowerCase().endsWith('.pdf')) return 'pdf'
  if (
    type.startsWith('text/')
    || type === 'application/json'
    || type === 'application/javascript'
    || type === 'application/xml'
    || TEXT_NAME.test(name)
  ) return 'text'
  return 'file'
}

export function isImageAttachment(item: ChatAttachment) {
  return previewKind(item.name, item.type) === 'image'
}

export function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function AttachmentPreview({
  items,
  index,
  onSelect,
  keyboard = false,
}: {
  items: ChatAttachment[]
  index: number
  onSelect?: (index: number) => void
  keyboard?: boolean
}) {
  const safeIndex = items.length ? Math.min(Math.max(index, 0), items.length - 1) : 0
  const item = items[safeIndex]
  const activeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [safeIndex, item?.name])

  useEffect(() => {
    if (!keyboard || !onSelect || items.length < 2) return
    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const target = event.target
      if (!(target instanceof Node)) return
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"], .menu')) return
      const workspace = document.getElementById('chat-workspace')
      const idle = target === document.body || target === document.documentElement
      if (!workspace?.contains(target) && !idle) return
      if (event.key === 'ArrowLeft' && safeIndex > 0) {
        event.preventDefault()
        onSelect?.(safeIndex - 1)
      } else if (event.key === 'ArrowRight' && safeIndex < items.length - 1) {
        event.preventDefault()
        onSelect?.(safeIndex + 1)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [keyboard, items.length, onSelect, safeIndex])

  if (!item) return null
  const key = `${item.name}:${item.size}:${item.file?.lastModified ?? ''}:${safeIndex}`

  return (
    <div className="workspace-attachment">
      {items.length > 1 && onSelect ? (
        <div className="attachment-switch">
          <button type="button" aria-label="Previous file" disabled={safeIndex === 0} onClick={() => onSelect(safeIndex - 1)}>
            <ChevronLeft size={16} strokeWidth={1.6} />
          </button>
          <div className="attachment-switch-list" role="tablist" aria-label="Attached files">
            {items.map((entry, position) => (
              <button
                key={`${entry.name}:${entry.size}:${entry.file?.lastModified ?? ''}:${position}`}
                ref={position === safeIndex ? activeRef : undefined}
                type="button"
                role="tab"
                aria-selected={position === safeIndex}
                title={entry.name}
                onClick={() => onSelect(position)}
              >
                {entry.name}
              </button>
            ))}
          </div>
          <span className="attachment-switch-count">{safeIndex + 1}/{items.length}</span>
          <button type="button" aria-label="Next file" disabled={safeIndex === items.length - 1} onClick={() => onSelect(safeIndex + 1)}>
            <ChevronRight size={16} strokeWidth={1.6} />
          </button>
        </div>
      ) : null}
      <AttachmentPreviewBody key={key} item={item} />
    </div>
  )
}

function AttachmentPreviewBody({ item }: { item: ChatAttachment }) {
  const kind = previewKind(item.name, item.type)
  const url = useFileUrl(
    item.file,
    kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'pdf',
  )
  const [text, setText] = useState<string>()
  const [note, setNote] = useState('')
  const size = formatFileSize(item.size)

  useEffect(() => {
    if (kind !== 'text' || !item.file) return
    let cancelled = false
    item.file.slice(0, 100_000).text().then((value) => {
      if (cancelled) return
      if (value.includes('\u0000')) {
        setNote('This file can’t be shown as text.')
        return
      }
      const truncated = item.file && item.file.size > 100_000
      setText(truncated ? `${value.trimEnd()}\n\n…` : value)
    }).catch(() => {
      if (!cancelled) setNote('Couldn’t read this file.')
    })
    return () => {
      cancelled = true
    }
  }, [item.file, kind])

  return (
    <>
      <div className="workspace-file-preview-head" title={item.name}>
        <span>{item.name}</span>
        {size ? <span>{size}</span> : null}
      </div>
      <div className="file-preview-stage is-embedded">
        {kind === 'image' && url ? <img src={url} alt={item.name} /> : null}
        {kind === 'video' && url ? <video src={url} controls /> : null}
        {kind === 'audio' && url ? <audio src={url} controls /> : null}
        {kind === 'pdf' && url ? <iframe title={item.name} src={url} /> : null}
        {kind === 'text' ? (
          text !== undefined ? <pre>{text || 'Empty file'}</pre> : <p>{note || (item.file ? 'Opening file…' : 'This file is no longer available to preview.')}</p>
        ) : null}
        {kind === 'file' ? <p>No visual preview for this file type.{size ? ` ${size}.` : ''}</p> : null}
        {note && kind !== 'text' ? <p>{note}</p> : null}
      </div>
    </>
  )
}

function AttachmentChip({
  item,
  onRemove,
  onOpen,
}: {
  item: ChatAttachment
  onRemove?: () => void
  onOpen?: (item: ChatAttachment) => void
}) {
  const kind = previewKind(item.name, item.type)
  const url = useFileUrl(item.file, kind === 'image')

  const size = formatFileSize(item.size)
  const [failed, setFailed] = useState(false)
  const thumbnail = url && !failed
  const Icon = kind === 'audio' ? FileMusic : kind === 'video' ? FileVideo : kind === 'image' ? ImageIcon : FileText
  const extension = item.name.match(/\.([a-z0-9]{1,8})$/i)?.[1]
  const detail = [extension?.toUpperCase() || 'File', size].filter(Boolean).join(' · ')
  const body = (
    <>
      {thumbnail ? (
        <img className="chats-attachment-thumb" src={url} alt="" draggable={false} onError={() => setFailed(true)} />
      ) : (
        <span className="chats-attachment-glyph" aria-hidden="true">
          <Icon size={20} strokeWidth={1.6} />
        </span>
      )}
      <span className="chats-attachment-copy">
        {thumbnail && <ImageIcon size={13} aria-hidden="true" />}
        <span className="chats-attachment-name" title={item.name}>{item.name}</span>
        {!thumbnail ? <span className="chats-attachment-meta">{detail}</span> : null}
      </span>
    </>
  )

  return (
    <li data-kind={kind} className={`chats-attachment${thumbnail ? ' has-thumb' : ''}`}>
      {onOpen ? (
        <button
          type="button"
          className="chats-attachment-open"
          aria-label={`Open ${item.name}`}
          onClick={() => onOpen(item)}
        >
          {body}
        </button>
      ) : (
        <span className="chats-attachment-open">{body}</span>
      )}
      {onRemove ? (
        <button type="button" aria-label={`Remove ${item.name}`} onClick={onRemove}>
          <X size={14} strokeWidth={1.6} />
        </button>
      ) : null}
    </li>
  )
}

export function AttachmentChips({
  items,
  onRemove,
  onOpen,
}: {
  items: ChatAttachment[]
  onRemove?: (index: number) => void
  onOpen?: (item: ChatAttachment, items: ChatAttachment[]) => void
}) {
  if (!items.length) return null
  return (
    <ul className={`chats-attachments${onRemove ? '' : ' sent-attachments'}`} aria-label={onRemove ? 'Attachments' : 'Sent attachments'}>
      {items.map((item, index) => (
        <AttachmentChip
          key={`${item.name}:${item.size}:${item.file?.lastModified ?? index}`}
          item={item}
          onRemove={onRemove ? () => onRemove(index) : undefined}
          onOpen={onOpen ? () => onOpen(item, items) : undefined}
        />
      ))}
    </ul>
  )
}

/** Centered image viewer. Closes on Escape, Backspace or a click outside. */
export function ImageLightbox({
  item,
  onClose,
}: {
  item: ChatAttachment
  onClose: () => void
}) {
  const url = useFileUrl(item.file, true)
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef(0)
  const closingRef = useRef(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const close = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    setClosing(true)
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => onCloseRef.current(), 170)
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' && event.key !== 'Backspace') return
      event.preventDefault()
      close()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.clearTimeout(closeTimer.current)
    }
  }, [close])

  return createPortal(
    <div
      className={`image-lightbox${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={item.name}
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <figure className="image-lightbox-frame">
        {url ? <img src={url} alt={item.name} /> : null}
        <figcaption>{item.name}</figcaption>
      </figure>
    </div>,
    document.body,
  )
}
