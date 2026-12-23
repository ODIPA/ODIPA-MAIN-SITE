'use client'

/**
 * Board application review, shown on a board card in the Inquiry Pipeline.
 * A fixed checklist, a note per item, overall notes and a decision. Saving a
 * finished review with the decision Ready for a call moves the card to the
 * Ready for call column. A call can only be booked from there.
 *
 * The checklist ids and labels here must match api/_shared/boardReview.js.
 * A test reads this file to keep the two in step.
 */

import { useState } from 'react'
import { ADMIN_HEADERS } from '@/lib/adminSession'

export type BoardReview = {
  checks: Record<string, string>
  checkNotes: Record<string, string>
  notes: string
  decision: string
  savedAt: number
  gaps: string[]
  problem: string
}

const CHECKS: { id: string; label: string; hint: string }[] = [
  { id: 'identity',   label: 'Identity checked',      hint: 'Name, email and LinkedIn match the same real person.' },
  { id: 'cv',         label: 'CV or resume received', hint: 'The form does not collect one, so ask for it by email.' },
  { id: 'seat',       label: 'Fit for the seat',      hint: 'Their background matches the seat they applied for.' },
  { id: 'experience', label: 'Experience confirmed',  hint: 'The experience they describe is backed by the CV or LinkedIn.' },
  { id: 'commitment', label: 'Time commitment fits',  hint: 'They can give the time an unpaid board seat needs.' },
  { id: 'conflicts',  label: 'Conflicts reviewed',    hint: 'No conflict of interest, or one that can be managed and is written down.' },
  { id: 'references', label: 'References checked',    hint: 'References given, and contacted if needed.' },
]

const ANSWERS = [
  { value: '',        label: 'Not reviewed' },
  { value: 'ok',      label: 'Checked, fine' },
  { value: 'concern', label: 'Concern' },
  { value: 'missing', label: 'Missing, asked for it' },
  { value: 'na',      label: 'Not needed' },
]

const DECISIONS = [
  { value: '',        label: 'Not decided' },
  { value: 'ready',   label: 'Ready for a call' },
  { value: 'hold',    label: 'On hold' },
  { value: 'decline', label: 'Decline' },
]

const ANSWER_TONE: Record<string, string> = {
  ok: 'border-emerald-300 bg-emerald-50',
  concern: 'border-amber-300 bg-amber-50',
  missing: 'border-red-300 bg-red-50',
  na: 'border-slate-200 bg-slate-50',
}

type Props = {
  inquiryId: string
  review: BoardReview | null
  onSaved: (review: BoardReview, status: string) => void
  setNotice: (msg: string) => void
}

export default function BoardReviewPanel({ inquiryId, review, onSaved, setNotice }: Props) {
  const [checks, setChecks] = useState<Record<string, string>>(review?.checks || {})
  const [checkNotes, setCheckNotes] = useState<Record<string, string>>(review?.checkNotes || {})
  const [notes, setNotes] = useState(review?.notes || '')
  const [decision, setDecision] = useState(review?.decision || '')
  const [saving, setSaving] = useState(false)

  const answered = CHECKS.filter(c => checks[c.id]).length

  const save = async () => {
    setSaving(true); setNotice('')
    try {
      const body = { id: inquiryId, action: 'board-review', review: { checks, checkNotes, notes, decision } }
      const res = await fetch('/api/inquiries-act', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...ADMIN_HEADERS },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setNotice(data.error || 'Could not save the review'); return }
      const saved: BoardReview = {
        checks, checkNotes, notes, decision,
        savedAt: data.savedAt || Date.now(),
        // Mirror applicationGaps on the server: the CV gap goes once the CV item
        // is marked fine or not needed, without waiting for a reload.
        gaps: (review?.gaps || []).filter(g =>
          !(g.startsWith('CV or resume') && (checks.cv === 'ok' || checks.cv === 'na'))),
        problem: data.problem || '',
      }
      onSaved(saved, data.status)
      setNotice(data.status === 'ready-call'
        ? 'Review saved. The application is ready for a call.'
        : `Review saved.${data.problem ? ` ${data.problem}` : ''}`)
    } catch { setNotice('Could not save the review') }
    finally { setSaving(false) }
  }

  const gaps = review?.gaps || []

  return (
    <div className="mt-5 border-t border-slate-200 pt-4">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h3 className="font-semibold text-navy text-[15px]">Board review</h3>
        <span className="text-xs text-slate-400">{answered} of {CHECKS.length} checked</span>
        {review?.savedAt ? <span className="text-xs text-slate-400 ml-auto">Last saved {new Date(review.savedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span> : null}
      </div>
      <p className="text-xs text-slate-500 mb-3">Finish this before booking a call. A call can only be booked once every item is answered, nothing is still missing, each concern has a note, and the decision is Ready for a call.</p>

      {gaps.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-3">
          <p className="text-xs font-semibold text-amber-800 mb-1">Not in the application</p>
          <ul className="text-xs text-amber-900 list-disc pl-4 space-y-0.5">
            {gaps.map(g => <li key={g}>{g}</li>)}
          </ul>
        </div>
      )}

      <div className="space-y-2">
        {CHECKS.map(c => (
          <div key={c.id} className={`rounded-lg border p-2.5 ${ANSWER_TONE[checks[c.id]] || 'border-slate-200 bg-white'}`}>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor={`br-${inquiryId}-${c.id}`} className="text-sm font-medium text-navy">{c.label}</label>
              <select id={`br-${inquiryId}-${c.id}`} value={checks[c.id] || ''}
                onChange={e => setChecks(p => ({ ...p, [c.id]: e.target.value }))}
                className="ml-auto border border-slate-300 rounded-lg px-2 py-1 text-sm text-navy bg-white">
                {ANSWERS.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">{c.hint}</p>
            {(checks[c.id] === 'concern' || checks[c.id] === 'missing' || checkNotes[c.id]) && (
              <input aria-label={`Note for ${c.label}`} value={checkNotes[c.id] || ''} maxLength={500}
                placeholder={checks[c.id] === 'concern' ? 'What is the concern? (needed)' : 'Note'}
                onChange={e => setCheckNotes(p => ({ ...p, [c.id]: e.target.value }))}
                className="mt-1.5 w-full border border-slate-300 rounded-lg px-2 py-1 text-sm" />
            )}
          </div>
        ))}
      </div>

      <label htmlFor={`br-${inquiryId}-notes`} className="block text-xs text-slate-500 mt-3 mb-1">Review notes</label>
      <textarea id={`br-${inquiryId}-notes`} value={notes} rows={4} maxLength={4000}
        onChange={e => setNotes(e.target.value)}
        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm leading-relaxed" />

      <div className="flex flex-wrap items-center gap-2 mt-3">
        <label htmlFor={`br-${inquiryId}-decision`} className="text-xs text-slate-500">Decision</label>
        <select id={`br-${inquiryId}-decision`} value={decision} onChange={e => setDecision(e.target.value)}
          className="border border-slate-300 rounded-lg px-2 py-2 text-sm text-navy bg-white">
          {DECISIONS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
        <button onClick={save} disabled={saving}
          className="bg-navy text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">
          {saving ? 'Saving…' : 'Save review'}
        </button>
      </div>
      {review?.problem && <p className="text-xs text-slate-500 mt-2">Before a call: {review.problem}</p>}
    </div>
  )
}
