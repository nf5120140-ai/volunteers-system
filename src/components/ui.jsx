import { useEffect } from 'react'
import { STATUS } from '../lib/utils'

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="x" onClick={onClose} aria-label="סגירה">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, children, style }) {
  return (
    <label className="field" style={style}>
      {label}
      {children}
    </label>
  )
}

export const Kpi = ({ label, value, sub, dark, color }) => (
  <div className={'kpi' + (dark ? ' dark' : '')}>
    <div className="l">{label}</div>
    <div className="v" style={color ? { color } : null}>{value}</div>
    {sub && <div className="small muted" style={dark ? { color: '#C9D6DA' } : null}>{sub}</div>}
  </div>
)

export const StatusChip = ({ s }) => <span className={'chip ' + (STATUS[s]?.cls || '')}>{STATUS[s]?.label || s}</span>

export const Spinner = () => <div className="spinner" role="status" aria-label="טוען" />

export const Err = ({ e }) => (e ? <div className="err">{e}</div> : null)

export const Empty = ({ children }) => <div className="empty">{children}</div>

export function Bar({ value, max }) {
  const p = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div className="bar">
      <div className={value > max && max > 0 ? 'over' : ''} style={{ width: p + '%' }} />
    </div>
  )
}

export const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('״')
