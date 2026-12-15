'use client'

/**
 * The review panel for a volunteer submission, shown in the Articles Dashboard
 * under the article editor. It shows the automatic review, moves the piece
 * between statuses, assigns a second reviewer, and holds the author emails.
 * An author email goes out only when "Send to author" is pressed on it.
 */

import { useEffect, useState } from 'react'

export type AuthorEmail = { id: string; status: string; subject: string; body: string; createdAt: string; sentAt: string; discardedAt: string }
export type Submission = {
  slug: string; title: string; status: 'draft' | 'published'
  submittedBy?: string; submittedAt?: string; topic?: string; kind?: string; kindLabel?: string; research?: boolean; review?: string; version?: number; reviewedVersion?: number; reviewedAt?: string
  reviewNotes?: string; recommendation?: string; suggestedSubject?: string; suggestedBody?: string
  reviewer?: string; reviewerDecision?: string; reviewerNote?: string; reviewerAt?: string
  emails?: AuthorEmail[]
}

export const REVIEW_LABELS: Record<string, string> = {
  submitted: 'Submitted', 'in-review': 'In review', 'changes-requested': 'Changes requested', approved: 'Approved', published: 'Published',
}
const STEPS = ['submitted', 'in-review', 'changes-requested', 'approved', 'published']
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')

type Props = {
  row: Submission
  call: (path: string, init?: { method?: string; body?: object }) => Promise<any> // eslint-disable-line @typescript-eslint/no-explicit-any
  run: (fn: () => Promise<unknown>) => Promise<unknown>
  reload: () => Promise<unknown>
  setMsg: (m: string) => void
  busy: boolean
}

export default function SubmissionReviewPanel({ row, call, run, reload, setMsg, busy }: Props) {
  const [reply, setReply] = useState({ subject: row.suggestedSubject || '', body: row.suggestedBody || '' })
  const [reviewer, setReviewer] = useState(row.reviewer || '')
  const [drafts, setDrafts] = useState<Record<string, { subject: string; body: string }>>({})

  useEffect(() => {
    setReply({ subject: row.suggestedSubject || '', body: row.suggestedBody || '' })
    setReviewer(row.reviewer || '')
    setDrafts({})
  }, [row.slug, row.suggestedSubject, row.suggestedBody, row.reviewer])

  const post = (body: object) => call('/api/submissions-admin', { method: 'POST', body: { slug: row.slug, ...body } })
  const review = row.review || ''
  const waiting = (row.emails || []).filter(m => !m.sentAt && !m.discardedAt)
  const sent = (row.emails || []).filter(m => m.sentAt)

  const move = (status: 'in-review' | 'changes-requested' | 'approved') => run(async () => {
    // The suggested reply becomes the author email when the action matches what the review recommended.
    const useReply = reply.subject.trim() && reply.body.trim() &&
      ((status === 'changes-requested' && row.recommendation === 'request-changes') || (status === 'approved' && row.recommendation === 'approve'))
    await post({ action: 'set-status', status, ...(useReply ? reply : {}) })
    await reload()
    setMsg(`Moved to ${REVIEW_LABELS[status]}. The author email for it is waiting below. Nothing is sent until you press Send to author.`)
  })

  const assign = (email: string) => run(async () => {
    await post({ action: 'assign-reviewer', email })
    await reload()
    setMsg(email ? `${email} is the second reviewer now. They see the piece when they sign in at /admin/submit. Let them know in Teams.` : 'Removed the second reviewer.')
  })

  const sendEmail = (m: AuthorEmail) => run(async () => {
    const d = drafts[m.id] || { subject: m.subject, body: m.body }
    if (!window.confirm(`Email "${d.subject}" to ${row.submittedBy}?`)) return
    await post({ action: 'send-email', id: m.id, subject: d.subject, body: d.body })
    await reload()
    setMsg(`Sent to ${row.submittedBy}.`)
  })

  const discard = (m: AuthorEmail) => run(async () => {
    await post({ action: 'discard-email', id: m.id })
    await reload()
    setMsg('Discarded. The author was not emailed.')
  })

  const field = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-gold'
  const label = 'font-mono text-[10px] uppercase tracking-[2px] text-slate-500 block mb-1.5'
  const btn = 'font-mono text-[12px] font-semibold px-4 py-2.5 rounded-lg disabled:opacity-40 hover:opacity-90 transition-opacity'
  const live = row.status === 'published'
  const needsReviewer = !!row.reviewer && row.reviewerDecision !== 'approved'

  return (
    <div className="border-t border-slate-200 pt-4 space-y-5">
      <div>
        <h3 className="font-semibold text-navy text-[15px]">Volunteer submission</h3>
        <p className="text-[13px] text-slate-600">From {row.submittedBy} · {row.kindLabel || 'Article'} · {row.topic} · sent {fmt(row.submittedAt)} · version {row.version || 1}</p>
        <ol className="flex flex-wrap gap-2 font-mono text-[11px] mt-2" aria-label="Review status">
          {STEPS.map(st => <li key={st} aria-current={st === review ? 'step' : undefined} className={`px-2 py-0.5 rounded border ${st === review ? 'border-navy bg-navy text-white' : 'border-slate-200 text-slate-500'}`}>{REVIEW_LABELS[st]}</li>)}
        </ol>
      </div>

      {row.kind && row.kind !== 'article' && (
        <p className="text-[13px] bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-slate-700">
          This is a {row.kindLabel}, not an Article. Approving it records the decision and drafts the author email. It is not published from here: move the approved text into the research release process.
        </p>
      )}

      <div>
        <h4 className={label}>Automatic review {row.reviewedAt ? `· ${fmt(row.reviewedAt)}` : ''}</h4>
        {row.reviewNotes && Number(row.reviewedVersion) === Number(row.version || 1)
          ? <pre className="whitespace-pre-wrap font-mono text-[12px] bg-slate-50 border border-slate-200 rounded-lg p-3 max-h-[420px] overflow-auto">{row.reviewNotes}</pre>
          : <p className="text-[13px] text-slate-500">{row.reviewNotes ? 'The volunteer sent a new version. It is reviewed again within the hour, or use Run the automatic review now.' : 'Not reviewed yet. It runs every hour, or use Run the automatic review now.'}</p>}
      </div>

      {!live && (
        <div className="space-y-2">
          <h4 className={label}>Suggested reply to the author {row.recommendation ? `(the review recommends ${row.recommendation === 'approve' ? 'approving' : 'asking for changes'})` : ''}</h4>
          <input aria-label="Suggested reply subject" value={reply.subject} onChange={e => setReply({ ...reply, subject: e.target.value })} className={field} placeholder="Subject" />
          <textarea aria-label="Suggested reply message" value={reply.body} onChange={e => setReply({ ...reply, body: e.target.value })} rows={8} className={field} placeholder="The automatic review writes a reply here." />
          <p className="text-[11px] text-slate-500">When you press the button that matches the recommendation, this text becomes the author email. Otherwise the standard email is used. Either way you can edit it again before sending.</p>
          <div className="flex flex-wrap gap-3">
            {review === 'submitted' && <button onClick={() => move('in-review')} disabled={busy} className={`${btn} border border-navy text-navy`}>Mark in review</button>}
            {['submitted', 'in-review', 'approved'].includes(review) && <button onClick={() => move('changes-requested')} disabled={busy} className={`${btn} border border-red-300 text-red-700`}>Request changes</button>}
            {['submitted', 'in-review'].includes(review) && <button onClick={() => move('approved')} disabled={busy || needsReviewer} className={`${btn} bg-navy text-white`}>Approve</button>}
          </div>
          {needsReviewer && ['submitted', 'in-review'].includes(review) && <p className="text-[12px] text-amber-800">Approve unlocks when the second reviewer approves, or remove them.</p>}
          {review === 'approved' && <p className="text-[12px] text-slate-600">Approved. Use Save and publish above when it is ready to go live.</p>}
        </div>
      )}

      <div className="space-y-2">
        <h4 className={label}>Second reviewer (optional, for example for legal pieces)</h4>
        <div className="flex flex-wrap items-end gap-3">
          <input aria-label="Second reviewer's odipa.org email" value={reviewer} onChange={e => setReviewer(e.target.value)} placeholder="firstname.lastname@odipa.org" className={`${field} max-w-xs`} />
          <button onClick={() => assign(reviewer.trim())} disabled={busy || !reviewer.trim() || reviewer.trim().toLowerCase() === row.reviewer} className={`${btn} border border-navy text-navy`}>Assign</button>
          {row.reviewer && <button onClick={() => assign('')} disabled={busy} className={`${btn} border border-slate-300 text-slate-600`}>Remove</button>}
        </div>
        {row.reviewer && (
          <p className="text-[13px] text-slate-600">
            {row.reviewerDecision === 'approved' ? `${row.reviewer} approved it ${fmt(row.reviewerAt)}.` : row.reviewerDecision === 'changes' ? `${row.reviewer} asked for changes ${fmt(row.reviewerAt)}.` : `Waiting on ${row.reviewer}.`}
            {row.reviewerNote && <span className="block whitespace-pre-wrap mt-1 bg-slate-50 border border-slate-200 rounded-lg p-2">{row.reviewerNote}</span>}
          </p>
        )}
      </div>

      <div className="space-y-3">
        <h4 className={label}>Author emails waiting for your approval</h4>
        {waiting.length === 0 ? <p className="text-[13px] text-slate-500">None waiting.</p> : waiting.map(m => {
          const d = drafts[m.id] || { subject: m.subject, body: m.body }
          const setD = (k: 'subject' | 'body') => (e: { target: { value: string } }) => setDrafts(x => ({ ...x, [m.id]: { ...d, [k]: e.target.value } }))
          return (
            <div key={m.id} className="border border-slate-200 rounded-lg p-3 space-y-2">
              <p className="font-mono text-[11px] text-slate-500">For {REVIEW_LABELS[m.status] || m.status} · drafted {fmt(m.createdAt)} · to {row.submittedBy}</p>
              <input aria-label="Email subject" value={d.subject} onChange={setD('subject')} className={field} />
              <textarea aria-label="Email message" value={d.body} onChange={setD('body')} rows={7} className={field} />
              <div className="flex flex-wrap gap-3">
                <button onClick={() => sendEmail(m)} disabled={busy || !d.subject.trim() || !d.body.trim()} className={`${btn} bg-gold text-navy`}>Send to author</button>
                <button onClick={() => discard(m)} disabled={busy} className={`${btn} border border-slate-300 text-slate-600`}>Discard</button>
              </div>
            </div>
          )
        })}
        {sent.length > 0 && (
          <details className="text-[13px]">
            <summary className="cursor-pointer text-navy">Sent to the author ({sent.length})</summary>
            <ul className="mt-2 space-y-2">{sent.map(m => <li key={m.id} className="text-slate-600">{fmt(m.sentAt)} · {m.subject}</li>)}</ul>
          </details>
        )}
      </div>
    </div>
  )
}
