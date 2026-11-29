import { useCallback, useEffect, useMemo, useState } from 'react'
import { anonClient as sb, volGoogle } from '../lib/supabase'
import { Empty, Err, Field, Modal, Spinner, StatusChip } from '../components/ui'
import { fmtDate, hhmm, ils, monthKey, monthLabel, num, today } from '../lib/utils'

const SLUG = (window.location.pathname.split('/')[2] || 'main').toLowerCase()
const KEY = SLUG === 'main' ? 'vol-token' : `vol-token-${SLUG}`

export default function Portal() {
  const [token, setToken] = useState(() => localStorage.getItem(KEY))
  useEffect(() => {
    const m = document.querySelector('link[rel=manifest]')
    if (m) m.href = '/manifest.webmanifest'
  }, [])
  const onIn = useCallback((t) => { localStorage.setItem(KEY, t); setToken(t) }, [])
  if (!token) return <PortalLogin onIn={onIn} />
  return <PortalHome token={token} onOut={() => { localStorage.removeItem(KEY); setToken(null) }} />
}

function PortalLogin({ onIn }) {
  const [org, setOrg] = useState(undefined)
  useEffect(() => { sb.rpc('portal_info', { p_slug: SLUG }).then(({ data }) => setOrg(data || null)) }, [])
  const [phone, setPhone] = useState('')
  const [idn, setIdn] = useState('')
  const [pw, setPw] = useState('')
  const [mode, setMode] = useState(() => localStorage.getItem('vol-has-pw') ? 'pw' : 'first')
  const [gBusy, setGBusy] = useState(() => !!localStorage.getItem('vol-google-pending'))

  // back from Google: turn the Google sign-in into a volunteer session, then drop the Google session
  useEffect(() => {
    if (!localStorage.getItem('vol-google-pending')) return
    ;(async () => {
      const { data: { session } } = await volGoogle.auth.getSession()
      localStorage.removeItem('vol-google-pending')
      if (!session) { setGBusy(false); return }
      const { data, error } = await volGoogle.rpc('vol_login_google', { p_slug: SLUG })
      await volGoogle.auth.signOut({ scope: 'local' })
      setGBusy(false)
      if (error) return setErr(error.message)
      onIn(data.token)
    })()
  }, [onIn])
  const google = async () => {
    setErr('')
    localStorage.setItem('vol-google-pending', '1')
    const { error } = await volGoogle.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + window.location.pathname } })
    if (error) { localStorage.removeItem('vol-google-pending'); setErr(error.message) }
  }
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [call, setCall] = useState(null)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { data, error } = mode === 'pw'
      ? await sb.rpc('vol_login_pw', { p_phone: phone, p_pw: pw, p_slug: SLUG })
      : await sb.rpc('vol_login_start', { p_phone: phone, p_id: idn, p_slug: SLUG })
    setBusy(false)
    if (error) return setErr(error.message)
    if (data.mode === 'call') setCall(data)
    else onIn(data.token)
  }

  useEffect(() => {
    if (!call) return
    let stop = false
    const tick = async () => {
      if (stop) return
      const { data } = await sb.rpc('vol_login_poll', { p_request: call.request_id })
      if (stop) return
      if (data?.status === 'approved') return onIn(data.token)
      if (data?.status === 'expired' || data?.status === 'invalid') { setCall(null); setErr('הזמן לאישור עבר. נסו שוב.'); return }
      setTimeout(tick, 2000)
    }
    tick()
    return () => { stop = true }
  }, [call, onIn])

  if (call) {
    const num = call.ivr_number
    return (
      <div className="portal">
        <div className="portal-hero" style={{ paddingBottom: 40 }}>
          <h1>אישור בשיחת טלפון</h1>
          <div style={{ color: '#C9D6DA' }}>כדי להיכנס, התקשרו עכשיו מהטלפון {phone}</div>
        </div>
        <div className="stack" style={{ padding: 22, textAlign: 'center' }}>
          <div className="muted">חייגו למספר:</div>
          <a href={`tel:${num}`} className="btn primary" style={{ height: 60, fontSize: 24, direction: 'ltr' }}>📞 {num}</a>
          <div className="muted small">המערכת תזהה את המספר שלכם ותאשר את הכניסה. אין צורך להקיש דבר – אפשר לנתק מיד אחרי ההודעה.</div>
          <div className="spinner" />
          <div className="small muted">ממתין לשיחה…</div>
          <button className="btn link" onClick={() => setCall(null)}>ביטול</button>
        </div>
      </div>
    )
  }
  return (
    <div className="portal">
      <div className="portal-hero" style={{ paddingBottom: 40 }}>
        <img src="/icon.svg" width="52" height="52" alt="" />
        <h1 style={{ marginTop: 12 }}>פורטל מתנדבים</h1>
        <div style={{ color: '#C9D6DA' }}>{org?.name || 'כניסה לאזור האישי'}</div>
      </div>
      {org === null ? <div className="stack" style={{ padding: 22, textAlign: 'center' }}><Empty>הקישור לפורטל שגוי. בקשו מהרכז את הקישור הנכון.</Empty></div> : <form className="stack" style={{ padding: 22 }} onSubmit={submit}>
        <Field label="מספר טלפון נייד">
          <input type="tel" inputMode="tel" required dir="ltr" style={{ height: 52, fontSize: 17 }} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
        </Field>
        {mode === 'pw' ? (
          <Field label="סיסמה">
            <input type="password" required dir="ltr" style={{ height: 52, fontSize: 17 }} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
          </Field>
        ) : (
          <Field label="מספר תעודת זהות">
            <input inputMode="numeric" required dir="ltr" style={{ height: 52, fontSize: 17 }} value={idn} onChange={(e) => setIdn(e.target.value)} />
          </Field>
        )}
        <Err e={err} />
        <button className="btn primary" style={{ height: 52, fontSize: 17 }} disabled={busy}>{busy ? 'מתחבר…' : 'כניסה'}</button>
        <div className="small muted" style={{ textAlign: 'center' }}>או</div>
        <button type="button" className="btn" style={{ height: 52, fontSize: 17 }} onClick={google} disabled={gBusy}>
          <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" style={{ marginInlineEnd: 8, verticalAlign: 'middle' }}><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          {gBusy ? 'מתחבר…' : 'כניסה עם Google'}
        </button>
        <button type="button" className="btn link" onClick={() => { setMode(mode === 'pw' ? 'first' : 'pw'); setErr('') }}>
          {mode === 'pw' ? 'כניסה ראשונה / שכחתי סיסמה – כניסה עם תעודת זהות' : 'כבר יש לי סיסמה'}
        </button>
        <div className="small muted" style={{ textAlign: 'center' }}>לא מצליחים להיכנס? פנו לרכז שלכם לבדיקת הפרטים.</div>
      </form>}
    </div>
  )
}

function PortalHome({ token, onOut }) {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const [view, setView] = useState('home')
  const [form, setForm] = useState(null)
  const [month, setMonth] = useState(monthKey())

  const load = useCallback(async () => {
    const { data, error } = await sb.rpc('vol_me', { p_token: token })
    if (error) {
      if (error.message.includes('SESSION_EXPIRED')) return onOut()
      return setErr(error.message)
    }
    setD(data)
  }, [token, onOut])
  useEffect(() => { load() }, [load])

  const unread = (d?.messages || []).filter((m) => !m.read_at)
  const openMessages = async () => {
    setView('msgs')
    if (unread.length) { await sb.rpc('vol_read_messages', { p_token: token }); load() }
  }
  const logout = async () => { await sb.rpc('vol_logout', { p_token: token }); onOut() }

  const months = useMemo(() => {
    const s = new Set([monthKey()])
    ;(d?.reports || []).forEach((r) => s.add(String(r.date).slice(0, 7)))
    return [...s].sort().reverse()
  }, [d])

  if (err) return <div className="portal"><div style={{ padding: 20 }}><Err e={err} /><button className="btn" onClick={logout}>יציאה</button></div></div>
  if (!d) return <Spinner />

  const v = d.volunteer
  const cur = d.reports.filter((r) => String(r.date).startsWith(monthKey()) && r.status !== 'returned')
  const expected = cur.reduce((s, r) => s + Number(r.total || 0), 0)
  const hours = cur.reduce((s, r) => s + Number(r.hours || 0), 0)
  const waiting = d.reports.filter((r) => ['pending', 'reviewed'].includes(r.status)).length
  const returned = d.reports.filter((r) => r.status === 'returned')
  const monthReps = d.reports.filter((r) => String(r.date).startsWith(month))

  const payByMonth = {}
  d.reports.filter((r) => r.status !== 'returned').forEach((r) => {
    const k = String(r.date).slice(0, 7)
    const o = (payByMonth[k] ||= { total: 0, paid: 0, approved: 0, open: 0, paidAt: null })
    o.total += Number(r.total || 0)
    if (r.status === 'paid') { o.paid += Number(r.total || 0); o.paidAt = r.paid_at }
    else if (r.status === 'approved') o.approved += Number(r.total || 0)
    else o.open += Number(r.total || 0)
  })

  return (
    <div className="portal">
      <div className="portal-hero">
        <div className="row between">
          <div><div style={{ color: '#C9D6DA', fontSize: 14 }}>שלום,</div><h1 style={{ fontSize: 24 }}>{v.full_name}</h1></div>
          <button className="btn sm" style={{ background: 'transparent', color: '#C9D6DA', borderColor: 'rgba(255,255,255,.3)' }} onClick={logout}>יציאה</button>
        </div>
      </div>
      <div className="portal-card stack" style={{ gap: 12 }}>
        <div className="small muted">צפי תשלום – {monthLabel(monthKey())}</div>
        <div style={{ fontFamily: 'Rubik', fontSize: 34, fontWeight: 700 }}>{ils(expected)}</div>
        <div className="mini-stats">
          <div><b>{v.pay_type === 'lesson' ? num(cur.reduce((s, r) => s + Number(r.lessons || 0), 0)) : num(hours)}</b><span>{v.pay_type === 'lesson' ? 'שיעורים' : 'שעות'}</span></div>
          <div><b>{cur.length}</b><span>פעילויות</span></div>
          <div><b>{waiting}</b><span>ממתינים לאישור</span></div>
        </div>
      </div>

      <div style={{ padding: 14 }} className="stack">
        {!v.has_password && <SetPassword token={token} onDone={load} />}
        {unread.length > 0 && view !== 'msgs' && (
          <button className="list-item" style={{ background: '#E4ECF7', borderColor: '#C9D7EC', cursor: 'pointer', color: '#1E3A6B', font: 'inherit', textAlign: 'right' }} onClick={openMessages}>
            <b>{unread.length} הודעות חדשות מהרכז</b><span>לקריאה ←</span>
          </button>
        )}
        {returned.length > 0 && view === 'home' && returned.map((r) => (
          <div key={r.id} className="list-item" style={{ background: '#FDF3EE', borderColor: '#F3D2C2', alignItems: 'flex-start' }}>
            <div><b>דיווח הוחזר לתיקון · {fmtDate(r.date)}</b>{r.note && <div className="small" style={{ marginTop: 4 }}>{r.note}</div>}</div>
            <button className="btn sm" onClick={() => setForm(r)}>תיקון</button>
          </div>
        ))}

        {view === 'home' && (
          <>
            <button className="btn primary" style={{ height: 54, fontSize: 17 }} onClick={() => setForm({})} disabled={!d.facilities.length}>+ דיווח פעילות חדש</button>
            {!d.facilities.length && <div className="err">עדיין לא שויכת למקום פעילות. פנו לרכז.</div>}
            <h2>דיווחים אחרונים</h2>
            <ReportList reports={d.reports.slice(0, 6)} payType={v.pay_type} onEdit={setForm} />
          </>
        )}
        {view === 'history' && (
          <>
            <div className="row between">
              <h2>היסטוריית דיווחים</h2>
              <select className="input" aria-label="חודש" value={month} onChange={(e) => setMonth(e.target.value)}>
                {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
            </div>
            <ReportList reports={monthReps} payType={v.pay_type} onEdit={setForm} />
          </>
        )}
        {view === 'pay' && (
          <>
            <h2>מצב תשלומים</h2>
            <div className="small muted">
              תעריף: {v.pay_type === 'lesson' ? `₪${num(v.lesson_rate)} לשיעור` : `₪${num(v.hourly_rate)} לשעה`}{Number(v.travel_rate) > 0 && ` + ₪${num(v.travel_rate)} נסיעות לכל הגעה`}
            </div>
            {Object.keys(payByMonth).length === 0 ? <Empty>אין עדיין נתונים</Empty> : Object.keys(payByMonth).sort().reverse().map((k) => {
              const o = payByMonth[k]
              return (
                <div key={k} className="list-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                  <div className="row between"><b>{monthLabel(k)}</b><b>{ils(o.total)}</b></div>
                  <div className="row small" style={{ gap: 6 }}>
                    {o.paid > 0 && <span className="chip chip-paid">שולם {ils(o.paid)}{o.paidAt && ` · ${fmtDate(o.paidAt)}`}</span>}
                    {o.approved > 0 && <span className="chip chip-ok">אושר לתשלום {ils(o.approved)}</span>}
                    {o.open > 0 && <span className="chip chip-warn">ממתין לאישור {ils(o.open)}</span>}
                  </div>
                </div>
              )
            })}
          </>
        )}
        {view === 'msgs' && (
          <>
            <h2>הודעות</h2>
            {d.messages.length === 0 ? <Empty>אין הודעות</Empty> : d.messages.map((m) => (
              <div key={m.id} className="list-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div className="small muted">{fmtDate(m.created_at)}</div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
              </div>
            ))}
          </>
        )}
      </div>

      <nav className="bottom-nav" aria-label="ניווט" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        <button className={view === 'home' ? 'on' : ''} onClick={() => setView('home')}>ראשי</button>
        <button className={view === 'history' ? 'on' : ''} onClick={() => setView('history')}>היסטוריה</button>
        <button className={view === 'pay' ? 'on' : ''} onClick={() => setView('pay')}>תשלומים</button>
        <button className={view === 'msgs' ? 'on' : ''} onClick={openMessages}>הודעות{unread.length > 0 && ` (${unread.length})`}</button>
      </nav>

      {form && <PortalReportForm token={token} d={d} report={form.id ? form : null} onClose={() => setForm(null)} onSaved={() => { setForm(null); load() }} />}
    </div>
  )
}

function ReportList({ reports, payType, onEdit }) {
  if (!reports.length) return <Empty>אין דיווחים</Empty>
  return reports.map((r) => (
    <div key={r.id} className="list-item">
      <div>
        <div style={{ fontWeight: 500 }}>{r.facility || '—'}</div>
        <div className="small muted">{fmtDate(r.date)} · {payType === 'lesson' ? `${num(r.lessons)} שיעורים` : `${hhmm(r.start_time)}–${hhmm(r.end_time)}`}{r.topic ? ` · ${r.topic}` : ''}</div>
      </div>
      <div style={{ textAlign: 'left' }}>
        <div style={{ fontWeight: 700 }}>{ils(r.total)}</div>
        {r.status === 'pending' ? <button className="btn sm link" onClick={() => onEdit(r)}>עריכה</button> : <StatusChip s={r.status} />}
      </div>
    </div>
  ))
}

function PortalReportForm({ token, d, report, onClose, onSaved }) {
  const v = d.volunteer
  const [f, setF] = useState({
    facility_id: report?.facility_id || (d.facilities.length === 1 ? d.facilities[0].id : ''),
    date: report?.date || today(), start: hhmm(report?.start_time), end: hhmm(report?.end_time),
    lessons: report?.lessons || '', body: report?.body || '', custom: report?.custom || {},
    wing: report?.wing || '', participants: report?.participants ?? '', participants_detail: report?.participants_detail || '',
    topic: report?.topic || '', notes: report?.notes || '',
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const fields = d.fields.filter((c) => !c.facility_id || c.facility_id === f.facility_id)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const custom = Object.fromEntries(fields.map((c) => [c.label, f.custom[c.label] ?? '']).filter(([, x]) => x !== ''))
    const { error } = await sb.rpc('vol_save_report2', {
      p_token: token, p_report_id: report?.id || null, p_facility: f.facility_id, p_date: f.date,
      p_start: f.start || null, p_end: f.end || null, p_lessons: Number(f.lessons || 0), p_custom: custom, p_body: f.body,
      p_wing: f.wing || null, p_participants: f.participants === '' ? null : Number(f.participants),
      p_participants_detail: f.participants_detail || null, p_topic: f.topic || null, p_notes: f.notes || null,
    })
    setBusy(false)
    if (error) return setErr(error.message)
    onSaved()
  }

  return (
    <Modal title={report ? 'עריכת דיווח' : 'דיווח פעילות'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        {report?.note && <div className="err">הערת הרכז: {report.note}</div>}
        <Field label="מקום הפעילות">
          <select required value={f.facility_id} onChange={set('facility_id')}>
            <option value="">בחירה…</option>{d.facilities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
        <Field label="תאריך"><input type="date" required max={today()} value={f.date} onChange={set('date')} /></Field>
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <Field label="שעת התחלה"><input type="time" required={v.pay_type === 'hourly'} value={f.start} onChange={set('start')} /></Field>
          <Field label="שעת סיום"><input type="time" required={v.pay_type === 'hourly'} value={f.end} onChange={set('end')} /></Field>
        </div>
        {v.pay_type === 'lesson' && <Field label="מספר שיעורים"><input type="number" min="0" step="0.5" required value={f.lessons} onChange={set('lessons')} /></Field>}
        {fields.map((c) => (
          <Field key={c.id} label={c.label}>
            <input type={c.field_type === 'number' ? 'number' : 'text'} value={f.custom[c.label] ?? ''} onChange={(e) => setF({ ...f, custom: { ...f.custom, [c.label]: e.target.value } })} />
          </Field>
        ))}
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <Field label="מס׳ אגף"><input inputMode="numeric" value={f.wing} onChange={set('wing')} /></Field>
          <Field label="משתתפים"><input type="number" min="0" value={f.participants} onChange={set('participants')} /></Field>
        </div>
        <Field label="פירוט משתתפים נוספים"><input value={f.participants_detail} onChange={set('participants_detail')} placeholder="למשל: לובי אגף 31 + 3 עצורים" /></Field>
        <Field label="נושא השיעור"><input value={f.topic} onChange={set('topic')} /></Field>
        <Field label="רשמים מהווי השיעור"><textarea rows="4" value={f.body} onChange={set('body')} placeholder="על מה דיברתם, איך הייתה ההשתתפות…" /></Field>
        <Field label="הערות"><textarea rows="2" value={f.notes} onChange={set('notes')} /></Field>
        <Err e={err} />
        <button className="btn primary" style={{ height: 50 }} disabled={busy}>{busy ? 'שולח…' : 'שליחת דיווח'}</button>
      </form>
    </Modal>
  )
}

function SetPassword({ token, onDone }) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const save = async (e) => {
    e.preventDefault()
    setErr('')
    const { error } = await sb.rpc('vol_set_password', { p_token: token, p_pw: pw })
    if (error) return setErr(error.message)
    localStorage.setItem('vol-has-pw', '1')
    onDone()
  }
  return (
    <form className="list-item stack" style={{ background: '#EEF6F1', borderColor: '#CFE6D8', alignItems: 'stretch', gap: 8 }} onSubmit={save}>
      <b>קביעת סיסמה לכניסה מהירה</b>
      <div className="small">בפעם הבאה תיכנסו עם מספר הטלפון והסיסמה בלבד, בלי תעודת זהות ובלי שיחה.</div>
      <div className="row" style={{ gap: 8 }}>
        <input type="password" dir="ltr" minLength={6} required placeholder="לפחות 6 תווים" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" style={{ flex: 1 }} />
        <button className="btn primary sm">שמירה</button>
      </div>
      <Err e={err} />
    </form>
  )
}
