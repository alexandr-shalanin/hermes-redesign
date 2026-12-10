import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, InputHTMLAttributes } from 'react'

interface AutoSizeInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** Horizontal padding plus a little breathing room, in pixels. */
  padding?: number
  minWidth?: number
  maxWidth?: number
  inputClassName?: string
  inputStyle?: CSSProperties
}

/** Text input that hugs its value instead of stretching across the panel. */
export function AutoSizeInput({
  padding = 36,
  minWidth = 96,
  maxWidth = 280,
  className,
  inputClassName,
  inputStyle,
  placeholder,
  value,
  ...props
}: AutoSizeInputProps) {
  const measureRef = useRef<HTMLSpanElement>(null)
  const [width, setWidth] = useState(minWidth)
  const text =
    value === undefined || value === null || value === ''
      ? (placeholder ?? ' ')
      : String(value)

  useLayoutEffect(() => {
    const measure = measureRef.current
    if (!measure) return
    const next = Math.min(
      maxWidth,
      Math.max(minWidth, Math.ceil(measure.getBoundingClientRect().width) + padding),
    )
    setWidth((current) => (current === next ? current : next))
  }, [text, padding, minWidth, maxWidth])

  return (
    <span className={`auto-size-input${className ? ` ${className}` : ''}`}>
      <span ref={measureRef} className="auto-size-measure" aria-hidden="true">
        {text}
      </span>
      <input
        {...props}
        className={inputClassName}
        placeholder={placeholder}
        value={value}
        style={{ ...inputStyle, width }}
      />
    </span>
  )
}
