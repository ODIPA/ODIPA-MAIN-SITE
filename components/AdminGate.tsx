'use client'

import { useEffect, useState } from 'react'
import { ADMIN_HEADERS } from '@/lib/adminSession'

/**
 * Shows an admin tool only to a signed-in ODIPA admin. This is for convenience:
 * the API checks every request itself, so nothing is protected by this file.
 */
type State = { view: 'checking' | 'signin' | 'denied' | 'error' | 'ready'; email?: string; error?: string }

const button = 'inline-block font-mono text-[12px] font-semibold bg-navy text-white px-5 py-2.5 rounded-lg hover:opacity-90'

export default function AdminGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>({ view: 'checking' })
  const [path, setPath] = useState('/admin')

  useEffect(() => {
    setPath(window.location.pathname)
    fetch('/api/admin-me', { headers: ADMIN_HEADERS })
      .then(async res => {
        const data = await res.json().catch(() => ({}))
        if (res.ok && data.email) setState({ view: 'ready', email: data.email })
        else if (res.status === 401) setState({ view: 'signin' })
        else if (res.status === 403) setState({ view: 'denied', error: data.error })
        else setState({ view: 'error' })
      })
      .catch(() => setState({ view: 'error' }))
  }, [])

  const back = encodeURIComponent(path)
  if (state.view === 'ready') {
    return (
      <>
        {children}
        <p className="bg-cream text-center text-[12px] text-slate-500 py-4">
          Signed in as {state.email}. <a className="underline" href={`/.auth/logout?post_logout_redirect_uri=${back}`}>Sign out</a>
        </p>
      </>
    )
  }
  return (
    <div className="bg-cream min-h-screen flex items-center justify-center px-4 pt-24">
      <div className="bg-white rounded-xl border border-slate-200 p-6 w-full max-w-sm space-y-3" role="status">
        <h1 className="font-bold text-lg text-navy">ODIPA Admin</h1>
        {state.view === 'checking' && <p className="text-sm text-slate-600">Checking your sign-in.</p>}
        {state.view === 'signin' && (
          <>
            <p className="text-sm text-slate-600">Sign in with your odipa.org account.</p>
            <a className={button} href={`/.auth/login/aad?post_login_redirect_uri=${back}`}>Sign in with ODIPA</a>
          </>
        )}
        {state.view === 'denied' && (
          <>
            <p className="text-sm text-slate-600">{state.error || 'This account cannot use the admin tools.'}</p>
            <a className={button} href={`/.auth/logout?post_logout_redirect_uri=${back}`}>Sign out</a>
          </>
        )}
        {state.view === 'error' && <p className="text-sm text-slate-600">Could not check your sign-in. Reload the page to try again.</p>}
      </div>
    </div>
  )
}
