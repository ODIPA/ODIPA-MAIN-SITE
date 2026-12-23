'use client'

/**
 * The ODIPA Library, for readers.
 * Volunteers and directors sign in with their odipa.org Microsoft account. Invited
 * outside readers sign in with a 6 digit code sent to their email address. The
 * session token for a code sign-in is kept in this tab only (sessionStorage) and
 * sent only to ODIPA's own API. Documents are shown in the page with the reader's
 * email across them, and the download button appears only where the admin allowed it.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

const API = '/api/library'
const TOKEN_KEY = 'odipa_library_token'
const LOGIN = '/.auth/login/aad?post_login_redirect_uri=/library/'
const LOGOUT = '/.auth/logout?post_logout_redirect_uri=/library/'

type Doc = { id: string; title: string; filename: string; size: number; allowDownload: boolean }
type Reader = { email: string; name: string; kind: 'volunteer' | 'guest' }
type Opened = Doc & { url: string; watermark: string }
type Stage = 'loading' | 'signin' | 'code' | 'list' | 'closed'

const fmtSize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

function watermark(email: string) {
  const safe = email.replace(/[<>&"']/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="240"><g transform="rotate(-24 210 120)" font-family="sans-serif" fill="rgba(11,31,58,0.16)"><text x="30" y="110" font-size="16" font-weight="700">ODIPA Confidential</text><text x="30" y="132" font-size="13">${safe}</text></g></svg>`
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`
}

export default function LibraryReader() {
  const [stage, setStage] = useState<Stage>('loading')
  const [readers, setReaders] = useState<Reader[]>([])
  const [docs, setDocs] = useState<Doc[]>([])
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [requestId, setRequestId] = useState('')
  // The request id for each address asked about in this tab.
  const requestIds = useRef<Record<string, string>>({})
  const [opened, setOpened] = useState<Opened | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const urlRef = useRef<string | null>(null)

  const headers = () => {
    const t = typeof window !== 'undefined' ? sessionStorage.getItem(TOKEN_KEY) : null
    return { 'Content-Type': 'application/json', ...(t ? { 'x-library-token': t } : {}) }
  }

  const closeViewer = useCallback(() => {
    if (urlRef.current) { URL.revokeObjectURL(urlRef.current); urlRef.current = null }
    setOpened(null)
  }, [])

  const load = useCallback(async () => {
    const res = await fetch(API, { headers: headers(), credentials: 'same-origin' })
    if (res.status === 503) { setStage('closed'); return }
    if (res.status === 401) { sessionStorage.removeItem(TOKEN_KEY); setReaders([]); setDocs([]); setStage('signin'); return }
    const d = await res.json().catch(() => ({}))
    if (!res.ok) { setMsg({ kind: 'error', text: d.error || 'The library could not be loaded. Try again.' }); setStage('signin'); return }
    setReaders(d.readers || []); setDocs(d.files || []); setStage('list')
  }, [])

  useEffect(() => {
    load().catch(() => setStage('signin'))
    return () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current) }
  }, [load])

  async function post(body: object) {
    const res = await fetch(API, { method: 'POST', headers: headers(), credentials: 'same-origin', body: JSON.stringify(body) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) throw Object.assign(new Error(d.error || `Request failed (${res.status})`), { status: res.status })
    return d
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true); setMsg(null)
    try { await fn() } catch (e) { setMsg({ kind: 'error', text: (e as Error).message || 'Something went wrong.' }) } finally { setBusy(false) }
  }

  const requestCode = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const address = email.trim().toLowerCase()
    const sent = await post({ action: 'code', email, requestId: requestIds.current[address] })
    requestIds.current[address] = sent.requestId || ''
    setRequestId(sent.requestId || '')
    setStage('code')
    setMsg({ kind: 'ok', text: 'If this address has access, a 6 digit code is on its way. It works for 10 minutes.' })
  }) }

  const verifyCode = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    const d = await post({ action: 'verify', email, code, requestId })
    sessionStorage.setItem(TOKEN_KEY, d.token)
    setCode('')
    await load()
  }) }

  const openDoc = (doc: Doc) => run(async () => {
    try {
      const d = await post({ action: 'open', id: doc.id })
      const bytes = Uint8Array.from(atob(d.data), c => c.charCodeAt(0))
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
      closeViewer()
      urlRef.current = url
      setOpened({ ...doc, allowDownload: d.allowDownload === true, url, watermark: d.watermark })
    } catch (e) {
      if ((e as Error & { status?: number }).status === 401) { sessionStorage.removeItem(TOKEN_KEY); await load() }
      throw e
    }
  })

  function download() {
    if (!opened || !opened.allowDownload) return
    const a = document.createElement('a'); a.href = opened.url; a.download = opened.filename; a.click()
  }

  const signOutGuest = () => run(async () => {
    await post({ action: 'signout' }).catch(() => {})
    sessionStorage.removeItem(TOKEN_KEY)
    closeViewer()
    await load()
  })

  const field = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-gold'
  const label = 'font-mono text-[10px] uppercase tracking-[2px] text-slate-500 block mb-1.5'
  const btn = 'font-mono text-[12px] font-semibold px-4 py-2.5 rounded-lg disabled:opacity-40 hover:opacity-90 transition-opacity'

  if (opened) {
    return (
      <div role="dialog" aria-modal="true" aria-labelledby="lib-viewer-title" className="fixed inset-0 z-50 flex flex-col bg-navy" onContextMenu={e => e.preventDefault()} onKeyDown={e => { if (e.key === 'Escape') closeViewer() }}>
        <div className="flex items-center gap-3 px-5 py-3 border-b border-white/10">
          <button autoFocus onClick={closeViewer} className="text-gold text-sm font-semibold">Back to the library</button>
          <p id="lib-viewer-title" className="text-white text-sm font-semibold truncate flex-1">{opened.title}</p>
          {opened.allowDownload && <button onClick={download} className={`${btn} border border-gold/40 text-gold`}>Download</button>}
        </div>
        <div className="relative flex-1 bg-white">
          <iframe title={opened.title} src={opened.allowDownload ? opened.url : `${opened.url}#toolbar=0&navpanes=0`} className="absolute inset-0 w-full h-full border-0" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: watermark(opened.watermark), backgroundRepeat: 'repeat' }} />
        </div>
        <p className="text-[11px] text-slate-300 px-5 py-2">This document is for you only. Please do not share it or copy it.</p>
      </div>
    )
  }

  return (
    <div className="bg-cream min-h-screen">
      <div className="bg-navy">
        <div className="max-w-3xl mx-auto px-4 pt-28 pb-8">
          <h1 className="font-display text-3xl text-white">ODIPA Library</h1>
          <p className="text-slate-300 text-sm mt-2">Private documents for ODIPA volunteers, directors and invited readers.</p>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 py-8">
        {msg && <p role={msg.kind === 'error' ? 'alert' : 'status'} className={`mb-5 text-sm rounded-lg px-4 py-3 ${msg.kind === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}

        {stage === 'loading' && <p className="text-slate-500 text-sm">Loading the library.</p>}

        {stage === 'closed' && <p className="text-slate-600 text-sm">The library is not open yet. Please check back soon.</p>}

        {stage === 'signin' && (
          <div className="grid gap-5 md:grid-cols-2">
            <div className="bg-white rounded-xl border border-slate-200 p-6">
              <h2 className="font-bold text-navy mb-2">ODIPA volunteers and directors</h2>
              <p className="text-sm text-slate-600 mb-4">Sign in with your odipa.org Microsoft account.</p>
              <a href={LOGIN} className={`${btn} inline-block bg-navy text-white`}>Sign in with Microsoft</a>
            </div>
            <form onSubmit={requestCode} className="bg-white rounded-xl border border-slate-200 p-6">
              <h2 className="font-bold text-navy mb-2">Invited readers</h2>
              <p className="text-sm text-slate-600 mb-4">Enter the email address ODIPA shared a document with. We will send you a code.</p>
              <label htmlFor="lib-email" className={label}>Email address</label>
              <input id="lib-email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className={`${field} mb-4`} />
              <button disabled={busy || !email} className={`${btn} bg-gold text-navy`}>Send me a code</button>
            </form>
          </div>
        )}

        {stage === 'code' && (
          <form onSubmit={verifyCode} className="bg-white rounded-xl border border-slate-200 p-6 max-w-md">
            <h2 className="font-bold text-navy mb-2">Enter your code</h2>
            <p className="text-sm text-slate-600 mb-4">We sent it to {email}.</p>
            <label htmlFor="lib-code" className={label}>6 digit code</label>
            <input id="lib-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} className={`${field} mb-4 tracking-[6px]`} />
            <div className="flex gap-3">
              <button disabled={busy || code.length !== 6} className={`${btn} bg-gold text-navy`}>Sign in</button>
              <button type="button" onClick={() => { setStage('signin'); setCode(''); setMsg(null) }} className={`${btn} border border-navy text-navy`}>Use another address</button>
            </div>
          </form>
        )}

        {stage === 'list' && (
          <div>
            <div className="flex flex-wrap items-center gap-3 mb-5 text-sm text-slate-600">
              <span>Signed in as {readers.map(r => r.email).join(' and ')}.</span>
              {readers.some(r => r.kind === 'guest') && <button onClick={signOutGuest} className="text-navy underline">Sign out</button>}
              {readers.some(r => r.kind === 'volunteer') && <a href={LOGOUT} className="text-navy underline">Sign out of Microsoft</a>}
            </div>
            {docs.length === 0 && <p className="text-sm text-slate-600">There are no documents for you right now.</p>}
            <ul className="grid gap-3">
              {docs.map(d => (
                <li key={d.id} className="bg-white rounded-xl border border-slate-200 p-5 flex items-center gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-navy truncate">{d.title}</p>
                    <p className="text-xs text-slate-500">PDF, {fmtSize(d.size)}</p>
                  </div>
                  <button disabled={busy} onClick={() => openDoc(d)} className={`${btn} bg-navy text-white`}>Open</button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500 mt-6">When you sign in or open a document, ODIPA records your email address, IP address and the time, and keeps that record for 90 days.</p>
          </div>
        )}
      </div>
    </div>
  )
}
