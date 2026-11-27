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

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

function Staff() {
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(null)
  const [meta, setMeta] = useState({ regions: [], facilities: [] })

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
    supabase.from('profiles').select('*').eq('id', session.user.id).single().then(({ data }) => {
      setProfile(data || { role: 'pending' })
      if (data && data.role !== 'pending') loadMeta()
    })
  }, [session, loadMeta])

  if (session === undefined || (session && !profile)) return <Spinner />
  if (!session) return <Login />
  if (profile.role === 'pending')
    return (
      <div className="center-page">
        <div className="card auth-card stack">
          <h1>החשבון ממתין לאישור</h1>
          <p className="muted">מנהל המערכת צריך לשייך אותך לתפקיד (רכז או הנהלה). לאחר האישור יש להתחבר מחדש.</p>
          <button className="btn" onClick={() => supabase.auth.signOut()}>יציאה</button>
        </div>
      </div>
    )

  const isAdmin = profile.role === 'admin'
  const value = { session, profile, isAdmin, regions: meta.regions, facilities: meta.facilities, reloadMeta: loadMeta }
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
