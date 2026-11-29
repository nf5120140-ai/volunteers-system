import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { Err, Field } from '../components/ui'
import { errText } from '../lib/utils'

export default function Login() {
  const [mode, setMode] = useState('in')
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const google = async () => {
    setErr('')
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })
    if (error) setErr(error.message.includes('provider is not enabled') ? 'הכניסה עם Google עדיין לא הופעלה במערכת' : errText(error))
  }

  const submit = async (e) => {
    e.preventDefault()
    setErr(''); setMsg(''); setBusy(true)
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password })
        if (error) throw error
      } else if (mode === 'up') {
        const { data, error } = await supabase.auth.signUp({
          email: f.email.trim(), password: f.password,
          options: { data: { full_name: f.name, join_code: localStorage.getItem('join-code') || undefined }, emailRedirectTo: window.location.origin },
        })
        if (error) throw error
        if (!data.session) setMsg('נשלח אליך אימייל לאישור הכתובת. אחרי האישור אפשר להתחבר.')
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(f.email.trim(), { redirectTo: window.location.origin })
        if (error) throw error
        setMsg('אם הכתובת רשומה, נשלח אליה קישור לאיפוס סיסמה.')
      }
    } catch (e2) {
      setErr(errText(e2))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="center-page">
      <form className="card auth-card stack" onSubmit={submit}>
        <div className="row">
          <img src="/icon.svg" width="44" height="44" alt="" />
          <div>
            <h1>ניהול מתנדבים</h1>
            <div className="muted small">כניסת צוות – הנהלה ורכזים</div>
          </div>
        </div>
        <button type="button" className="btn" style={{ height: 46 }} onClick={google}>
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          כניסה עם Google
        </button>
        <div className="row small muted" style={{ justifyContent: 'center' }}>או עם אימייל וסיסמה</div>
        <div className="seg" role="tablist">
          <button type="button" className={mode === 'in' ? 'on' : ''} onClick={() => setMode('in')}>כניסה</button>
          <button type="button" className={mode === 'up' ? 'on' : ''} onClick={() => setMode('up')}>הרשמה</button>
        </div>
        {mode === 'up' && (
          <Field label="שם מלא"><input required value={f.name} onChange={set('name')} /></Field>
        )}
        <Field label="אימייל"><input type="email" required dir="ltr" value={f.email} onChange={set('email')} autoComplete="email" /></Field>
        {mode !== 'reset' && (
          <Field label="סיסמה">
            <input type="password" required minLength={6} dir="ltr" value={f.password} onChange={set('password')}
              autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
          </Field>
        )}
        <Err e={err} />
        {msg && <div className="okmsg">{msg}</div>}
        <button className="btn primary" disabled={busy}>
          {mode === 'in' ? 'כניסה' : mode === 'up' ? 'הרשמה' : 'שליחת קישור לאיפוס'}
        </button>
        {mode === 'in' && <button type="button" className="btn link" onClick={() => setMode('reset')}>שכחתי סיסמה</button>}
        {mode === 'up' && <div className="small muted">משתמש חדש ממתין לאישור מנהל המערכת. המשתמש הראשון שנרשם הופך למנהל ראשי.</div>}
        <hr style={{ border: 0, borderTop: '1px solid var(--line)', width: '100%' }} />
        <Link to="/v" className="btn">מתנדב? כניסה לפורטל המתנדבים</Link>
      </form>
    </div>
  )
}
