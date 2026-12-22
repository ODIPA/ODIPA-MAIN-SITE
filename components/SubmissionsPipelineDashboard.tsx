'use client'

/**
 * ODIPA Submissions Pipeline, /admin/submissions
 *
 * Kanban board for writeups volunteers submit at /admin/submit: articles,
 * research briefs, privacy digests, special investigations, annual reports
 * and anything else. Columns are the review stages. Drag a card to move it,
 * or use the buttons in its detail panel. The admin key stays in this tab's
 * memory and goes only to ODIPA's own API. Nothing is published, and nothing
 * is emailed until Send to author is pressed on a drafted email.
 */

import { useState } from 'react'
import SubmissionReviewPanel, { Submission, REVIEW_LABELS, downloadReleasePatch } from '@/components/SubmissionReviewPanel'

type Row = Submission & { kindLabel?: string; summary?: string; author?: string; body?: string; sources?: string }

const COLUMNS: { id: string; title: string; hint: string; accent: string }[] = [
  { id: 'submitted', title: 'Submitted', hint: 'Waiting for the automatic review', accent: 'border-t-slate-400' },
  { id: 'in-review', title: 'In review', hint: 'Reviewed, waiting for your decision', accent: 'border-t-blue-500' },
  { id: 'changes-requested', title: 'With the author', hint: 'Changes or answers requested', accent: 'border-t-red-400' },
  { id: 'approved', title: 'Approved', hint: 'Ready to hand off', accent: 'border-t-emerald-500' },
  { id: 'handed-off', title: 'Handed off', hint: 'In the Articles Dashboard or research release process', accent: 'border-t-gold' },
]
// Cards can be dragged only into these. Submitted is the volunteer's step, and Handed off has its own button.
const MOVE_TARGETS = new Set(['in-review', 'changes-requested', 'approved'])

const field = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-gold'
const btn = 'font-mono text-[12px] font-semibold px-4 py-2.5 rounded-lg disabled:opacity-40 hover:opacity-90 transition-opacity'
const ageDays = (iso?: string) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)) : 0)

export default function SubmissionsPipelineDashboard() {
  const [key, setKey] = useState('')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [openSlug, setOpenSlug] = useState('')
  const [dragSlug, setDragSlug] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)
  const [kindFilter, setKindFilter] = useState('')
  const [kinds, setKinds] = useState<{ value: string; label: string }[]>([])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function call(path: string, init?: { method?: string; body?: object }) {
    const res = await fetch(path, {
      method: init?.method || 'GET',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': key.trim() },
      body: init?.body ? JSON.stringify(init.body) : undefined,
    })
    const data = await res.json().catch(() => ({}))
    if (res.status === 401) throw new Error('That key was not accepted.')
    if (!res.ok) throw new Error([data.error, ...(data.problems || [])].filter(Boolean).join(' '))
    return data
  }

  async function run<T>(fn: () => Promise<T>) {
    setBusy(true); setMsg('')
    try { return await fn() } catch (e) { setMsg((e as Error).message || 'Something went wrong.') } finally { setBusy(false) }
  }

  const refresh = async () => {
    const d = await call('/api/submissions-admin')
    setRows(d.submissions); setKinds(d.kinds || [])
  }
  const load = () => run(refresh)

  const move = (slug: string, status: string) => run(async () => {
    await call('/api/submissions-admin', { method: 'POST', body: { action: 'set-status', slug, status } })
    const research = !!(rows || []).find(r => r.slug === slug)?.research
    // Refresh first so the new status shows even if the patch download fails.
    await refresh()
    if (status === 'approved' && research) await downloadReleasePatch(body => call('/api/submissions-admin', { method: 'POST', body: { slug, ...body } }))
    setMsg(`Moved to ${REVIEW_LABELS[status] || status}. Any author email for it waits in the card until you press Send to author.`)
  })

  // The automatic review, one piece per request. The fact check runs in the background,
  // so a piece is usually sent on one press and collected on a later one.
  const runReviews = () => run(async () => {
    let reviewed = 0, checking = 0, failed = 0, skip: string[] = []
    for (let i = 0; i < 20; i++) {
      setMsg(`Running the automatic review. ${reviewed} done so far.`)
      const d = await call('/api/submissions-review', { method: 'POST', body: { limit: 1, skip } })
      const bad: string[] = d.failed || [], waiting: string[] = d.pending || []
      reviewed += d.reviewed; failed += bad.length; checking += waiting.length
      skip = skip.concat(bad, waiting)
      if (!d.remaining || (d.reviewed === 0 && !bad.length && !waiting.length)) break
    }
    await refresh()
    setMsg(`${reviewed} reviewed.${checking ? ` ${checking} still being fact checked. Press the button again in a few minutes, or leave it for the hourly run.` : ''}${failed ? ` ${failed} could not be reviewed this time and will be tried again within the hour.` : ''}`)
  })

  const shown = (rows || []).filter(r => !kindFilter || r.kind === kindFilter)
  const byCol = (id: string) => shown.filter(r => r.review === id)
  const toReview = (rows || []).filter(r => r.review === 'submitted' && Number(r.reviewedVersion || 0) !== Number(r.version || 1)).length
  const waitingEmails = (rows || []).reduce((n, r) => n + (r.emails || []).filter(m => !m.sentAt && !m.discardedAt).length, 0)
  const open = (rows || []).find(r => r.slug === openSlug) || null

  return (
    <div className="bg-cream min-h-screen">
      <div className="bg-navy">
        <div className="max-w-[1400px] mx-auto px-4 pt-28 pb-8">
          <div className="font-mono text-[11px] text-gold-light uppercase tracking-[3px] mb-3">ODIPA Admin</div>
          <h1 className="font-display text-3xl font-bold text-white">Submissions Pipeline</h1>
          <p className="text-white/70 text-[14px] mt-2 max-w-3xl">Everything volunteers submit, of any type, from received to handed off. The automatic review follows the research intake rules. Nothing is published and nothing is emailed until you press the button.</p>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-4 py-8 space-y-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[16rem]">
            <label htmlFor="sp-key" className="font-mono text-[10px] uppercase tracking-[2px] text-slate-500 block mb-1.5">Admin key</label>
            <input id="sp-key" type="password" value={key} onChange={e => setKey(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') load() }} placeholder="Paste NEWSLETTER_ADMIN_KEY" autoComplete="off" className={field} />
          </div>
          <button onClick={load} disabled={busy || !key.trim()} className={`${btn} bg-gold text-navy`}>{rows ? 'Refresh' : 'Load submissions'}</button>
          <p className="w-full text-[11px] text-slate-500">The key stays in this browser tab's memory only and is sent solely to ODIPA's own API.</p>
        </div>

        <div className={msg ? 'fixed bottom-4 left-4 right-4 md:left-auto md:max-w-md z-50 text-[13px] bg-navy text-white border border-gold rounded-lg shadow-lg px-4 py-3 flex items-start gap-3' : 'sr-only'}>
          <p role="status" aria-live="polite" className="flex-1">{msg}</p>
          {msg && <button type="button" onClick={() => setMsg('')} aria-label="Dismiss message" className="font-mono text-[11px] underline flex-shrink-0 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-gold">Dismiss</button>}
        </div>

        {rows && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-[13px]">
              <span className="text-slate-600">{toReview} waiting for the automatic review, {waitingEmails} author email{waitingEmails === 1 ? '' : 's'} waiting to be sent.</span>
              <label className="flex items-center gap-2 ml-auto">
                <span className="font-mono text-[10px] uppercase tracking-[2px] text-slate-500">Type</span>
                <select aria-label="Filter by type" value={kindFilter} onChange={e => setKindFilter(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1.5 text-[13px]">
                  <option value="">All types</option>
                  {kinds.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
              </label>
              <button onClick={runReviews} disabled={busy || toReview === 0} className={`${btn} border border-navy text-navy !py-1.5`}>Run the automatic review now</button>
            </div>

            <div className="flex gap-3 overflow-x-auto pb-4 items-start">
              {COLUMNS.map(col => {
                const cards = byCol(col.id)
                const droppable = dragSlug !== null && MOVE_TARGETS.has(col.id)
                return (
                  <div key={col.id}
                    onDragOver={e => { if (droppable) { e.preventDefault(); setDragOver(col.id) } }}
                    onDragLeave={() => setDragOver(prev => (prev === col.id ? null : prev))}
                    onDrop={e => {
                      e.preventDefault(); setDragOver(null)
                      const slug = e.dataTransfer.getData('text/plain') || dragSlug
                      const card = (rows || []).find(r => r.slug === slug)
                      if (slug && card && card.review !== col.id && MOVE_TARGETS.has(col.id)) move(slug, col.id)
                      setDragSlug(null)
                    }}
                    className={`flex-1 min-w-[14rem] bg-white/70 rounded-xl border border-slate-200 border-t-4 ${col.accent} ${dragOver === col.id ? 'ring-2 ring-gold' : ''}`}>
                    <div className="px-3 pt-3 pb-2">
                      <p className="text-sm font-bold text-navy">{col.title}<span className="ml-2 text-xs font-normal text-slate-400">{cards.length}</span></p>
                      <p className="text-[11px] text-slate-400 leading-tight">{col.hint}</p>
                    </div>
                    <ul className="px-2 pb-2 space-y-2 min-h-[60px]">
                      {cards.map(r => {
                        const waitingMail = (r.emails || []).filter(m => !m.sentAt && !m.discardedAt).length
                        return (
                          <li key={r.slug}>
                            <div draggable={col.id !== 'handed-off'}
                              onDragStart={e => { setDragSlug(r.slug); e.dataTransfer.setData('text/plain', r.slug) }}
                              onDragEnd={() => { setDragSlug(null); setDragOver(null) }}
                              className="bg-white rounded-lg border border-slate-200 p-3 hover:border-navy/40 shadow-sm">
                              <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                                <span className="text-[10px] font-mono text-slate-500">{r.kindLabel || 'Article'}</span>
                                {r.recommendation && <span className={`text-[10px] font-mono rounded px-1 border ${r.recommendation === 'approve' ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-amber-700 bg-amber-50 border-amber-200'}`}>{r.recommendation === 'approve' ? 'review: approve' : 'review: changes'}</span>}
                                {r.suggestion && <span className="text-[10px] font-mono rounded px-1 border text-navy bg-gold/20 border-gold">recommendation ready</span>}
                                {r.writerMessaged && <span className="text-[10px] font-mono rounded px-1 border text-emerald-700 bg-emerald-50 border-emerald-200">writer messaged</span>}
                                {(r.answersWaiting || 0) > 0 && <span className="text-[10px] font-mono rounded px-1 border text-emerald-700 bg-emerald-50 border-emerald-200">writer answered</span>}
                                {(r.unanswered || 0) > 0 && <span className="text-[10px] font-mono rounded px-1 border text-amber-700 bg-amber-50 border-amber-200">waiting on writer</span>}
                                {waitingMail > 0 && <span className="text-[10px] font-mono rounded px-1 border text-blue-700 bg-blue-50 border-blue-200">{waitingMail} email{waitingMail === 1 ? '' : 's'}</span>}
                                <span className="text-[10px] text-slate-400 ml-auto">{ageDays(r.submittedAt)}d</span>
                              </div>
                              <button onClick={() => setOpenSlug(openSlug === r.slug ? '' : r.slug)} aria-expanded={openSlug === r.slug}
                                className="text-left text-sm font-semibold text-navy underline decoration-gold underline-offset-2">{r.title}</button>
                              <p className="text-xs text-slate-500 mt-0.5 truncate">{r.author || r.submittedBy}</p>
                              {MOVE_TARGETS.size > 0 && col.id !== 'handed-off' && (
                                <label className="block mt-2">
                                  <span className="sr-only">Move {r.title} to</span>
                                  <select value="" onChange={e => { if (e.target.value) move(r.slug, e.target.value) }} disabled={busy}
                                    className="w-full border border-slate-200 rounded px-1 py-1 text-[11px] text-slate-600">
                                    <option value="">Move to…</option>
                                    {COLUMNS.filter(c => MOVE_TARGETS.has(c.id) && c.id !== col.id).map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                                  </select>
                                </label>
                              )}
                            </div>
                          </li>
                        )
                      })}
                      {cards.length === 0 && <li className="text-[11px] text-slate-300 text-center py-4 select-none">empty</li>}
                    </ul>
                  </div>
                )
              })}
            </div>

            {open && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <h2 className="font-display text-xl font-bold text-navy mr-auto">{open.title}</h2>
                  <button onClick={() => setOpenSlug('')} className={`${btn} border border-slate-300 text-slate-600 !py-1.5`}>Close</button>
                </div>
                {open.summary && <p className="text-[14px] text-slate-600">{open.summary}</p>}
                <details>
                  <summary className="cursor-pointer text-[13px] text-navy">Read the text and sources</summary>
                  <pre className="whitespace-pre-wrap font-mono text-[12px] bg-slate-50 border border-slate-200 rounded-lg p-3 mt-2 max-h-[420px] overflow-auto">{open.body}{'\n\nSources\n'}{open.sources}</pre>
                </details>
                <SubmissionReviewPanel row={open} call={call} run={run} reload={refresh} setMsg={setMsg} busy={busy} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
