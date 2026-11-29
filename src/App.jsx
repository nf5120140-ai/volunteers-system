import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { supabase } from './lib/supabase'
import { Spinner } from './components/ui'
import Layout from './staff/Layout'
import Login from './staff/Login'
import Dashboard from './staff/Dashboard'
import Volunteers from './staff/Volunteers'
import VolunteerCard from './staff/VolunteerCard'
import Facilities from './staff/Facilities'
import Reports from './staff/Reports'
import Finance from './staff/Finance'
import ReportsGen from './staff/ReportsGen'
import Settings from './staff/Settings'
import Backups from './staff/Backups'
import Portal from './portal/Portal'
import Orgs from './staff/Orgs'
import JoinOrg from './staff/JoinOrg'

// invite link: /?join=CODE – remember the code until the user is signed in
const joinParam = new URLSearchParams(window.location.search).get('join')
if (joinParam) localStorage.setItem('join-code', joinParam.trim().toUpperCase())

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

function Staff() {
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(null)
  const [meta, setMeta] = useState({ regions: [], facilities: [] })
  const [org, setOrg] = useState(null)
  const [isPlatform, setIsPlatform] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const loadMeta = useCallback(async () => {
    const [r, f] = await Promise.all([
      supabase.from('regions').select('*').order('name'),
      supabase.from('facilities').select('*').order('name'),
    ])
    setMeta({ regions: r.data || [], facilities: f.data || [] })
  }, [])

  useEffect(() => {
    if (!session) { setProfile(null); return }
    let cancel = false
    ;(async () => {
      let { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).single()
      if (data && !data.org_id) {
        const c = await supabase.rpc('claim_invite')
        if (c.data?.ok) ({ data } = await supabase.from('profiles').select('*').eq('id', session.user.id).single())
      }
      const code = localStorage.getItem('join-code')
      if (data && !data.org_id && code) {
        const j = await supabase.rpc('join_org', { p_code: code })
        if (!j.error) {
          localStorage.removeItem('join-code')
          ;({ data } = await supabase.from('profiles').select('*').eq('id', session.user.id).single())
        }
      }
      const [o, pl] = await Promise.all([
        data?.org_id ? supabase.from('organizations').select('*').eq('id', data.org_id).single() : Promise.resolve({ data: null }),
        supabase.rpc('is_platform'),
      ])
      if (cancel) return
      setOrg(o.data || null)
      setIsPlatform(pl.data === true)
      setProfile(data || { role: 'pending' })
      if (data && data.org_id && data.role !== 'pending') loadMeta()
    })()
    return () => { cancel = true }
  }, [session, loadMeta, tick])

  if (session === undefined || (session && !profile)) return <Spinner />
  if (!session) return <Login />
  if (isPlatform) {
    // platform owner: only organizations + shared integrations, no volunteer data
    const value = { session, profile, org: null, isAdmin: false, isPlatform: true, regions: [], facilities: [], reloadMeta: () => {}, reloadOrg: () => {} }
    return (
      <Ctx.Provider value={value}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Orgs />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Route>
        </Routes>
      </Ctx.Provider>
    )
  }
  if (!profile.org_id) return <JoinOrg onJoined={() => { setProfile(null); setTick((t) => t + 1) }} />
  if (profile.role === 'pending')
    return (
      <div className="center-page">
        <div className="card auth-card stack">
          <h1>החשבון ממתין לאישור</h1>
          <p className="muted">הצטרפת ל{org?.name ? `"${org.name}"` : 'ארגון'}. מנהל הארגון צריך לשייך אותך לתפקיד (רכז או הנהלה). לאחר האישור יש להתחבר מחדש.</p>
          <button className="btn" onClick={() => supabase.auth.signOut()}>יציאה</button>
        </div>
      </div>
    )

  const isAdmin = profile.role === 'admin'
  const value = { session, profile, org, isAdmin, isPlatform, regions: meta.regions, facilities: meta.facilities, reloadMeta: loadMeta,
    reloadOrg: () => supabase.from('organizations').select('*').eq('id', profile.org_id).single().then(({ data }) => data && setOrg(data)) }
  return (
    <Ctx.Provider value={value}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="volunteers" element={<Volunteers />} />
          <Route path="volunteers/:id" element={<VolunteerCard />} />
          <Route path="facilities" element={<Facilities />} />
          <Route path="reports" element={<Reports />} />
          {isAdmin && <Route path="finance" element={<Finance />} />}
          <Route path="generator" element={<ReportsGen />} />
          {isAdmin && <Route path="settings" element={<Settings />} />}
          {isAdmin && <Route path="backups" element={<Backups />} />}
          <Route path="*" element={<Navigate to="/" />} />
        </Route>
      </Routes>
    </Ctx.Provider>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/v/*" element={<Portal />} />
        <Route path="/*" element={<Staff />} />
      </Routes>
    </BrowserRouter>
  )
}
