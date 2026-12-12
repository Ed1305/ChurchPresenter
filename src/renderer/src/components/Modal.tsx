import { ReactNode, useEffect, useRef } from 'react'
import { X } from 'lucide-react'

interface Props {
  title: string
  onClose(): void
  children: ReactNode
  footer?: ReactNode
  small?: boolean
  wide?: boolean
}

/** Accessible modal: focus moves in, Tab stays inside, Esc closes, focus returns on close. */
export function Modal({ title, onClose, children, footer, small, wide }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const el = ref.current
    const first = el?.querySelector<HTMLElement>('input, textarea, select, button:not([data-close])')
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key === 'Tab' && el) {
        const f = [...el.querySelectorAll<HTMLElement>('input, textarea, select, button, [tabindex="0"]')].filter((n) => !n.hasAttribute('disabled'))
        if (!f.length) return
        const a = f[0]
        const z = f[f.length - 1]
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() }
      }
    }
    el?.addEventListener('keydown', onKey)
    return () => { el?.removeEventListener('keydown', onKey); prev?.focus() }
  }, [onClose])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`modal${small ? ' small' : ''}${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn icon ghost" data-close aria-label="Close" title="Close (Esc)" onClick={onClose}><X /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}
