import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useApp } from '../App'
import { Empty, Err, Field, Modal, StatusChip } from '../components/ui'
import { PAY_METHODS, errText, fmtDate, hhmm, ils, num, today } from '../lib/utils'

export const REPORT_SELECT = '*, volunteers(id, full_name, pay_type, region_id, bank_code, bank_branch, bank_account), facilities(name)'

// actions available on a report for the current role
function canAct(r, isAdmin) {
  if (isAdmin) return ['pending', 'reviewed', 'returned'].includes(r.status)
  return r.status === 'pending'
}

export default function ReportsTable({ rows, onChanged, showVolunteer = true, compact = false }) {
  const { isAdmin } = useApp()
  const [sel, setSel] = useState(new Set())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [returning, setReturning] = useState(null)
  const [paying, setPaying] = useState(false)
  const [open, setOpen] = useState(null)
  const [editing, setEditing] = useState(null)

  useEffect(() => setSel(new Set()), [rows])

  const toggle = (id) => {
    const s = new Set(sel)
    s.has(id) ? s.delete(id) : s.add(id)
    setSel(s)
  }
  const selRows = rows.filter((r) => sel.has(r.id))
  const actionable = selRows.filter((r) => canAct(r, isAdmin))
  const payable = selRows.filter((r) => r.status === 'approved')

  const setStatus = async (ids, status, note) => {
    setBusy(true); setErr('')
    const patch = { status }
    if (note !== undefined) patch.note = note
    if (status === 'approved') patch.approved_at = new Date().toISOString()
    const { error } = await supabase.from('reports').update(patch).in('id', ids)
    setBusy(false)
    if (error) return setErr(errText(error))
    onChanged?.()
  }
  const approveStatus = isAdmin ? 'approved' : 'reviewed'
  const approveLabel = isAdmin ? 'אישור' : 'תקין'

  const del = async (r) => {
    if (!window.confirm('למחוק את הדיווח?')) return
    const { error } = await supabase.from('reports').delete().eq('id', r.id)
    if (error) return setErr(errText(error))
    setOpen(null)
    onChanged?.()
  }

  const total = useMemo(() => selRows.reduce((s, r) => s + Number(r.total || 0), 0), [selRows])

  if (!rows.length) return <Empty>אין דיווחים להצגה</Empty>

  return (
    <div className="stack">
      {sel.size > 0 && (
        <div className="row no-print" style={{ background: '#F4F6F8', padding: 10, borderRadius: 8 }}>
          <b>{sel.size} נבחרו · {ils(total)}</b>
          {actionable.length > 0 && (
            <>
              <button className="btn sm primary" disabled={busy} onClick={() => setStatus(actionable.map((r) => r.id), approveStatus, null)}>
                {isAdmin ? 'אישור המסומנים' : 'סימון כתקין – העברה להנהלה'}
              </button>
              <button className="btn sm" disabled={busy} onClick={() => setReturning(actionable.map((r) => r.id))}>החזרה לתיקון</button>
            </>
          )}
          {isAdmin && payable.length > 0 && (
            <button className="btn sm dark" onClick={() => setPaying(true)}>תשלום {payable.length} דיווחים מאושרים</button>
          )}
          <button className="btn sm link" onClick={() => setSel(new Set())}>ניקוי בחירה</button>
        </div>
      )}
      <Err e={err} />
      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: compact ? 600 : 1400 }}>
          <thead>
            <tr>
              <th className="no-print" style={{ width: 34 }}>
                <input type="checkbox" aria-label="בחירת הכל" checked={sel.size === rows.length}
                  onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} />
              </th>
              {showVolunteer && <th>מתנדב</th>}
              <th>תאריך</th><th>מיקום</th><th>שעות / שיעורים</th>
              {!compact && <><th title="דיווח נסיעה">נסיעה</th><th>מס׳ אגף</th><th>פירוט משתתפים</th><th>משתתפים</th></>}
              <th>נושא השיעור</th>
              {!compact && <><th>רשמים מהווי השיעור</th><th>הערות</th><th></th></>}
              <th>לתשלום</th><th>סטטוס</th><th className="no-print"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="click" onClick={() => setOpen(r)}>
                <td className="no-print" onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" aria-label="בחירה" checked={sel.has(r.id)} onChange={() => toggle(r.id)} />
                </td>
                {showVolunteer && (
                  <td style={{ fontWeight: 500 }} onClick={(e) => e.stopPropagation()}>
                    <Link to={`/volunteers/${r.volunteer_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>{r.volunteers?.full_name}</Link>
                  </td>
                )}
                <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.date)}</td>
                <td>{r.facilities?.name || '—'}</td>
                <td>{r.volunteers?.pay_type === 'lesson' ? `${num(r.lessons)} שיעורים` : `${num(r.hours, 2)} ש׳`}</td>
                {!compact && <>
                  <td style={{ textAlign: 'center' }}>{r.travel_claim ? <span title="נסיעה" style={{ color: 'var(--accent)' }}>✔</span> : <span className="muted">—</span>}</td>
                  <td>{r.wing || '—'}</td>
                  <td className="small" style={clip(180)}>{r.participants_detail}</td>
                  <td>{r.participants ?? ''}</td>
                </>}
                <td style={{ fontWeight: 500, ...clip(160) }}>{r.topic || firstCustom(r) || <AiBadge r={r} />}</td>
                {!compact && <>
                  <td className="small" style={clip(280)}>{r.body && r.body !== 'דווח בטלפון' ? r.body : <AiBadge r={r} />}</td>
                  <td className="small muted" style={clip(140)}>{r.notes}</td>
                  <td>{r.audio_path && <span title="יש הקלטה">🎙️</span>}</td>
                </>}
                <td className="num">{ils(r.total)}</td>
                <td><StatusChip s={r.status} /></td>
                <td className="no-print" onClick={(e) => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}>
                  {canAct(r, isAdmin) && (
                    <>
                      <button className="btn sm ok" disabled={busy} onClick={() => setStatus([r.id], approveStatus, null)}>{approveLabel}</button>{' '}
                      <button className="btn sm" disabled={busy} onClick={() => setReturning([r.id])}>החזרה</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {returning && (
        <ReturnModal count={returning.length} onClose={() => setReturning(null)}
          onSave={async (note) => { await setStatus(returning, 'returned', note); setReturning(null) }} />
      )}
      {paying && <PayModal rows={payable} onClose={() => setPaying(false)} onDone={() => { setPaying(false); onChanged?.() }} />}
      {open && !editing && (
        <ReportDetail r={open} onClose={() => setOpen(null)} onEdit={() => setEditing(open)} onDelete={() => del(open)} onChanged={onChanged}
          canEdit={isAdmin ? open.status !== 'paid' : ['pending', 'reviewed', 'returned'].includes(open.status)} isAdmin={isAdmin} />
      )}
      {editing && (
        <ReportForm volunteerId={editing.volunteer_id} report={editing} onClose={() => { setEditing(null); setOpen(null) }}
          onSaved={() => { setEditing(null); setOpen(null); onChanged?.() }} />
      )}
    </div>
  )
}

const firstCustom = (r) => Object.values(r.custom || {}).filter(Boolean).join(' · ')
const clip = (w) => ({ maxWidth: w, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' })
function AiBadge({ r }) {
  if (r.ai_status === 'pending' || r.ai_status === 'processing') return <span className="chip chip-info">מתמלל…</span>
  if (r.ai_status === 'error') return <span className="chip chip-bad">תמלול נכשל</span>
  return <span className="muted">—</span>
}

function ReturnModal({ count, onClose, onSave }) {
  const [note, setNote] = useState('')
  return (
    <Modal title={`החזרה לתיקון (${count})`} onClose={onClose}>
      <Field label="הערה למתנדב (תוצג לו בפורטל)">
        <textarea value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
      </Field>
      <div className="row"><button className="btn primary" onClick={() => onSave(note)}>החזרה</button><button className="btn" onClick={onClose}>ביטול</button></div>
    </Modal>
  )
}

function PayModal({ rows, onClose, onDone }) {
  const [method, setMethod] = useState(PAY_METHODS[0])
  const [date, setDate] = useState(today())
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const total = rows.reduce((s, r) => s + Number(r.total || 0), 0)
  const byVol = {}
  rows.forEach((r) => {
    const v = r.volunteers || {}
    const k = v.full_name || '—'
    const o = (byVol[k] ||= { sum: 0, bank: v.bank_account ? `בנק ${v.bank_code} · סניף ${v.bank_branch} · חשבון ${v.bank_account}` : 'חסרים פרטי בנק' })
    o.sum += Number(r.total || 0)
  })
  const pay = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('pay_reports', { p_ids: rows.map((r) => r.id), p_method: method, p_date: date })
    setBusy(false)
    if (error) return setErr(errText(error))
    onDone()
  }
  return (
    <Modal title="אישור העברה כספית" onClose={onClose}>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th>מתנדב</th><th>חשבון להעברה</th><th>סכום</th></tr></thead>
          <tbody>
            {Object.entries(byVol).map(([k, v]) => (
              <tr key={k}><td>{k}</td><td className="small" style={v.bank === 'חסרים פרטי בנק' ? { color: 'var(--bad)' } : null}>{v.bank}</td><td className="num">{ils(v.sum)}</td></tr>
            ))}
            <tr><td><b>סה״כ</b></td><td></td><td className="num"><b>{ils(total)}</b></td></tr>
          </tbody>
        </table>
      </div>
      <div className="form-grid">
        <Field label="אמצעי תשלום"><select value={method} onChange={(e) => setMethod(e.target.value)}>{PAY_METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="תאריך העברה"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <div className="small muted">הדיווחים יסומנו כשולמו, וההוצאה תירשם אוטומטית בקופת הפרויקט.</div>
      <Err e={err} />
      <div className="row"><button className="btn dark" disabled={busy} onClick={pay}>אישור העברה</button><button className="btn" onClick={onClose}>ביטול</button></div>
    </Modal>
  )
}

function ReportDetail({ r, onClose, onEdit, onDelete, canEdit, isAdmin, onChanged }) {
  const [audioUrl, setAudioUrl] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!r.audio_path) return
    supabase.storage.from('files').createSignedUrl(`recordings/${r.id}.wav`, 600).then(({ data }) => setAudioUrl(data?.signedUrl || null))
  }, [r.id, r.audio_path])
  const reprocess = async () => {
    setBusy(true); setErr('')
    const { data, error } = await supabase.functions.invoke('process-recording', { body: { report_id: r.id } })
    setBusy(false)
    if (error || !data?.ok) return setErr(errText(error) || data?.error || 'שגיאה')
    onChanged?.(); onClose()
  }
  return (
    <Modal title={`דיווח – ${r.volunteers?.full_name || ''}`} onClose={onClose}>
      <div className="row"><StatusChip s={r.status} />{r.source === 'volunteer' && <span className="chip">דווח ע״י המתנדב באתר</span>}{r.source === 'phone' && <span className="chip">דווח בטלפון</span>}</div>
      <div className="form-grid">
        <div><div className="small muted">מיקום</div>{r.facilities?.name || '—'}</div>
        <div><div className="small muted">תאריך</div>{fmtDate(r.date)}</div>
        <div><div className="small muted">שעות</div>{hhmm(r.start_time)}–{hhmm(r.end_time)} ({num(r.hours, 2)} ש׳)</div>
        {Number(r.lessons) > 0 && <div><div className="small muted">שיעורים</div>{num(r.lessons)}</div>}
        <div><div className="small muted">תגמול</div>{ils(r.amount)} + נסיעות {ils(r.travel)} = <b>{ils(r.total)}</b></div>
        {r.wing && <div><div className="small muted">מס׳ אגף</div>{r.wing}</div>}
        {r.participants != null && <div><div className="small muted">משתתפים</div>{r.participants}</div>}
        {r.participants_detail && <div><div className="small muted">פירוט משתתפים</div>{r.participants_detail}</div>}
        {r.topic && <div><div className="small muted">נושא השיעור</div>{r.topic}</div>}
        {Object.entries(r.custom || {}).map(([k, v]) => <div key={k}><div className="small muted">{k}</div>{String(v)}</div>)}
      </div>
      {r.body && r.body !== 'דווח בטלפון' && <div><div className="small muted">רשמים מהווי השיעור</div><div style={{ whiteSpace: 'pre-wrap' }}>{r.body}</div></div>}
      {r.notes && <div><div className="small muted">הערות</div><div style={{ whiteSpace: 'pre-wrap' }}>{r.notes}</div></div>}
      {r.audio_path && (
        <div className="stack" style={{ gap: 8, background: '#F4F6F8', borderRadius: 10, padding: 12 }}>
          <div className="row between"><b>🎙️ הקלטה מהטלפון</b><AiBadge r={r} /></div>
          {audioUrl ? <audio controls src={audioUrl} style={{ width: '100%' }} /> : <div className="small muted">ההקלטה תהיה זמינה להשמעה אחרי העיבוד</div>}
          {r.transcript && <details><summary className="small" style={{ cursor: 'pointer' }}>תמלול מלא</summary><div className="small" style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{r.transcript}</div></details>}
          <Err e={err} />
          <button className="btn sm" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={reprocess}>{busy ? 'מתמלל… (עד דקה)' : r.ai_status === 'done' ? 'תמלול מחדש' : 'תמלול עכשיו'}</button>
          <div className="small muted">תמלול מחדש ממלא רק שדות ריקים ולא דורס מה שכבר הוקלד.</div>
        </div>
      )}
      {r.note && <div className="err">הערת הרכז: {r.note}</div>}
      <div className="row">
        {canEdit && <button className="btn" onClick={onEdit}>עריכה</button>}
        {isAdmin && <button className="btn danger" onClick={onDelete}>מחיקה</button>}
      </div>
    </Modal>
  )
}

// create / edit a report on behalf of a volunteer
export function ReportForm({ volunteerId, report, onClose, onSaved }) {
  const [vol, setVol] = useState(null)
  const [facs, setFacs] = useState([])
  const [fields, setFields] = useState([])
  const [f, setF] = useState({
    facility_id: report?.facility_id || '', date: report?.date || today(),
    start_time: hhmm(report?.start_time) || '', end_time: hhmm(report?.end_time) || '',
    lessons: report?.lessons || '', body: report?.body === 'דווח בטלפון' ? '' : report?.body || '', custom: report?.custom || {},
    wing: report?.wing || '', participants: report?.participants ?? '', participants_detail: report?.participants_detail || '',
    topic: report?.topic || '', notes: report?.notes || '', travel_claim: report ? report.travel_claim !== false : null,
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    (async () => {
      const [v, vf, cf] = await Promise.all([
        supabase.from('volunteers').select('*').eq('id', volunteerId).single(),
        supabase.from('volunteer_facilities').select('facility_id, facilities(id, name)').eq('volunteer_id', volunteerId),
        supabase.from('custom_fields').select('*').order('sort'),
      ])
      setVol(v.data)
      const list = (vf.data || []).map((x) => x.facilities).filter(Boolean)
      setFacs(list)
      setFields(cf.data || [])
      if (!report && list.length === 1) setF((p) => ({ ...p, facility_id: list[0].id }))
    })()
  }, [volunteerId, report])

  const myFields = fields.filter((c) => !c.facility_id || c.facility_id === f.facility_id)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const payload = {
      volunteer_id: volunteerId, facility_id: f.facility_id || null, date: f.date,
      start_time: f.start_time || null, end_time: f.end_time || null,
      lessons: Number(f.lessons || 0), body: f.body,
      wing: f.wing || null, participants: f.participants === '' ? null : Number(f.participants),
      participants_detail: f.participants_detail || null, topic: f.topic || null, notes: f.notes || null,
      ...(f.travel_claim === null ? {} : { travel_claim: f.travel_claim }),
      custom: Object.fromEntries(myFields.map((c) => [c.label, f.custom[c.label] ?? '']).filter(([, v]) => v !== '')),
    }
    const q = report
      ? supabase.from('reports').update({ ...payload, ...(report.status === 'returned' ? { status: 'pending', note: null } : {}) }).eq('id', report.id)
      : supabase.from('reports').insert(payload)
    const { error } = await q
    setBusy(false)
    if (error) return setErr(errText(error))
    onSaved()
  }

  return (
    <Modal title={report ? 'עריכת דיווח' : 'דיווח פעילות חדש'} onClose={onClose}>
      {!vol ? <div className="spinner" /> : (
        <form className="stack" onSubmit={save}>
          <div className="form-grid">
            <Field label="מיקום הפעילות">
              <select required value={f.facility_id} onChange={set('facility_id')}>
                <option value="">בחירה…</option>
                {facs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </Field>
            <Field label="תאריך"><input type="date" required value={f.date} onChange={set('date')} /></Field>
            <Field label="שעת התחלה"><input type="time" required={vol.pay_type === 'hourly'} value={f.start_time} onChange={set('start_time')} /></Field>
            <Field label="שעת סיום"><input type="time" required={vol.pay_type === 'hourly'} value={f.end_time} onChange={set('end_time')} /></Field>
            {vol.pay_type === 'lesson' && (
              <Field label="מספר שיעורים"><input type="number" min="0" step="0.5" required value={f.lessons} onChange={set('lessons')} /></Field>
            )}
          </div>
          {facs.length === 0 && <div className="err">המתנדב לא משויך לאף מיקום. יש לשייך אותו בלשונית "פרטים".</div>}
          {myFields.length > 0 && (
            <div className="form-grid" style={{ border: '1px dashed #B8C4CC', borderRadius: 10, padding: 12 }}>
              {myFields.map((c) => (
                <Field key={c.id} label={c.label}>
                  <input type={c.field_type === 'number' ? 'number' : 'text'} value={f.custom[c.label] ?? ''}
                    onChange={(e) => setF({ ...f, custom: { ...f.custom, [c.label]: e.target.value } })} />
                </Field>
              ))}
            </div>
          )}
          <div className="form-grid">
            <Field label="מס׳ אגף"><input value={f.wing} onChange={set('wing')} /></Field>
            <Field label="משתתפים"><input type="number" min="0" value={f.participants} onChange={set('participants')} /></Field>
            <Field label="נושא השיעור"><input value={f.topic} onChange={set('topic')} /></Field>
          </div>
          <Field label="פירוט משתתפים נוספים בשיעור"><input value={f.participants_detail} onChange={set('participants_detail')} placeholder="למשל: לובי אגף 31 + 3 עצורים" /></Field>
          <Field label="רשמים מהווי השיעור"><textarea rows="3" value={f.body} onChange={set('body')} /></Field>
          <Field label="הערות"><textarea rows="2" value={f.notes} onChange={set('notes')} /></Field>
          <label className="row"><input type="checkbox" checked={f.travel_claim !== false} onChange={(e) => setF({ ...f, travel_claim: e.target.checked })} /> דיווח נסיעה{f.travel_claim === null && <span className="small muted">(אוטומטי: נסיעה אחת ליום)</span>}</label>
          <Err e={err} />
          <div className="row"><button className="btn primary" disabled={busy}>שמירה</button><button type="button" className="btn" onClick={onClose}>ביטול</button></div>
        </form>
      )}
    </Modal>
  )
}
