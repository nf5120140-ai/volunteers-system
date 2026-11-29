import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useApp } from '../App'
import { Empty, Err } from '../components/ui'
import { errText, fmtDate } from '../lib/utils'
import OrgPhoneSettings from './OrgPhoneSettings'

export default function Settings() {
  const { profile, org, regions, reloadMeta } = useApp()
  const [users, setUsers] = useState([])
  const [fields, setFields] = useState([])
  const [newRegion, setNewRegion] = useState('')
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)

  const load = useCallback(async () => {
    const [u, f] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at'),
      supabase.from('custom_fields').select('*').is('facility_id', null).order('sort'),
    ])
    setUsers(u.data || []); setFields(f.data || [])
  }, [])
  useEffect(() => { load() }, [load])

  const upd = async (id, patch) => {
    setErr('')
    const { error } = await supabase.from('profiles').update(patch).eq('id', id)
    if (error) setErr(errText(error))
    load()
  }
  const removeUser = async (u) => {
    if (!window.confirm(`להסיר את הגישה של ${u.full_name || u.email}?`)) return
    await upd(u.id, { role: 'pending', region_id: null })
  }
  const addRegion = async (e) => {
    e.preventDefault()
    if (!newRegion.trim()) return
    const { error } = await supabase.from('regions').insert({ name: newRegion.trim() })
    if (error) return setErr(errText(error))
    setNewRegion(''); reloadMeta()
  }
  const renameRegion = async (r) => {
    const name = window.prompt('שם המרחב', r.name)
    if (!name) return
    await supabase.from('regions').update({ name }).eq('id', r.id); reloadMeta()
  }
  const delRegion = async (r) => {
    if (!window.confirm(`למחוק את המרחב "${r.name}"? מתנדבים ומתקנים ישארו ללא מרחב.`)) return
    await supabase.from('regions').delete().eq('id', r.id); reloadMeta()
  }
  const saveFields = async () => {
    await supabase.from('custom_fields').delete().is('facility_id', null)
    const clean = fields.filter((c) => c.label.trim())
    if (clean.length) await supabase.from('custom_fields').insert(clean.map((c, i) => ({ facility_id: null, label: c.label.trim(), field_type: c.field_type, sort: i })))
    load()
  }
  const portalUrl = `${window.location.origin}/v${!org || org.slug === 'main' ? '' : '/' + org.slug}`

  return (
    <>
      <div className="page-head"><div><h1>משתמשים והגדרות</h1></div></div>
      <Err e={err} />

      <section className="card stack">
        <div className="card-head" style={{ margin: 0 }}>
          <h2>קישור לפורטל המתנדבים</h2>
        </div>
        <div className="row">
          <code dir="ltr" style={{ background: '#F4F6F8', padding: '10px 12px', borderRadius: 8 }}>{portalUrl}</code>
          <button className="btn" onClick={() => { navigator.clipboard.writeText(portalUrl); setCopied(true) }}>{copied ? 'הועתק ✓' : 'העתקה'}</button>
        </div>
        <div className="small muted">המתנדבים נכנסים עם מספר הטלפון ותעודת הזהות שהוזנו בכרטיס שלהם.</div>
      </section>

      <OrgPhoneSettings />

      <section className="card stack">
        <h2>משתמשי צוות</h2>
        <div className="small muted">רכזים ואנשי הנהלה נרשמים בעצמם בעמוד הכניסה, ואז מופיעים כאן לאישור ושיוך.</div>
        {users.length === 0 ? <Empty>אין משתמשים</Empty> : (
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 640 }}>
              <thead><tr><th>שם</th><th>אימייל</th><th>תפקיד</th><th>מרחב</th><th>נרשם</th><th></th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td style={{ fontWeight: 500 }}>{u.full_name}{u.role === 'pending' && <span className="chip chip-warn" style={{ marginInlineStart: 6 }}>ממתין</span>}</td>
                    <td dir="ltr" style={{ textAlign: 'right' }}>{u.email}</td>
                    <td>
                      <select className="input" aria-label="תפקיד" value={u.role} disabled={u.id === profile.id} onChange={(e) => upd(u.id, { role: e.target.value })}>
                        <option value="pending">ללא גישה</option><option value="coordinator">רכז מרחב</option><option value="admin">הנהלה (מלא)</option>
                      </select>
                    </td>
                    <td>
                      <select className="input" aria-label="מרחב" value={u.region_id || ''} disabled={u.role !== 'coordinator'} onChange={(e) => upd(u.id, { region_id: e.target.value || null })}>
                        <option value="">—</option>{regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </td>
                    <td className="small muted">{fmtDate(u.created_at)}</td>
                    <td>{u.id !== profile.id && u.role !== 'pending' && <button className="btn sm danger" onClick={() => removeUser(u)}>הסרת גישה</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="cols">
        <section className="card stack" style={{ flex: '1 1 320px' }}>
          <h2>מרחבים</h2>
          <form className="row" onSubmit={addRegion}>
            <input className="input grow" placeholder="שם מרחב חדש (למשל: צפון)" aria-label="שם מרחב חדש" value={newRegion} onChange={(e) => setNewRegion(e.target.value)} />
            <button className="btn primary">הוספה</button>
          </form>
          {regions.length === 0 ? <Empty>עדיין אין מרחבים</Empty> : regions.map((r) => (
            <div key={r.id} className="list-item">
              <b style={{ fontWeight: 500 }}>{r.name}</b>
              <div className="row"><button className="btn sm" onClick={() => renameRegion(r)}>שינוי שם</button><button className="btn sm danger" onClick={() => delRegion(r)}>מחיקה</button></div>
            </div>
          ))}
        </section>
        <section className="card stack" style={{ flex: '1 1 320px' }}>
          <h2>שדות דיווח כלליים</h2>
          <div className="small muted">שדות שיופיעו בכל דיווח, בכל המתקנים. שדות למתקן מסוים מוגדרים בעריכת המתקן.</div>
          {fields.map((c, i) => (
            <div key={i} className="row">
              <input className="input grow" aria-label="שם השדה" value={c.label} onChange={(e) => setFields(fields.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
              <select className="input" aria-label="סוג" value={c.field_type} onChange={(e) => setFields(fields.map((y, j) => (j === i ? { ...y, field_type: e.target.value } : y)))}>
                <option value="text">טקסט</option><option value="number">מספר</option>
              </select>
              <button className="btn sm danger" onClick={() => setFields(fields.filter((_, j) => j !== i))}>הסרה</button>
            </div>
          ))}
          <div className="row">
            <button className="btn sm" onClick={() => setFields([...fields, { label: '', field_type: 'text' }])}>+ שדה</button>
            <button className="btn sm primary" onClick={saveFields}>שמירת שדות</button>
          </div>
        </section>
      </div>
    </>
  )
}
