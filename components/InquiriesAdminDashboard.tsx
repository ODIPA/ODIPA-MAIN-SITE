'use client'

/**
 * ODIPA Inquiry Pipeline (kanban)
 * Six sequential columns tracking each inquiry's lifecycle:
 *   Received (auto-ack sent) > Draft awaiting approval > Needs personal
 *   reply > Replied > Ready for call > Meeting scheduled
 * Board applications get a review on the card (BoardReviewPanel). Only a
 * finished review moves one to Ready for call, and only then can a call be
 * booked for it.
 * Cards are compact; clicking one opens a detail panel with the original
 * message, the editable AI draft, approve-and-send, dismiss, prep sheet
 * actions (volunteering only), and move controls. Drag a card between
 * columns for status moves; the same moves exist as buttons in the detail
 * panel since touch devices have no HTML5 drag. Nothing emails without the
 * explicit Approve & send. Auth matches the newsletter dashboard.
 */

import { useState } from 'react'
import ToolSubmissionsPanel from './ToolSubmissionsPanel'
import BoardReviewPanel, { BoardReview } from './BoardReviewPanel'

type Inquiry = {
  id: string
  topic: string
  name: string
  email: string
  organization: string
  message: string
  routedTo: string
  status: string
  receivedAt: number
  draftSubject: string
  draftBody: string
  draftReason: string
  draftedAt: number
  prepSheetAt: number
  resume?: { name: string } | null
  boardReview?: BoardReview | null
  sentAt: number
  handledAt: number
}

const COLUMNS: { id: string; title: string; hint: string }[] = [
  { id: 'acked',           title: 'Received',        hint: 'Auto-ack sent, awaiting draft run' },
  { id: 'drafted',         title: 'Draft ready',     hint: 'AI draft awaiting your approval' },
  { id: 'needs-attention', title: 'Personal reply',  hint: 'Flagged, reply from your inbox' },
  { id: 'sent',            title: 'Replied',         hint: 'Reply sent or handled personally' },
  { id: 'ready-call',      title: 'Ready for call',  hint: 'Board review done, book the call' },
  { id: 'meeting',         title: 'Meeting scheduled', hint: 'Call booked, prep sheet lives here' },
]

// Drag targets. 'drafted' is excluded, only the drafting run creates drafts.
// 'ready-call' is excluded too, only a finished board review puts a card there.
const MOVE_TARGETS = new Set(['acked', 'needs-attention', 'sent', 'meeting'])

const COLUMN_ACCENT: Record<string, string> = {
  'acked':           'border-t-slate-300',
  'drafted':         'border-t-amber-400',
  'needs-attention': 'border-t-red-400',
  'sent':            'border-t-emerald-400',
  'ready-call':      'border-t-sky-400',
  'meeting':         'border-t-navy',
}

export default function InquiriesAdminDashboard() {
  const [key, setKey] = useState('')
  const [unlocked, setUnlocked] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [items, setItems] = useState<Inquiry[]>([])
  const [edits, setEdits] = useState<Record<string, { subject: string; body: string }>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)

  const hdrs = () => ({ 'x-admin-key': key.trim() })

  // Volunteer roster statuses by email, so a volunteer card can show and change its status.
  const [roster, setRoster] = useState<Record<string, string>>({})
  const [rosterStatuses, setRosterStatuses] = useState<{ value: string; label: string }[]>([])
  const loadRoster = async () => {
    try {
      const res = await fetch('/api/volunteers', { headers: hdrs() })
      if (!res.ok) return
      const d = await res.json()
      setRosterStatuses(d.statuses || [])
      setRoster(Object.fromEntries((d.volunteers || []).map((v: { email: string; status: string }) => [v.email.toLowerCase(), v.status])))
    } catch { /* the board works without it */ }
  }
  const setVolunteerStatus = async (inq: Inquiry, status: string) => {
    setBusy(`vol-${inq.id}`); setNotice('')
    try {
      const res = await fetch('/api/volunteers', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...hdrs() },
        body: JSON.stringify({ action: 'set-status', inquiryId: inq.id, status }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || `Request failed (${res.status})`)
      setRoster(r => ({ ...r, [inq.email.toLowerCase()]: status }))
      setNotice(`${inq.name} is now ${rosterStatuses.find(x => x.value === status)?.label || status}${d.added ? ' and was added to the volunteer roster' : ''}.`)
    } catch (e) { setNotice((e as Error).message || 'Could not change the status.') }
    finally { setBusy(null) }
  }

  const load = async () => {
    setLoading(true); setError('')
    try {
      const res = await fetch('/api/inquiries?status=acked,drafted,needs-attention,sent,ready-call,meeting', { headers: hdrs() })
      if (res.status === 401) { setError('Invalid admin key'); setLoading(false); return }
      const data = await res.json()
      setItems(data.inquiries || [])
      setUnlocked(true)
      loadRoster()
    } catch { setError('Failed to load inquiries') }
    finally { setLoading(false) }
  }

  // Drafts waiting inquiries in small batches. Azure cuts API requests off
  // after 45 seconds, and a full run of 20 model calls can take longer, so ask
  // for a few at a time and repeat. A failed request stops the loop but keeps
  // everything drafted so far.
  const draftInBatches = async (queued: number) => {
    let drafted = 0, flagged = 0, remaining = 0, stopped = ''
    const failed: string[] = []
    for (let i = 0; i < 40; i++) {
      setNotice(`Drafting. ${drafted + flagged} done${queued ? `, ${queued} were queued` : ''}.`)
      let data: { drafted: number; flagged: number; failed: string[]; remaining: number; error?: string; detail?: string } | null = null
      let ok = false
      try {
        const res = await fetch('/api/inquiries-draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...hdrs() },
          body: JSON.stringify({ limit: 3, skip: failed }),
        })
        ok = res.ok
        data = await res.json()
      } catch { /* a timeout returns an error page, not JSON */ }
      if (!ok || !data) {
        stopped = data && data.error ? `${data.error}${data.detail ? ` (${data.detail})` : ''}`.replace(/([^.!?])$/, '$1.') :`A drafting request failed or timed out${data ? '' : ' (no JSON reply)'}.`
        break
      }
      drafted += data.drafted; flagged += data.flagged; remaining = data.remaining
      failed.push(...(data.failed || []))
      // Stop when nothing is left or a whole batch made no progress.
      if (!remaining || data.drafted + data.flagged + (data.failed || []).length === 0) break
    }
    return { drafted, flagged, remaining, stopped, failed: failed.length }
  }

  const draftSummary = (r: { drafted: number; flagged: number; remaining: number; stopped: string; failed: number }) =>
    `${r.stopped ? `${r.stopped} Drafts finished so far are kept. ` : ''}${r.drafted} drafted, ${r.flagged} flagged for a personal reply.${r.failed ? ` ${r.failed} could not be drafted and stay in Received.` : ''}${r.remaining ? ` ${r.remaining} still waiting, run drafting again.` : r.stopped ? ' Some may still be waiting, run drafting again.' : ''}`

  const runDrafting = async () => {
    setBusy('draft-run'); setNotice('')
    try {
      const r = await draftInBatches(0)
      setNotice(`Drafting ${r.stopped ? 'stopped' : 'finished'}. ${draftSummary(r)}`)
      await load()
    } catch { setNotice('Drafting run failed') }
    finally { setBusy(null) }
  }

  // Regenerate thin volunteer drafts written under the old rules. Nothing is
  // sent. Each new draft still waits for approval, like any other.
  const redraftThin = async () => {
    setBusy('redraft'); setNotice('')
    const call = (payload: object) => fetch('/api/inquiries-act', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...hdrs() },
      body: JSON.stringify(payload),
    })
    try {
      const probe = await call({ action: 'redraft-thin', dryRun: true })
      const found = await probe.json()
      if (!probe.ok) { setNotice(found.error || 'Redraft failed'); return }
      if (!found.count) { setNotice('No thin volunteer drafts need redoing.'); return }
      if (!window.confirm(`Regenerate ${found.count} volunteer drafts written before the current reply rules? Nothing is sent, and you still approve every draft.`)) return
      const queued = await call({ action: 'redraft-thin' })
      if (!queued.ok) { setNotice('Could not queue the drafts'); return }
      // The set can change between the dry run and the real call, so report
      // progress against what was actually queued.
      const total = Number((await queued.json()).count) || 0

      const r = await draftInBatches(total)
      setNotice(`Redraft ${r.stopped ? 'stopped' : 'finished'}. ${draftSummary(r)}`)
      await load()
    } catch { setNotice('Redraft failed') }
    finally { setBusy(null) }
  }

  const act = async (id: string, action: 'send' | 'dismiss') => {
    setBusy(id); setNotice('')
    try {
      const item = items.find(i => i.id === id)
      const edit = edits[id] || { subject: item?.draftSubject || '', body: item?.draftBody || '' }
      const res = await fetch('/api/inquiries-act', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs() },
        body: JSON.stringify(action === 'send' ? { id, action, ...edit } : { id, action }),
      })
      const data = await res.json()
      if (res.ok) {
        if (action === 'send') {
          setItems(prev => prev.map(i => i.id === id ? { ...i, status: 'sent', sentAt: Date.now() } : i))
          setNotice(`Reply sent to ${item?.email}`)
        } else {
          setItems(prev => prev.filter(i => i.id !== id))
          setNotice('Dismissed')
          setOpenId(null)
        }
      } else setNotice(data.error || 'Action failed')
    } catch { setNotice('Action failed') }
    finally { setBusy(null) }
  }

  const move = async (id: string, status: string) => {
    if (!MOVE_TARGETS.has(status)) return
    const item = items.find(i => i.id === id)
    if (!item || item.status === status) return
    if (status === 'meeting' && item.topic === 'board' && item.boardReview?.problem) {
      setNotice(`Finish the board review before booking a call with ${item.name}. ${item.boardReview.problem}`)
      return
    }
    if (status === 'sent' && !window.confirm(`Mark ${item.name} as replied? This records that you answered from your own inbox. It does not send an email.`)) return
    setBusy(id); setNotice('')
    try {
      const res = await fetch('/api/inquiries-act', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs() },
        body: JSON.stringify({ id, action: 'move', status }),
      })
      const data = await res.json()
      if (res.ok) setItems(prev => prev.map(i => i.id === id ? { ...i, status, handledAt: status === 'sent' && !i.sentAt ? Date.now() : (status === 'acked' || status === 'needs-attention') ? 0 : i.handledAt } : i))
      else setNotice(data.error || 'Move failed')
    } catch { setNotice('Move failed') }
    finally { setBusy(null) }
  }

  // The resume file is private. It is fetched with the admin key and saved from
  // the browser, so no public link to it ever exists.
  const downloadResume = async (id: string) => {
    setBusy(`resume-${id}`); setNotice('')
    try {
      const res = await fetch(`/api/inquiries-resume?id=${encodeURIComponent(id)}`, { headers: hdrs() })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data) { setNotice((data && data.error) || 'Could not download the resume'); return }
      const bytes = Uint8Array.from(atob(data.data), ch => ch.charCodeAt(0))
      const url = URL.createObjectURL(new Blob([bytes], { type: data.contentType }))
      const a = document.createElement('a')
      a.href = url; a.download = data.name
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch { setNotice('Could not download the resume') }
    finally { setBusy(null) }
  }

  const viewPrep = async (id: string) => {
    setBusy(`prep-${id}`); setNotice('')
    try {
      const res = await fetch(`/api/inquiries-prep?id=${encodeURIComponent(id)}`, { headers: hdrs() })
      const data = await res.json()
      if (!res.ok) { setNotice(data.error || 'Could not load prep sheet'); return }
      const w = window.open('', '_blank')
      if (w) { w.document.write(data.html); w.document.close() }
      else setNotice('Popup blocked, allow popups for this site to view prep sheets')
    } catch { setNotice('Could not load prep sheet') }
    finally { setBusy(null) }
  }

  const generatePrep = async (id: string, regenerate = false) => {
    setBusy(`prep-${id}`); setNotice('')
    try {
      const res = await fetch('/api/inquiries-prep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...hdrs() },
        body: JSON.stringify({ id, regenerate }),
      })
      const data = await res.json()
      if (!res.ok) { setNotice(data.error || 'Prep sheet generation failed'); return }
      setItems(prev => prev.map(i => i.id === id ? { ...i, prepSheetAt: data.generatedAt || Date.now() } : i))
      await viewPrep(id)
    } catch { setNotice('Prep sheet generation failed') }
    finally { setBusy(null) }
  }

  const fmtDate = (ms: number) => ms ? new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''
  const ageDays = (ms: number) => Math.floor((Date.now() - ms) / 86400000)

  if (!unlocked) {
    return (
      <div className="bg-cream min-h-screen flex items-center justify-center px-4 pt-24">
        <div className="bg-white rounded-xl border border-slate-200 p-6 w-full max-w-sm">
          <h1 className="font-bold text-lg text-navy mb-1">Inquiry Pipeline</h1>
          <p className="text-slate-500 text-sm mb-4">Track every inquiry from received to meeting scheduled.</p>
          <label htmlFor="adminKey" className="font-mono text-[10px] uppercase tracking-[2px] text-slate-400 block mb-1.5">Admin key</label>
          <input id="adminKey" type="password" value={key} onChange={e => setKey(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && load()}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm mb-3" />
          {error && <p className="text-red-600 text-xs mb-3">{error}</p>}
          <button onClick={load} disabled={loading || !key.trim()}
            className="w-full bg-navy text-white rounded-lg py-2 text-sm font-semibold disabled:opacity-50">
            {loading ? 'Loading…' : 'Open pipeline'}
          </button>
        </div>
      </div>
    )
  }

  const byCol = (col: string) => items.filter(i => i.status === col)
  const open = openId ? items.find(i => i.id === openId) : null

  return (
    <div className="bg-cream min-h-screen">
      <div className="bg-navy">
        <div className="max-w-7xl mx-auto px-4 pt-28 pb-8 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-bold text-xl text-white">Inquiry Pipeline</h1>
            <p className="text-slate-300 text-sm">
              {byCol('drafted').length} awaiting approval · {byCol('needs-attention').length} flagged · {byCol('acked').length} received · {byCol('ready-call').length} ready for call · {byCol('meeting').length} meetings
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={runDrafting} disabled={busy === 'draft-run' || busy === 'redraft'}
              className="bg-gold text-navy rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">
              {busy === 'draft-run' ? 'Drafting…' : 'Run drafting now'}
            </button>
            <button onClick={redraftThin} disabled={busy === 'redraft' || busy === 'draft-run'}
              className="border border-white/30 text-white rounded-lg px-4 py-2 text-sm disabled:opacity-50">
              {busy === 'redraft' ? 'Redrafting…' : 'Redraft thin volunteer drafts'}
            </button>
            <button onClick={load} className="border border-white/30 text-white rounded-lg px-4 py-2 text-sm">Refresh</button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6">
        <div role="status" aria-live="polite">
          {notice && <div className="mb-4 bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm text-navy">{notice}</div>}
        </div>

        {/* Board */}
        <div className="flex gap-3 overflow-x-auto pb-4 items-start">
          {COLUMNS.map(col => {
            const cards = byCol(col.id)
            const droppable = dragId !== null && MOVE_TARGETS.has(col.id)
            return (
              <div key={col.id}
                onDragOver={e => { if (droppable) { e.preventDefault(); setDragOver(col.id) } }}
                onDragLeave={() => setDragOver(prev => prev === col.id ? null : prev)}
                onDrop={e => {
                  e.preventDefault(); setDragOver(null)
                  const id = e.dataTransfer.getData('text/plain') || dragId
                  if (id && MOVE_TARGETS.has(col.id)) move(id, col.id)
                  setDragId(null)
                }}
                className={`flex-1 min-w-[14rem] bg-white/70 rounded-xl border border-slate-200 border-t-4 ${COLUMN_ACCENT[col.id]} ${dragOver === col.id ? 'ring-2 ring-gold' : ''}`}>
                <div className="px-3 pt-3 pb-2">
                  <p className="text-sm font-bold text-navy">{col.title}
                    <span className="ml-2 text-xs font-normal text-slate-400">{cards.length}</span></p>
                  <p className="text-[11px] text-slate-400 leading-tight">{col.hint}</p>
                </div>
                <div className="px-2 pb-2 space-y-2 min-h-[60px]">
                  {cards.map(inq => (
                    <div key={inq.id}
                      draggable
                      onDragStart={e => { setDragId(inq.id); e.dataTransfer.setData('text/plain', inq.id) }}
                      onDragEnd={() => { setDragId(null); setDragOver(null) }}
                      onClick={() => setOpenId(inq.id)}
                      className="bg-white rounded-lg border border-slate-200 p-3 cursor-pointer hover:border-navy/40 shadow-sm">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="text-[10px] font-mono text-slate-400">{inq.topic}</span>
                        {inq.topic === 'volunteer' && !!inq.prepSheetAt && (
                          <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1">prep ✓</span>
                        )}
                        {inq.topic === 'board' && (
                          <span className={`text-[10px] font-mono rounded px-1 border ${inq.boardReview && !inq.boardReview.problem ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-amber-700 bg-amber-50 border-amber-200'}`}>
                            {inq.boardReview && !inq.boardReview.problem ? 'reviewed' : 'review needed'}
                          </span>
                        )}
                        {inq.status === 'sent' && (
                          <span className={`text-[10px] font-mono rounded px-1 border ${inq.sentAt ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-amber-700 bg-amber-50 border-amber-200'}`}>
                            {inq.sentAt ? 'emailed' : 'manual'}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400 ml-auto">{ageDays(inq.receivedAt)}d</span>
                      </div>
                      <p className="text-sm font-semibold text-navy truncate">{inq.name || inq.email}</p>
                      <p className="text-xs text-slate-500 leading-snug mt-0.5" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {inq.message}
                      </p>
                    </div>
                  ))}
                  {cards.length === 0 && <p className="text-[11px] text-slate-300 text-center py-4 select-none">empty</p>}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Detail panel */}
      {/* Tool submissions live in the GitHub tracker, shown here so this page is the one place to look */}
      <ToolSubmissionsPanel />

      {open && (
        <div className="fixed inset-0 z-50 bg-navy/40 flex items-start justify-center overflow-y-auto p-4 pt-20"
          onClick={() => setOpenId(null)}>
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-3xl p-5" onClick={e => e.stopPropagation()}>
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest border rounded px-2 py-0.5 bg-slate-100 text-slate-600 border-slate-300">
                {COLUMNS.find(c => c.id === open.status)?.title || open.status}
              </span>
              <span className="text-[11px] text-slate-400 font-mono">{open.topic}</span>
              <span className="text-[11px] text-slate-400">{fmtDate(open.receivedAt)}</span>
              <button onClick={() => setOpenId(null)} className="ml-auto text-slate-400 hover:text-navy text-lg leading-none px-1">×</button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-navy">{open.name}
                  <span className="font-normal text-slate-500"> · {open.email}</span></p>
                {open.organization && <p className="text-xs text-slate-500">{open.organization}</p>}
                <p className="text-sm text-slate-700 leading-relaxed mt-2 whitespace-pre-wrap break-words">{open.message}</p>
                {open.resume && (
                  <button onClick={() => downloadResume(open.id)} disabled={busy === `resume-${open.id}`}
                    className="mt-3 border border-slate-300 text-navy rounded-lg px-3 py-1.5 text-sm font-medium hover:border-navy disabled:opacity-50">
                    {busy === `resume-${open.id}` ? 'Preparing…' : `Download resume (${open.resume.name})`}
                  </button>
                )}
              </div>

              <div className="min-w-0">
                {open.status === 'needs-attention' ? (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                    <p className="text-xs font-semibold text-red-700 mb-1">Flagged for a personal reply</p>
                    <p className="text-sm text-red-800">{open.draftReason}</p>
                    <p className="text-xs text-slate-500 mt-3">{open.topic === 'board'
                      ? `Reply from your own inbox to ${open.email}. Finish the board review below before booking a call.`
                      : `Reply from your own inbox to ${open.email}, then drag to Replied or dismiss.`}</p>
                  </div>
                ) : open.status === 'drafted' ? (
                  <div>
                    <input value={(edits[open.id] || { subject: open.draftSubject, body: open.draftBody }).subject}
                      onChange={e => setEdits(p => ({ ...p, [open.id]: { ...(p[open.id] || { subject: open.draftSubject, body: open.draftBody }), subject: e.target.value } }))}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold mb-2" />
                    <textarea value={(edits[open.id] || { subject: open.draftSubject, body: open.draftBody }).body} rows={9}
                      onChange={e => setEdits(p => ({ ...p, [open.id]: { ...(p[open.id] || { subject: open.draftSubject, body: open.draftBody }), body: e.target.value } }))}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm leading-relaxed" />
                  </div>
                ) : open.status === 'acked' ? (
                  <p className="text-sm text-slate-400 italic">In grace period. Run drafting to propose a reply now, or reply personally and drag to Replied.</p>
                ) : (
                  <p className="text-sm text-slate-400 italic">
                    {open.status === 'sent'
                      ? (open.sentAt
                        ? `Reply emailed by the system on ${fmtDate(open.sentAt)}. Drag to Meeting scheduled once a call is booked.`
                        : `Marked as handled personally${open.handledAt ? ` on ${fmtDate(open.handledAt)}` : ''}. No email was sent by the system. If that was a mistake, drag the card back to Received.`)
                      : open.status === 'ready-call'
                        ? 'Board review finished. Book the call, then move this to Meeting scheduled.'
                        : open.topic === 'board'
                          ? 'Meeting scheduled. The board review is below.'
                          : 'Meeting scheduled. Generate or review the prep sheet below before the call.'}
                  </p>
                )}
              </div>
            </div>

            {open.topic === 'board' && (
              <BoardReviewPanel key={open.id} inquiryId={open.id} review={open.boardReview || null} adminKey={key}
                setNotice={setNotice}
                onSaved={(review, status) => setItems(prev => prev.map(i => i.id === open.id ? { ...i, boardReview: review, status: status || i.status } : i))} />
            )}

            <div className="flex flex-wrap items-center gap-2 mt-4">
              {open.status === 'drafted' && (
                <button onClick={() => act(open.id, 'send')} disabled={busy === open.id}
                  className="bg-navy text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">
                  {busy === open.id ? 'Sending…' : 'Approve & send'}
                </button>
              )}
              {open.topic === 'volunteer' && (
                <button
                  onClick={() => open.prepSheetAt ? viewPrep(open.id) : generatePrep(open.id)}
                  disabled={busy === `prep-${open.id}`}
                  className="border border-navy/30 text-navy rounded-lg px-4 py-2 text-sm disabled:opacity-50">
                  {busy === `prep-${open.id}` ? 'Working…' : open.prepSheetAt ? 'View prep sheet' : 'Generate prep sheet'}
                </button>
              )}
              {open.topic === 'volunteer' && (
                <span className="inline-flex items-center gap-2">
                  <label htmlFor={`vs-${open.id}`} className="text-xs text-slate-500">Volunteer status</label>
                  <select id={`vs-${open.id}`} value={roster[open.email.toLowerCase()] || ''} disabled={busy === `vol-${open.id}` || !rosterStatuses.length}
                    onChange={e => setVolunteerStatus(open, e.target.value)}
                    className="border border-slate-300 rounded-lg px-2 py-2 text-sm text-navy bg-white">
                    {!roster[open.email.toLowerCase()] && <option value="" disabled>Not on roster yet</option>}
                    {rosterStatuses.map(st => <option key={st.value} value={st.value}>{st.label}</option>)}
                  </select>
                </span>
              )}
              {open.topic === 'volunteer' && !!open.prepSheetAt && (
                <button onClick={() => generatePrep(open.id, true)} disabled={busy === `prep-${open.id}`}
                  className="text-xs text-slate-400 underline underline-offset-2 disabled:opacity-50">
                  regenerate
                </button>
              )}
              {open.status !== 'meeting' && (
                <button onClick={() => move(open.id, 'meeting')}
                  disabled={busy === open.id || (open.topic === 'board' && !!open.boardReview?.problem)}
                  title={open.topic === 'board' && open.boardReview?.problem ? `Finish the board review first. ${open.boardReview.problem}` : undefined}
                  className="border border-slate-300 text-slate-600 rounded-lg px-4 py-2 text-sm disabled:opacity-50">
                  Meeting scheduled
                </button>
              )}
              {(open.status === 'acked' || open.status === 'needs-attention') && (
                <button onClick={() => move(open.id, 'sent')} disabled={busy === open.id}
                  className="border border-slate-300 text-slate-600 rounded-lg px-4 py-2 text-sm disabled:opacity-50">
                  Handled personally
                </button>
              )}
              <button onClick={() => act(open.id, 'dismiss')} disabled={busy === open.id}
                className="border border-slate-300 text-slate-600 rounded-lg px-4 py-2 text-sm disabled:opacity-50">
                Dismiss
              </button>
              <a href={`mailto:${open.email}`} className="text-sm text-slate-500 underline underline-offset-2 ml-auto">Reply personally</a>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
