import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useApp } from '../App'
import { Empty, Field, Spinner } from '../components/ui'
import { HEB_MONTHS, downloadCSV, ils, monthKey, monthRange, num, today } from '../lib/utils'

export default function ReportsGen() {
  const { isAdmin, facilities, regions } = useApp()
  const types = [
    ['vol', 'שעות ועלויות לפי מתנדב'],
    ['fac', 'עלויות לפי מתקן (מול תקציב)'],
    ['region', 'סיכום לפי מרחב'],
    ['pay', 'סטטוס תשלומים לפי מתנדב'],
    ...(isAdmin ? [['flow', 'תזרים מזומנים לפי חודש'], ['cat', 'הוצאות והכנסות לפי קטגוריה']] : []),
  ]
  const [type, setType] = useState('vol')
  const [from, setFrom] = useState(monthRange(monthKey())[0])
  const [to, setTo] = useState(today())
  const [fac, setFac] = useState('')
  const [region, setRegion] = useState('')
  const [out, setOut] = useState(null)

  useEffect(() => {
    let dead = false
    ;(async () => {
      setOut(null)
      let res
      if (type === 'flow' || type === 'cat') {
        let q = supabase.from('transactions').select('kind, amount, date, category').gte('date', from).lte('date', to)
        if (fac) q = q.eq('facility_id', fac)
        const { data } = await q
        const g = {}
        ;(data || []).forEach((t) => {
          const k = type === 'flow' ? String(t.date).slice(0, 7) : `${t.kind === 'income' ? 'הכנסה' : 'הוצאה'} · ${t.category || 'ללא'}`
          const o = (g[k] ||= { inc: 0, exp: 0 })
          o[t.kind === 'income' ? 'inc' : 'exp'] += Number(t.amount)
        })
        const keys = Object.keys(g).sort()
        res = {
          head: [type === 'flow' ? 'חודש' : 'קטגוריה', 'הכנסות', 'הוצאות', 'נטו'],
          rows: keys.map((k) => [type === 'flow' ? `${HEB_MONTHS[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}` : k, g[k].inc, g[k].exp, g[k].inc - g[k].exp]),
          money: [1, 2, 3],
        }
      } else {
        let q = supabase.from('reports').select('volunteer_id, facility_id, hours, lessons, total, status, volunteers(full_name, region_id), facilities(name, region_id, monthly_budget, monthly_hours_quota)')
          .gte('date', from).lte('date', to).neq('status', 'returned')
        if (fac) q = q.eq('facility_id', fac)
        const { data } = await q
        const reps = (data || []).filter((r) => !region || r.volunteers?.region_id === region)
        const g = {}
        const add = (k, r, extra) => {
          const o = (g[k] ||= { n: 0, hours: 0, lessons: 0, total: 0, pending: 0, approved: 0, paid: 0, ...extra })
          o.n++; o.hours += Number(r.hours || 0); o.lessons += Number(r.lessons || 0); o.total += Number(r.total || 0)
          if (r.status === 'paid') o.paid += Number(r.total || 0)
          else if (r.status === 'approved') o.approved += Number(r.total || 0)
          else o.pending += Number(r.total || 0)
        }
        reps.forEach((r) => {
          if (type === 'vol' || type === 'pay') add(r.volunteers?.full_name || '—', r)
          else if (type === 'fac') add(r.facilities?.name || 'ללא מיקום', r, { budget: Number(r.facilities?.monthly_budget || 0), quota: Number(r.facilities?.monthly_hours_quota || 0) })
          else add(regions.find((x) => x.id === r.volunteers?.region_id)?.name || 'ללא מרחב', r)
        })
        const keys = Object.keys(g).sort((a, b) => g[b].total - g[a].total)
        if (type === 'pay') res = { head: ['מתנדב', 'ממתין לאישור', 'אושר – טרם שולם', 'שולם', 'סה״כ'], rows: keys.map((k) => [k, g[k].pending, g[k].approved, g[k].paid, g[k].total]), money: [1, 2, 3, 4] }
        else if (type === 'fac') res = { head: ['מתקן', 'פעילויות', 'שעות', 'עלות', 'תקציב חודשי', 'מכסת שעות'], rows: keys.map((k) => [k, g[k].n, g[k].hours, g[k].total, g[k].budget, g[k].quota]), money: [3, 4] }
        else res = { head: [type === 'vol' ? 'מתנדב' : 'מרחב', 'פעילויות', 'שעות', 'שיעורים', 'עלות'], rows: keys.map((k) => [k, g[k].n, g[k].hours, g[k].lessons, g[k].total]), money: [4] }
      }
      // totals row
      const tot = res.head.map((_, i) => (i === 0 ? 'סה״כ' : (type === 'fac' && i > 3) ? '' : res.rows.reduce((s, r) => s + Number(r[i] || 0), 0)))
      res.total = tot
      if (!dead) setOut(res)
    })()
    return () => { dead = true }
  }, [type, from, to, fac, region, regions])

  const title = types.find((t) => t[0] === type)?.[1]
  const fmt = (v, i) => (out.money.includes(i) ? ils(v) : typeof v === 'number' ? num(v) : v)

  return (
    <>
      <div className="page-head">
        <div><h1>מחולל דוחות</h1><div className="muted">הפקת דוחות רוחביים וייצוא</div></div>
        <div className="row no-print">
          <button className="btn" disabled={!out?.rows.length} onClick={() => downloadCSV(`${title}-${from}-${to}`, out.head, [...out.rows, out.total])}>ייצוא ל-Excel</button>
          <button className="btn primary" disabled={!out?.rows.length} onClick={() => window.print()}>הדפסה / PDF</button>
        </div>
      </div>
      <section className="card no-print">
        <div className="form-grid">
          <Field label="סוג דוח"><select value={type} onChange={(e) => setType(e.target.value)}>{types.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="מתאריך"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="עד תאריך"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="מתקן"><select value={fac} onChange={(e) => setFac(e.target.value)}><option value="">הכל</option>{facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>
          {isAdmin && type !== 'flow' && type !== 'cat' && (
            <Field label="מרחב"><select value={region} onChange={(e) => setRegion(e.target.value)}><option value="">הכל</option>{regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
          )}
        </div>
      </section>
      <section className="card">
        <h2>{title}</h2>
        <div className="small muted" style={{ marginBottom: 10 }}>{from.split('-').reverse().join('.')} – {to.split('-').reverse().join('.')}{fac && ` · ${facilities.find((f) => f.id === fac)?.name}`}</div>
        {!out ? <Spinner /> : out.rows.length === 0 ? <Empty>אין נתונים לתקופה שנבחרה</Empty> : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr>{out.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>
                {out.rows.map((r, j) => <tr key={j}>{r.map((v, i) => <td key={i} className={i ? 'num' : ''}>{fmt(v, i)}</td>)}</tr>)}
                <tr>{out.total.map((v, i) => <td key={i} className="num"><b>{v === '' ? '' : fmt(v, i)}</b></td>)}</tr>
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
