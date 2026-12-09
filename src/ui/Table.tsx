import type { ReactNode } from 'react'

export function Table({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`table-wrap ${className}`.trim()}>
      <table className="table">{children}</table>
    </div>
  )
}
