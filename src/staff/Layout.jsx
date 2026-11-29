import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useApp } from '../App'
import { Err, Field, Modal } from '../components/ui'
import { errText } from '../lib/utils'

export default function Layout() {
  const { profile, isAdmin, isPlatform, org, regions } = useApp()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(0)
  const [pwOpen, setPwOpen] = useState(() => window.location.hash.includes('type=recovery'))
  const loc = useLocation()

  useEffect(() => setOpen(false), [loc.pathname])
  useEffect(() => {
    const statuses = isAdmin ? ['pending', 'reviewed'] : ['pending']
    supabase.from('reports').select('id', { count: 'exact', head: true }).in('status', statuses)
      .then(({ count }) => setPending(count || 0))
  }, [loc.pathname, isAdmin])
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((e) => e === 'PASSWORD_RECOVERY' && setPwOpen(true))
    return () => data.subscription.unsubscribe()
  }, [])

  const region = regions.find((r) => r.id === profile.region_id)
  const links = isAdmin
    ? [['/', 'לוח בקרה'], ['/volunteers', 'מתנדבים'], ['/facilities', 'מתקנים ומיקומים'], ['/reports', 'דיווחי פעילות', pending],
       ['/finance', 'כספים וקופה'], ['/generator', 'מחולל דוחות'], ['/settings', 'משתמשים והגדרות'], ['/backups', 'גיבויים']]
    : [['/', 'לוח המרחב'], ['/volunteers', 'המתנדבים שלי'], ['/reports', 'דיווחים לבדיקה', pending],
       ['/facilities', 'מתקני המרחב'], ['/generator', 'דוחות']]
  const nav = isPlatform ? [['/', 'ארגונים וחיבורים']] : links

  return (
    <div className="shell">
      <div className="topbar">
        <b style={{ fontFamily: 'Rubik' }}>ניהול מתנדבים</b>
        <button onClick={() => setOpen(true)} aria-label="פתיחת תפריט">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
        </button>
      </div>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <nav className={'side' + (isAdmin ? '' : ' coord') + (open ? ' open' : '')} aria-label="ניווט ראשי">
        <div className="brand"><img src="/icon.svg" alt="" />ניהול מתנדבים</div>
        <div className="sub">{isPlatform ? 'ניהול מערכת' : <>{org?.name && <>{org.name} · </>}{isAdmin ? 'הנהלה' : `רכז · ${region?.name || 'לא שויך מרחב'}`}</>}</div>
        {nav.map(([to, label, badge]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')}>
            {label}
            {badge > 0 && <span className="badge">{badge}</span>}
          </NavLink>
        ))}
        <div className="foot">
          <div style={{ fontWeight: 500 }}>{profile.full_name}</div>
          <div style={{ color: '#A9BCC2', fontSize: 13 }}>{profile.email}</div>
          <button onClick={() => setPwOpen(true)}>שינוי סיסמה</button>
          <button onClick={() => supabase.auth.signOut()}>יציאה</button>
        </div>
      </nav>
      <main className="main">
        {!isPlatform && !isAdmin && !profile.region_id && (
          <div className="err">עדיין לא שויכת למרחב. מנהל המערכת צריך לשייך אותך למרחב כדי שתראה מתנדבים.</div>
        )}
        <Outlet />
      </main>
      {pwOpen && <PasswordModal onClose={() => setPwOpen(false)} />}
    </div>
  )
}

function PasswordModal({ onClose }) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)
  const save = async (e) => {
    e.preventDefault()
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) setErr(errText(error))
    else setDone(true)
  }
  return (
    <Modal title="שינוי סיסמה" onClose={onClose}>
      {done ? (
        <><div className="okmsg">הסיסמה עודכנה.</div><button className="btn" onClick={onClose}>סגירה</button></>
      ) : (
        <form className="stack" onSubmit={save}>
          <Field label="סיסמה חדשה (6 תווים לפחות)">
            <input type="password" dir="ltr" minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
          </Field>
          <Err e={err} />
          <button className="btn primary">שמירה</button>
        </form>
      )}
    </Modal>
  )
}
