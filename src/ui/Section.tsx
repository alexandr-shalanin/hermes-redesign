import type { ReactNode } from 'react'

interface SectionProps {
  index: string
  title: string
  description?: string
  children: ReactNode
  id?: string
}

export function Section({
  index,
  title,
  description,
  children,
  id,
}: SectionProps) {
  return (
    <section className="section" id={id} aria-labelledby={id ? `${id}-title` : undefined}>
      <header className="section-head">
        <span className="t-eyebrow">{index}</span>
        <h2 className="t-h2" id={id ? `${id}-title` : undefined}>
          {title}
        </h2>
        {description ? (
          <p className="t-caption" style={{ maxWidth: 560 }}>
            {description}
          </p>
        ) : null}
      </header>
      {children}
    </section>
  )
}

export function Specimen({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <div className="t-eyebrow spec-label">{label}</div>
      {children}
    </div>
  )
}
