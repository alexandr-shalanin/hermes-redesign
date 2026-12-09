import type { ButtonHTMLAttributes, ReactNode } from 'react'

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: every icon button must be announced. */
  label: string
  active?: boolean
  small?: boolean
  children: ReactNode
}

export function IconButton({
  label,
  active,
  small,
  className = '',
  children,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const classes = [
    'icon-btn',
    small ? 'icon-btn-sm' : '',
    active ? 'is-active' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type={type}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      className={classes}
      {...rest}
    >
      {children}
    </button>
  )
}
