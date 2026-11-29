import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL || 'https://nmlrxxilvpwovtsdijhd.supabase.co'
const key = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_2c1DJdbaH7CCl6K1WvefTw_MQ3gdydG'

export const supabase = createClient(url, key)

// a separate client for the volunteer portal, without a staff session
export const anonClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'vol-anon' } })

// volunteer "sign in with Google": its own storage + PKCE, so it never touches a staff session in the same browser
export const volGoogle = createClient(url, key, { auth: { storageKey: 'vol-google', flowType: 'pkce', persistSession: true, autoRefreshToken: false, detectSessionInUrl: true } })
