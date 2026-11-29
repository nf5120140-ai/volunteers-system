import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useApp } from '../App'
import { Spinner } from '../components/ui'
import ReportsTable, { REPORT_SELECT } from './ReportsTable'
import { STATUS, downloadCSV, fmtDate, hhmm, ils, lastMonths, monthLabel, monthRange } from '../lib/utils'

export default function Reports() {
  const { isAdmin, facilities, regions } = useApp()
  const [month, setMonth] = useState('')
  const [status, setStatus] = useState(() => {
    const s = sessionStorage.getItem('rep-status')
    sessionStorage.removeItem('rep-status')
    return s || (isAdmin ? 'open' : 'pending')
  })
  const [fac, setFac] = useState('')
  const [region, setRegion] = useState('')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState(null)

  const load = useCallback(async () => {
    setRows(null)
    let qq = supabase.from('reports').select(REPORT_SELECT).order('date', { ascending: false }).limit(1000)
    if (month) { const [a, b] = monthRange(month); qq = qq.gte('date', a).lte('date', b) }
    if (status === 'open') qq = qq.in('status', ['pending', 'reviewed'])
    else if (status) qq = qq.eq('status', status)
    if (fac) qq = qq.eq('facility_id', fac)
    const { data } = await qq
    setRows(data || [])
  }, [month, status, fac])
  useEffect(() => { load() }, [load])

  const list = useMemo(() => (rows || []).filter((r) =>
    (!region || r.volunteers?.region_id === region) && (!q.trim() || (r.volunteers?.full_name || '').includes(q.trim()))), [rows, region, q])

  const exp = () => downloadCSV(`דיווחים-${month || 'הכל'}`,
    ['תאריך', 'מתנדב', 'מיקום', 'שעות', 'שיעורים', 'דיווח נסיעה', 'מס׳ אגף', 'פירוט משתתפים', 'משתתפים', 'נושא השיעור', 'רשמים מהווי השיעור', 'הערות', 'התחלה', 'סיום', 'תגמול', 'נסיעות', 'סה״כ', 'סטטוס', 'שדות נוספים'],
    list.map((r) => [fmtDate(r.date), r.volunteers?.full_name, r.facilities?.name, r.hours, r.lessons, r.travel_claim ? 'כן' : '', r.wing, r.participants_detail,
      r.participants, r.topic, r.body === 'דווח בטלפון' ? '' : r.body, r.notes, hhmm(r.start_time), hhmm(r.end_time), r.amount, r.travel, r.total,
      STATUS[r.status]?.label, Object.entries(r.custom || {}).map(([k, v]) => `${k}: ${v}`).join('; ')]))

  const total = list.reduce((s, r) => s + Number(r.total || 0), 0)

  return (
    <>
      <div className="page-head">
        <div><h1>{isAdmin ? 'דיווחי פעילות' : 'דיווחים לבדיקה'}</h1>
          <div className="muted">{rows ? `${list.length} דיווחים · ${ils(total)}` : ''}</div></div>
        <button className="btn" onClick={exp} disabled={!list.length}>ייצוא ל-Excel</button>
      </div>
      <section className="card stack">
        <div className="row">
          <input className="input grow" style={{ minWidth: 180 }} placeholder="חיפוש מתנדב" aria-label="חיפוש מתנדב" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" aria-label="סטטוס" value={status} onChange={(e) => setStatus(e.target.value)}>
            {isAdmin && <option value="open">ממתינים לאישור</option>}
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            <option value="">כל הסטטוסים</option>
          </select>
          <select className="input" aria-label="חודש" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">כל החודשים</option>
            {lastMonths(13).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          <select className="input" aria-label="מתקן" value={fac} onChange={(e) => setFac(e.target.value)}>
            <option value="">כל המתקנים</option>{facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          {isAdmin && (
            <select className="input" aria-label="מרחב" value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="">כל המרחבים</option>{regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          )}
        </div>
        {isAdmin && status === 'approved' && list.length > 0 && <div className="small muted">לתשלום: סמנו דיווחים ולחצו "תשלום דיווחים מאושרים".</div>}
        {!rows ? <Spinner /> : <ReportsTable rows={list} onChanged={load} />}
      </section>
    </>
  )
}
