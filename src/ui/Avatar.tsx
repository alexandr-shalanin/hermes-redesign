import type { CSSProperties } from 'react'
import type { IconComponent } from './types'

interface AvatarProps {
  label: string
  initials?: string
  icon?: IconComponent
  size?: number
}

export function Avatar({ label, initials, icon: Icon, size = 28 }: AvatarProps) {
  const style: CSSProperties = {
    width: size,
    height: size,
    fontSize: `${Math.max(9, Math.round(size * 0.38)) / 16}rem`,
  }

  return (
    <span className="avatar" role="img" aria-label={label} style={style}>
      {Icon ? (
        <Icon size={Math.round(size * 0.52)} strokeWidth={1.5} />
      ) : (
        initials
      )}
    </span>
  )
}
