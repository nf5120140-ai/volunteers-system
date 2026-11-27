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
          options: { data: { full_name: f.name }, emailRedirectTo: window.location.origin },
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
