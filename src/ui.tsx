import { type ReactNode, useEffect, useRef } from 'react'
import { X, ArrowLeft } from 'lucide-react'
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  titleAction,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
  titleAction?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      className={wide ? 'modal wide' : 'modal'}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="modal-body">
        <div className="between modal-title">
          <h2>{title}</h2>
          {titleAction}
          <button className="icon" type="button" onClick={onClose} aria-label="Cerrar">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Confirm({
  title,
  children,
  onClose,
  onConfirm,
  label = 'Confirmar',
  danger = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  onConfirm: () => void
  label?: string
  danger?: boolean
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <div>{children}</div>
      <div className="row end mt">
        <button className="btn" onClick={onClose}>
          Cancelar
        </button>
        <button className={'btn ' + (danger ? 'danger' : 'primary')} onClick={onConfirm}>
          {label}
        </button>
      </div>
    </Modal>
  )
}
export function Header({
  title,
  eyebrow,
  back,
  children,
}: {
  title: string
  eyebrow?: string
  back?: () => void
  children?: ReactNode
}) {
  return (
    <header className="page-title">
      <div className="row">
        {back && (
          <button className="icon" onClick={back} aria-label="Volver">
            <ArrowLeft />
          </button>
        )}
        <div>
          {eyebrow && <div className="kicker">{eyebrow}</div>}
          <h1>{title}</h1>
        </div>
      </div>
      {children && <div className="row wrap">{children}</div>}
    </header>
  )
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  )
}
export function Tabs({
  items,
  value,
  onChange,
}: {
  items: string[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="tabs">
      {items.map((v) => (
        <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>
          {v}
        </button>
      ))}
    </div>
  )
}
