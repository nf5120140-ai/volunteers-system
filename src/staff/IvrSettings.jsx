import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Err, Field } from '../components/ui'
import { errText } from '../lib/utils'

const FN_URL = 'https://nmlrxxilvpwovtsdijhd.supabase.co/functions/v1/ivr'

export default function IvrSettings() {
  const [s, setS] = useState(null)
  const [num, setNum] = useState('')
  const [err, setErr] = useState('')
  const [saved, setSaved] = useState('')
  const [copied, setCopied] = useState(false)
  const [showKey, setShowKey] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('app_settings').select('key, value')
    if (error) return setErr(errText(error))
    const o = Object.fromEntries((data || []).map((r) => [r.key, r.value]))
    setS(o)
    setNum(o.ivr_number || '')
  }, [])
  useEffect(() => { load() }, [load])

  const put = async (key, value, note) => {
    setErr(''); setSaved('')
    const { error } = await supabase.from('app_settings').update({ value, updated_at: new Date().toISOString() }).eq('key', key)
    if (error) return setErr(errText(error))
    setSaved(note)
    load()
  }
  const newKey = () => {
    if (!window.confirm('ליצור קוד חדש? הקישור הישן בימות המשיח יפסיק לעבוד עד שתעדכן אותו.')) return
    const b = crypto.getRandomValues(new Uint8Array(18))
    put('ivr_key', [...b].map((x) => x.toString(16).padStart(2, '0')).join(''), 'נוצר קוד חדש – יש לעדכן את הקישור בימות המשיח')
  }

  if (!s) return null
  const link = `${FN_URL}?key=${s.ivr_key}`
  const shown = showKey ? link : `${FN_URL}?key=••••••••`
  const digits = num.replace(/\D/g, '')

  return (
    <section className="card stack">
      <h2>מערכת טלפונית (ימות המשיח)</h2>
      <div className="small muted">
        מתנדבים מתקשרים, מזוהים לפי המספר וארבע ספרות אחרונות של ת.ז., ומדווחים שעות או שומעים את מצב התשלומים.
        אותו מספר משמש גם לאישור כניסה לפורטל בשיחה.
      </div>

      <div className="row" style={{ alignItems: 'flex-end' }}>
        <Field label="מספר המערכת בימות המשיח" style={{ flex: '1 1 220px' }}>
          <input type="tel" dir="ltr" value={num} onChange={(e) => setNum(e.target.value)} placeholder="למשל 0331234567" />
        </Field>
        <button className="btn primary" onClick={() => put('ivr_number', digits, 'המספר נשמר')}>שמירה</button>
      </div>

      <label className="row" style={{ gap: 10 }}>
        <input type="checkbox" checked={s.require_call_login === true} disabled={!s.ivr_number}
          onChange={(e) => put('require_call_login', e.target.checked, e.target.checked ? 'מעכשיו כניסת מתנדבים דורשת אישור בשיחה' : 'אישור בשיחה כובה')} />
        <span>
          <b>כניסה לפורטל המתנדבים באישור בשיחה</b>
          <div className="small muted">אחרי טלפון ות.ז. המתנדב מתבקש להתקשר למספר המערכת, והכניסה מאושרת אוטומטית.{!s.ivr_number && ' (יש להזין קודם מספר מערכת)'}</div>
        </span>
      </label>

      <div className="stack" style={{ gap: 8, background: '#F4F6F8', borderRadius: 10, padding: 14 }}>
        <b>הגדרת השלוחה בימות המשיח</b>
        <div className="small">בממשק ימות המשיח, בשלוחה הראשית (או בשלוחה ייעודית), מגדירים בקובץ ext.ini:</div>
        <pre dir="ltr" style={{ margin: 0, background: '#fff', border: '1px solid var(--line)', borderRadius: 8, padding: 10, overflowX: 'auto', fontSize: 13 }}>
{`type=api
api_link=${shown}
api_add_0=key=${showKey ? s.ivr_key : '••••••••'}`}
        </pre>
        <div className="row">
          <button className="btn sm" onClick={() => setShowKey(!showKey)}>{showKey ? 'הסתרת הקוד' : 'הצגת הקוד'}</button>
          <button className="btn sm" onClick={() => { navigator.clipboard.writeText(`type=api\napi_link=${link}\napi_add_0=key=${s.ivr_key}`); setCopied(true) }}>{copied ? 'הועתק ✓' : 'העתקת ההגדרה'}</button>
          <button className="btn sm danger" onClick={newKey}>יצירת קוד חדש</button>
        </div>
        <div className="small muted">הקוד מונע ממי שאינו המערכת שלך לשלוח דיווחים. אין לשתף אותו.</div>
      </div>
      <Err e={err} />
      {saved && <div className="okmsg">{saved}</div>}
    </section>
  )
}
