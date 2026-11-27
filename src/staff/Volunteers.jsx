import { useCallback, useEffect, useMemo, useState } from 'react'
import BankFields from './BankFields'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useApp } from '../App'
import { Empty, Err, Field, Modal, Spinner, initials } from '../components/ui'
import { errText, monthKey, monthRange, num, validIsraeliId } from '../lib/utils'

export default function Volunteers() {
  const { isAdmin, regions, facilities } = useApp()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const [rows, setRows] = useState(null)
  const [hours, setHours] = useState({})
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('active')
  const [region, setRegion] = useState('')
  const [fac, setFac] = useState('')
  const [adding, setAdding] = useState(params.get('new') === '1')

  const load = useCallback(async () => {
    const [from, to] = monthRange(monthKey())
    const [v, r] = await Promise.all([
      supabase.from('volunteers').select('*, volunteer_facilities(facility_id)').order('last_name').order('first_name'),
      supabase.from('reports').select('volunteer_id, hours').gte('date', from).lte('date', to).neq('status', 'returned'),
    ])
    setRows(v.data || [])
    const h = {}
    ;(r.data || []).forEach((x) => (h[x.volunteer_id] = (h[x.volunteer_id] || 0) + Number(x.hours || 0)))
    setHours(h)
  }, [])
  useEffect(() => { load() }, [load])

  const list = useMemo(() => {
    if (!rows) return []
    const s = q.trim()
    return rows.filter((v) =>
      (!status || v.status === status) && (!region || v.region_id === region) &&
      (!fac || v.volunteer_facilities.some((x) => x.facility_id === fac)) &&
      (!s || v.full_name.includes(s) || v.phone.includes(s) || v.id_number.includes(s) || (v.email || '').includes(s)))
  }, [rows, q, status, region, fac])

  const facName = (id) => facilities.find((f) => f.id === id)?.name
  const regName = (id) => regions.find((r) => r.id === id)?.name

  return (
    <>
      <div className="page-head">
        <div><h1>{isAdmin ? 'אלפון מתנדבים' : 'המתנדבים שלי'}</h1><div className="muted">{rows ? `${list.length} מתנדבים` : ''}</div></div>
        {isAdmin && <button className="btn primary" onClick={() => setAdding(true)}>+ מתנדב חדש</button>}
      </div>
      <div className="card stack">
        <div className="row">
          <input className="input grow" style={{ minWidth: 200 }} placeholder="חיפוש לפי שם, טלפון, ת.ז. או אימייל" aria-label="חיפוש" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" aria-label="סטטוס" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">פעילים</option><option value="inactive">לא פעילים</option><option value="">הכל</option>
          </select>
          {isAdmin && (
            <select className="input" aria-label="מרחב" value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="">כל המרחבים</option>{regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          )}
          <select className="input" aria-label="מתקן" value={fac} onChange={(e) => setFac(e.target.value)}>
            <option value="">כל המתקנים</option>{facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </div>
        {!rows ? <Spinner /> : list.length === 0 ? <Empty>לא נמצאו מתנדבים</Empty> : (
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 760 }}>
              <thead><tr><th>שם</th><th>טלפון</th><th>מרחב</th><th>מיקומים</th><th>תגמול</th><th>שעות החודש</th><th>סטטוס</th></tr></thead>
              <tbody>
                {list.map((v) => (
                  <tr key={v.id} className="click" onClick={() => nav(`/volunteers/${v.id}`)}>
                    <td><div className="row" style={{ flexWrap: 'nowrap' }}><span className="avatar sm">{initials(v.full_name)}</span><b style={{ fontWeight: 500 }}>{v.full_name}</b></div></td>
                    <td dir="ltr" style={{ textAlign: 'right' }}>{v.phone}</td>
                    <td>{regName(v.region_id) || '—'}</td>
                    <td className="small">{v.volunteer_facilities.map((x) => facName(x.facility_id)).filter(Boolean).join(', ') || '—'}</td>
                    <td className="small">{v.pay_type === 'lesson' ? `לשיעור ₪${num(v.lesson_rate)}` : `שעתי ₪${num(v.hourly_rate)}`}</td>
                    <td>{num(hours[v.id] || 0)}</td>
                    <td><span className={'chip ' + (v.status === 'active' ? 'chip-ok' : '')}>{v.status === 'active' ? 'פעיל' : 'לא פעיל'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {adding && (
        <VolunteerForm onClose={() => { setAdding(false); setParams({}) }}
          onSaved={(id) => { setAdding(false); nav(`/volunteers/${id}`) }} />
      )}
    </>
  )
}

export function VolunteerForm({ volunteer, onClose, onSaved, inline }) {
  const { regions, facilities, isAdmin } = useApp()
  const v = volunteer || {}
  const [f, setF] = useState({
    first_name: v.first_name || '', last_name: v.last_name || '', id_number: v.id_number || '', phone: v.phone || '', email: v.email || '',
    region_id: v.region_id || '', status: v.status || 'active', pay_type: v.pay_type || 'hourly',
    hourly_rate: v.hourly_rate ?? '', lesson_rate: v.lesson_rate ?? '', travel_rate: v.travel_rate ?? '',
    bank_code: v.bank_code ?? '', bank_branch: v.bank_branch ?? '', bank_account: v.bank_account || '', notes: v.notes || '',
  })
  const [facs, setFacs] = useState(new Set((v.volunteer_facilities || []).map((x) => x.facility_id)))
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [bankOk, setBankOk] = useState(true)
  const idDigits = f.id_number.replace(/\D/g, '')
  const idOk = idDigits.length >= 5 && validIsraeliId(idDigits)
  const idBad = idDigits.length >= 8 && !idOk
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setSaved(false) }

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const payload = {
      ...f, region_id: f.region_id || null, phone: f.phone.trim(), id_number: f.id_number.replace(/\D/g, ''),
      first_name: f.first_name.trim(), last_name: f.last_name.trim(),
      bank_code: f.bank_code === '' ? null : Number(f.bank_code), bank_branch: f.bank_branch === '' ? null : Number(f.bank_branch),
      bank_account: f.bank_account.replace(/\D/g, '') || null,
      hourly_rate: Number(f.hourly_rate || 0), lesson_rate: Number(f.lesson_rate || 0), travel_rate: Number(f.travel_rate || 0),
    }
    if (!validIsraeliId(payload.id_number)) { setBusy(false); return setErr('מספר תעודת זהות לא תקין – ספרת הביקורת אינה תואמת') }
    if (!bankOk) { setBusy(false); return setErr('יש לתקן את פרטי הבנק') }
    let id = v.id
    const res = id
      ? await supabase.from('volunteers').update(payload).eq('id', id)
      : await supabase.from('volunteers').insert(payload).select('id').single()
    if (res.error) { setBusy(false); return setErr(errText(res.error)) }
    if (!id) id = res.data.id
    if (isAdmin) {
      await supabase.from('volunteer_facilities').delete().eq('volunteer_id', id)
      if (facs.size) await supabase.from('volunteer_facilities').insert([...facs].map((fid) => ({ volunteer_id: id, facility_id: fid })))
    }
    setBusy(false)
    setSaved(true)
    onSaved?.(id)
  }

  const visibleFacs = facilities.filter((x) => x.active && (!f.region_id || !x.region_id || x.region_id === f.region_id))
  const form = (
    <form className="stack" onSubmit={save}>
      <div className="form-grid">
        <Field label="שם פרטי"><input required value={f.first_name} onChange={set('first_name')} /></Field>
        <Field label="שם משפחה"><input required value={f.last_name} onChange={set('last_name')} /></Field>
        <Field label="מספר תעודת זהות">
          <input required inputMode="numeric" maxLength={9} value={f.id_number} onChange={set('id_number')}
            aria-invalid={idBad} style={idBad ? { borderColor: '#C2410C' } : idOk ? { borderColor: '#2F8F6B' } : null} />
          {idBad && <span className="small" style={{ color: 'var(--bad)' }}>מספר תעודת זהות לא תקין (ספרת ביקורת שגויה)</span>}
          {idOk && <span className="small" style={{ color: '#2F7A55' }}>✓ תקין</span>}
        </Field>
        <Field label="טלפון נייד"><input required type="tel" dir="ltr" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="אימייל"><input type="email" dir="ltr" value={f.email} onChange={set('email')} /></Field>
        <Field label="מרחב">
          <select value={f.region_id} onChange={set('region_id')} disabled={!isAdmin}>
            <option value="">ללא</option>{regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </Field>
        <Field label="סטטוס">
          <select value={f.status} onChange={set('status')}><option value="active">פעיל</option><option value="inactive">לא פעיל</option></select>
        </Field>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small" style={{ color: 'var(--soft)', marginBottom: 6 }}>מיקומי פעילות{!isAdmin && ' (שינוי ע״י הנהלה)'}</legend>
        <div className="row">
          {visibleFacs.length === 0 && <span className="muted small">אין מתקנים. יש להוסיף מתקנים במסך "מתקנים".</span>}
          {visibleFacs.map((x) => (
            <label key={x.id} className="tag" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer', padding: '6px 10px' }}>
              <input type="checkbox" disabled={!isAdmin} checked={facs.has(x.id)}
                onChange={() => { const s = new Set(facs); s.has(x.id) ? s.delete(x.id) : s.add(x.id); setFacs(s); setSaved(false) }} />
              {x.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="form-grid">
        <Field label="סוג תגמול">
          <select value={f.pay_type} onChange={set('pay_type')}><option value="hourly">לפי שעות</option><option value="lesson">לפי שיעורים / פעילויות</option></select>
        </Field>
        {f.pay_type === 'hourly'
          ? <Field label="תעריף שעתי (₪)"><input type="number" min="0" step="0.5" value={f.hourly_rate} onChange={set('hourly_rate')} /></Field>
          : <Field label="תעריף לשיעור (₪)"><input type="number" min="0" step="0.5" value={f.lesson_rate} onChange={set('lesson_rate')} /></Field>}
        <Field label="החזר נסיעות להגעה (₪)"><input type="number" min="0" step="0.5" value={f.travel_rate} onChange={set('travel_rate')} /></Field>
      </div>
      <BankFields value={f} onChange={(patch) => { setF({ ...f, ...patch }); setSaved(false) }} onValidity={setBankOk} />
      <Field label="הערות"><textarea rows="3" value={f.notes} onChange={set('notes')} /></Field>
      <Err e={err} />
      {saved && inline && <div className="okmsg">נשמר</div>}
      <div className="row">
        <button className="btn primary" disabled={busy}>{v.id ? 'שמירת שינויים' : 'הוספת מתנדב'}</button>
        {onClose && <button type="button" className="btn" onClick={onClose}>ביטול</button>}
      </div>
    </form>
  )
  if (inline) return form
  return <Modal title="מתנדב חדש" onClose={onClose} wide>{form}</Modal>
}
