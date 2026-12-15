import type { Wallpaper } from '../lib/useWallpapers'
import { appIconSrc, DEFAULT_APP_ICON } from '../lib/appIcons'
import type { AppIconId } from '../lib/appIcons'
import { WallpaperImage } from './WallpaperImage'

interface BootScreenProps {
  wallpaper?: Wallpaper
  status: string
  detail: string
  progress: { done: number; total: number }
  appIcon?: AppIconId
}

export function BootScreen({
  wallpaper,
  status,
  detail,
  progress,
  appIcon = DEFAULT_APP_ICON,
}: BootScreenProps) {
  const percent = progress.total > 0
    ? Math.round((progress.done / progress.total) * 100)
    : 0

  return (
    <div
      className="boot-screen"
      role="status"
      aria-live="polite"
      aria-label={status}
    >
      {wallpaper ? (
        <WallpaperImage wallpaper={wallpaper} className="boot-wallpaper" />
      ) : null}
      <div className="boot-veil" aria-hidden="true" />
      <div className="boot-card">
        <span className="boot-mark" aria-hidden="true">
          <img src={appIconSrc(appIcon)} alt="" draggable={false} />
        </span>
        <span className="boot-eyebrow">Hermes Desktop</span>
        <h1 className="boot-title">{status}</h1>
        <p className="boot-detail">
          {progress.total > 0
            ? `${progress.done} of ${progress.total} chats`
            : detail}
        </p>
        <div
          className={`boot-progress${progress.total > 0 ? ' is-determinate' : ''}`}
          aria-hidden="true"
        >
          <span
            style={progress.total > 0 ? { width: `${percent}%` } : undefined}
          />
        </div>
      </div>
    </div>
  )
}
