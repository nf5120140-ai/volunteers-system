import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useApp } from '../App'
import { Empty, Err, Field, Kpi, Modal, Spinner } from '../components/ui'
import { HEB_MONTHS, PAY_METHODS, downloadCSV, errText, fmtDate, ils, lastMonths, today } from '../lib/utils'

const INCOME_CATS = ['תרומות', 'תקציב / מענק', 'השתתפות מוסד', 'אחר']
const EXPENSE_CATS = ['תשלום מתנדבים', 'החזר הוצאות למתנדב', 'נסיעות', 'ציוד וחומרי לימוד', 'כיבוד ואירועים', 'הדפסות', 'שכירות ותפעול', 'אחר']

export default function Finance() {
  const { facilities } = useApp()
  const [tx, setTx] = useState(null)
  const [approved, setApproved] = useState({ n: 0, sum: 0 })
  const [tab, setTab] = useState('all')
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState(null)

  const load = useCallback(async () => {
    const [t, a] = await Promise.all([
      supabase.from('transactions').select('*, facilities(name), volunteers(full_name)').order('date', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('reports').select('total').eq('status', 'approved'),
    ])
    setTx(t.data || [])
    setApproved({ n: (a.data || []).length, sum: (a.data || []).reduce((s, r) => s + Number(r.total || 0), 0) })
  }, [])
  useEffect(() => { load() }, [load])

  const years = useMemo(() => {
    const s = new Set([String(new Date().getFullYear())])
    ;(tx || []).forEach((t) => s.add(String(t.date).slice(0, 4)))
    return [...s].sort().reverse()
  }, [tx])

  if (!tx) return <Spinner />

  const sum = (arr, kind) => arr.filter((t) => t.kind === kind).reduce((s, t) => s + Number(t.amount), 0)
  const inYear = tx.filter((t) => String(t.date).startsWith(year))
  const petty = tx.filter((t) => t.petty_cash)
  const balance = sum(tx, 'income') - sum(tx, 'expense')

  const list = inYear.filter((t) => {
    if (tab === 'income' && t.kind !== 'income') return false
    if (tab === 'expense' && t.kind !== 'expense') return false
    if (tab === 'petty' && !t.petty_cash) return false
    if (tab === 'volunteers' && !t.volunteer_id && t.category !== 'תשלום מתנדבים') return false
    const s = q.trim()
    return !s || [t.description, t.category, t.method, t.volunteers?.full_name].some((x) => (x || '').includes(s))
  })

  const months = lastMonths(12).reverse()
  const flow = months.map((m) => {
    const a = tx.filter((t) => String(t.date).startsWith(m))
    return { m, inc: sum(a, 'income'), exp: sum(a, 'expense') }
  })
  const maxFlow = Math.max(1, ...flow.map((f) => Math.max(f.inc, f.exp)))

  const openReceipt = async (t) => {
    const { data } = await supabase.storage.from('files').createSignedUrl(t.receipt_path, 120)
    if (data) window.open(data.signedUrl, '_blank')
  }
  const exp = () => downloadCSV(`תנועות-${year}`, ['תאריך', 'סוג', 'תיאור', 'קטגוריה', 'אמצעי תשלום', 'סכום', 'קופה קטנה', 'מתקן', 'מתנדב'],
    list.map((t) => [fmtDate(t.date), t.kind === 'income' ? 'הכנסה' : 'הוצאה', t.description, t.category, t.method,
      (t.kind === 'income' ? 1 : -1) * Number(t.amount), t.petty_cash ? 'כן' : '', t.facilities?.name, t.volunteers?.full_name]))

  return (
    <>
      <div className="page-head">
        <div><h1>כספים – קופה ותקציב פרויקט</h1><div className="muted">מצב הון ותזרים בזמן אמת</div></div>
        <div className="row">
          <button className="btn" onClick={() => setEdit({ kind: 'expense' })}>+ הוצאה</button>
          <button className="btn primary" onClick={() => setEdit({ kind: 'income' })}>+ הכנסה</button>
        </div>
      </div>

      <div className="kpis">
        <Kpi label={`הכנסות ${year}`} value={ils(sum(inYear, 'income'))} color="#0A4245" />
        <Kpi label={`הוצאות ${year}`} value={ils(sum(inYear, 'expense'))} color="#8A3A0B" />
        <Kpi label="יתרת פרויקט (מצטבר)" value={ils(balance)} dark />
        <Kpi label="יתרת קופה קטנה" value={ils(sum(petty, 'income') - sum(petty, 'expense'))} />
      </div>

      {approved.n > 0 && (
        <div className="card row between" style={{ background: '#FFFBF3', borderColor: '#F1DDB8' }}>
          <div><b>{approved.n} דיווחים מאושרים ממתינים לתשלום</b> · סה״כ {ils(approved.sum)}</div>
          <Link className="btn dark" to="/reports" onClick={() => sessionStorage.setItem('rep-status', 'approved')}>למסך התשלום</Link>
        </div>
      )}

      <section className="card stack">
        <div className="row between">
          <div className="seg" role="tablist">
            {[['all', 'הכל'], ['income', 'הכנסות'], ['expense', 'הוצאות'], ['petty', 'קופה קטנה'], ['volunteers', 'מתנדבים']].map(([k, l]) => (
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          <div className="row">
            <input className="input" placeholder="חיפוש…" aria-label="חיפוש תנועה" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input" aria-label="שנה" value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select>
            <button className="btn" onClick={exp} disabled={!list.length}>ייצוא ל-Excel</button>
          </div>
        </div>
        {list.length === 0 ? <Empty>אין תנועות</Empty> : (
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 760 }}>
              <thead><tr><th>תאריך</th><th>תיאור</th><th>קטגוריה</th><th>אמצעי תשלום</th><th>סכום</th><th>אסמכתא</th></tr></thead>
              <tbody>
                {list.map((t) => (
                  <tr key={t.id} className="click" onClick={() => setEdit(t)}>
                    <td>{fmtDate(t.date)}</td>
                    <td style={{ fontWeight: 500 }}>{t.description || '—'}{t.petty_cash && <span className="chip" style={{ marginInlineStart: 6 }}>קופה קטנה</span>}
                      {(t.volunteers || t.facilities) && <div className="small muted">{[t.volunteers?.full_name, t.facilities?.name].filter(Boolean).join(' · ')}</div>}</td>
                    <td>{t.category}</td>
                    <td>{t.method}</td>
                    <td className="num" style={{ color: t.kind === 'income' ? '#0A6B4F' : '#9A3412' }} dir="ltr">{t.kind === 'income' ? '+' : '−'}{ils(t.amount)}</td>
                    <td onClick={(e) => e.stopPropagation()}>{t.receipt_path ? <button className="btn sm link" onClick={() => openReceipt(t)}>צפייה</button> : <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>תזרים מזומנים – 12 חודשים</h2>
          <div className="legend"><span><i style={{ background: '#0F5E63' }} />הכנסות</span><span><i style={{ background: '#E3A45A' }} />הוצאות</span></div>
        </div>
        <div className="tbl-wrap">
          <div className="chart" style={{ gridTemplateColumns: 'repeat(12, minmax(44px,1fr))', minWidth: 600 }}>
            {flow.map((f) => (
              <div className="col" key={f.m} title={`הכנסות ${ils(f.inc)} · הוצאות ${ils(f.exp)} · נטו ${ils(f.inc - f.exp)}`}>
                <div className="bars">
                  <div className="b" style={{ width: 12, height: (f.inc / maxFlow) * 150, background: '#0F5E63' }} />
                  <div className="b" style={{ width: 12, height: (f.exp / maxFlow) * 150, background: '#E3A45A' }} />
                </div>
                <div className="small muted">{HEB_MONTHS[Number(f.m.split('-')[1]) - 1].slice(0, 3)}</div>
              </div>
            ))}
          </div>
          <table className="tbl" style={{ marginTop: 14, minWidth: 600 }}>
            <thead><tr><th>חודש</th><th>הכנסות</th><th>הוצאות</th><th>נטו</th></tr></thead>
            <tbody>
              {[...flow].reverse().filter((f) => f.inc || f.exp).map((f) => (
                <tr key={f.m}><td>{HEB_MONTHS[Number(f.m.split('-')[1]) - 1]} {f.m.slice(0, 4)}</td><td>{ils(f.inc)}</td><td>{ils(f.exp)}</td>
                  <td className="num" style={{ color: f.inc - f.exp >= 0 ? '#0A6B4F' : '#9A3412' }}>{ils(f.inc - f.exp)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {edit && <TxForm t={edit} facilities={facilities} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load() }} />}
    </>
  )
}

function TxForm({ t, facilities, onClose, onSaved }) {
  const { profile } = useApp()
  const [x, setX] = useState({
    kind: t.kind || 'expense', date: t.date || today(), amount: t.amount ?? '', category: t.category || '',
    description: t.description || '', method: t.method || PAY_METHODS[0], petty_cash: !!t.petty_cash,
    facility_id: t.facility_id || '', volunteer_id: t.volunteer_id || '',
  })
  const [vols, setVols] = useState([])
  const [file, setFile] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { supabase.from('volunteers').select('id, full_name').order('full_name').then(({ data }) => setVols(data || [])) }, [])
  const set = (k) => (e) => setX({ ...x, [k]: e.target.value })
  const cats = x.kind === 'income' ? INCOME_CATS : EXPENSE_CATS

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    let receipt_path = t.receipt_path || null
    if (file) {
      const path = `org/${profile.org_id}/receipts/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_')}`
      const up = await supabase.storage.from('files').upload(path, file)
      if (up.error) { setBusy(false); return setErr(errText(up.error)) }
      receipt_path = path
    }
    const payload = { ...x, amount: Number(x.amount), facility_id: x.facility_id || null, volunteer_id: x.volunteer_id || null, receipt_path }
    const res = t.id ? await supabase.from('transactions').update(payload).eq('id', t.id) : await supabase.from('transactions').insert(payload)
    setBusy(false)
    if (res.error) return setErr(errText(res.error))
    onSaved()
  }
  const del = async () => {
    if (!window.confirm('למחוק את התנועה?')) return
    if (t.receipt_path) await supabase.storage.from('files').remove([t.receipt_path])
    const { error } = await supabase.from('transactions').delete().eq('id', t.id)
    if (error) return setErr(errText(error))
    onSaved()
  }

  return (
    <Modal title={t.id ? 'עריכת תנועה' : x.kind === 'income' ? 'הכנסה חדשה' : 'הוצאה חדשה'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="seg">
          <button type="button" className={x.kind === 'income' ? 'on' : ''} onClick={() => setX({ ...x, kind: 'income', category: '' })}>הכנסה</button>
          <button type="button" className={x.kind === 'expense' ? 'on' : ''} onClick={() => setX({ ...x, kind: 'expense', category: '' })}>הוצאה</button>
        </div>
        <div className="form-grid">
          <Field label="סכום (₪)"><input type="number" min="0" step="0.01" required value={x.amount} onChange={set('amount')} /></Field>
          <Field label="תאריך"><input type="date" required value={x.date} onChange={set('date')} /></Field>
          <Field label="קטגוריה">
            <select value={x.category} onChange={set('category')} required><option value="">בחירה…</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
          </Field>
          <Field label="אמצעי תשלום"><select value={x.method} onChange={set('method')}>{PAY_METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
        </div>
        <Field label={x.kind === 'income' ? 'מקור / תיאור' : 'תיאור'}><input value={x.description} onChange={set('description')} /></Field>
        <div className="form-grid">
          <Field label="שיוך למתקן (לא חובה)">
            <select value={x.facility_id} onChange={set('facility_id')}><option value="">—</option>{facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
          </Field>
          {x.kind === 'expense' && (
            <Field label="החזר למתנדב (לא חובה)">
              <select value={x.volunteer_id} onChange={set('volunteer_id')}><option value="">—</option>{vols.map((v) => <option key={v.id} value={v.id}>{v.full_name}</option>)}</select>
            </Field>
          )}
        </div>
        <label className="row"><input type="checkbox" checked={x.petty_cash} onChange={(e) => setX({ ...x, petty_cash: e.target.checked })} /> קופה קטנה</label>
        <Field label={t.receipt_path ? 'החלפת אסמכתא (קיימת אסמכתא)' : 'אסמכתא / חשבונית'}>
          <input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} style={{ paddingTop: 8 }} />
        </Field>
        <Err e={err} />
        <div className="row">
          <button className="btn primary" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
          <button type="button" className="btn" onClick={onClose}>ביטול</button>
          {t.id && <button type="button" className="btn danger" style={{ marginInlineStart: 'auto' }} onClick={del}>מחיקה</button>}
        </div>
      </form>
    </Modal>
  )
}
