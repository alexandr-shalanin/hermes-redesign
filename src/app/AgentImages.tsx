import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ImageOff } from 'lucide-react'
import type { AgentImage } from '../lib/agentMedia'
import { readGatewayImage } from '../lib/hermes'
import type { HermesEndpoint } from '../lib/hermes'

const imageCache = new Map<string, Promise<string>>()

function cacheKey(endpoint: HermesEndpoint, image: AgentImage, profile?: string) {
  return `${endpoint.url}\u0000${endpoint.token}\u0000${profile ?? ''}\u0000${image.path}`
}

function loadImage(
  endpoint: HermesEndpoint | null | undefined,
  image: AgentImage,
  profile?: string,
): Promise<string> {
  if (image.url) return Promise.resolve(image.url)
  if (!endpoint) return Promise.reject(new Error('Not connected to Hermes.'))
  const key = cacheKey(endpoint, image, profile)
  const cached = imageCache.get(key)
  if (cached) return cached
  const promise = readGatewayImage(endpoint, image.path, profile)
  imageCache.set(key, promise)
  promise.catch(() => {
    if (imageCache.get(key) === promise) imageCache.delete(key)
  })
  return promise
}

function imageLabel(image: AgentImage, index: number) {
  if (image.alt?.trim()) return image.alt.trim()
  const name = image.path.split(/[\\/]/).filter(Boolean).pop()
  return name ? `Image ${index + 1}: ${name}` : `Image ${index + 1}`
}

function ImageLightbox({
  src,
  alt,
  onClose,
}: {
  src: string
  alt?: string
  onClose: () => void
}) {
  const [closing, setClosing] = useState(false)
  const closeTimer = useRef(0)
  const closingRef = useRef(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  function close() {
    if (closingRef.current) return
    closingRef.current = true
    setClosing(true)
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => onCloseRef.current(), 170)
  }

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
  }, [])

  return createPortal(
    <div
      className={`image-lightbox${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={alt || 'Image'}
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <figure className="image-lightbox-frame">
        <img src={src} alt={alt || ''} />
      </figure>
    </div>,
    document.body,
  )
}

function AgentImageThumb({
  image,
  index,
  endpoint,
  profile,
  onOpen,
}: {
  image: AgentImage
  index: number
  endpoint: HermesEndpoint | null | undefined
  profile?: string
  onOpen: (src: string, alt?: string) => void
}) {
  const [src, setSrc] = useState<string>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    let retryTimer = 0
    let attempts = 0
    setSrc(undefined)
    setFailed(false)

    function run() {
      loadImage(endpoint, image, profile).then((value) => {
        if (!cancelled) setSrc(value)
      }).catch(() => {
        if (cancelled) return
        if (attempts < 1) {
          attempts += 1
          retryTimer = window.setTimeout(run, 450)
          return
        }
        setFailed(true)
      })
    }
    run()

    return () => {
      cancelled = true
      window.clearTimeout(retryTimer)
    }
  }, [endpoint?.url, endpoint?.token, image.path, image.url, profile])

  const alt = image.alt || ''
  if (failed) {
    return (
      <span className="agent-image-failed" title={image.path} aria-label="Image unavailable">
        <ImageOff size={17} strokeWidth={1.5} />
      </span>
    )
  }
  if (!src) return <span className="agent-image-skeleton" aria-hidden="true" />
  return (
    <button
      type="button"
      className="agent-image-button"
      aria-label={`Open ${imageLabel(image, index)}`}
      onClick={() => onOpen(src, alt || undefined)}
    >
      <img src={src} alt={alt} loading="lazy" draggable={false} />
    </button>
  )
}

export function AgentImageGallery({
  images,
  endpoint,
  profile,
}: {
  images: AgentImage[]
  endpoint: HermesEndpoint | null | undefined
  profile?: string
}) {
  const [preview, setPreview] = useState<{ src: string; alt?: string } | null>(null)

  if (!images.length) return null
  return (
    <>
      <div className="agent-images">
        {images.map((image, index) => (
          <AgentImageThumb
            key={`${image.path}:${index}`}
            image={image}
            index={index}
            endpoint={endpoint}
            profile={profile}
            onOpen={(src, alt) => setPreview({ src, alt })}
          />
        ))}
      </div>
      {preview ? (
        <ImageLightbox src={preview.src} alt={preview.alt} onClose={() => setPreview(null)} />
      ) : null}
    </>
  )
}
