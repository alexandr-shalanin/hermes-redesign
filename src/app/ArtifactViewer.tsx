import { useEffect, useMemo, useRef } from 'react'
import { ArrowLeft, FileText } from 'lucide-react'
import { DEFAULT_ARTIFACT_THEME, artifactDocument } from '../lib/artifacts'
import type { ArtifactTheme, HtmlArtifact } from '../lib/artifacts'
import { isExternalHref, openExternal } from '../lib/links'
import { formatFileSize } from './FileAttachment'
import type { ChatAttachment } from './data'

function splitFilename(name: string) {
  const match = /^(.*?)(\.[A-Za-z0-9]{1,8})$/.exec(name)
  return match ? { base: match[1], ext: match[2] } : { base: name, ext: '' }
}

function attachmentMeta(item: ChatAttachment) {
  const { ext } = splitFilename(item.name)
  const extension = ext.replace(/^\./, '').toUpperCase()
  const label = item.type.startsWith('image/')
    ? 'Image'
    : item.type === 'application/pdf' || extension === 'PDF'
      ? 'PDF'
      : item.type.startsWith('text/')
        || /^(?:TXT|MD|CSV|JSON|YAML|YML|LOG|HTML?|XML)$/.test(extension)
        ? 'Text'
        : extension || item.type || 'File'
  const size = formatFileSize(item.size)
  return [label, size].filter(Boolean).join(' · ')
}

export function ArtifactCard({
  artifact,
  onOpen,
}: {
  artifact: HtmlArtifact
  onOpen?: (artifact: HtmlArtifact) => void
}) {
  const title = artifact.title || artifact.name.replace(/\.(?:xhtml|html?)$/i, '')
  return (
    <button
      type="button"
      className="artifact-card"
      aria-label={`Open ${title}`}
      disabled={!onOpen}
      onClick={() => onOpen?.(artifact)}
    >
      <span className="artifact-card-glyph" aria-hidden="true">
        <FileText size={18} strokeWidth={1.5} />
      </span>
      <span className="artifact-card-copy">
        <span className="artifact-card-name" title={title}>
          <span className="artifact-card-base">{title}</span>
        </span>
        <span className="artifact-card-meta">Статья</span>
      </span>
    </button>
  )
}

export function AgentFileCard({
  item,
  onOpen,
}: {
  item: ChatAttachment
  onOpen?: (item: ChatAttachment) => void
}) {
  const { base, ext } = splitFilename(item.name)
  return (
    <button
      type="button"
      className="artifact-card"
      aria-label={`Open ${item.name}`}
      disabled={!onOpen}
      onClick={() => onOpen?.(item)}
    >
      <span className="artifact-card-glyph" aria-hidden="true">
        <FileText size={18} strokeWidth={1.5} />
      </span>
      <span className="artifact-card-copy">
        <span className="artifact-card-name" title={item.name}>
          <span className="artifact-card-base">{base}</span>
          {ext ? <span className="artifact-card-ext">{ext}</span> : null}
        </span>
        <span className="artifact-card-meta">{attachmentMeta(item)}</span>
      </span>
    </button>
  )
}

function readArtifactTheme(): ArtifactTheme {
  if (typeof window === 'undefined') return DEFAULT_ARTIFACT_THEME
  const root = getComputedStyle(document.documentElement)
  const value = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback
  return {
    background: value('--bg', DEFAULT_ARTIFACT_THEME.background),
    text: value('--text-1', DEFAULT_ARTIFACT_THEME.text),
    textMuted: value('--text-2', DEFAULT_ARTIFACT_THEME.textMuted),
    border: value('--border', DEFAULT_ARTIFACT_THEME.border),
    borderStrong: value('--border-strong', DEFAULT_ARTIFACT_THEME.borderStrong),
    surface: value('--surface-1', DEFAULT_ARTIFACT_THEME.surface),
    surfaceStrong: value('--surface-2', DEFAULT_ARTIFACT_THEME.surfaceStrong),
    fontMessage: value('--font-message', DEFAULT_ARTIFACT_THEME.fontMessage),
    fontUi: value('--font-ui', DEFAULT_ARTIFACT_THEME.fontUi),
    weightMessage: value('--weight-message', DEFAULT_ARTIFACT_THEME.weightMessage),
    weightHeading: value('--weight-heading', DEFAULT_ARTIFACT_THEME.weightHeading),
    radiusSm: value('--r-sm', DEFAULT_ARTIFACT_THEME.radiusSm),
    radiusXs: value('--r-xs', DEFAULT_ARTIFACT_THEME.radiusXs),
    colorScheme: root.colorScheme || DEFAULT_ARTIFACT_THEME.colorScheme,
  }
}

export function ArtifactViewer({
  artifact,
  onClose,
}: {
  artifact: HtmlArtifact
  onClose: () => void
}) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const title = artifact.title || artifact.name.replace(/\.(?:xhtml|html?)$/i, '')
  const srcDoc = useMemo(() => artifactDocument(artifact.html, readArtifactTheme()), [artifact.html])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    function onMessage(event: MessageEvent) {
      if (event.source !== frameRef.current?.contentWindow) return
      const data = event.data as { type?: unknown; href?: unknown } | null
      if (!data || typeof data !== 'object') return
      if (data.type === 'hermes-artifact-close') {
        onClose()
      } else if (data.type === 'hermes-artifact-link' && typeof data.href === 'string' && isExternalHref(data.href)) {
        void openExternal(data.href)
      }
    }
    document.addEventListener('keydown', onKey)
    window.addEventListener('message', onMessage)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('message', onMessage)
    }
  }, [onClose])

  return (
    <section className="artifact-viewer" role="dialog" aria-modal="true" aria-label={title}>
      <header className="artifact-viewer-head" data-tauri-drag-region>
        <button
          type="button"
          className="icon-btn artifact-viewer-back"
          aria-label="Back to chat"
          title="Back to chat"
          onClick={onClose}
        >
          <ArrowLeft size={18} strokeWidth={1.6} />
        </button>
        <div className="artifact-viewer-heading">
          <span className="artifact-viewer-name" title={title}>{title}</span>
          <span className="artifact-viewer-meta">Статья</span>
        </div>
      </header>
      <div className="artifact-viewer-body">
        <iframe
          ref={frameRef}
          className="artifact-viewer-frame"
          title={title}
          srcDoc={srcDoc}
          sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
        />
      </div>
    </section>
  )
}
