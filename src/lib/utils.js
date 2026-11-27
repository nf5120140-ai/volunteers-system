export const ils = (n) => '₪' + Math.round(Number(n || 0)).toLocaleString('he-IL')
export const num = (n, d = 1) => Number(n || 0).toLocaleString('he-IL', { maximumFractionDigits: d })

export const fmtDate = (d) => {
  if (!d) return ''
  const [y, m, day] = String(d).slice(0, 10).split('-')
  return `${day}.${m}.${y.slice(2)}`
}
export const hhmm = (t) => (t ? String(t).slice(0, 5) : '')
export const today = () => new Date().toISOString().slice(0, 10)

export const HEB_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר']

// month key "2026-11"
export const monthKey = (d = new Date()) => {
  const x = typeof d === 'string' ? new Date(d) : d
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`
}
export const monthLabel = (key) => {
  const [y, m] = key.split('-')
  return `${HEB_MONTHS[Number(m) - 1]} ${y}`
}
export const monthRange = (key) => {
  const [y, m] = key.split('-').map(Number)
  const start = `${key}-01`
  const end = new Date(y, m, 0)
  return [start, `${key}-${String(end.getDate()).padStart(2, '0')}`]
}
export const lastMonths = (n) => {
  const out = []
  const d = new Date()
  d.setDate(1)
  for (let i = 0; i < n; i++) {
    out.push(monthKey(d))
    d.setMonth(d.getMonth() - 1)
  }
  return out
}

export const STATUS = {
  pending: { label: 'ממתין לבדיקה', cls: 'chip-warn' },
  reviewed: { label: 'נבדק ע״י רכז', cls: 'chip-info' },
  approved: { label: 'אושר', cls: 'chip-ok' },
  returned: { label: 'הוחזר לתיקון', cls: 'chip-bad' },
  paid: { label: 'שולם', cls: 'chip-paid' },
}

export const PAY_METHODS = ['העברה בנקאית', 'מזומן', 'צ׳ק', 'כרטיס אשראי', 'ביט / פייבוקס', 'אחר']

export const maskId = (id) => (id ? '●●●●●' + String(id).slice(-4) : '')

export function downloadCSV(filename, headers, rows) {
  const esc = (v) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = '﻿' + [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename.endsWith('.csv') ? filename : filename + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export const errText = (e) => {
  const m = e?.message || String(e || '')
  if (m.includes('Invalid login credentials')) return 'אימייל או סיסמה שגויים'
  if (m.includes('Email not confirmed')) return 'יש לאשר את כתובת האימייל דרך הקישור שנשלח אליך'
  if (m.includes('duplicate key') && m.includes('phone')) return 'כבר קיים מתנדב עם מספר הטלפון הזה'
  if (m.includes('row-level security')) return 'אין לך הרשאה לפעולה הזו'
  if (m.includes('volunteers_id_valid')) return 'מספר תעודת זהות לא תקין – ספרת הביקורת אינה תואמת'
  if (m.includes('volunteers_branch_fk')) return 'מספר הסניף לא קיים בבנק שנבחר'
  if (m.includes('volunteers_bank_account_fmt')) return 'מספר חשבון לא תקין'
  return m
}

// Israeli ID number check digit validation
export function validIsraeliId(v) {
  const raw = String(v || '').replace(/\D/g, '')
  if (raw.length < 5 || raw.length > 9) return false
  const s = raw.padStart(9, '0')
  if (s === '000000000') return false
  let sum = 0
  for (let i = 0; i < 9; i++) {
    let d = Number(s[i]) * (i % 2 === 0 ? 1 : 2)
    if (d > 9) d -= 9
    sum += d
  }
  return sum % 10 === 0
}
