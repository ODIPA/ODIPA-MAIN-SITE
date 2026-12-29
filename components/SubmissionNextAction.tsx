'use client'

/**
 * The one thing that needs doing on a volunteer submission right now, or a plain
 * "nothing for you to do". Every other control sits under "Other options".
 */

import { useState } from 'react'
import type { Submission } from './SubmissionReviewPanel'

type Props = {
  row: Submission
  busy: boolean
  points: string[]
  reminder: React.ReactNode
  onHandToWriter: (text: string) => void
  onReply: (text: string) => void
  onApprove: () => void
  onHandOff: () => void
  onDownloadPatch: () => void
}

const STEPS = ['Ask for changes', 'Writer revises', 'Check edits', 'Approve', 'Publish']
const primary = 'font-mono text-[12px] font-semibold px-4 py-2.5 rounded-lg bg-navy text-white disabled:opacity-40'
const link = 'text-[13px] underline text-navy disabled:opacity-40'
const note = 'text-[13px] text-slate-600'

export default function SubmissionNextAction({ row, busy, points, reminder, onHandToWriter, onReply, onApprove, onHandOff, onDownloadPatch }: Props) {
  const name = (row.author || '').trim().split(/\s+/)[0] || 'the writer'
  const review = row.review || ''
  const version = Number(row.version || 1)
  const greeting = `Hi ${name === 'the writer' ? 'there' : name}, thank you for your work on this. Here is what I need before it can move on:`
  const [text, setText] = useState(`${greeting}\n\n\n\nThank you`)
  const [askAnyway, setAskAnyway] = useState(false)

  const talk = (row.timeline || []).filter(t => ['message', 'answer', 'version'].includes(t.kind))
  const replied = talk.length > 0 && talk[talk.length - 1].by === 'writer'
  const needsReviewer = !!row.reviewer && row.reviewerDecision !== 'approved'

  const toggle = (point: string, on: boolean) => setText(t => {
    const line = `- ${point}`
    if (!on) return t.replace(`${line}\n`, '')
    const end = t.lastIndexOf('\n\nThank you')
    return end < 0 ? `${t.trimEnd()}\n${line}\n` : `${t.slice(0, end).trimEnd()}\n${line}\n${t.slice(end)}`
  })
  // Sending the untouched template would ask the writer for nothing.
  const empty = !text.replace(greeting, '').replace('Thank you', '').trim()

  const messageBox = (label: string, button: string, send: (t: string) => void) => (
    <div className="space-y-2">
      <label className="block">
        <span className="sr-only">{label}</span>
        <textarea rows={9} maxLength={3000} value={text} onChange={e => setText(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-gold" />
      </label>
      {points.length > 0 && (
        <details>
          <summary className="cursor-pointer text-[13px] text-navy">Add points from the automatic review ({points.length})</summary>
          <div className="mt-2 space-y-1">
            {points.map(p => (
              <label key={p} className={`${note} flex gap-2 items-start`}>
                <input type="checkbox" className="mt-1" checked={text.includes(`- ${p}\n`)} onChange={e => toggle(p, e.target.checked)} />
                <span>{p}</span>
              </label>
            ))}
          </div>
        </details>
      )}
      <button onClick={() => send(text.trim())} disabled={busy || empty || !text.trim()} className={primary}>{button}</button>
      <p className={note}>{name} sees this on their page and gets a short email.</p>
    </div>
  )
  const approveLink = <button onClick={onApprove} disabled={busy || needsReviewer} className={link}>Nothing to change? Approve it</button>

  let step = 1
  let title = `Your action: tell ${name} what to change`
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
    step = 2; yours = !!reminder; title = reminder ? `Your action: remind ${name}` : `Waiting on ${name}`
    body = reminder || <p className={note}>Nothing for you to do. This card comes back to you when {name} replies or sends a new version.</p>
  } else if (review === 'changes-requested') {
    step = 3; title = `Your action: read ${name}'s reply`
    body = (
      <div className="space-y-2">
        <p className="whitespace-pre-wrap text-[13px] rounded-lg border border-emerald-200 bg-emerald-50 p-2">{talk[talk.length - 1].text}</p>
        {messageBox(`Reply to ${name}`, `Send reply to ${name}`, onReply)}
        {approveLink}
      </div>
    )
  } else {
    const approveFirst = row.recommendation === 'approve' && !askAnyway
    if (version > 1) { step = 3; title = `Your action: check ${name}'s new version` }
    if (approveFirst) { step = 4; title = 'Your action: approve' }
    body = approveFirst ? (
      <div className="flex flex-wrap gap-3 items-center">
        <button onClick={onApprove} disabled={busy || needsReviewer} className={primary}>Approve</button>
        <button onClick={() => setAskAnyway(true)} className={link}>Ask {name} for changes instead</button>
      </div>
    ) : (
      <div className="space-y-2">
        {messageBox(`Message to ${name}`, `Send and hand to ${name}`, onHandToWriter)}
        {approveLink}
      </div>
    )
  }

  return (
    <section aria-label="Next step" className="space-y-3">
      <ol className="flex flex-wrap gap-1.5 font-mono text-[11px]">
        {STEPS.map((s, i) => <li key={s} aria-current={i + 1 === step ? 'step' : undefined} className={`rounded-lg px-2 py-1 ${i + 1 === step ? 'bg-navy text-white font-semibold' : 'text-slate-500'}`}>{i + 1} {s}</li>)}
      </ol>
      <div className={`rounded-lg border-2 p-3 space-y-3 ${yours ? 'border-navy' : 'border-slate-200 bg-slate-50'}`}>
        <h4 className="font-semibold text-navy text-[14px]">{title}</h4>
        {needsReviewer && yours && step >= 4 && <p className={note}>Waiting on {row.reviewer} to approve first.</p>}
        {body}
      </div>
    </section>
  )
}
