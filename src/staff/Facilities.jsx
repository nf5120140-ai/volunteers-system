import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useApp } from '../App'
import { Bar, Empty, Err, Field, Modal } from '../components/ui'
import { downloadCSV, errText, ils, lastMonths, monthKey, monthLabel, monthRange, num } from '../lib/utils'

const TYPES = ['בית סוהר', 'בית ספר', 'מוסד חינוך', 'מרכז פעילות', 'בית אבות', 'בית חולים', 'אחר']

export default function Facilities() {
  const { facilities, regions, isAdmin, reloadMeta } = useApp()
  const [stats, setStats] = useState({})
  const [edit, setEdit] = useState(null)
  const [report, setReport] = useState(null)
  const [showInactive, setShowInactive] = useState(false)

  const load = useCallback(async () => {
    const [from, to] = monthRange(monthKey())
    const [r, vf] = await Promise.all([
      supabase.from('reports').select('facility_id, hours, total').gte('date', from).lte('date', to).neq('status', 'returned'),
      supabase.from('volunteer_facilities').select('facility_id'),
    ])
    const s = {}
    ;(r.data || []).forEach((x) => {
      const o = (s[x.facility_id] ||= { hours: 0, cost: 0, vols: 0 })
      o.hours += Number(x.hours || 0); o.cost += Number(x.total || 0)
    })
    ;(vf.data || []).forEach((x) => ((s[x.facility_id] ||= { hours: 0, cost: 0, vols: 0 }).vols += 1))
    setStats(s)
  }, [])
  useEffect(() => { load() }, [load])

  const list = facilities.filter((f) => showInactive || f.active)
  const regName = (id) => regions.find((r) => r.id === id)?.name

  return (
    <>
      <div className="page-head">
        <div><h1>מתקנים ומיקומים</h1><div className="muted">{facilities.filter((f) => f.active).length} מתקנים פעילים · {monthLabel(monthKey())}</div></div>
        <div className="row">
          <label className="row small"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> הצגת לא פעילים</label>
          {isAdmin && <button className="btn primary" onClick={() => setEdit({})}>+ מתקן חדש</button>}
        </div>
      </div>
      {list.length === 0 ? <div className="card"><Empty>עדיין לא הוגדרו מתקנים</Empty></div> : (
        <div className="grid-cards">
          {list.map((f) => {
            const s = stats[f.id] || { hours: 0, cost: 0, vols: 0 }
            const byBudget = Number(f.monthly_budget) > 0
            return (
              <article key={f.id} className="card stack" style={{ gap: 12, opacity: f.active ? 1 : 0.6 }}>
                <div className="row between" style={{ alignItems: 'flex-start' }}>
                  <div><h2>{f.name}</h2><div className="small muted">{[f.type, regName(f.region_id)].filter(Boolean).join(' · ')}</div></div>
                  <span className="chip">{s.vols} מתנדבים</span>
                </div>
                <div className="small" style={{ color: 'var(--soft)' }}>
                  {f.address && <div>{f.address}</div>}
                  {(f.contact_name || f.contact_phone) && <div>איש קשר: {f.contact_name} {f.contact_phone && <a href={`tel:${f.contact_phone}`} dir="ltr">{f.contact_phone}</a>}</div>}
                </div>
                <div>
                  <div className="row between small" style={{ marginBottom: 5 }}>
                    <span className="muted">{byBudget ? 'ניצול תקציב חודשי' : 'ניצול מכסת שעות'}</span>
                    <b style={{ fontWeight: 500 }}>{byBudget ? `${ils(s.cost)} / ${ils(f.monthly_budget)}` : `${num(s.hours)} / ${num(f.monthly_hours_quota)} ש׳`}</b>
                  </div>
                  <Bar value={byBudget ? s.cost : s.hours} max={byBudget ? Number(f.monthly_budget) : Number(f.monthly_hours_quota)} />
                </div>
                <div className="row">
                  {isAdmin && <button className="btn sm grow" onClick={() => setEdit(f)}>עריכה</button>}
                  <button className="btn sm grow" onClick={() => setReport(f)}>דוח מתקן</button>
                </div>
              </article>
            )
          })}
        </div>
      )}
      {edit && <FacilityForm f={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reloadMeta(); load() }} />}
      {report && <FacilityReport f={report} onClose={() => setReport(null)} />}
    </>
  )
}

function FacilityForm({ f, onClose, onSaved }) {
  const { regions } = useApp()
  const [x, setX] = useState({
    name: f.name || '', type: f.type || '', region_id: f.region_id || '', address: f.address || '',
    contact_name: f.contact_name || '', contact_phone: f.contact_phone || '',
    monthly_hours_quota: f.monthly_hours_quota ?? '', monthly_budget: f.monthly_budget ?? '', active: f.active ?? true,
  })
  const [fields, setFields] = useState([])
  const [err, setErr] = useState('')
  useEffect(() => {
    if (f.id) supabase.from('custom_fields').select('*').eq('facility_id', f.id).order('sort').then(({ data }) => setFields(data || []))
  }, [f.id])
  const set = (k) => (e) => setX({ ...x, [k]: e.target.value })

  const save = async (e) => {
    e.preventDefault()
    const payload = { ...x, region_id: x.region_id || null, monthly_hours_quota: Number(x.monthly_hours_quota || 0), monthly_budget: Number(x.monthly_budget || 0) }
    const res = f.id ? await supabase.from('facilities').update(payload).eq('id', f.id) : await supabase.from('facilities').insert(payload).select('id').single()
    if (res.error) return setErr(errText(res.error))
    const fid = f.id || res.data.id
    await supabase.from('custom_fields').delete().eq('facility_id', fid)
    const clean = fields.filter((c) => c.label.trim())
    if (clean.length) await supabase.from('custom_fields').insert(clean.map((c, i) => ({ facility_id: fid, label: c.label.trim(), field_type: c.field_type, sort: i })))
    onSaved()
  }

  return (
    <Modal title={f.id ? 'עריכת מתקן' : 'מתקן חדש'} onClose={onClose} wide>
      <form className="stack" onSubmit={save}>
        <div className="form-grid">
          <Field label="שם המתקן"><input required value={x.name} onChange={set('name')} /></Field>
          <Field label="סוג">
            <select value={x.type} onChange={set('type')}><option value="">—</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          </Field>
          <Field label="מרחב">
            <select value={x.region_id} onChange={set('region_id')}><option value="">ללא</option>{regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
          </Field>
          <Field label="כתובת"><input value={x.address} onChange={set('address')} /></Field>
          <Field label="איש קשר"><input value={x.contact_name} onChange={set('contact_name')} /></Field>
          <Field label="טלפון איש קשר"><input type="tel" dir="ltr" value={x.contact_phone} onChange={set('contact_phone')} /></Field>
          <Field label="מכסת שעות חודשית"><input type="number" min="0" value={x.monthly_hours_quota} onChange={set('monthly_hours_quota')} /></Field>
          <Field label="תקציב חודשי (₪)"><input type="number" min="0" value={x.monthly_budget} onChange={set('monthly_budget')} /></Field>
          <Field label="סטטוס">
            <select value={x.active ? '1' : '0'} onChange={(e) => setX({ ...x, active: e.target.value === '1' })}><option value="1">פעיל</option><option value="0">לא פעיל</option></select>
          </Field>
        </div>
        <div className="small muted">אם הוגדר תקציב חודשי – הבקרה תהיה לפי עלות. אחרת לפי מכסת שעות.</div>
        <div className="stack" style={{ gap: 8, border: '1px dashed #B8C4CC', borderRadius: 10, padding: 12 }}>
          <b>שדות דיווח מותאמים למתקן</b>
          <div className="small muted">שדות נוספים שהמתנדב ימלא בכל דיווח במתקן הזה, למשל "מספר משתתפים" או "נושא השיעור".</div>
          {fields.map((c, i) => (
            <div key={i} className="row">
              <input className="input grow" placeholder="שם השדה" aria-label="שם השדה" value={c.label} onChange={(e) => setFields(fields.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
              <select className="input" aria-label="סוג השדה" value={c.field_type} onChange={(e) => setFields(fields.map((y, j) => (j === i ? { ...y, field_type: e.target.value } : y)))}>
                <option value="text">טקסט</option><option value="number">מספר</option>
              </select>
              <button type="button" className="btn sm danger" onClick={() => setFields(fields.filter((_, j) => j !== i))}>הסרה</button>
            </div>
          ))}
          <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setFields([...fields, { label: '', field_type: 'text' }])}>+ הוספת שדה</button>
        </div>
        <Err e={err} />
        <div className="row"><button className="btn primary">שמירה</button><button type="button" className="btn" onClick={onClose}>ביטול</button></div>
      </form>
    </Modal>
  )
}

function FacilityReport({ f, onClose }) {
  const [month, setMonth] = useState(monthKey())
  const [rows, setRows] = useState(null)
  useEffect(() => {
    const [from, to] = monthRange(month)
    supabase.from('reports').select('volunteer_id, hours, lessons, total, status, volunteers(full_name)').eq('facility_id', f.id)
      .gte('date', from).lte('date', to).neq('status', 'returned')
      .then(({ data }) => {
        const by = {}
        ;(data || []).forEach((r) => {
          const o = (by[r.volunteer_id] ||= { name: r.volunteers?.full_name, n: 0, hours: 0, lessons: 0, total: 0 })
          o.n++; o.hours += Number(r.hours || 0); o.lessons += Number(r.lessons || 0); o.total += Number(r.total || 0)
        })
        setRows(Object.values(by).sort((a, b) => b.total - a.total))
      })
  }, [f.id, month])
  const tot = (k) => (rows || []).reduce((s, r) => s + r[k], 0)
  const exp = () => downloadCSV(`דוח-${f.name}-${month}`, ['מתנדב', 'פעילויות', 'שעות', 'שיעורים', 'עלות'],
    [...rows.map((r) => [r.name, r.n, r.hours, r.lessons, r.total]), ['סה״כ', tot('n'), tot('hours'), tot('lessons'), tot('total')]])
  return (
    <Modal title={`דוח מתקן – ${f.name}`} onClose={onClose} wide>
      <div className="row between">
        <select className="input" aria-label="חודש" value={month} onChange={(e) => setMonth(e.target.value)}>
          {lastMonths(13).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        {rows?.length > 0 && <button className="btn" onClick={exp}>ייצוא ל-Excel</button>}
      </div>
      {!rows ? <div className="spinner" /> : rows.length === 0 ? <Empty>אין פעילות בחודש זה</Empty> : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>מתנדב</th><th>פעילויות</th><th>שעות</th><th>עלות</th></tr></thead>
            <tbody>
              {rows.map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.n}</td><td>{num(r.hours)}</td><td className="num">{ils(r.total)}</td></tr>)}
              <tr><td><b>סה״כ</b></td><td><b>{tot('n')}</b></td><td><b>{num(tot('hours'))}</b></td><td className="num"><b>{ils(tot('total'))}</b></td></tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="small muted">
        {Number(f.monthly_budget) > 0 ? `תקציב חודשי: ${ils(f.monthly_budget)} · ניצול ${Math.round((tot('total') / f.monthly_budget) * 100)}%` : Number(f.monthly_hours_quota) > 0 ? `מכסה חודשית: ${num(f.monthly_hours_quota)} שעות · ניצול ${Math.round((tot('hours') / f.monthly_hours_quota) * 100)}%` : ''}
      </div>
    </Modal>
  )
}
