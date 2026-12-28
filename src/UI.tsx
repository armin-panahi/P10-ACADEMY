import { useEffect, useRef, type ReactNode } from 'react'
import { X, ChevronLeft } from 'lucide-react'
import type { Student } from './model'
import './dialog-responsive.css'

export function Brand() {
  return (
    <span className="brand" role="img" aria-label="P10 Academy" dir="ltr">
      <img src="/p10-logo.svg" alt="" width="289" height="100" />
      <img src="/p10-logo-reverse.svg" alt="" width="289" height="100" />
    </span>
  )
}
export function Person({ s, sub }: { s: Student; sub?: ReactNode }) {
  return (
    <span className="person">
      <span aria-hidden className={'avatar a' + (s.name.charCodeAt(0) % 5)}>
        {s.name[0]}
      </span>
      <span>
        <b>{s.name}</b>
        <small>{sub ?? <bdi>{s.subject}</bdi>}</small>
      </span>
    </span>
  )
}
export function Card({
  title,
  icon,
  all,
  children,
}: {
  title: string
  icon?: ReactNode
  all?: () => void
  children: ReactNode
}) {
  return (
    <section className="card">
      <header>
        <h2>
          {icon}
          {title}
        </h2>
        {all && (
          <button className="link" onClick={all}>
            مشاهده همه <ChevronLeft size={16} />
          </button>
        )}
      </header>
      {children}
    </section>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}
export function Modal({
  title,
  close,
  children,
  busy,
  error,
}: {
  title: string
  close: () => void
  children: ReactNode
  busy: boolean
  error: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLInputElement>('[data-search]')?.focus()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    ref.current?.scrollTo(0, 0)
  }, [title])
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-heading"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <header>
        <h2 id="modal-heading">{title}</h2>
        <button className="icon" onClick={close} disabled={busy} aria-label="بستن">
          <X />
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      {children}
    </dialog>
  )
}
