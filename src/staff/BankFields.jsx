import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Field } from '../components/ui'

// common banks first in the list
const TOP = [12, 10, 20, 11, 31, 17, 52, 54, 14, 46, 4, 9, 18]
let banksCache = null
const branchCache = {}

export default function BankFields({ value, onChange, onValidity }) {
  const [banks, setBanks] = useState(banksCache || [])
  const [branches, setBranches] = useState(branchCache[value.bank_code] || null)

  useEffect(() => {
    if (banksCache) return
    supabase.from('bank_list').select('*').then(({ data }) => {
      const list = (data || []).sort((a, b) => {
        const ia = TOP.indexOf(a.code), ib = TOP.indexOf(b.code)
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.code - b.code
      })
      banksCache = list
      setBanks(list)
    })
  }, [])

  useEffect(() => {
    const code = value.bank_code
    if (code === '' || code == null) { setBranches(null); return }
    if (branchCache[code]) { setBranches(branchCache[code]); return }
    setBranches(null)
    supabase.from('bank_branches').select('branch_code, branch_name, city, closed').eq('bank_code', code).then(({ data }) => {
      branchCache[code] = data || []
      setBranches(branchCache[code])
    })
  }, [value.bank_code])

  const hasBank = value.bank_code !== '' && value.bank_code != null
  const brNum = String(value.bank_branch ?? '').replace(/\D/g, '')
  const branch = branches && brNum ? branches.find((b) => b.branch_code === Number(brNum)) : null
  const acc = String(value.bank_account || '').replace(/\D/g, '')
  const anyFilled = hasBank || brNum || acc

  let branchMsg = null
  let branchState = ''
  if (hasBank && brNum && branches) {
    if (!branch) { branchMsg = 'הסניף לא קיים בבנק שנבחר'; branchState = 'bad' }
    else if (branch.closed) { branchMsg = `סניף ${branch.branch_name} נסגר – כדאי לוודא את הסניף העדכני`; branchState = 'warn' }
    else { branchMsg = `✓ ${branch.branch_name}${branch.city ? ' · ' + branch.city : ''}`; branchState = 'ok' }
  }
  const accBad = acc && (acc.length < 2 || acc.length > 13)
  const incomplete = anyFilled && (!hasBank || !brNum || !acc)
  const valid = !anyFilled || (!incomplete && branchState !== 'bad' && !accBad && (!!branches || !brNum))

  useEffect(() => { onValidity?.(valid) }, [valid, onValidity])

  const color = { ok: '#2F7A55', warn: '#7A4A06', bad: 'var(--bad)' }[branchState]
  const border = { ok: '#2F8F6B', warn: '#D59A3A', bad: '#C2410C' }[branchState]

  return (
    <fieldset style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 12, margin: 0 }}>
      <legend className="small" style={{ color: 'var(--soft)', padding: '0 6px' }}>חשבון בנק להעברה</legend>
      <div className="form-grid">
        <Field label="בנק">
          <select value={value.bank_code ?? ''} onChange={(e) => onChange({ bank_code: e.target.value === '' ? '' : Number(e.target.value) })}>
            <option value="">בחירת בנק…</option>
            {banks.map((b) => <option key={b.code} value={b.code}>{b.code} – {b.name}</option>)}
          </select>
        </Field>
        <Field label="מספר סניף">
          <input inputMode="numeric" maxLength={4} disabled={!hasBank} value={value.bank_branch ?? ''} list={hasBank ? `branches-${value.bank_code}` : undefined}
            onChange={(e) => onChange({ bank_branch: e.target.value.replace(/\D/g, '') })} style={border ? { borderColor: border } : null} aria-invalid={branchState === 'bad'} />
          {hasBank && branches && (
            <datalist id={`branches-${value.bank_code}`}>
              {branches.filter((b) => !b.closed).map((b) => <option key={b.branch_code} value={b.branch_code}>{b.branch_name} {b.city}</option>)}
            </datalist>
          )}
          {branchMsg && <span className="small" style={{ color }}>{branchMsg}</span>}
        </Field>
        <Field label="מספר חשבון">
          <input inputMode="numeric" maxLength={13} disabled={!hasBank} value={value.bank_account || ''}
            onChange={(e) => onChange({ bank_account: e.target.value.replace(/\D/g, '') })} aria-invalid={!!accBad} />
          {accBad && <span className="small" style={{ color: 'var(--bad)' }}>מספר חשבון לא תקין</span>}
        </Field>
      </div>
      {incomplete && <div className="small" style={{ color: 'var(--warn)', marginTop: 6 }}>יש למלא בנק, סניף ומספר חשבון – או להשאיר את כולם ריקים.</div>}
    </fieldset>
  )
}
