import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'
import { AlertCircle, ChevronDown, Search } from 'lucide-react'

function cx(base: string, extra?: string) {
  return extra ? `${base} ${extra}` : base
}

export function TextField({
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx('field', className)} {...rest} />
}

export function SearchField({
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="field-wrap">
      <Search size={16} strokeWidth={1.5} />
      <input
        type="search"
        className={cx('field', className)}
        {...rest}
      />
    </div>
  )
}

export function TextArea({
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx('field', className)} {...rest} />
}

export function SelectField({
  className,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="select-wrap">
      <select className={cx('field', className)} {...rest}>
        {children}
      </select>
      <ChevronDown size={16} strokeWidth={1.5} />
    </div>
  )
}

export function FieldHint({ children }: { children: ReactNode }) {
  return <p className="field-hint">{children}</p>
}

export function FieldError({ children }: { children: ReactNode }) {
  return (
    <p className="field-error">
      <AlertCircle size={13} strokeWidth={1.5} />
      {children}
    </p>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>
}
