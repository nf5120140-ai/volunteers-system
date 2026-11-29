import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useApp } from '../App'
import { Empty, Err, Field, Kpi, Spinner, initials } from '../components/ui'
import ReportsTable, { REPORT_SELECT, ReportForm } from './ReportsTable'
import { VolunteerForm } from './Volunteers'
import { errText, fmtDate, ils, lastMonths, maskId, monthKey, monthLabel, monthRange, num, today } from '../lib/utils'

export default function VolunteerCard() {
  const { id } = useParams()
  const { regions, facilities, isAdmin } = useApp()
  const nav = useNavigate()
  const [v, setV] = useState(null)
  const [tab, setTab] = useState('pay')
  const [missing, setMissing] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.from('volunteers').select('*, volunteer_facilities(facility_id)').eq('id', id).maybeSingle()
    if (!data) setMissing(true)
    setV(data)
  }, [id])
  useEffect(() => { load() }, [load])

  if (missing) return <Empty>המתנדב לא נמצא או שאין לך הרשאה לצפות בו. <Link to="/volunteers">חזרה לרשימה</Link></Empty>
  if (!v) return <Spinner />
  const region = regions.find((r) => r.id === v.region_id)
  const removeVolunteer = async () => {
    const [r, t] = await Promise.all([
      supabase.from('reports').select('id', { count: 'exact', head: true }).eq('volunteer_id', v.id),
      supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('volunteer_id', v.id),
    ])
    if ((r.count || 0) + (t.count || 0) > 0) {
      window.alert(`ל${v.full_name} יש ${r.count || 0} דיווחים ו-${t.count || 0} תנועות כספיות, ולכן אי אפשר למחוק אותו – המחיקה הייתה מוחקת גם את היסטוריית התשלומים.\n\nבמקום זה: "עריכה" ← סטטוס "לא פעיל". הוא לא יוכל להיכנס ולא יופיע ברשימת הפעילים.`)
      return
    }
    if (!window.confirm(`למחוק לצמיתות את ${v.full_name}? כולל מסמכים, הודעות ויומן. אי אפשר לבטל.`)) return
    const { error } = await supabase.from('volunteers').delete().eq('id', v.id)
    if (error) return window.alert(errText(error))
    nav('/volunteers')
  }

  return (
    <>
      <div className="small muted"><Link to="/volunteers" style={{ textDecoration: 'none' }}>מתנדבים</Link> / {v.full_name}</div>
      <section className="card row" style={{ gap: 20 }}>
        <div className="avatar">{initials(v.full_name)}</div>
        <div className="grow" style={{ minWidth: 240 }}>
          <div className="row">
            <h1>{v.full_name}</h1>
            <span className={'chip ' + (v.status === 'active' ? 'chip-ok' : '')}>{v.status === 'active' ? 'פעיל' : 'לא פעיל'}</span>
            {isAdmin && <button className="btn sm link danger" onClick={removeVolunteer}>מחיקת מתנדב</button>}
          </div>
          <div className="row small" style={{ color: 'var(--soft)', marginTop: 6, gap: '4px 20px' }}>
            <span>ת.ז. {maskId(v.id_number)}</span>
            <a href={`tel:${v.phone}`} dir="ltr">{v.phone}</a>
            {v.email && <a href={`mailto:${v.email}`}>{v.email}</a>}
            <span>מרחב: {region?.name || '—'}</span>
          </div>
          <div className="row" style={{ marginTop: 10, gap: 6 }}>
            {v.volunteer_facilities.map((x) => <span key={x.facility_id} className="tag">{facilities.find((f) => f.id === x.facility_id)?.name}</span>)}
          </div>
        </div>
        <a className="btn" href={`https://wa.me/972${v.phone.replace(/\D/g, '').replace(/^0/, '')}`} target="_blank" rel="noreferrer">וואטסאפ</a>
      </section>

      <div className="tabs" role="tablist">
        {[['pay', 'שכר ודיווחים'], ['details', 'פרטים והגדרות'], ['comm', 'תקשורת ומסמכים'], ['journal', 'יומן ופעילות']].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'pay' && <PayTab v={v} />}
      {tab === 'details' && <section className="card"><VolunteerForm volunteer={v} inline onSaved={load} /></section>}
      {tab === 'comm' && <CommTab v={v} />}
      {tab === 'journal' && <JournalTab v={v} />}
    </>
  )
}

function PayTab({ v }) {
  const [month, setMonth] = useState(monthKey())
  const [rows, setRows] = useState(null)
  const [adding, setAdding] = useState(false)
  const load = useCallback(async () => {
    const [from, to] = monthRange(month)
    const { data } = await supabase.from('reports').select(REPORT_SELECT).eq('volunteer_id', v.id).gte('date', from).lte('date', to).order('date', { ascending: false })
    setRows(data || [])
  }, [v.id, month])
  useEffect(() => { load() }, [load])

  const valid = (rows || []).filter((r) => r.status !== 'returned')
  const sum = (k) => valid.reduce((s, r) => s + Number(r[k] || 0), 0)
  const paid = valid.filter((r) => r.status === 'paid').reduce((s, r) => s + Number(r.total || 0), 0)

  return (
    <div className="stack">
      <div className="row between">
        <select className="input" aria-label="חודש" value={month} onChange={(e) => setMonth(e.target.value)}>
          {lastMonths(13).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        <button className="btn primary" onClick={() => setAdding(true)}>+ דיווח פעילות</button>
      </div>
      <div className="kpis">
        <Kpi label={`צפי תשלום – ${monthLabel(month)}`} value={ils(sum('total'))} sub={`${v.pay_type === 'lesson' ? `${num(sum('lessons'))} שיעורים × ₪${num(v.lesson_rate)}` : `${num(sum('hours'))} שעות × ₪${num(v.hourly_rate)}`} + ${valid.length} נסיעות × ₪${num(v.travel_rate)}`} />
        <Kpi label="שולם" value={ils(paid)} />
        <Kpi label="יתרה לתשלום" value={ils(sum('total') - paid)} />
      </div>
      <section className="card">
        <h2 style={{ marginBottom: 10 }}>דיווחים</h2>
        {!rows ? <Spinner /> : <ReportsTable rows={rows} onChanged={load} showVolunteer={false} />}
      </section>
      {adding && <ReportForm volunteerId={v.id} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load() }} />}
    </div>
  )
}

function CommTab({ v }) {
  const [msgs, setMsgs] = useState([])
  const [docs, setDocs] = useState([])
  const [body, setBody] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const [m, d] = await Promise.all([
      supabase.from('messages').select('*').eq('volunteer_id', v.id).order('created_at', { ascending: false }),
      supabase.from('documents').select('*').eq('volunteer_id', v.id).order('created_at', { ascending: false }),
    ])
    setMsgs(m.data || []); setDocs(d.data || [])
  }, [v.id])
  useEffect(() => { load() }, [load])

  const send = async (e) => {
    e.preventDefault()
    if (!body.trim()) return
    const { error } = await supabase.from('messages').insert({ volunteer_id: v.id, body: body.trim() })
    if (error) return setErr(errText(error))
    setBody(''); load()
  }
  const upload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setBusy(true); setErr('')
    const path = `volunteers/${v.id}/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_')}`
    const up = await supabase.storage.from('files').upload(path, file)
    if (up.error) { setBusy(false); return setErr(errText(up.error)) }
    await supabase.from('documents').insert({ volunteer_id: v.id, name: file.name, path })
    setBusy(false); e.target.value = ''; load()
  }
  const open = async (d) => {
    const { data, error } = await supabase.storage.from('files').createSignedUrl(d.path, 120)
    if (error) return setErr(errText(error))
    window.open(data.signedUrl, '_blank')
  }
  const remove = async (d) => {
    if (!window.confirm(`למחוק את "${d.name}"?`)) return
    await supabase.storage.from('files').remove([d.path])
    await supabase.from('documents').delete().eq('id', d.id)
    load()
  }

  return (
    <div className="cols">
      <section className="card stack" style={{ flex: '1 1 340px' }}>
        <h2>הודעות למתנדב</h2>
        <form className="stack" onSubmit={send}>
          <Field label="הודעה חדשה (תוצג למתנדב בפורטל)"><textarea rows="3" value={body} onChange={(e) => setBody(e.target.value)} /></Field>
          <button className="btn primary" style={{ alignSelf: 'flex-start' }}>שליחה</button>
        </form>
        {msgs.length === 0 ? <Empty>אין הודעות</Empty> : msgs.map((m) => (
          <div key={m.id} className="list-item" style={{ alignItems: 'flex-start' }}>
            <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
            <div className="small muted" style={{ whiteSpace: 'nowrap', textAlign: 'left' }}>
              {fmtDate(m.created_at)}<br />{m.read_at ? 'נקרא ✓' : 'טרם נקרא'}
            </div>
          </div>
        ))}
      </section>
      <section className="card stack" style={{ flex: '1 1 340px' }}>
        <div className="row between">
          <h2>מסמכים וחוזים</h2>
          <label className="btn primary" style={{ cursor: 'pointer' }}>
            {busy ? 'מעלה…' : '+ העלאת מסמך'}
            <input type="file" hidden onChange={upload} disabled={busy} />
          </label>
        </div>
        <Err e={err} />
        {docs.length === 0 ? <Empty>לא הועלו מסמכים</Empty> : docs.map((d) => (
          <div key={d.id} className="list-item">
            <button className="btn link" onClick={() => open(d)} style={{ textAlign: 'right' }}>{d.name}</button>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <span className="small muted">{fmtDate(d.created_at)}</span>
              <button className="btn sm danger" onClick={() => remove(d)}>מחיקה</button>
            </div>
          </div>
        ))}
      </section>
    </div>
  )
}

function JournalTab({ v }) {
  const [rows, setRows] = useState([])
  const [f, setF] = useState({ date: today(), kind: 'פגישה', body: '' })
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const { data } = await supabase.from('journal').select('*').eq('volunteer_id', v.id).order('date', { ascending: false })
    setRows(data || [])
  }, [v.id])
  useEffect(() => { load() }, [load])
  const add = async (e) => {
    e.preventDefault()
    const { error } = await supabase.from('journal').insert({ ...f, volunteer_id: v.id })
    if (error) return setErr(errText(error))
    setF({ ...f, body: '' }); load()
  }
  const del = async (r) => {
    if (!window.confirm('למחוק את הרשומה?')) return
    await supabase.from('journal').delete().eq('id', r.id); load()
  }
  return (
    <div className="cols">
      <form className="card stack" style={{ flex: '1 1 300px' }} onSubmit={add}>
        <h2>רישום ביומן</h2>
        <div className="form-grid">
          <Field label="תאריך"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="סוג">
            <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              {['פגישה', 'שיחה', 'דיון', 'אירוע', 'הערה'].map((k) => <option key={k}>{k}</option>)}
            </select>
          </Field>
        </div>
        <Field label="תיאור"><textarea required rows="4" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        <Err e={err} />
        <button className="btn primary" style={{ alignSelf: 'flex-start' }}>הוספה</button>
      </form>
      <section className="card stack" style={{ flex: '2 1 420px' }}>
        <h2>היסטוריה</h2>
        {rows.length === 0 ? <Empty>אין רשומות ביומן</Empty> : rows.map((r) => (
          <div key={r.id} className="list-item" style={{ alignItems: 'flex-start' }}>
            <div>
              <div className="row small"><b>{fmtDate(r.date)}</b><span className="chip">{r.kind}</span></div>
              <div style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{r.body}</div>
            </div>
            <button className="btn sm link danger" onClick={() => del(r)}>מחיקה</button>
          </div>
        ))}
      </section>
    </div>
  )
}
