'use client'

/**
 * ODIPA Library admin. Upload a PDF, choose who can read it, change or end that
 * access, and see who signed in and what they opened. The file is encrypted on the
 * server before it is stored. The admin key is held in component memory only and
 * sent solely to ODIPA's own API.
 */

import { useState } from 'react'

type Doc = {
  id: string; title: string; filename: string; size: number; allowVolunteers: boolean; allowedEmails: string[]
  outsideUntil: number; outsideActive: boolean; allowDownload: boolean; revoked: boolean; createdAt: string
}
type Activity = { action: string; actor: string; fileTitle: string; ip: string; at: string }

const API = '/api/library-admin'
const MAX_BYTES = 8 * 1024 * 1024
const day = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const when = (iso: string) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')
const fmtSize = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const ACTIONS: Record<string, string> = {
  open: 'opened', signin: 'signed in', 'signin-failed': 'entered a wrong or old code', 'code-sent': 'was sent a code',
  uploaded: 'uploaded', 'access-changed': 'changed access to', revoked: 'revoked', restored: 'restored', deleted: 'deleted', notified: 'emailed the readers of',
}

export default function LibraryAdminDashboard() {
  const [key, setKey] = useState('')
  const [docs, setDocs] = useState<Doc[] | null>(null)
  const [activity, setActivity] = useState<Activity[]>([])
  const [setUp, setSetUp] = useState(true)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [volunteers, setVolunteers] = useState(true)
  const [emails, setEmails] = useState('')
  const [days, setDays] = useState(30)
  const [allowDownload, setAllowDownload] = useState(false)
  const [edit, setEdit] = useState<{ id: string; emails: string; days: string; volunteers: boolean; allowDownload: boolean; until: number } | null>(null)

  async function call(body?: object) {
    const res = await fetch(API, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': key.trim() },
      body: body ? JSON.stringify(body) : undefined,
    })
    const data = await res.json().catch(() => ({}))
    if (res.status === 401) throw new Error('That key was not accepted.')
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
    return data
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true); setMsg('')
    try { await fn() } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) }
  }

  const refresh = async () => {
    const d = await call()
    setDocs(d.files); setActivity(d.activity || []); setSetUp(d.setUp !== false)
  }

  const load = () => run(refresh)

  const upload = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    if (!file) throw new Error('Choose a PDF file.')
    if (!/\.pdf$/i.test(file.name)) throw new Error('Only PDF files can go in the library.')
    if (file.size > MAX_BYTES) throw new Error('Files are limited to 8 MB.')
    const data: string = await new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result || ''))
      r.onerror = () => reject(new Error('The file could not be read.'))
      r.readAsDataURL(file)
    })
    await call({ action: 'upload', title, name: file.name, data, allowVolunteers: volunteers, emails, days, allowDownload })
    setFile(null); setTitle(''); setEmails('')
    await refresh()
    setMsg('Uploaded. Nobody outside has been told yet. Press "Email the readers" when you are ready.')
  }) }

  const act = (id: string, action: string, done: string) => run(async () => {
    const d = await call({ action, id })
    await refresh()
    setMsg(action === 'notify' && d.failed && d.failed.length ? `${done} These could not be emailed: ${d.failed.join(', ')}.` : done)
  })

  const saveEdit = () => run(async () => {
    if (!edit) return
    // days goes only when the admin typed a new number, so other changes keep the current end date.
    await call({ action: 'update', id: edit.id, allowVolunteers: edit.volunteers, emails: edit.emails, allowDownload: edit.allowDownload, ...(edit.days.trim() ? { days: Number(edit.days) } : {}) })
    setEdit(null)
    await refresh()
    setMsg('Access saved.')
  })

  const field = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-gold'
  const label = 'font-mono text-[10px] uppercase tracking-[2px] text-slate-500 block mb-1.5'
  const btn = 'font-mono text-[12px] font-semibold px-3 py-2 rounded-lg disabled:opacity-40 hover:opacity-90 transition-opacity'

  return (
    <div className="bg-cream min-h-screen">
      <div className="bg-navy">
        <div className="max-w-4xl mx-auto px-4 pt-28 pb-8">
          <h1 className="font-bold text-xl text-white">Library</h1>
          <p className="text-slate-300 text-sm">Private documents for volunteers, directors and invited readers, such as board candidates.</p>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
        <div>
        <label htmlFor="libAdminKey" className={label}>Admin key</label>
        <div className="flex gap-2">
          <input id="libAdminKey" type="password" autoComplete="off" placeholder="Admin key" value={key} onChange={e => setKey(e.target.value)} className={field} />
          <button disabled={busy || !key} onClick={load} className={`${btn} bg-navy text-white`}>Load</button>
        </div>
        </div>

        {msg && <p role="status" className="text-sm bg-white border border-slate-200 rounded-lg px-4 py-3 text-slate-700">{msg}</p>}

        {docs && !setUp && (
          <p className="text-sm bg-amber-50 text-amber-900 rounded-lg px-4 py-3">The library is closed until the LIBRARY_ENCRYPTION_KEY setting is added in Azure. Nothing can be uploaded or opened until then.</p>
        )}

        {docs && setUp && (
          <form onSubmit={upload} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h2 className="font-bold text-navy">Add a document</h2>
            <div><label htmlFor="lib-file" className={label}>PDF file, up to 8 MB</label><input id="lib-file" type="file" accept="application/pdf,.pdf" onChange={e => setFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)} /></div>
            <div><label htmlFor="lib-title" className={label}>Title readers see</label><input id="lib-title" value={title} maxLength={140} onChange={e => setTitle(e.target.value)} className={field} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={volunteers} onChange={e => setVolunteers(e.target.checked)} /> Share with everyone who signs in with an odipa.org account</label>
            <div><label htmlFor="lib-emails" className={label}>Outside readers, one email address per line</label><textarea id="lib-emails" rows={3} value={emails} onChange={e => setEmails(e.target.value)} className={field} /></div>
            <div className="flex flex-wrap gap-4 items-end">
              <div><label htmlFor="lib-days" className={label}>Outside access lasts (days)</label><input id="lib-days" type="number" min={1} max={90} value={days} onChange={e => setDays(Number(e.target.value))} className={`${field} w-28`} /></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={allowDownload} onChange={e => setAllowDownload(e.target.checked)} /> Let readers download it</label>
            </div>
            <button disabled={busy || !file} className={`${btn} bg-gold text-navy`}>Encrypt and upload</button>
          </form>
        )}

        {docs && docs.length > 0 && (
          <div className="space-y-3">
            <h2 className="font-bold text-navy">Documents</h2>
            {docs.map(d => (
              <div key={d.id} className="bg-white rounded-xl border border-slate-200 p-5">
                <div className="flex items-center gap-2 mb-1">
                  <p className="font-bold text-navy flex-1">{d.title}</p>
                  <span className={`text-[10px] font-mono uppercase tracking-widest rounded px-1.5 py-0.5 ${d.revoked ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-800'}`}>{d.revoked ? 'Revoked' : 'Open'}</span>
                </div>
                <p className="text-xs text-slate-500 mb-3">{d.filename}, {fmtSize(d.size)}, added {when(d.createdAt)}. Download {d.allowDownload ? 'allowed' : 'off'}.</p>
                <p className="text-sm text-slate-700">{d.allowVolunteers ? 'Everyone with an odipa.org account can read it.' : 'Not shared with volunteers.'}</p>
                <p className="text-sm text-slate-700 mb-3">
                  {d.allowedEmails.length
                    ? `Outside readers ${d.outsideActive ? `until ${day(d.outsideUntil)}` : `(access ended ${day(d.outsideUntil)})`}: ${d.allowedEmails.join(', ')}`
                    : 'No outside readers.'}
                </p>

                {edit && edit.id === d.id ? (
                  <div className="border-t border-slate-100 pt-3 space-y-3">
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.volunteers} onChange={e => setEdit({ ...edit, volunteers: e.target.checked })} /> Share with odipa.org accounts</label>
                    <textarea rows={3} value={edit.emails} onChange={e => setEdit({ ...edit, emails: e.target.value })} className={field} aria-label="Outside readers" />
                    <div className="flex flex-wrap gap-4 items-center">
                      <label className="text-sm flex items-center gap-2">{edit.until > Date.now() ? `Outside access ends ${day(edit.until)}. New end, in days from today (leave empty to keep it)` : 'Outside access, in days from today'} <input type="number" min={1} max={90} value={edit.days} onChange={e => setEdit({ ...edit, days: e.target.value })} className={`${field} w-24`} /></label>
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.allowDownload} onChange={e => setEdit({ ...edit, allowDownload: e.target.checked })} /> Download allowed</label>
                    </div>
                    <div className="flex gap-2">
                      <button disabled={busy} onClick={saveEdit} className={`${btn} bg-navy text-white`}>Save access</button>
                      <button onClick={() => setEdit(null)} className={`${btn} border border-navy text-navy`}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button disabled={busy} onClick={() => setEdit({ id: d.id, emails: d.allowedEmails.join('\n'), days: d.outsideActive ? '' : '30', volunteers: d.allowVolunteers, allowDownload: d.allowDownload, until: d.outsideActive ? d.outsideUntil : 0 })} className={`${btn} border border-navy text-navy`}>Change access</button>
                    {d.outsideActive && !d.revoked && (
                      <button disabled={busy} onClick={() => { if (confirm(`Email ${d.allowedEmails.length} outside reader(s) that "${d.title}" is waiting for them?`)) act(d.id, 'notify', 'The outside readers were emailed.') }} className={`${btn} border border-navy text-navy`}>Email the readers</button>
                    )}
                    {d.revoked
                      ? <button disabled={busy} onClick={() => act(d.id, 'restore', 'Restored.')} className={`${btn} border border-navy text-navy`}>Restore</button>
                      : <button disabled={busy} onClick={() => act(d.id, 'revoke', 'Revoked. Nobody can open it now.')} className={`${btn} border border-red-300 text-red-700`}>Revoke</button>}
                    <button disabled={busy} onClick={() => { if (confirm(`Delete "${d.title}" for good? The stored file is removed and cannot be brought back.`)) act(d.id, 'delete', 'Deleted.') }} className={`${btn} border border-red-300 text-red-700`}>Delete</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {docs && activity.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="font-bold text-navy mb-1">Recent activity</h2>
            <p className="text-xs text-slate-500 mb-3">Kept for 90 days.</p>
            <ul className="space-y-1.5 text-sm text-slate-700">
              {activity.map((a, i) => (
                <li key={i}><span className="text-slate-400">{when(a.at)}</span> {a.actor} {ACTIONS[a.action] || a.action}{a.fileTitle ? ` "${a.fileTitle}"` : ''}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
