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
import SubmissionNextAction from './SubmissionNextAction'

export type AuthorEmail = { id: string; status: string; subject: string; body: string; createdAt: string; sentAt: string; discardedAt: string }
export type Suggestion = { id: string; at: string; trigger: string; status: string; action: 'approve' | 'move-on' | 'follow-up'; summary: string; items: { id: string; status: string; note: string }[]; newItems: { type: string; text: string }[]; reply: string }
export type QA = { id: string; type?: string; text: string; source: string; askedAt: string; answer: string; answeredAt: string; resolvedAt: string }
export type Submission = {
  slug: string; title: string; summary?: string; author?: string; body?: string; sources?: string
  questions?: string[]; changes?: string[]; revisedEdits?: { find: string; replace: string; reason: string }[]; hasRevised?: boolean; revisedChanges?: string; revisedSharedAt?: string; exportedAt?: string; handedOffAt?: string; handedOffSlug?: string
  submittedBy?: string; submittedAt?: string; topic?: string; kind?: string; kindLabel?: string; research?: boolean; review?: string; version?: number; reviewedVersion?: number; reviewedAt?: string
  reviewNotes?: string; recommendation?: string; suggestedSubject?: string; suggestedBody?: string
  reviewer?: string; reviewerDecision?: string; reviewerNote?: string; reviewerAt?: string
  emails?: AuthorEmail[]
  suggestion?: Suggestion | null; analysisPending?: string; qa?: QA[]; timeline?: { at: string; by: string; kind: string; text: string; unsent?: boolean }[]; writerMessaged?: boolean; answersWaiting?: number; unanswered?: number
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

const MAIL_LABELS: Record<string, string> = {
  submitted: 'the receipt', 'in-review': 'the in-review notice', 'changes-requested': 'changes', approved: 'approval',
  feedback: 'review feedback', clarification: 'questions', message: 'a message', reminder: 'a reminder', 'revised-draft': 'the revised draft', published: 'the "it is live" notice',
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
    setMsg('A questions email is drafted in step 1, listing every question not yet sent. Edit it, then press Send to author. The questions appear on the writer\'s page when you send it.')
  })

  const moveToPage = (m: AuthorEmail) => run(async () => {
    const d = await post({ action: 'move-to-page', id: m.id })
    await reload()
    setMsg(`${d.moved} item${d.moved === 1 ? '' : 's'} added. A short email is drafted in step 1. When you press Send to author, they appear on the writer's page.`)
  })
  const [msgText, setMsgText] = useState('')
  // Posting is sending: it shows on the writer's page at once, and they get a short notice by email.
  const sendMessage = () => run(async () => {
    const d = await post({ action: 'message', text: msgText })
    setMsgText('')
    await reload()
    setMsg(d.notified ? 'Posted on the writer\'s page. They have been emailed a short notice.' : 'Posted on the writer\'s page, but the email notice could not be sent.')
  })
  const sug = row.suggestion || null
  const [sugReply, setSugReply] = useState(sug ? sug.reply : '')
  useEffect(() => { setSugReply(sug ? sug.reply : '') }, [sug?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  // A follow-up moves the piece only when it adds a change request, so its label does not promise a move.
  const NEXT: Record<string, string> = { approve: 'Accept: send this and approve', 'move-on': 'Accept: send this and move to In review', 'follow-up': 'Accept: send this to the writer' }
  const acceptSuggestion = () => run(async () => {
    const d = await post({ action: 'apply-suggestion', reply: sugReply })
    await reload()
    setMsg(`Done. ${d.added ? `${d.added} new request${d.added === 1 ? '' : 's'} sent to the writer. ` : ''}${d.notified ? 'The writer has been emailed a short notice' : 'No email notice was sent'}${d.review ? ` and the piece is now ${REVIEW_LABELS[d.review] || d.review}` : ''}.`)
  })
  const dismissSuggestion = () => run(async () => {
    await post({ action: 'dismiss-suggestion' })
    await reload()
    setMsg('Dismissed.')
  })
  const analyzeNow = () => run(async () => {
    await post({ action: 'analyze' })
    await reload()
    setMsg('A new recommendation is on the card.')
  })
  const [newQuestion, setNewQuestion] = useState('')
  const [followUp, setFollowUp] = useState('')
  const addQuestion = (andDraft: boolean, type: 'question' | 'change' = 'question') => run(async () => {
    await post({ action: 'add-question', type, text: andDraft ? followUp : newQuestion })
    if (andDraft) await post({ action: 'draft-email' })
    if (andDraft) setFollowUp(''); else setNewQuestion('')
    await reload()
    setMsg(andDraft ? 'The follow-up is added and an email is drafted in step 1. Press Send to author when you are ready.' : 'Question added. It goes to the writer with the next questions email.')
  })
  const questionAction = (action: 'remove-question' | 'resolve-question', id: string) => run(async () => {
    await post({ action, id })
    await reload()
    setMsg(action === 'resolve-question' ? 'Marked resolved.' : 'Removed.')
  })
  const qa = row.qa || []
  const reviewQuestions = [...(row.questions || []).map(t => ({ t, type: 'question' })), ...(row.changes || []).map(t => ({ t, type: 'change' }))].filter(x => !qa.some(q => q.text === x.t))
  const answered = qa.filter(q => q.answer && !q.resolvedAt)

  const draftPublished = () => run(async () => {
    await post({ action: 'draft-email', template: 'published' })
    await reload()
    setMsg('An "it is live" email is drafted in step 5. Add the link to the live page, then press Send to author. Nothing is sent yet.')
  })

  const shareRevised = () => run(async () => {
    if (!window.confirm('Show the revised draft to the author on their page and draft an email that points them to it? The email is not sent until you press Send.')) return
    await post({ action: 'share-revised' })
    await reload()
    setMsg('The revised draft is on the author\'s page. The email telling them is drafted in step 3 and waits for you.')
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

  const deleteSubmission = () => run(async () => {
    if (!window.confirm(`Delete "${row.title}" from ${row.submittedBy} for good? The writer will no longer see it, and this cannot be undone.${row.handedOffSlug ? ' Its draft article in the Articles Dashboard stays.' : ''}`)) return
    await post({ action: 'delete-submission', confirm: true })
    await reload()
    setMsg('Deleted.')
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
  // Step 1 holds everything that asks the writer for something. Receipts and notices sit there too.
  const stepOf = (m: AuthorEmail) => {
    if (m.status === 'revised-draft') return 3
    if (m.status === 'approved' || m.status === 'published') return m.status === 'published' ? 5 : 4
    if (m.status === 'feedback' && row.recommendation === 'approve') return 4
    return 1
  }
  const version = Number(row.version || 1)
  const reviewed = !!row.reviewNotes && Number(row.reviewedVersion) === version
  // An email that asks the writer for answers or changes, sent since the review of this version.
  const asksWriter = (m: AuthorEmail) => ['clarification', 'changes-requested', 'reminder'].includes(m.status) || (m.status === 'feedback' && row.recommendation !== 'approve')
  const asked = sent.some(m => asksWriter(m) && m.sentAt >= (row.reviewedAt || ''))
  const hasQuestions = (row.questions || []).length > 0
  // The step that needs attention now. 6 means every step is finished.
  const current = review === 'handed-off' ? (waiting.some(m => stepOf(m) === 5) ? 5 : 6)
    : review === 'approved' ? 5
    : review === 'changes-requested' ? (waiting.some(m => stepOf(m) === 1 && asksWriter(m)) ? 1 : 2)
    : review === 'submitted' ? (version > 1 ? 2 : 1)
    : (row.recommendation === 'request-changes' || (hasQuestions && version === 1)) && !asked ? 1
    : asked && row.recommendation === 'request-changes' ? 2
    : row.hasRevised && !row.revisedSharedAt ? 3
    : 4
  const done: Record<number, boolean> = {
    1: asked || version > 1, 2: version > 1 && current > 2, 3: !!row.revisedSharedAt,
    4: review === 'approved' || live, 5: live,
  }

  const mailLabel = (m: AuthorEmail) => MAIL_LABELS[m.status] || m.status
  const emailBox = (m: AuthorEmail) => {
    const d = drafts[m.id] || { subject: m.subject, body: m.body }
    const setD = (k: 'subject' | 'body') => (e: { target: { value: string } }) => setDrafts(x => ({ ...x, [m.id]: { ...d, [k]: e.target.value } }))
    return (
      <div key={m.id} className="border border-slate-200 rounded-lg p-3 space-y-2 bg-white">
        <p className="font-mono text-[11px] text-slate-500">Email not sent yet · for {mailLabel(m)} · drafted {fmt(m.createdAt)} · to {row.submittedBy}</p>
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
    const several = n === 1 && mails.filter(asksWriter).length > 1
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
            {several && <p className="text-[12px] text-amber-800">More than one email is waiting here. Send one and discard the others, so the writer gets a single message that asks for one thing.</p>}
            {mails.map(emailBox)}
            {past.length > 0 && <ul className="text-[12px] text-slate-600">{past.map(m => <li key={m.id}>Sent {fmt(m.sentAt)} · {m.subject}{!live && ['feedback', 'clarification', 'changes-requested', 'reminder'].includes(m.status) && /^\s*\d+[.)]\s/m.test(m.body) && <button onClick={() => moveToPage(m)} disabled={busy} aria-label={`Put the list from the email sent ${fmt(m.sentAt)}, ${m.subject}, on the writer's page`} className="ml-2 underline text-navy">Put its list on the writer's page</button>}</li>)}</ul>}
          </div>
        </details>
      </li>
    )
  }
  const note = 'text-[13px] text-slate-600'
  const secondary = `${btn} border border-navy text-navy`
  const isArticle = (row.kind || 'article') === 'article'

  const reminder = waiting.find(m => m.status === 'reminder')
  const handToWriter = (text: string, approve = false) => run(async () => {
    const d = await post({ action: 'hand-to-writer', text, approve })
    await reload()
    if (approve && row.research) await downloadReleasePatch(post)
    const done = approve ? 'Approved and sent.' : 'Sent. It is the writer\'s turn now.'
    setMsg(`${done} ${d.notified ? 'They have been emailed a short notice.' : 'The email notice could not be sent.'}${approve && row.research ? ' The release patch downloaded. Put it in Documents/odipapatches.' : ''}`)
  })
  const reply = (text: string) => run(async () => {
    await post({ action: 'message', text })
    await reload()
    setMsg('Posted on the writer\'s page.')
  })

  return (
    <div className="border-t border-slate-200 pt-4 space-y-5">
      <div>
        <h3 className="font-semibold text-navy text-[15px]">Volunteer submission</h3>
        <p className="text-[13px] text-slate-600">From {row.submittedBy} · {row.kindLabel || 'Article'} · {row.topic} · sent {fmt(row.submittedAt)} · version {version} · {REVIEW_LABELS[review] || review}</p>
      </div>

      <SubmissionNextAction
        key={`${row.slug}-${review}-${version}-${sug ? sug.id : ''}-${(row.timeline || []).filter(t => t.kind === 'message' && t.by === 'editor').length}`}
        row={row}
        busy={busy}
        reminder={reminder ? emailBox(reminder) : null}
        onHandToWriter={handToWriter}
        onReply={reply}
        onApproveAndTell={t => handToWriter(t, true)}
        onHandOff={handOff}
        onDownloadPatch={() => run(async () => { await downloadReleasePatch(post); setMsg('Release patch downloaded. Put it in Documents/odipapatches.') })}
      />

      <details>
        <summary className="cursor-pointer text-[14px] font-semibold text-navy">Other options</summary>
        <div className="mt-3 space-y-5">
      <details>
        <summary className="cursor-pointer text-[13px] text-navy">Automatic review notes {row.reviewedAt ? `· ${fmt(row.reviewedAt)}` : ''}{row.recommendation ? ` · recommends ${row.recommendation === 'approve' ? 'approving' : 'asking for changes'}` : ''}</summary>
        {reviewed
          ? <pre className="whitespace-pre-wrap font-mono text-[12px] bg-slate-50 border border-slate-200 rounded-lg p-3 mt-2 max-h-[420px] overflow-auto">{row.reviewNotes}</pre>
          : <p className={`${note} mt-2`}>{row.reviewNotes ? 'The volunteer sent a new version. It is reviewed again within the hour, or use Run the automatic review now.' : 'Not reviewed yet. It runs every hour, or use Run the automatic review now.'}</p>}
      </details>

      {sug && (
        <section aria-label="Recommendation" className="rounded-lg border-2 border-navy bg-white p-3 space-y-3">
          <h4 className="font-semibold text-navy text-[14px]">Recommendation{sug.trigger === 'answer' ? ' after the writer\'s answers' : sug.trigger === 'message' ? ' after the writer\'s message' : sug.trigger === 'version' ? ' after the new version' : ' after the first read'}</h4>
          <p className={note}>{sug.summary}</p>
          {sug.items.length > 0 && (
            <ul className="text-[13px] space-y-1">
              {sug.items.map(it => { const q = qa.find(x => x.id === it.id); return q ? <li key={it.id}><span className={`font-mono text-[11px] rounded px-1 border ${it.status === 'addressed' ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : it.status === 'partly' ? 'text-amber-700 bg-amber-50 border-amber-200' : 'text-red-700 bg-red-50 border-red-200'}`}>{it.status === 'addressed' ? 'settled' : it.status === 'partly' ? 'partly' : 'not yet'}</span> {q.text}{it.note ? <span className="text-slate-500"> ({it.note})</span> : null}</li> : null })}
            </ul>
          )}
          {sug.newItems.length > 0 && (
            <div className={note}>
              <p className="font-semibold text-navy">It would also ask the writer for</p>
              <ul className="list-disc ml-5">{sug.newItems.map((it, n) => <li key={n}>{it.type === 'change' ? 'Change: ' : ''}{it.text}</li>)}</ul>
            </div>
          )}
          <div>
            <label htmlFor={`sr-${row.slug}`} className="block text-[12px] font-semibold text-navy mb-1">Reply to the writer (edit it if you like)</label>
            <textarea id={`sr-${row.slug}`} rows={5} value={sugReply} onChange={e => setSugReply(e.target.value)} className={field} />
          </div>
          <div className="flex flex-wrap gap-3 items-center">
            <button onClick={acceptSuggestion} disabled={busy || live} className={`${btn} bg-gold text-navy`}>{NEXT[sug.action]}</button>
            <button onClick={dismissSuggestion} disabled={busy} className={`${btn} border border-slate-300 text-slate-600`}>Not now</button>
            <span className="text-[12px] text-slate-500">The writer sees your reply on their page and gets a short email notice.</span>
          </div>
        </section>
      )}
      {!sug && row.analysisPending && !live && (
        <p className={`${note} bg-slate-50 border border-slate-200 rounded-lg p-2`}>A recommendation for the writer's latest response is not ready yet. It is tried again within the hour. <button onClick={analyzeNow} disabled={busy} className="underline text-navy">Try now</button></p>
      )}

      <section aria-label="Conversation" className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h4 className="font-semibold text-navy text-[14px]">Conversation with the writer{row.writerMessaged ? ' · the writer wrote last' : ''}</h4>
          {!live && !sug && !row.analysisPending && <button onClick={analyzeNow} disabled={busy} className="text-[12px] underline text-navy">Get a recommendation on the latest</button>}
        </div>
        <ol tabIndex={0} className="space-y-1.5 max-h-[420px] overflow-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-navy" aria-label="Messages and updates">
          {(row.timeline || []).map((t, i) => {
            const chat = ['message', 'answer', 'version', 'question', 'resolved', 'note'].includes(t.kind)
            const mine = t.by === 'writer'
            return chat ? (
              <li key={i} className={`rounded-lg border p-2 text-[13px] ${mine ? 'border-emerald-200 bg-emerald-50' : t.by === 'reviewer' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}>
                <p className="font-mono text-[11px] text-slate-500">{fmt(t.at)} · {mine ? 'Writer' : t.by === 'reviewer' ? 'Second reviewer' : 'ODIPA'} · {t.kind === 'answer' ? 'answer' : t.kind === 'version' ? 'new version' : t.kind === 'question' ? 'request sent' : t.kind === 'resolved' ? 'settled' : t.kind === 'note' ? 'note' : 'message'}{t.unsent ? ' · not sent yet' : ''}</p>
                <p className="whitespace-pre-wrap mt-0.5">{t.text}</p>
              </li>
            ) : (
              <li key={i} className="text-[11px] text-slate-500 font-mono px-1">{fmt(t.at)} · {t.text}</li>
            )
          })}
        </ol>
        {!live && (
          <div className="space-y-2">
            <label htmlFor={`m-${row.slug}`} className="sr-only">Write to the writer</label>
            <textarea id={`m-${row.slug}`} rows={3} maxLength={3000} value={msgText} onChange={e => setMsgText(e.target.value)} placeholder="Write to the writer. It appears on their page right away." className={field} />
            <button onClick={sendMessage} disabled={busy || !msgText.trim()} className={secondary}>Send message</button>
            <span className="ml-3 text-[12px] text-slate-500">They get a short email saying there is something new on their page.</span>
          </div>
        )}
      </section>

      <ol className="space-y-2" aria-label="Review steps, in order">
        {step(1, 'Ask the writer for answers and changes', <>
          {(qa.length > 0 || hasQuestions) ? (
            <div className={note}>
              <p className="font-semibold text-navy mb-1">Questions and changes for the writer</p>
              <ol className="list-decimal ml-5 space-y-1">
                {qa.map(q => <li key={q.id}>{q.type === 'change' ? <span className="font-semibold">Change: </span> : null}{q.text} <span className="text-[11px] text-slate-500">{q.resolvedAt ? '(resolved)' : q.answer ? '(answered)' : q.askedAt ? `(asked ${fmt(q.askedAt)})` : '(not sent yet)'}</span>{!q.askedAt && <button onClick={() => questionAction('remove-question', q.id)} disabled={busy} aria-label={`Remove the question: ${q.text}`} className="ml-2 text-[11px] underline text-red-700">Remove</button>}</li>)}
                {reviewQuestions.map((x, n) => <li key={`r${n}`}>{x.type === 'change' ? <span className="font-semibold">Change: </span> : null}{x.t} <span className="text-[11px] text-slate-500">(from the review, not sent yet)</span></li>)}
              </ol>
            </div>
          ) : <p className={note}>The review has no questions for the writer.</p>}
          {!live && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex-1 min-w-[16rem]"><span className="sr-only">Add a question</span>
                <input value={newQuestion} onChange={e => setNewQuestion(e.target.value)} maxLength={500} placeholder="Add a question or a change of your own" className={field} />
              </label>
              <button onClick={() => addQuestion(false)} disabled={busy || !newQuestion.trim()} className={secondary}>Add as a question</button>
              <button onClick={() => addQuestion(false, 'change')} disabled={busy || !newQuestion.trim()} className={secondary}>Add as a change</button>
            </div>
          )}
          <p className={note}>The writer answers and makes changes on their page. The email only tells them to open it. Send one email that asks for everything you need, then move the piece to the writer. Edit the draft first.</p>
          {!live && <div className="flex flex-wrap gap-3">
            {['submitted', 'in-review', 'approved'].includes(review) && <button onClick={() => move('changes-requested')} disabled={busy} className={`${btn} border border-red-300 text-red-700`}>Ask for changes, writer's turn</button>}
            <button onClick={draftClarification} disabled={busy} className={secondary}>Draft the email that sends these to the writer</button>
            {review === 'submitted' && <button onClick={() => move('in-review')} disabled={busy} className={secondary}>Mark in review</button>}
          </div>}
        </>)}

        {step(2, 'The writer answers or revises', <>
          <p className={note}>
            {review === 'changes-requested' ? 'Waiting for the writer. They answer the questions on their submit page, or send a new version there. Nothing to do until they do.'
              : review === 'submitted' && version > 1 ? 'The new version is in and waits for the automatic review.'
              : version > 1 ? `The writer sent version ${version}.`
              : 'The writer has not been asked for anything yet.'}
          </p>
          {qa.some(q => q.askedAt) && (
            <div className={note}>
              <p className="font-semibold text-navy mb-1">Answers and changes {answered.length > 0 ? `(${answered.length} to read)` : ''}</p>
              <ul className="space-y-2">
                {qa.filter(q => q.askedAt).map(q => (
                  <li key={q.id} className="border border-slate-200 rounded-lg p-2">
                    <p className="font-semibold">{q.type === 'change' ? 'Change: ' : ''}{q.text}</p>
                    {q.answer ? <p className="whitespace-pre-wrap mt-1">{q.answer} <span className="text-[11px] text-slate-500">{fmt(q.answeredAt)}</span></p> : <p className="text-slate-500 mt-1">{q.type === 'change' ? 'Not marked done yet' : 'No answer yet'}. Asked {fmt(q.askedAt)}.</p>}
                    {!q.resolvedAt && !live && <button onClick={() => questionAction('resolve-question', q.id)} disabled={busy} aria-label={`Mark resolved: ${q.text}`} className="mt-1 text-[12px] underline text-navy">Mark resolved</button>}
                    {q.resolvedAt && <p className="text-[11px] text-emerald-700 mt-1">Resolved {fmt(q.resolvedAt)}</p>}
                  </li>
                ))}
              </ul>
              {!live && (
                <div className="flex flex-wrap items-end gap-2 mt-2">
                  <label className="flex-1 min-w-[16rem]"><span className="sr-only">Follow-up question</span>
                    <input value={followUp} onChange={e => setFollowUp(e.target.value)} maxLength={500} placeholder="Ask a follow-up" className={field} />
                  </label>
                  <button onClick={() => addQuestion(true)} disabled={busy || !followUp.trim()} className={secondary}>Ask follow-up</button>
                </div>
              )}
            </div>
          )}
        </>)}

        {step(3, 'Check the final edits with the writer', <>
          <p className={note}>{row.hasRevised ? `A revised draft is ready: ${row.revisedChanges || 'small fixes'}. ${row.revisedSharedAt ? `Shared with the writer ${fmt(row.revisedSharedAt)}.` : 'The writer does not see it until you share it. Skip this step if the edits are not needed.'}` : 'There is no revised draft, so you can skip this step. The automatic review makes one only when it fixes something.'}</p>
          {(row.revisedEdits || []).length > 0 && (
            <details className="text-[13px]">
              <summary className="cursor-pointer text-navy">Wording edits in the revised draft ({(row.revisedEdits || []).length})</summary>
              <ul className="mt-2 space-y-2">{(row.revisedEdits || []).map((e, n) => <li key={n} className="text-slate-600"><del><span className="sr-only">Remove: </span>{e.find}</del> <ins className="no-underline font-semibold"><span className="sr-only">Replace with: </span>{e.replace}</ins> {e.reason && <span className="text-slate-400">({e.reason})</span>}</li>)}</ul>
            </details>
          )}
          <div className="flex flex-wrap gap-3">
            {row.hasRevised && !row.revisedSharedAt && ['in-review', 'changes-requested'].includes(review) && <button onClick={shareRevised} disabled={busy} className={secondary}>Share the revised draft with the writer</button>}
            {['in-review', 'approved'].includes(review) && !isArticle && <button onClick={exportFile} disabled={busy} className={secondary}>Download for the research intake task</button>}
          </div>
          {!isArticle && <p className="text-[12px] text-slate-500">This is a {row.kindLabel}. Download it for the research intake task and approve it there before you approve it here.</p>}
          {row.exportedAt && <p className="text-[12px] text-slate-500">Downloaded {fmt(row.exportedAt)}.</p>}
        </>)}

        {step(4, 'Approve', <>
          <p className={note}>Optional: ask a second reviewer to approve first, for example for legal pieces. Approve unlocks when they do, or when you remove them.</p>
          {!live && <div className="flex flex-wrap items-end gap-3">
            <input aria-label="Second reviewer's odipa.org email" value={reviewer} onChange={e => setReviewer(e.target.value)} placeholder="firstname.lastname@odipa.org" className={`${field} max-w-xs`} />
            <button onClick={() => assign(reviewer.trim())} disabled={busy || !reviewer.trim() || reviewer.trim().toLowerCase() === row.reviewer} className={secondary}>Assign</button>
            {row.reviewer && <button onClick={() => assign('')} disabled={busy} className={`${btn} border border-slate-300 text-slate-600`}>Remove</button>}
          </div>}
          {row.reviewer && (
            <p className={note}>
              {row.reviewerDecision === 'approved' ? `${row.reviewer} approved it ${fmt(row.reviewerAt)}.` : row.reviewerDecision === 'changes' ? `${row.reviewer} asked for changes ${fmt(row.reviewerAt)}.` : `Waiting on ${row.reviewer}.`}
              {row.reviewerNote && <span className="block whitespace-pre-wrap mt-1 bg-slate-50 border border-slate-200 rounded-lg p-2">{row.reviewerNote}</span>}
            </p>
          )}
          {['submitted', 'in-review'].includes(review) && <button onClick={() => move('approved')} disabled={busy || needsReviewer} className={`${btn} bg-navy text-white`}>Approve</button>}
          {(review === 'approved' || live) && <p className={note}>Approved.</p>}
          {review === 'changes-requested' && <p className={note}>Approve once the writer has sent the changes.</p>}
        </>)}

        {step(5, 'Publish', <>
          {live
            ? <p className={note}>Handed off {fmt(row.handedOffAt)}{row.handedOffSlug ? `. Publish its draft article, ${row.handedOffSlug}, from the Articles Dashboard.` : ' to the research release process.'}</p>
            : <p className={note}>{isArticle ? 'Hand it off to create a draft in the Articles Dashboard, then publish it there.' : row.research ? 'Download the release patch, then hand it off. It goes live when its pull request is approved and merged.' : 'Hand it off once it is ready.'}</p>}
          <div className="flex flex-wrap gap-3">
            {row.research && review === 'approved' && <button onClick={() => run(async () => { await downloadReleasePatch(post); setMsg('Release patch downloaded. Put it in Documents/odipapatches.') })} disabled={busy} className={secondary}>Download release patch</button>}
            {review === 'approved' && <button onClick={handOff} disabled={busy || needsReviewer} className={`${btn} bg-gold text-navy`}>Hand off</button>}
            {live && <button onClick={draftPublished} disabled={busy} className={secondary}>Draft the "it is live" email</button>}
          </div>
          {live && <p className="text-[12px] text-slate-500">Add the link to the live page before you send it.</p>}
        </>)}
      </ol>
      <div className="border-t border-slate-200 pt-3">
        <button onClick={deleteSubmission} disabled={busy} className={`${btn} border border-red-300 text-red-700`}>Delete this submission</button>
        <p className="text-[11px] text-slate-500 mt-1">For duplicates and tests. It asks you to confirm and cannot be undone.</p>
      </div>
        </div>
      </details>
    </div>
  )
}
