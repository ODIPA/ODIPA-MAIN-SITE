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
    setMsg(`Moved to ${REVIEW_LABELS[status]}. Any email to the author waits in its step until you press Send to author.${status === 'approved' && row.research ? ' The release patch downloaded. Put it in Documents/odipapatches and it becomes a pull request for your approval.' : ''}`)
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
    setMsg('A question email is drafted in step 1, built from the review\'s questions. Edit it, then press Send to author. Nothing is sent yet.')
  })

  const shareRevised = () => run(async () => {
    if (!window.confirm('Show the revised draft to the author on their page and draft an email that points them to it? The email is not sent until you press Send.')) return
    await post({ action: 'share-revised' })
    await reload()
    setMsg('The revised draft is on the author\'s page. The email telling them is drafted in step 4 and waits for you.')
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
  const btn = 'font-mono text-[12px] font-semibold px-4 py-2.5 rounded-lg disabled:opacity-40 hover:opacity-90 transition-opacity'
  const live = row.review === 'handed-off'
  const needsReviewer = !!row.reviewer && row.reviewerDecision !== 'approved'

  // Which step an author email belongs to, so each draft sits beside the action that made it.
  const stepOf = (m: AuthorEmail) => {
    if (m.status === 'changes-requested') return 2
    if (m.status === 'revised-draft') return 4
    if (m.status === 'approved') return 6
    if (m.status === 'feedback') return row.recommendation === 'approve' ? 6 : 2
    return 1
  }
  const version = Number(row.version || 1)
  const wasSent = (n: number) => sent.some(m => stepOf(m) === n)
  // Only a sent question email finishes step 1. The receipt and in-review notices also sit there.
  const asked = sent.some(m => m.status === 'clarification')
  const reviewed = !!row.reviewNotes && Number(row.reviewedVersion) === version
  // The step that needs attention now. 8 means every step is finished.
  const current = review === 'handed-off' ? 8
    : review === 'approved' ? 7
    : review === 'changes-requested' ? (waiting.some(m => stepOf(m) === 2) ? 2 : 3)
    : review === 'submitted' ? (version > 1 ? 3 : 1)
    : (row.questions || []).length > 0 && !asked && version === 1 ? 1
    : row.recommendation === 'request-changes' ? 2
    : row.hasRevised && !row.revisedSharedAt ? 4
    : needsReviewer ? 5
    : 6
  const done: Record<number, boolean> = {
    1: asked, 2: wasSent(2), 3: version > 1 && current > 3, 4: !!row.revisedSharedAt,
    5: row.reviewerDecision === 'approved', 6: review === 'approved' || live, 7: live,
  }

  const emailBox = (m: AuthorEmail) => {
    const d = drafts[m.id] || { subject: m.subject, body: m.body }
    const setD = (k: 'subject' | 'body') => (e: { target: { value: string } }) => setDrafts(x => ({ ...x, [m.id]: { ...d, [k]: e.target.value } }))
    return (
      <div key={m.id} className="border border-slate-200 rounded-lg p-3 space-y-2 bg-white">
        <p className="font-mono text-[11px] text-slate-500">Email not sent yet · for {REVIEW_LABELS[m.status] || (m.status === 'feedback' ? 'review feedback' : m.status === 'clarification' ? 'a question' : m.status === 'revised-draft' ? 'the revised draft' : m.status)} · drafted {fmt(m.createdAt)} · to {row.submittedBy}</p>
        <input aria-label="Email subject" value={d.subject} onChange={setD('subject')} className={field} />
        <textarea aria-label="Email message" value={d.body} onChange={setD('body')} rows={7} className={field} />
        <div className="flex flex-wrap gap-3">
          <button onClick={() => sendEmail(m)} disabled={busy || !d.subject.trim() || !d.body.trim()} className={`${btn} bg-gold text-navy`}>Send to author</button>
          <button onClick={() => discard(m)} disabled={busy} className={`${btn} border border-slate-300 text-slate-600`}>Discard</button>
        </div>
      </div>
    )
  }

  const step = (n: number, title: string, children: React.ReactNode) => {
    const mails = waiting.filter(m => stepOf(m) === n)
    const past = sent.filter(m => stepOf(m) === n)
    const state = n === current ? 'Do this now' : done[n] ? 'Done' : n < current ? 'Skipped' : 'Later'
    return (
      <li aria-current={n === current ? 'step' : undefined}>
        <details key={`${row.slug}-${n}-${n === current}`} open={n === current} className={`rounded-lg border ${n === current ? 'border-navy border-2' : 'border-slate-200'}`}>
          <summary className="cursor-pointer px-3 py-2.5 flex flex-wrap items-center gap-2">
            <span className={`font-mono text-[11px] w-6 h-6 rounded-full inline-flex items-center justify-center ${n === current ? 'bg-navy text-white' : done[n] ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{n}</span>
            <span className="font-semibold text-navy text-[14px]">{title}</span>
            {mails.length > 0 && <span className="text-[10px] font-mono rounded px-1 border text-blue-700 bg-blue-50 border-blue-200">{mails.length} email{mails.length === 1 ? '' : 's'} to send</span>}
            <span className={`ml-auto font-mono text-[11px] ${n === current ? 'text-navy font-semibold' : 'text-slate-500'}`}>{state}</span>
          </summary>
          <div className="px-3 pb-3 space-y-3">
            {children}
            {mails.map(emailBox)}
            {past.length > 0 && <ul className="text-[12px] text-slate-600">{past.map(m => <li key={m.id}>Sent {fmt(m.sentAt)} · {m.subject}</li>)}</ul>}
          </div>
        </details>
      </li>
    )
  }
  const note = 'text-[13px] text-slate-600'
  const secondary = `${btn} border border-navy text-navy`
  const isArticle = (row.kind || 'article') === 'article'

  return (
    <div className="border-t border-slate-200 pt-4 space-y-5">
      <div>
        <h3 className="font-semibold text-navy text-[15px]">Volunteer submission</h3>
        <p className="text-[13px] text-slate-600">From {row.submittedBy} · {row.kindLabel || 'Article'} · {row.topic} · sent {fmt(row.submittedAt)} · version {version} · {REVIEW_LABELS[review] || review}</p>
      </div>

      <details>
        <summary className="cursor-pointer text-[13px] text-navy">Automatic review notes {row.reviewedAt ? `· ${fmt(row.reviewedAt)}` : ''}{row.recommendation ? ` · recommends ${row.recommendation === 'approve' ? 'approving' : 'asking for changes'}` : ''}</summary>
        {reviewed
          ? <pre className="whitespace-pre-wrap font-mono text-[12px] bg-slate-50 border border-slate-200 rounded-lg p-3 mt-2 max-h-[420px] overflow-auto">{row.reviewNotes}</pre>
          : <p className={`${note} mt-2`}>{row.reviewNotes ? 'The volunteer sent a new version. It is reviewed again within the hour, or use Run the automatic review now.' : 'Not reviewed yet. It runs every hour, or use Run the automatic review now.'}</p>}
      </details>

      <ol className="space-y-2" aria-label="Review steps, in order">
        {step(1, 'Ask questions', <>
          {(row.questions || []).length > 0
            ? <div className={note}><p className="font-semibold text-navy mb-1">Questions from the review</p><ol className="list-decimal ml-5 space-y-0.5">{(row.questions || []).map((q, n) => <li key={n}>{q}</li>)}</ol></div>
            : <p className={note}>The review has no questions. Draft your own, or go on to the next step.</p>}
          {!live && <div className="flex flex-wrap gap-3">
            <button onClick={draftClarification} disabled={busy} className={secondary}>Draft a question email</button>
            {review === 'submitted' && <button onClick={() => move('in-review')} disabled={busy} className={secondary}>Mark in review</button>}
          </div>}
        </>)}

        {step(2, 'Ask for changes', <>
          <p className={note}>After the writer answers, ask for the changes. Edit the email before you send it.</p>
          {['submitted', 'in-review', 'approved'].includes(review) && <button onClick={() => move('changes-requested')} disabled={busy} className={`${btn} border border-red-300 text-red-700`}>Request changes</button>}
        </>)}

        {step(3, 'Writer makes the changes', <p className={note}>
          {review === 'changes-requested' ? `Waiting for the writer to send a new version from the submit page.`
            : review === 'submitted' && version > 1 ? 'The new version is in and waits for the automatic review.'
            : version > 1 ? `The writer sent version ${version}.`
            : 'The writer has not been asked to send a new version.'}
        </p>)}

        {step(4, 'Draft the revised publication', <>
          <p className={note}>{row.hasRevised ? `A revised draft is ready: ${row.revisedChanges || 'small fixes'}. ${row.revisedSharedAt ? `Shared with the writer ${fmt(row.revisedSharedAt)}.` : 'The writer does not see it until you share it.'}` : 'There is no revised draft. The automatic review makes one only when it fixes something.'}</p>
          {(row.revisedEdits || []).length > 0 && (
            <details className="text-[13px]">
              <summary className="cursor-pointer text-navy">Wording edits in the revised draft ({(row.revisedEdits || []).length})</summary>
              <ul className="mt-2 space-y-2">{(row.revisedEdits || []).map((e, n) => <li key={n} className="text-slate-600"><del><span className="sr-only">Remove: </span>{e.find}</del> <ins className="no-underline font-semibold"><span className="sr-only">Replace with: </span>{e.replace}</ins> {e.reason && <span className="text-slate-400">({e.reason})</span>}</li>)}</ul>
            </details>
          )}
          <div className="flex flex-wrap gap-3">
            {row.hasRevised && !row.revisedSharedAt && ['in-review', 'changes-requested'].includes(review) && <button onClick={shareRevised} disabled={busy} className={secondary}>Share the revised draft with the writer</button>}
            {['in-review', 'approved'].includes(review) && <button onClick={exportFile} disabled={busy} className={secondary}>Download for the research intake task</button>}
          </div>
          {row.kind && !isArticle && <p className="text-[12px] text-slate-500">This is a {row.kindLabel}. Download it for the research intake task, and publish it once you have approved it there.</p>}
          {row.exportedAt && <p className="text-[12px] text-slate-500">Downloaded {fmt(row.exportedAt)}.</p>}
        </>)}

        {step(5, 'Ask for approval', <>
          <p className={note}>Optional. Ask a second reviewer to approve, for example for legal pieces.</p>
          <div className="flex flex-wrap items-end gap-3">
            <input aria-label="Second reviewer's odipa.org email" value={reviewer} onChange={e => setReviewer(e.target.value)} placeholder="firstname.lastname@odipa.org" className={`${field} max-w-xs`} />
            <button onClick={() => assign(reviewer.trim())} disabled={busy || !reviewer.trim() || reviewer.trim().toLowerCase() === row.reviewer} className={secondary}>Assign</button>
            {row.reviewer && <button onClick={() => assign('')} disabled={busy} className={`${btn} border border-slate-300 text-slate-600`}>Remove</button>}
          </div>
          {row.reviewer && (
            <p className={note}>
              {row.reviewerDecision === 'approved' ? `${row.reviewer} approved it ${fmt(row.reviewerAt)}.` : row.reviewerDecision === 'changes' ? `${row.reviewer} asked for changes ${fmt(row.reviewerAt)}.` : `Waiting on ${row.reviewer}.`}
              {row.reviewerNote && <span className="block whitespace-pre-wrap mt-1 bg-slate-50 border border-slate-200 rounded-lg p-2">{row.reviewerNote}</span>}
            </p>
          )}
        </>)}

        {step(6, 'Approve', <>
          {['submitted', 'in-review'].includes(review) && <button onClick={() => move('approved')} disabled={busy || needsReviewer} className={`${btn} bg-navy text-white`}>Approve</button>}
          {needsReviewer && ['submitted', 'in-review'].includes(review) && <p className="text-[12px] text-amber-800">Approve unlocks when the second reviewer approves, or remove them.</p>}
          {(review === 'approved' || live) && <p className={note}>Approved.</p>}
          {review === 'changes-requested' && <p className={note}>Approve once the writer has sent the changes.</p>}
        </>)}

        {step(7, 'Publish', <>
          {live
            ? <p className={note}>Handed off {fmt(row.handedOffAt)}{row.handedOffSlug ? `. Publish its draft article, ${row.handedOffSlug}, from the Articles Dashboard.` : ' to the research release process.'}</p>
            : <p className={note}>{isArticle ? 'Hand it off to create a draft in the Articles Dashboard, then publish it there.' : row.research ? 'Download the release patch, then hand it off. It goes live when its pull request is approved and merged.' : 'Hand it off once it has been through the research release process.'}</p>}
          <div className="flex flex-wrap gap-3">
            {row.research && review === 'approved' && <button onClick={() => run(async () => { await downloadReleasePatch(post); setMsg('Release patch downloaded. Put it in Documents/odipapatches.') })} disabled={busy} className={secondary}>Download release patch</button>}
            {review === 'approved' && <button onClick={handOff} disabled={busy || needsReviewer} className={`${btn} bg-gold text-navy`}>Hand off</button>}
          </div>
        </>)}
      </ol>
    </div>
  )
}
