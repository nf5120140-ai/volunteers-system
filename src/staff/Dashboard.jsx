import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useApp } from '../App'
import { Bar, Kpi, Spinner } from '../components/ui'
import ReportsTable, { REPORT_SELECT } from './ReportsTable'
import { HEB_MONTHS, ils, lastMonths, monthKey, monthLabel, monthRange, num } from '../lib/utils'

export default function Dashboard() {
  const { isAdmin, facilities, profile, regions } = useApp()
  const [d, setD] = useState(null)
  const cur = monthKey()

  const load = useCallback(async () => {
    const [from, to] = monthRange(cur)
    const months = lastMonths(6).reverse()
    const flowFrom = monthRange(months[0])[0]
    const [vols, monthReps, pend, tx] = await Promise.all([
      supabase.from('volunteers').select('id, status'),
      supabase.from('reports').select('volunteer_id, facility_id, hours, total, status').gte('date', from).lte('date', to).neq('status', 'returned'),
      supabase.from('reports').select(REPORT_SELECT).in('status', isAdmin ? ['pending', 'reviewed'] : ['pending']).order('date', { ascending: false }).limit(50),
      isAdmin ? supabase.from('transactions').select('kind, amount, date') : Promise.resolve({ data: [] }),
    ])
    const active = (vols.data || []).filter((v) => v.status === 'active')
    const reps = monthReps.data || []
    const reported = new Set(reps.map((r) => r.volunteer_id))
    const allTx = tx.data || []
    const balance = allTx.reduce((s, t) => s + (t.kind === 'income' ? 1 : -1) * Number(t.amount), 0)
    const flow = months.map((m) => {
      const inM = allTx.filter((t) => String(t.date).startsWith(m))
      return {
        m, inc: inM.filter((t) => t.kind === 'income').reduce((s, t) => s + Number(t.amount), 0),
        exp: inM.filter((t) => t.kind === 'expense').reduce((s, t) => s + Number(t.amount), 0),
      }
    })
    const byFac = {}
    reps.forEach((r) => {
      const x = (byFac[r.facility_id] ||= { hours: 0, cost: 0 })
      x.hours += Number(r.hours || 0)
      x.cost += Number(r.total || 0)
    })
    setD({
      activeCount: active.length, hours: reps.reduce((s, r) => s + Number(r.hours || 0), 0),
      missing: active.filter((v) => !reported.has(v.id)).length, pending: pend.data || [], balance, flow, byFac,
      cost: reps.reduce((s, r) => s + Number(r.total || 0), 0), flowFrom,
    })
  }, [cur, isAdmin])

  useEffect(() => { load() }, [load])

  if (!d) return <Spinner />
  const region = regions.find((r) => r.id === profile.region_id)
  const maxFlow = Math.max(1, ...d.flow.map((f) => Math.max(f.inc, f.exp)))
  const activeFacs = facilities.filter((f) => f.active)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{isAdmin ? 'לוח בקרה' : 'לוח המרחב'}</h1>
          <div className="muted">{monthLabel(cur)} · {isAdmin ? 'כל המרחבים' : region?.name || ''}</div>
        </div>
        <div className="row">
          {isAdmin && <Link to="/volunteers?new=1" className="btn primary">+ מתנדב חדש</Link>}
          <Link to="/generator" className="btn">הפקת דוח</Link>
        </div>
      </div>

      <div className="kpis">
        <Kpi label="מתנדבים פעילים" value={d.activeCount} sub={`${d.missing} עוד לא דיווחו החודש`} />
        <Kpi label="שעות פעילות החודש" value={num(d.hours)} sub={`עלות משוערת ${ils(d.cost)}`} />
        <Kpi label={isAdmin ? 'דיווחים ממתינים לאישור' : 'ממתינים לבדיקתך'} value={d.pending.length} color={d.pending.length ? '#7A4A06' : undefined} />
        {isAdmin
          ? <Kpi label="יתרת קופת הפרויקט" value={ils(d.balance)} sub="הכנסות פחות הוצאות" dark />
          : <Kpi label="לא דיווחו החודש" value={d.missing} color={d.missing ? '#9A3412' : undefined} />}
      </div>

      <div className="cols">
        <section className="card" style={{ flex: '3 1 520px' }}>
          <div className="card-head">
            <h2>{isAdmin ? 'דיווחים ממתינים לאישור' : 'דיווחים לבדיקה'}</h2>
            <Link to="/reports" className="small">לכל הדיווחים</Link>
          </div>
          <ReportsTable rows={d.pending} onChanged={load} compact />
        </section>
        <section className="card" style={{ flex: '2 1 320px' }}>
          <h2>ניצול מכסות לפי מתקן</h2>
          <div className="small muted" style={{ margin: '2px 0 14px' }}>החודש · שעות מול מכסה, עלות מול תקציב</div>
          <div className="stack">
            {activeFacs.length === 0 && <div className="muted">עדיין לא הוגדרו מתקנים. <Link to="/facilities">הוספת מתקן</Link></div>}
            {activeFacs.map((f) => {
              const x = d.byFac[f.id] || { hours: 0, cost: 0 }
              const byBudget = Number(f.monthly_budget) > 0
              const val = byBudget ? x.cost : x.hours
              const max = byBudget ? Number(f.monthly_budget) : Number(f.monthly_hours_quota)
              return (
                <div key={f.id}>
                  <div className="row between small" style={{ marginBottom: 5 }}>
                    <b style={{ fontWeight: 500 }}>{f.name}</b>
                    <span className="muted">{byBudget ? `${ils(val)} / ${ils(max)}` : max ? `${num(val)} / ${num(max)} ש׳` : `${num(val)} ש׳ (ללא מכסה)`}</span>
                  </div>
                  <Bar value={val} max={max} />
                </div>
              )
            })}
          </div>
        </section>
      </div>

      {isAdmin && (
        <section className="card">
          <div className="card-head">
            <h2>תזרים – 6 חודשים אחרונים</h2>
            <div className="legend"><span><i style={{ background: '#0F5E63' }} />הכנסות</span><span><i style={{ background: '#E3A45A' }} />הוצאות</span></div>
          </div>
          <div className="chart" style={{ gridTemplateColumns: 'repeat(6, minmax(0,1fr))' }}>
            {d.flow.map((f) => (
              <div className="col" key={f.m} title={`הכנסות ${ils(f.inc)} · הוצאות ${ils(f.exp)}`}>
                <div className="bars">
                  <div className="b" style={{ height: (f.inc / maxFlow) * 150, background: '#0F5E63' }} />
                  <div className="b" style={{ height: (f.exp / maxFlow) * 150, background: '#E3A45A' }} />
                </div>
                <div className="small muted">{HEB_MONTHS[Number(f.m.split('-')[1]) - 1]}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
