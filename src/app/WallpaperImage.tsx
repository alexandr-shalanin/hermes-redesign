import { useLayoutEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import type { Wallpaper } from '../lib/useWallpapers'

interface WallpaperImageProps {
  wallpaper: Wallpaper
  className?: string
  lazy?: boolean
  onLoad?: () => void
  onError?: () => void
}

export function WallpaperImage({ wallpaper, className = '', lazy, onLoad, onError }: WallpaperImageProps) {
  const [url, setUrl] = useState('')
  const { image, effects } = wallpaper

  useLayoutEffect(() => {
    const next = URL.createObjectURL(image)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [image])

  return (
    <div
      className={`wallpaper-image ${className}`}
      aria-hidden="true"
      style={{ '--wallpaper-dim': effects.dim / 100 } as CSSProperties}
    >
      {url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          loading={lazy ? 'lazy' : undefined}
          onLoad={onLoad}
          onError={onError}
          style={{
            objectFit: effects.fit,
            filter: `blur(${effects.blur}px) saturate(${effects.saturation}%)`,
            transform: effects.fit === 'cover' && effects.blur ? `scale(${1 + effects.blur / 120})` : undefined,
          }}
        />
      ) : null}
    </div>
  )
}
