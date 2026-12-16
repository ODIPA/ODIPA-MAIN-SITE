'use client'

/**
 * The review panel for a volunteer submission of any type, shown in the
 * Submissions Pipeline. It shows the automatic review, moves the piece between
 * statuses, drafts a clarification email, shares a revised draft with the
 * author, exports the writeup for the research intake task, hands it off,
 * assigns a second reviewer, and holds the author emails.
 * An author email goes out only when "Send to author" is pressed on it.
 */

import { useEffect, useState } from 'react'

export type AuthorEmail = { id: string; status: string; subject: string; body: string; createdAt: string; sentAt: string; discardedAt: string }
export type Submission = {
  slug: string; title: string; summary?: string; author?: string; body?: string; sources?: string
  questions?: string[]; revisedEdits?: { find: string; replace: string; reason: string }[]; hasRevised?: boolean; revisedChanges?: string; revisedSharedAt?: string; exportedAt?: string; handedOffAt?: string; handedOffSlug?: string
  submittedBy?: string; submittedAt?: string; topic?: string; kind?: string; kindLabel?: string; research?: boolean; review?: string; version?: number; reviewedVersion?: number; reviewedAt?: string
  reviewNotes?: string; recommendation?: string; suggestedSubject?: string; suggestedBody?: string
  reviewer?: string; reviewerDecision?: string; reviewerNote?: string; reviewerAt?: string
  emails?: AuthorEmail[]
}

export const REVIEW_LABELS: Record<string, string> = {
  submitted: 'Submitted', 'in-review': 'In review', 'changes-requested': 'Changes requested', approved: 'Approved', 'handed-off': 'Handed off',
}
/** Asks the API for the release patch of an approved research publication and saves it. */
export async function downloadReleasePatch(post: (body: object) => Promise<{ filename: string; text: string }>) {
  const d = await post({ action: 'release-patch' })
  const url = URL.createObjectURL(new Blob([d.text], { type: 'text/x-patch' }))
  const a = document.createElement('a')
  a.href = url; a.download = d.filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
}

const STEPS = ['submitted', 'in-review', 'changes-requested', 'approved', 'handed-off']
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
  const [reviewer, setReviewer] = useState(row.reviewer || '')
  const [drafts, setDrafts] = useState<Record<string, { subject: string; body: string }>>({})

  useEffect(() => {
    setReviewer(row.reviewer || '')
    setDrafts({})
  }, [row.slug, row.reviewer])

  const post = (body: object) => call('/api/submissions-admin', { method: 'POST', body: { slug: row.slug, ...body } })
  const review = row.review || ''
  const waiting = (row.emails || []).filter(m => !m.sentAt && !m.discardedAt)
  const sent = (row.emails || []).filter(m => m.sentAt)

  const move = (status: 'in-review' | 'changes-requested' | 'approved') => run(async () => {
    await post({ action: 'set-status', status })
    // Reload first so the new status shows even if the patch download fails.
    await reload()
    if (status === 'approved' && row.research) await downloadReleasePatch(post)
    setMsg(`Moved to ${REVIEW_LABELS[status]}. Any email to the author waits below until you press Send to author.${status === 'approved' && row.research ? ' The release patch downloaded. Put it in Documents/odipapatches and it becomes a pull request for your approval.' : ''}`)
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

  const draftClarification = () => run(async () => {
    await post({ action: 'draft-email' })
    await reload()
    setMsg('A clarification email is drafted below, built from the review\'s questions. Edit it, then press Send to author. Nothing is sent yet.')
  })

  const shareRevised = () => run(async () => {
    if (!window.confirm('Show the revised draft to the author on their page and draft an email that points them to it? The email is not sent until you press Send.')) return
    await post({ action: 'share-revised' })
    await reload()
    setMsg('The revised draft is on the author\'s page. The email telling them is drafted below and waits for you.')
  })

  const exportFile = () => run(async () => {
    const d = await post({ action: 'export' })
    const url = URL.createObjectURL(new Blob([d.text], { type: 'text/markdown' }))
    const a = document.createElement('a')
    a.href = url; a.download = d.filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
    await reload()
    setMsg(`Downloaded ${d.filename}. Put it in Documents/odipapublish so the research intake task reviews it. It does not move to approved/ until you decide.`)
  })

  const handOff = () => run(async () => {
    const isArticle = (row.kind || 'article') === 'article'
    if (!window.confirm(isArticle ? 'Create a draft in the Articles Dashboard from this approved article? Nothing is published or emailed.' : 'Mark this as handed off to the research release process?')) return
    const d = await post({ action: 'hand-off' })
    await reload()
    setMsg(isArticle ? `A draft article was created (${d.draftSlug}). Publish it from the Articles Dashboard.` : 'Marked as handed off.')
  })

  const discard = (m: AuthorEmail) => run(async () => {
    await post({ action: 'discard-email', id: m.id })
    await reload()
    setMsg('Discarded. The author was not emailed.')
  })

  const field = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-gold'
  const label = 'font-mono text-[10px] uppercase tracking-[2px] text-slate-500 block mb-1.5'
  const btn = 'font-mono text-[12px] font-semibold px-4 py-2.5 rounded-lg disabled:opacity-40 hover:opacity-90 transition-opacity'
  const live = row.review === 'handed-off'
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
          This is a {row.kindLabel}. It follows the research intake process: download it for the intake task after the automatic review, and hand it off once you have approved it there.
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
          <h4 className={label}>Decision {row.recommendation ? `(the review recommends ${row.recommendation === 'approve' ? 'approving' : 'asking for changes'})` : ''}</h4>
          <p className="text-[11px] text-slate-500">The review has already drafted the feedback email below. Edit it before you send it.</p>
          <div className="flex flex-wrap gap-3">
            {review === 'submitted' && <button onClick={() => move('in-review')} disabled={busy} className={`${btn} border border-navy text-navy`}>Mark in review</button>}
            {['submitted', 'in-review', 'approved'].includes(review) && <button onClick={() => move('changes-requested')} disabled={busy} className={`${btn} border border-red-300 text-red-700`}>Request changes</button>}
            {['submitted', 'in-review'].includes(review) && <button onClick={() => move('approved')} disabled={busy || needsReviewer} className={`${btn} bg-navy text-white`}>Approve</button>}
          </div>
          {needsReviewer && ['submitted', 'in-review'].includes(review) && <p className="text-[12px] text-amber-800">Approve unlocks when the second reviewer approves, or remove them.</p>}
          {review === 'approved' && <p className="text-[12px] text-slate-600">Approved. {(row.kind || 'article') === 'article' ? 'Hand it off to create a draft in the Articles Dashboard.' : 'Hand it off once it has been through the research release process.'}</p>}
        </div>
      )}

      {live && <p className="text-[13px] text-slate-600">Handed off {fmt(row.handedOffAt)}{row.handedOffSlug ? `. Its draft article is ${row.handedOffSlug} in the Articles Dashboard.` : '.'}</p>}

      {!live && (
        <div className="space-y-2">
          <h4 className={label}>Next steps</h4>
          {(row.questions || []).length > 0 && (
            <div className="text-[13px] bg-slate-50 border border-slate-200 rounded-lg p-3">
              <p className="font-semibold text-navy mb-1">Questions for the author from the review</p>
              <ol className="list-decimal ml-5 space-y-0.5">{(row.questions || []).map((q, n) => <li key={n}>{q}</li>)}</ol>
            </div>
          )}
          {row.hasRevised && <p className="text-[13px] text-slate-600">A revised draft is ready: {row.revisedChanges || 'small fixes'}. {row.revisedSharedAt ? `Shared with the author ${fmt(row.revisedSharedAt)}.` : 'The author does not see it until you share it.'}</p>}
          <div className="flex flex-wrap gap-3">
            <button onClick={draftClarification} disabled={busy} className={`${btn} border border-navy text-navy`}>Draft a clarification email</button>
            {row.hasRevised && !row.revisedSharedAt && ['in-review', 'changes-requested'].includes(review) && <button onClick={shareRevised} disabled={busy} className={`${btn} border border-navy text-navy`}>Share the revised draft with the author</button>}
            {['in-review', 'approved'].includes(review) && <button onClick={exportFile} disabled={busy} className={`${btn} border border-navy text-navy`}>Download for the research intake task</button>}
            {row.research && review === 'approved' && <button onClick={() => run(async () => { await downloadReleasePatch(post); setMsg('Release patch downloaded. Put it in Documents/odipapatches.') })} disabled={busy} className={`${btn} border border-navy text-navy`}>Download release patch</button>}
            {review === 'approved' && <button onClick={handOff} disabled={busy || needsReviewer} className={`${btn} bg-gold text-navy`}>Hand off</button>}
          </div>
          {(row.revisedEdits || []).length > 0 && (
            <details className="text-[13px]">
              <summary className="cursor-pointer text-navy">Wording edits in the revised draft ({(row.revisedEdits || []).length})</summary>
              <ul className="mt-2 space-y-2">{(row.revisedEdits || []).map((e, n) => <li key={n} className="text-slate-600"><del><span className="sr-only">Remove: </span>{e.find}</del> <ins className="no-underline font-semibold"><span className="sr-only">Replace with: </span>{e.replace}</ins> {e.reason && <span className="text-slate-400">({e.reason})</span>}</li>)}</ul>
            </details>
          )}
          {row.exportedAt && <p className="text-[12px] text-slate-500">Downloaded {fmt(row.exportedAt)}.</p>}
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
              <p className="font-mono text-[11px] text-slate-500">For {REVIEW_LABELS[m.status] || (m.status === 'feedback' ? 'review feedback' : m.status === 'clarification' ? 'a question' : m.status === 'revised-draft' ? 'the revised draft' : m.status)} · drafted {fmt(m.createdAt)} · to {row.submittedBy}</p>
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
