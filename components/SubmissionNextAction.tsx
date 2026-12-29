'use client'

/**
 * The one thing that needs doing on a volunteer submission right now, with the
 * message already written from the review, or a plain "nothing for you to do".
 * Every other control sits under "Other options".
 */

import { useId, useState } from 'react'
import type { Submission } from './SubmissionReviewPanel'

type Props = {
  row: Submission
  busy: boolean
  reminder: React.ReactNode
  onHandToWriter: (text: string) => void
  onReply: (text: string) => void
  onApproveAndTell: (text: string) => void
  onHandOff: () => void
  onDownloadPatch: () => void
}

const STEPS = ['Ask for changes', 'Writer revises', 'Check edits', 'Approve', 'Publish']
const MAX = 6000
const primary = 'font-mono text-[12px] font-semibold px-4 py-2.5 rounded-lg bg-navy text-white disabled:opacity-40'
const link = 'text-[13px] underline text-navy disabled:opacity-40'
const note = 'text-[13px] text-slate-600'

/** The writer's first name. A byline such as "G. Sepulveda" falls back to the email address. */
function firstName(row: Submission) {
  const first = (row.author || '').trim().split(/\s+/)[0] || ''
  if (first.replace(/\./g, '').length > 1) return first
  const local = String(row.submittedBy || '').split('@')[0].split(/[._]/)[0]
  return local.length > 1 ? local[0].toUpperCase() + local.slice(1) : 'there'
}

/** The review's short reply, without sentences that point to notes elsewhere. The list goes in the message itself. */
function opener(reply: string, name: string) {
  const kept = reply.split(/(?<=[.!?])\s+/).filter(s => !/left (you )?(some |a few )?notes|(submission|author) page|open it\b/i.test(s)).join(' ').trim()
  return kept || `Hi ${name}, thank you for your work on this.`
}

/** True when the editor has written to the writer since these points were made, so they are not sent again. */
function alreadyWritten(row: Submission) {
  const since = row.suggestion?.at || row.reviewedAt || ''
  return (row.timeline || []).some(t => t.kind === 'message' && t.by === 'editor' && t.at > since)
}

/**
 * What is still to ask the writer. A review of a submission or a new version is a fresh read of the text,
 * so only its own points count. After an answer or a message, it is what is still open and unanswered,
 * plus anything new. Nothing the writer has answered is listed.
 */
function outstanding(row: Submission) {
  const sug = row.suggestion
  const qa = row.qa || []
  const done = new Set([
    ...qa.filter(q => q.answer || q.resolvedAt).map(q => q.text),
    ...(sug?.items || []).filter(i => i.status === 'addressed').map(i => qa.find(q => q.id === i.id)?.text),
  ])
  const open = (asked: boolean) => qa.filter(q => !!q.askedAt === asked).map(q => q.text)
  const points = !sug
    ? [...open(false), ...[...(row.changes || []), ...(row.questions || [])].filter(t => !qa.some(q => q.text === t))]
    : sug.trigger === 'review' || sug.trigger === 'version'
      ? sug.newItems.map(i => i.text)
      : [...open(true), ...sug.newItems.map(i => i.text)]
  return Array.from(new Set(points.filter(t => !done.has(t))))
}

export default function SubmissionNextAction({ row, busy, reminder, onHandToWriter, onReply, onApproveAndTell, onHandOff, onDownloadPatch }: Props) {
  const name = firstName(row)
  const who = name === 'there' ? 'the writer' : name
  const review = row.review || ''
  const version = Number(row.version || 1)
  const sug = row.suggestion || null
  const written = alreadyWritten(row)
  // Points already sent still decide whether this is an approval; they are just not listed again.
  const open = outstanding(row)
  const items = written ? [] : open
  const approving = sug ? sug.action !== 'follow-up' : row.recommendation === 'approve' && !open.length

  const approval = sug?.action === 'approve' && sug.reply ? opener(sug.reply, name) : `Hi ${name}, your piece is approved. Thank you for your work on it.`
  // An approving reply must not open a request for changes.
  const changes = `${opener(sug?.action === 'follow-up' && !written ? sug.reply : '', name)}${items.length ? `\n\nPlease look at these:\n${items.map((t, i) => `${i + 1}. ${t}`).join('\n')}` : ''}\n\nThank you`

  const [override, setOverride] = useState<'approve' | 'ask' | null>(null)
  const mode = override || (approving ? 'approve' : 'ask')
  const [typed, setTyped] = useState<string | null>(null)
  const hintId = useId()
  const text = typed ?? (mode === 'approve' ? approval : changes)
  const swap = (to: 'approve' | 'ask') => { setOverride(to); setTyped(null) }

  // A bare thank you asks the writer for nothing, so it is not sent until there is something to say.
  const nothingToAsk = typed === null && !items.length && !(sug?.action === 'follow-up' && sug.reply && !written)

  const talk = (row.timeline || []).filter(t => ['message', 'answer', 'version'].includes(t.kind))
  const replied = talk.length > 0 && talk[talk.length - 1].by === 'writer'
  const needsReviewer = !!row.reviewer && row.reviewerDecision !== 'approved'
  const reviewed = !!row.reviewNotes && Number(row.reviewedVersion) === version
  // The review's own summary, and a political flag if it raised one, so the choice is not made blind.
  const lines = reviewed ? String(row.reviewNotes).split('\n').filter(Boolean) : []
  const why = sug && ['answer', 'message'].includes(sug.trigger) ? sug.summary : lines[1] || ''
  const flag = lines.find(l => l.startsWith('POLITICAL'))

  const compose = (send: (t: string) => void) => (
    <div className="space-y-2">
      {why && <p className={note}>{why}</p>}
      {flag && <p className="text-[13px] text-amber-800">{flag}</p>}
      <label className="block">
        <span className="sr-only">Message to {who}</span>
        <textarea rows={12} value={text} onChange={e => setTyped(e.target.value)} aria-describedby={hintId} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-gold" />
      </label>
      <div id={hintId}>
        {text.length > MAX && <p className="text-[13px] text-red-700">This is {text.length - MAX} characters too long. Cut it before sending.</p>}
        {mode === 'ask' && nothingToAsk && <p className={note}>{written ? 'You have already written to them since this review. Type only what is new.' : 'Write what needs to change, then send.'}</p>}
      </div>
      <div className="flex flex-wrap gap-3 items-center">
        {mode === 'approve'
          ? <button onClick={() => onApproveAndTell(text.trim())} disabled={busy || needsReviewer || !text.trim() || text.length > MAX} className={primary}>Approve and send to {who}</button>
          : <button onClick={() => send(text.trim())} disabled={busy || nothingToAsk || !text.trim() || text.length > MAX} className={primary}>Send to {who}</button>}
        {mode === 'approve'
          ? <button onClick={() => swap('ask')} className={link}>Ask for changes instead</button>
          : <button onClick={() => swap('approve')} className={link}>Approve instead</button>}
      </div>
    </div>
  )

  let step = mode === 'approve' ? 4 : 1
  // "move-on" means the writer finished a round that has not been read yet, so say so before the approve button.
  const unread = sug?.action === 'move-on'
  let title = mode === 'approve' ? (unread ? `Your action: read what ${who} sent, then approve` : `Your action: approve and tell ${who}`) : `Your action: send this to ${who}`
  let yours = true
  let body: React.ReactNode

  if (review === 'handed-off') {
    step = 5; yours = false; title = 'Handed off'
    body = <p className={note}>Nothing more to do here. The &quot;it is live&quot; email is under Other options.</p>
  } else if (review === 'approved') {
    step = 5; title = 'Your action: publish'
    body = (
      <div className="flex flex-wrap gap-3 items-center">
        {row.research && <button onClick={onDownloadPatch} disabled={busy} className={link}>Download release patch</button>}
        <button onClick={onHandOff} disabled={busy || needsReviewer} className={primary}>Hand off</button>
      </div>
    )
  } else if (review === 'changes-requested' && !replied) {
    step = 2; yours = !!reminder; title = reminder ? `Your action: remind ${who}` : `Waiting on ${who}`
    body = reminder || <p className={note}>Nothing for you to do. This card comes back to you when {who} replies or sends a new version.</p>
  } else if (review === 'submitted' && !reviewed) {
    step = version > 1 ? 3 : 1; yours = false; title = 'The review is running'
    body = <p className={note}>Nothing for you to do. It runs every hour, and the message will be written here.</p>
  } else if (review === 'changes-requested') {
    step = 3; title = `Your action: answer ${who}`
    body = (
      <div className="space-y-2">
        <p className="whitespace-pre-wrap text-[13px] rounded-lg border border-emerald-200 bg-emerald-50 p-2">{talk[talk.length - 1].text}</p>
        {row.analysisPending && !sug
          ? <p className={note}>The reply is still being written. It is tried again within the hour.</p>
          : compose(onReply)}
      </div>
    )
  } else {
    if (version > 1 && mode === 'ask') step = 3
    body = compose(onHandToWriter)
  }

  return (
    <section aria-label="Next step" className="space-y-3">
      <ol className="flex flex-wrap gap-1.5 font-mono text-[11px]">
        {STEPS.map((s, i) => <li key={s} aria-current={i + 1 === step ? 'step' : undefined} className={`rounded-lg px-2 py-1 ${i + 1 === step ? 'bg-navy text-white font-semibold' : 'text-slate-500'}`}>{i + 1} {s}</li>)}
      </ol>
      <div className={`rounded-lg border-2 p-3 space-y-3 ${yours ? 'border-navy' : 'border-slate-200 bg-slate-50'}`}>
        <h4 className="font-semibold text-navy text-[14px]">{title}</h4>
        {needsReviewer && yours && <p className={note}>Approving waits for {row.reviewer} to approve first.</p>}
        {body}
      </div>
    </section>
  )
}
