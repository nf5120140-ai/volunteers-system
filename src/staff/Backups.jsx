import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Empty, Err, Spinner } from '../components/ui'
import { errText } from '../lib/utils'

const TABLES = {
  volunteers: 'מתנדבים', reports: 'דיווחים', transactions: 'תנועות כספיות', facilities: 'מתקנים',
  regions: 'מרחבים', volunteer_facilities: 'שיוך מתנדבים למתקנים', custom_fields: 'שדות מותאמים',
  messages: 'הודעות', journal: 'יומן', documents: 'מסמכים', profiles: 'משתמשי צוות',
}

const fmtDT = (s) => new Date(s).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })
const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)
const stamp = (s) => new Date(s).toISOString().slice(0, 16).replace('T', '_').replace(':', '-')

function save(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}

// Excel workbook (SpreadsheetML) with a sheet per table
function toExcel(data) {
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const cell = (v) => {
    if (v === null || v === undefined) return '<Cell/>'
    if (typeof v === 'number') return `<Cell><Data ss:Type="Number">${v}</Data></Cell>`
    if (typeof v === 'object') v = JSON.stringify(v)
    return `<Cell><Data ss:Type="String">${esc(v)}</Data></Cell>`
  }
  const sheets = Object.keys(TABLES).filter((t) => data[t]).map((t) => {
    const rows = data[t]
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
    const body = rows.map((r) => `<Row>${cols.map((c) => cell(r[c])).join('')}</Row>`).join('')
    return `<Worksheet ss:Name="${esc(TABLES[t].slice(0, 31))}" ss:RightToLeft="1"><Table><Row>${cols.map((c) => `<Cell ss:StyleID="h"><Data ss:Type="String">${esc(c)}</Data></Cell>`).join('')}</Row>${body}</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><DisplayRightToLeft/></WorksheetOptions></Worksheet>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="h"><Font ss:Bold="1"/></Style></Styles>${sheets.join('')}</Workbook>`
}

export default function Backups() {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('backups').select('id, created_at, kind, counts, size_bytes').order('created_at', { ascending: false })
    if (error) setErr(errText(error))
    setRows(data || [])
  }, [])
  useEffect(() => { load() }, [load])

  const fetchData = async (b) => {
    const { data, error } = await supabase.from('backups').select('data').eq('id', b.id).single()
    if (error) throw error
    return data.data
  }
  const download = async (b, type) => {
    setBusy(b.id + type); setErr('')
    try {
      const d = await fetchData(b)
      if (type === 'json') {
        save(new Blob([JSON.stringify({ created_at: b.created_at, kind: b.kind, data: d }, null, 1)], { type: 'application/json' }), `גיבוי_${stamp(b.created_at)}.json`)
      } else {
        save(new Blob([toExcel(d)], { type: 'application/vnd.ms-excel' }), `גיבוי_${stamp(b.created_at)}.xls`)
      }
    } catch (e) { setErr(errText(e)) }
    setBusy('')
  }
  const backupNow = async () => {
    setBusy('now'); setErr('')
    const { error } = await supabase.rpc('backup_now')
    setBusy('')
    if (error) return setErr(errText(error))
    load()
  }
  const del = async (b) => {
    if (!window.confirm(`למחוק את הגיבוי מ-${fmtDT(b.created_at)}?`)) return
    await supabase.from('backups').delete().eq('id', b.id)
    load()
  }

  const last = rows?.find((r) => r.kind === 'auto')

  return (
    <>
      <div className="page-head">
        <div>
          <h1>גיבויים</h1>
          <div className="muted">גיבוי אוטומטי כל לילה ב-02:30 · נשמרים 30 יום (גיבויים ידניים – 90 יום)</div>
        </div>
        <button className="btn primary" disabled={busy === 'now'} onClick={backupNow}>{busy === 'now' ? 'מגבה…' : 'גיבוי עכשיו'}</button>
      </div>
      {last && (
        <div className="okmsg">הגיבוי האוטומטי האחרון: {fmtDT(last.created_at)}</div>
      )}
      <Err e={err} />
      <section className="card">
        {!rows ? <Spinner /> : rows.length === 0 ? <Empty>עדיין אין גיבויים</Empty> : (
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 640 }}>
              <thead><tr><th>תאריך ושעה</th><th>סוג</th><th>תוכן</th><th>גודל</th><th></th></tr></thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id}>
                    <td style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{fmtDT(b.created_at)}</td>
                    <td><span className={'chip ' + (b.kind === 'manual' ? 'chip-info' : '')}>{b.kind === 'manual' ? 'ידני' : 'אוטומטי'}</span></td>
                    <td className="small muted">
                      {b.counts ? `${b.counts.volunteers ?? 0} מתנדבים · ${b.counts.reports ?? 0} דיווחים · ${b.counts.transactions ?? 0} תנועות` : ''}
                    </td>
                    <td className="small">{fmtSize(b.size_bytes || 0)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn sm" disabled={!!busy} onClick={() => download(b, 'xls')}>{busy === b.id + 'xls' ? '…' : 'Excel'}</button>{' '}
                      <button className="btn sm" disabled={!!busy} onClick={() => download(b, 'json')}>{busy === b.id + 'json' ? '…' : 'קובץ גיבוי'}</button>{' '}
                      <button className="btn sm link danger" onClick={() => del(b)}>מחיקה</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className="small muted">
        קובץ Excel – לצפייה בנתונים, גיליון לכל סוג מידע. "קובץ גיבוי" – קובץ מלא לשחזור המערכת במקרה הצורך.
        מסמכים וקבלות שהועלו נשמרים בנפרד ואינם כלולים בגיבוי.
      </div>
    </>
  )
}
