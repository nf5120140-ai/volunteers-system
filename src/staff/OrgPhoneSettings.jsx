import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Err } from '../components/ui'
import { errText } from '../lib/utils'
import { useApp } from '../App'

// Organization admins: phone line info and the "approve login by call" toggle for their own organization
export default function OrgPhoneSettings() {
  const { org, reloadOrg } = useApp()
  const [num, setNum] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => { supabase.rpc('portal_info', { p_slug: org?.slug }).then(({ data }) => setNum(data?.ivr_number || '')) }, [org?.slug])
  if (!org) return null
  const toggle = async (v) => {
    setErr('')
    const { error } = await supabase.from('organizations').update({ require_call_login: v }).eq('id', org.id)
    if (error) return setErr(errText(error))
    reloadOrg()
  }
  return (
    <section className="card stack">
      <h2>דיווח בטלפון</h2>
      {num ? (
        <div className="small">
          המתנדבים מתקשרים למספר <b dir="ltr">{num}</b>, מזוהים לפי מספר הטלפון שלהם וארבע ספרות אחרונות של ת.ז.,
          ומדווחים שעות (כולל הקלטה שמתומללת אוטומטית) או שומעים את מצב התשלומים.
        </div>
      ) : <div className="small muted">הקו הטלפוני עדיין לא הוגדר.</div>}
      <label className="row" style={{ gap: 10 }}>
        <input type="checkbox" checked={org.require_call_login} disabled={!num} onChange={(e) => toggle(e.target.checked)} />
        <span>
          <b>כניסה לפורטל המתנדבים באישור בשיחה</b>
          <div className="small muted">אחרי טלפון ות.ז. המתנדב מתבקש להתקשר למספר, והכניסה מאושרת אוטומטית.</div>
        </span>
      </label>
      <Err e={err} />
    </section>
  )
}
