import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Err, Field } from '../components/ui'

// A signed-in user who doesn't belong to any organization yet enters the invite code here
export default function JoinOrg({ onJoined }) {
  const [code, setCode] = useState(localStorage.getItem('join-code') || '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('join_org', { p_code: code })
    setBusy(false)
    if (error) return setErr(error.message)
    localStorage.removeItem('join-code')
    onJoined()
  }
  return (
    <div className="center-page">
      <form className="card auth-card stack" onSubmit={submit}>
        <h1>הצטרפות לארגון</h1>
        <p className="muted">כדי להמשיך יש להזין את קוד ההצטרפות שקיבלת ממנהל המערכת, או להיכנס דרך קישור ההזמנה.</p>
        <Field label="קוד הצטרפות">
          <input dir="ltr" required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="למשל A1B2C3D4"
            style={{ letterSpacing: 2, textAlign: 'center' }} />
        </Field>
        <Err e={err} />
        <button className="btn primary" disabled={busy}>{busy ? 'מצטרף…' : 'הצטרפות'}</button>
        <button type="button" className="btn link" onClick={() => supabase.auth.signOut()}>יציאה</button>
      </form>
    </div>
  )
}
