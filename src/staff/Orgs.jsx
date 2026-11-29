import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Empty, Err, Field, Modal } from '../components/ui'
import { errText, fmtDate } from '../lib/utils'
import IvrSettings from './IvrSettings'

// Platform owner only: organizations list + shared integrations (Yemot, Gemini).
// Volunteer / report / finance data of other organizations is never shown here.
export default function Orgs() {
  const [orgs, setOrgs] = useState(null)
  const [err, setErr] = useState('')
  const [adding, setAdding] = useState(false)
  const [copied, setCopied] = useState('')
  const [openId, setOpenId] = useState(null)
  const [intOpen, setIntOpen] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('platform_orgs')
    if (error) return setErr(errText(error))
    setOrgs(data || [])
  }, [])
  useEffect(() => { load() }, [load])

  const inviteUrl = (o) => `${window.location.origin}/?join=${o.join_code}`
  const portalUrl = (o) => `${window.location.origin}/v${o.slug === 'main' ? '' : '/' + o.slug}`
  const copy = (txt, id) => { navigator.clipboard.writeText(txt); setCopied(id) }
  const rename = async (o) => {
    const name = window.prompt('שם הארגון', o.name)
    if (!name || name.trim() === o.name) return
    const { error } = await supabase.from('organizations').update({ name: name.trim() }).eq('id', o.id)
    if (error) return setErr(errText(error))
    load()
  }
  const newCode = async (o) => {
    if (!window.confirm('ליצור קוד הצטרפות חדש? הקישור הישן יפסיק לעבוד.')) return
    const { error } = await supabase.rpc('platform_new_code', { p_org: o.id })
    if (error) return setErr(errText(error))
    load()
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>ארגונים וחיבורים</h1>
          <div className="muted small">כל ארגון רואה רק את הנתונים שלו. כאן מנהלים את הארגונים ואת החיבורים המשותפים.</div>
        </div>
        <button className="btn primary" onClick={() => setAdding(true)}>ארגון חדש</button>
      </div>
      <Err e={err} />

      <section className="card stack">
        <h2>ארגונים</h2>
        {!orgs ? null : orgs.length === 0 ? <Empty>אין ארגונים</Empty> : (
          <div className="stack" style={{ gap: 12 }}>
            {orgs.map((o) => (
              <div key={o.id} className="stack" style={{ gap: 8, border: '1px solid var(--line)', borderRadius: 10, padding: 14, background: openId === o.id ? '#fff' : '#F7F8FA' }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span>
                    <span aria-hidden="true">{openId === o.id ? '🔓' : '🔒'}</span> <b style={{ fontSize: 16 }}>{o.name}</b>
                    {o.admins[0] && <span className="small muted" dir="ltr" style={{ marginInlineStart: 8 }}>{o.admins[0]}</span>}
                  </span>
                  <button className="btn sm" onClick={() => setOpenId(openId === o.id ? null : o.id)}>{openId === o.id ? 'נעילה' : 'פתיחה'}</button>
                </div>
                {openId === o.id && <>
                <div className="small muted">נוצר {fmtDate(o.created_at)} · {o.users} משתמשים</div>
                <div className="small">
                  מנהלים: {o.admins.length ? <span dir="ltr">{o.admins.join(', ')}</span> : <span className="chip chip-warn">עדיין אין – שלח את קישור ההזמנה</span>}
                </div>
                <div className="small">קישור הזמנה למנהלים ורכזים (הראשון שנכנס הופך למנהל):</div>
                <div className="row">
                  <code dir="ltr" style={{ background: '#F4F6F8', padding: '8px 10px', borderRadius: 8, overflowX: 'auto' }}>{inviteUrl(o)}</code>
                  <button className="btn sm" onClick={() => copy(inviteUrl(o), 'i' + o.id)}>{copied === 'i' + o.id ? 'הועתק ✓' : 'העתקה'}</button>
                </div>
                <div className="small">פורטל המתנדבים של הארגון:</div>
                <div className="row">
                  <code dir="ltr" style={{ background: '#F4F6F8', padding: '8px 10px', borderRadius: 8 }}>{portalUrl(o)}</code>
                  <button className="btn sm" onClick={() => copy(portalUrl(o), 'p' + o.id)}>{copied === 'p' + o.id ? 'הועתק ✓' : 'העתקה'}</button>
                </div>
                <div className="row">
                  <button className="btn sm" onClick={() => rename(o)}>שינוי שם</button>
                  <button className="btn sm" onClick={() => newCode(o)}>קוד הצטרפות חדש</button>
                </div>
                </>}
              </div>
            ))}
          </div>
        )}
      </section>

      {intOpen ? (
        <>
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn sm" onClick={() => setIntOpen(false)}>🔒 נעילת החיבורים</button></div>
          <IvrSettings />
        </>
      ) : (
        <section className="card row" style={{ justifyContent: 'space-between', background: '#F7F8FA' }}>
          <span><span aria-hidden="true">🔒</span> <b>חיבורים משותפים – ימות המשיח ו-Gemini</b></span>
          <button className="btn sm" onClick={() => setIntOpen(true)}>פתיחה לעריכה</button>
        </section>
      )}

      {adding && <NewOrg onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load() }} />}
    </>
  )
}

function NewOrg({ onClose, onSaved }) {
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.from('organizations').insert({ name: name.trim(), slug: slug.trim().toLowerCase() })
    setBusy(false)
    if (error) return setErr(error.code === '23505' ? 'הכתובת הזו כבר תפוסה' : error.code === '23514' ? 'כתובת: אותיות באנגלית קטנות, ספרות ומקף, 2–30 תווים' : errText(error))
    onSaved()
  }
  return (
    <Modal title="ארגון חדש" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Field label="שם הארגון"><input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="כתובת קצרה באנגלית (לפורטל המתנדבים)">
          <input required dir="ltr" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} placeholder="למשל chesed" />
        </Field>
        {slug && <div className="small muted" dir="ltr">{window.location.origin}/v/{slug}</div>}
        <Err e={err} />
        <div className="row"><button className="btn primary" disabled={busy}>יצירה</button><button type="button" className="btn" onClick={onClose}>ביטול</button></div>
      </form>
    </Modal>
  )
}
