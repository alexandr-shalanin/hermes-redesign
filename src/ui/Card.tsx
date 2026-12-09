import type { HTMLAttributes, ReactNode } from 'react'

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  selected?: boolean
  children: ReactNode
}

export function Card({ selected, className = '', children, ...rest }: CardProps) {
  return (
    <div
      className={`card${selected ? ' is-selected' : ''}${className ? ` ${className}` : ''}`}
      {...rest}
    >
      {children}
    </div>
  )
}
