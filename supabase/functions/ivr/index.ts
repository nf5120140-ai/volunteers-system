// IVR for Yemot HaMashiach (API extension).
// Yemot calls this URL on every step with all values collected so far,
// and we answer with plain-text commands (id_list_message / read / go_to_folder).
import { createClient } from 'npm:@supabase/supabase-js@2'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

// ---------- Yemot response helpers ----------
// TTS text must not contain Yemot separators
const clean = (s: string) => String(s ?? '').replace(/[.,\-=&"'\n\r:;()]/g, ' ').replace(/\s+/g, ' ').trim()
const say = (...parts: string[]) => parts.filter(Boolean).map((p) => 't-' + clean(p)).join('.')
const msg = (...parts: string[]) => `id_list_message=${say(...parts)}`
// read=<prompt>=<name>,<use existing>,<max>,<min>,<timeout>,<playback>,<block *>,<block 0>
const ask = (name: string, prompt: string, max: number, min = 1) =>
  `read=${say(prompt)}=${name},no,${max},${min},10,No,yes,no`
const hangup = 'go_to_folder=hangup'
const join = (...cmds: string[]) => cmds.filter(Boolean).join('&')
const text = (body: string) => new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })

// ---------- time helpers (Israel time) ----------
const ilDate = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86400000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(d) // YYYY-MM-DD
}
const parseHHMM = (v?: string) => {
  if (!v || !/^\d{4}$/.test(v)) return null
  const h = +v.slice(0, 2), m = +v.slice(2)
  if (h > 23 || m > 59) return null
  return { h, m, str: `${v.slice(0, 2)}:${v.slice(2)}` }
}
const spokenTime = (t: { h: number; m: number }) => (t.m ? `${t.h} ו ${t.m} דקות` : `${t.h}`)
const spokenHours = (mins: number) => {
  const h = Math.floor(mins / 60), m = mins % 60
  if (!m) return `${h} שעות`
  if (m === 30) return `${h} וחצי שעות`
  return `${h} שעות ו ${m} דקות`
}
const spokenDate = (iso: string) => {
  const [, mo, d] = iso.split('-').map(Number)
  return `${d} ב${['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'][mo - 1]}`
}
const shekel = (n: number) => `${Math.round(n)} שקלים`

async function handle(p: Record<string, string>): Promise<string> {
  if (p.hangup === 'yes') return ''

  // shared secret in the URL configured at Yemot
  const { data: keyRow } = await sb.from('app_settings').select('value').eq('key', 'ivr_key').single()
  if (!keyRow || p.key !== keyRow.value) return join(msg('שגיאת הגדרות במערכת'), hangup)

  const phone = String(p.ApiPhone || '').replace(/\D/g, '').replace(/^972/, '0')
  if (!phone || phone.length < 9) return join(msg('יש להתקשר ממספר מזוהה'), hangup)

  const { data: vols } = await sb.from('volunteers').select('*').eq('status', 'active')
  const v = (vols || []).find((x) => String(x.phone).replace(/\D/g, '').replace(/^972/, '0') === phone)
  if (!v) return join(msg('המספר שממנו התקשרת אינו רשום במערכת המתנדבים', 'יש לפנות לרכז'), hangup)

  // website login approval by call
  const since = new Date(Date.now() - 10 * 60000).toISOString()
  const { data: reqs } = await sb.from('login_requests').select('id').eq('volunteer_id', v.id).eq('status', 'pending').gte('created_at', since)
  if (reqs && reqs.length && !p.menu && !p.pin) {
    await sb.from('login_requests').update({ status: 'approved', approved_at: new Date().toISOString() }).in('id', reqs.map((r) => r.id))
    return join(msg(`שלום ${v.first_name}`, 'הכניסה לאתר אושרה', 'אפשר לנתק ולחזור למסך'), hangup)
  }

  // PIN = last 4 digits of ID number
  const pinOk = (x?: string) => !!x && x === String(v.id_number).replace(/\D/g, '').slice(-4)
  if (!p.pin) return join(msg(`שלום ${v.first_name} ${v.last_name}`), ask('pin', 'נא להקיש את ארבע הספרות האחרונות של תעודת הזהות', 4, 4))
  if (!pinOk(p.pin)) {
    if (!p.pin2) return ask('pin2', 'הקוד שגוי נא להקיש שוב את ארבע הספרות האחרונות של תעודת הזהות', 4, 4)
    if (!pinOk(p.pin2)) return join(msg('הקוד שגוי', 'להתראות'), hangup)
  }

  // main menu
  if (!p.menu || !['1', '2'].includes(p.menu))
    return ask('menu', `${p.menu ? 'בחירה שגויה ' : ''}לדיווח פעילות הקישו 1 לשמיעת מצב התשלומים הקישו 2`, 1, 1)
  if (p.menu === '2') return summary(v)

  // ---- report flow ----
  const { data: vf } = await sb.from('volunteer_facilities').select('facility_id, facilities(id, name, active)').eq('volunteer_id', v.id)
  const facs = (vf || []).map((x: any) => x.facilities).filter((f: any) => f && f.active)
  if (!facs.length) return join(msg('לא שויכת עדיין למקום פעילות', 'יש לפנות לרכז'), hangup)

  let fac = facs[0]
  if (facs.length > 1) {
    const i = Number(p.fac) - 1
    if (!p.fac || !(i >= 0 && i < facs.length)) {
      const list = facs.slice(0, 9).map((f: any, j: number) => `ל${f.name} הקישו ${j + 1}`).join(' ')
      return ask('fac', `${p.fac ? 'בחירה שגויה ' : ''}${list}`, 1, 1)
    }
    fac = facs[i]
  }

  // date
  if (!p.day || !['1', '2', '3'].includes(p.day))
    return ask('day', `${p.day ? 'בחירה שגויה ' : ''}לדיווח על היום הקישו 1 על אתמול הקישו 2 על תאריך אחר הקישו 3`, 1, 1)
  let date = p.day === '1' ? ilDate(0) : p.day === '2' ? ilDate(-1) : ''
  if (p.day === '3') {
    const bad = (msgTxt: string) => ask('dt', msgTxt, 4, 4)
    if (!p.dt) return bad('נא להקיש את התאריך בארבע ספרות יום וחודש למשל חמישה בנובמבר אפס חמש אחת אחת')
    const d = +p.dt.slice(0, 2), m = +p.dt.slice(2)
    const today = ilDate(0)
    let y = +today.slice(0, 4)
    const mk = (yy: number) => `${yy}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const valid = (s: string) => { const t = new Date(s + 'T12:00:00Z'); return !isNaN(+t) && t.getUTCDate() === d && t.getUTCMonth() + 1 === m }
    if (m < 1 || m > 12 || d < 1 || d > 31 || !valid(mk(y))) return bad('התאריך שגוי נא להקיש יום וחודש בארבע ספרות')
    if (mk(y) > today) y -= 1
    date = mk(y)
    const minDate = ilDate(-120)
    if (date < minDate) return bad('אפשר לדווח עד ארבעה חודשים אחורה נא להקיש תאריך אחר')
  }

  // hours / lessons
  let start: any = null, end: any = null, mins = 0, lessons = 0
  if (v.pay_type === 'lesson') {
    if (!p.les || !(+p.les > 0)) return ask('les', `${p.les ? 'מספר שגוי ' : ''}כמה שיעורים העברת`, 2, 1)
    lessons = +p.les
  } else {
    start = parseHHMM(p.st)
    if (!start) return ask('st', `${p.st ? 'השעה שגויה ' : ''}נא להקיש שעת התחלה בארבע ספרות למשל ארבע אחר הצהריים אחת שש אפס אפס`, 4, 4)
    end = parseHHMM(p.en)
    if (!end) return ask('en', `${p.en ? 'השעה שגויה ' : ''}נא להקיש שעת סיום בארבע ספרות`, 4, 4)
    mins = (end.h * 60 + end.m) - (start.h * 60 + start.m)
    if (mins <= 0) mins += 24 * 60
    if (mins > 12 * 60) return ask('en', 'משך הפעילות ארוך מדי נא להקיש שוב שעת סיום', 4, 4)
  }

  // numeric custom fields (text fields are filled on the website)
  const { data: cfs } = await sb.from('custom_fields').select('*').eq('field_type', 'number')
    .or(`facility_id.is.null,facility_id.eq.${fac.id}`).order('sort')
  const custom: Record<string, number> = {}
  for (let i = 0; i < (cfs || []).length; i++) {
    const c = cfs![i]
    const val = p[`cf${i}`]
    if (val === undefined || val === '') return ask(`cf${i}`, `נא להקיש ${c.label} ובסיום סולמית`, 4, 1)
    custom[c.label] = +val
  }

  // optional voice description, transcribed later into the lesson-log fields
  const fname = 'r' + String(p.ApiCallId || p.ApiYFCallId || Date.now()).replace(/[^A-Za-z0-9]/g, '').slice(-24)
  if (!p.wantrec || !['1', '2'].includes(p.wantrec))
    return ask('wantrec', 'להקלטת תיאור השיעור הקישו 1 לדילוג הקישו 2', 1, 1)
  if (p.wantrec === '1' && !p.rec)
    return `read=${say('לאחר הצליל ספרו על השיעור באיזה אגף כמה משתתפים נושא השיעור ורשמים בסיום הקישו סולמית')}=rec,no,record,/77,${fname},no,yes,no`
  const audioPath = p.wantrec === '1' ? `ivr2:/77/${fname}.wav` : null

  // confirm
  const { count: sameDay } = await sb.from('reports').select('id', { count: 'exact', head: true })
    .eq('volunteer_id', v.id).eq('date', date).neq('status', 'returned').eq('travel_claim', true)
  const travel = sameDay ? 0 : Number(v.travel_rate || 0)
  const amount = v.pay_type === 'lesson' ? lessons * Number(v.lesson_rate || 0) : (mins / 60) * Number(v.hourly_rate || 0)
  const what = v.pay_type === 'lesson' ? `${lessons} שיעורים` : `משעה ${spokenTime(start)} עד ${spokenTime(end)} סך הכל ${spokenHours(mins)}`
  if (!p.ok || !['1', '2'].includes(p.ok))
    return ask('ok', `דיווח ב${fac.name} בתאריך ${spokenDate(date)} ${what} סכום משוער ${shekel(amount + travel)} לאישור הקישו 1 לביטול הקישו 2`, 1, 1)
  if (p.ok === '2') return join(msg('הדיווח בוטל', 'להתראות'), hangup)

  const callId = p.ApiCallId || p.ApiYFCallId || null
  const { error } = await sb.from('reports').insert({
    volunteer_id: v.id, facility_id: fac.id, date,
    start_time: start?.str || null, end_time: end?.str || null, lessons,
    custom, body: 'דווח בטלפון', source: 'phone', call_id: callId,
    audio_path: audioPath, ai_status: audioPath ? 'pending' : null,
  })
  if (error && !String(error.message).includes('call_id')) {
    console.error(error)
    return join(msg('אירעה שגיאה בשמירת הדיווח', 'נא לנסות שוב מאוחר יותר'), hangup)
  }
  if (audioPath && !error) {
    const { data: rep } = await sb.from('reports').select('id').eq('call_id', callId).maybeSingle()
    if (rep) {
      const job = fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/process-recording`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ report_id: rep.id, key: p.key }),
      }).catch((e) => console.error('process-recording', e))
      // @ts-ignore EdgeRuntime exists on Supabase
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(job)
    }
  }
  return join(msg('הדיווח נקלט בהצלחה והועבר לבדיקה', 'תודה רבה ולהתראות'), hangup)
}

async function summary(v: any): Promise<string> {
  const now = ilDate(0)
  const from = now.slice(0, 8) + '01'
  const { data: reps } = await sb.from('reports').select('total, status, paid_at').eq('volunteer_id', v.id).neq('status', 'returned').gte('date', from)
  const sum = (f: (r: any) => boolean) => (reps || []).filter(f).reduce((s, r) => s + Number(r.total || 0), 0)
  const total = sum(() => true)
  const paid = sum((r) => r.status === 'paid')
  const approved = sum((r) => r.status === 'approved')
  const open = sum((r) => ['pending', 'reviewed'].includes(r.status))
  const { count: returned } = await sb.from('reports').select('id', { count: 'exact', head: true }).eq('volunteer_id', v.id).eq('status', 'returned')
  const parts = [
    `החודש דווחו ${(reps || []).length} פעילויות`,
    `צפי תשלום ${shekel(total)}`,
    paid ? `מתוכם שולמו ${shekel(paid)}` : '',
    approved ? `אושרו לתשלום ${shekel(approved)}` : '',
    open ? `ממתינים לאישור ${shekel(open)}` : '',
    returned ? `יש ${returned} דיווחים שהוחזרו לתיקון ניתן לתקן אותם באתר` : '',
    'להתראות',
  ]
  return join(msg(...parts), hangup)
}

Deno.serve(async (req) => {
  try {
    const url = new URL(req.url)
    const p: Record<string, string> = Object.fromEntries(url.searchParams)
    if (req.method === 'POST') {
      const ct = req.headers.get('content-type') || ''
      const body = await req.text()
      if (ct.includes('json')) Object.assign(p, JSON.parse(body || '{}'))
      else Object.assign(p, Object.fromEntries(new URLSearchParams(body)))
    }
    return text(await handle(p))
  } catch (e) {
    console.error(e)
    return text(join(msg('אירעה שגיאה במערכת'), hangup))
  }
})
