// Downloads a report's phone recording from Yemot, transcribes it with Gemini,
// and fills the lesson-log fields (wing, participants, topic, impressions...).
// Called by the IVR function (with the IVR key) or by staff from the website (with their login).
import { createClient } from 'npm:@supabase/supabase-js@2'

const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function settings() {
  const { data } = await sb.from('app_settings').select('key, value')
  return Object.fromEntries((data || []).map((r) => [r.key, r.value])) as Record<string, any>
}

async function authorized(req: Request, body: any, s: Record<string, any>) {
  if (body.key && body.key === s.ivr_key) return true
  const auth = req.headers.get('Authorization') || ''
  const token = auth.replace(/^Bearer\s+/i, '')
  if (!token) return false
  const { data } = await sb.auth.getUser(token)
  if (!data?.user) return false
  const { data: p } = await sb.from('profiles').select('role').eq('id', data.user.id).single()
  return p && ['admin', 'coordinator'].includes(p.role)
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcript: { type: 'STRING', description: 'תמלול מלא ומדויק של ההקלטה בעברית' },
    wing: { type: 'STRING', description: 'מספר האגף בלבד, למשל 31. ריק אם לא נאמר' },
    participants: { type: 'INTEGER', description: 'מספר המשתתפים בשיעור. 0 אם לא נאמר' },
    participants_detail: { type: 'STRING', description: 'פירוט קצר של מיקום ומשתתפים נוספים, למשל "לובי אגף 31 + 3 עצורים"' },
    topic: { type: 'STRING', description: 'כותרת קצרה לנושא השיעור, 2-4 מילים, למשל "אמונה וביטחון"' },
    impressions: { type: 'STRING', description: 'רשמים מהווי השיעור: 1-3 משפטים בעברית תקינה ומכובדת, בגוף ראשון רבים (דיברנו, שוחחנו)' },
    notes: { type: 'STRING', description: 'הערות מיוחדות, בקשות או אירועים חריגים שדורשים טיפול. ריק אם אין' },
  },
  required: ['transcript', 'topic', 'impressions'],
}

const PROMPT = `זוהי הקלטה טלפונית של מתנדב שמדווח על שיעור תורני שהעביר לאסירים בבית סוהר.
1. תמלל את ההקלטה במדויק.
2. חלץ ממנה את השדות לפי ההגדרות. אל תמציא פרטים שלא נאמרו – שדה שלא הוזכר יישאר ריק (או 0 במספרים).
3. נסח את "רשמים" ו"נושא" בעברית תקינה, בסגנון דיווח מסודר, תוך שמירה על התוכן שנאמר.`

// Accepts "system:password", "systempassword", a bare password (system taken from ivr_number), or a ready token
async function login(user: string, pass: string) {
  const res = await fetch(`https://www.call2all.co.il/ym/api/Login?username=${user}&password=${encodeURIComponent(pass)}`, { signal: AbortSignal.timeout(15000) })
  const j = await res.json().catch(() => ({}))
  return j.responseStatus === 'OK' && j.token ? String(j.token) : null
}
async function yemotToken(raw: string, sys: string) {
  const t = raw.trim()
  const tries: [string, string][] = []
  const m = t.match(/^(\d{9,10})[:\s](.+)$/)
  if (m) tries.push([m[1], m[2].trim()])
  if (sys && t.startsWith(sys) && t.length > sys.length) tries.push([sys, t.slice(sys.length).replace(/^[:\s]+/, '')])
  if (sys) tries.push([sys, t])
  for (const [u, p] of tries) { const tok = await login(u, p); if (tok) return tok }
  if (m || (sys && t.startsWith(sys))) throw new Error('הכניסה לימות המשיח נכשלה – בדוק את הסיסמה בהגדרות')
  return t
}

async function process(reportId: string, s: Record<string, any>) {
  const { data: r } = await sb.from('reports').select('*').eq('id', reportId).single()
  if (!r) throw new Error('report not found')
  if (!r.audio_path) throw new Error('אין הקלטה לדיווח זה')
  if (!s.gemini_key) throw new Error('לא הוגדר מפתח Gemini')
  await sb.from('reports').update({ ai_status: 'processing' }).eq('id', reportId)

  // 1. get audio: from our storage copy if exists, else from Yemot
  let audio: Uint8Array | null = null
  const storagePath = `recordings/${reportId}.wav`
  const st = await sb.storage.from('files').download(storagePath)
  if (st.data) audio = new Uint8Array(await st.data.arrayBuffer())
  if (!audio) {
    if (!s.yemot_token) throw new Error('לא הוגדר טוקן ימות המשיח')
    const token = await yemotToken(String(s.yemot_token), String(s.ivr_number || ''))
    const u = `https://www.call2all.co.il/ym/api/DownloadFile?token=${encodeURIComponent(token)}&path=${encodeURIComponent(r.audio_path)}`
    console.log('downloading', r.audio_path)
    const res = await fetch(u, { signal: AbortSignal.timeout(30000) })
    const ct = res.headers.get('content-type') || ''
    if (!res.ok || ct.includes('json') || ct.includes('text')) throw new Error('הורדת ההקלטה מימות המשיח נכשלה: ' + (await res.text()).slice(0, 200))
    audio = new Uint8Array(await res.arrayBuffer())
    if (audio.length < 2000) throw new Error('ההקלטה ריקה או קצרה מדי')
    console.log('downloaded bytes', audio.length)
    const up = await sb.storage.from('files').upload(storagePath, audio, { contentType: 'audio/wav', upsert: true })
    if (up.error) console.log('storage upload error', up.error.message)
  }

  // 2. Gemini: transcribe + extract
  let b64 = ''
  for (let i = 0; i < audio.length; i += 0x8000) b64 += String.fromCharCode(...audio.subarray(i, i + 0x8000))
  b64 = btoa(b64)
  const model = s.gemini_model || 'gemini-3.8-flash'
  console.log('gemini', model, audio.length)
  const g = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.gemini_key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: PROMPT }, { inline_data: { mime_type: 'audio/wav', data: b64 } }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(120000),
  })
  console.log('gemini status', g.status)
  const gj = await g.json()
  if (!g.ok) throw new Error('Gemini: ' + (gj?.error?.message || g.status))
  const txt = gj?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || ''
  const out = JSON.parse(txt)

  // 3. fill only empty fields, never overwrite what a person already typed
  const patch: Record<string, any> = { transcript: out.transcript || '', ai_status: 'done' }
  const fill = (col: string, val: any) => { if ((r[col] === null || r[col] === '' || r[col] === undefined) && val !== '' && val != null && val !== 0) patch[col] = val }
  fill('wing', out.wing ? String(out.wing) : '')
  fill('participants', out.participants || null)
  fill('participants_detail', out.participants_detail || '')
  fill('topic', out.topic || '')
  fill('notes', out.notes || '')
  if (!r.body || r.body === 'דווח בטלפון') patch.body = out.impressions || r.body
  await sb.from('reports').update(patch).eq('id', reportId)
  return patch
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  let body: any = {}
  try { body = await req.json() } catch { /* empty */ }
  const s = await settings()
  if (!(await authorized(req, body, s))) return json({ error: 'unauthorized' }, 401)
  if (!body.report_id) return json({ error: 'report_id required' }, 400)
  try {
    const r = await process(body.report_id, s)
    return json({ ok: true, result: r })
  } catch (e) {
    const message = String((e as Error).message || e)
    await sb.from('reports').update({ ai_status: 'error', transcript: 'שגיאה: ' + message }).eq('id', body.report_id)
    return json({ ok: false, error: message }, 200)
  }
})
