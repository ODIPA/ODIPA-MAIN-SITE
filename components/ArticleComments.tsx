'use client'

/**
 * Comments under an article. No account, email or cookie. A new comment is
 * screened and then waits for an admin, so it does not appear straight away.
 * Text is shown as plain text, never as HTML.
 */

import { useEffect, useState } from 'react'
import TrapField from '@/components/TrapField'
import { useSignupChallenge } from '@/components/useSignupChallenge'

type Comment = { id: string; name: string; text: string; createdAt: string }

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
const field = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-gold'
const label = 'text-[13px] font-semibold text-navy block mb-1.5'

export default function ArticleComments({ slug }: { slug: string }) {
  const [comments, setComments] = useState<Comment[] | null>(null)
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [trap, setTrap] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null)
  const { start, take } = useSignupChallenge()

  useEffect(() => {
    fetch(`/api/article-comments?slug=${encodeURIComponent(slug)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d) setComments(d.comments) })
      .catch(() => {})
  }, [slug])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setNote({ text: 'Checking your comment…', ok: true })
    try {
      const challenge = await take()
      const res = await fetch('/api/article-comments', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, name, text, challenge, odipa_ref_note: trap }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Your comment could not be sent. Please try again.')
      setText('')
      setNote({ text: data.message, ok: true })
    } catch (err) {
      setNote({ text: (err as Error).message, ok: false })
    } finally { setBusy(false) }
  }

  return (
    <section aria-labelledby="comments-heading" className="bg-white rounded-xl border border-slate-200 p-6 md:p-8">
      <h2 id="comments-heading" className="font-display text-xl font-bold text-navy mb-4">Comments{comments && comments.length > 0 ? ` (${comments.length})` : ''}</h2>
      {comments && comments.length === 0 && <p className="text-[14px] text-slate-500">No comments yet.</p>}
      {comments && comments.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {comments.map(c => (
            <li key={c.id} className="py-4 first:pt-0">
              <p className="text-[13px] text-slate-500 mb-1"><span className="font-semibold text-navy">{c.name || 'A reader'}</span> · {fmt(c.createdAt)}</p>
              <p className="text-[15px] text-slate-700 leading-relaxed whitespace-pre-wrap break-words">{c.text}</p>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={send} onFocus={start} className="border-t border-slate-200 mt-5 pt-5 space-y-4">
        <details className="text-[13px] text-slate-600">
          <summary className="cursor-pointer font-semibold text-navy">Comment rules</summary>
          <ul className="list-disc pl-5 mt-2 space-y-1">
            <li>Be respectful. It is fine to disagree with an article.</li>
            <li>No insults, derogatory language, harassment or hate.</li>
            <li>No political attacks, and no campaigning for or against parties, candidates or officials.</li>
            <li>No links, ads, or private details about yourself or anyone else.</li>
            <li>You must be 13 or older to comment.</li>
          </ul>
        </details>
        <div>
          <label htmlFor="c-name" className={label}>Name (optional, shown with your comment)</label>
          <input id="c-name" value={name} onChange={e => setName(e.target.value)} maxLength={60} autoComplete="off" className={field} />
        </div>
        <div>
          <label htmlFor="c-text" className={label}>Comment</label>
          <textarea id="c-text" value={text} onChange={e => setText(e.target.value)} maxLength={1500} rows={4} required aria-describedby="c-help" className={field} />
          <p id="c-help" className="text-[12px] text-slate-500 mt-1">Your comment is screened automatically, using an outside AI service, and then reviewed by our team before it appears. <a href="/privacy-policy" className="underline">Privacy Policy</a></p>
        </div>
        <TrapField value={trap} onChange={setTrap} />
        <button type="submit" disabled={busy || text.trim().length < 2} className="text-[14px] font-semibold px-5 py-2.5 rounded-lg bg-navy text-white disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold">{busy ? 'Sending…' : 'Send comment'}</button>
        <p role="status" aria-live="polite" className={note ? `text-[13px] ${note.ok ? 'text-slate-700' : 'text-red-700'}` : 'sr-only'}>{note?.text}</p>
      </form>
    </section>
  )
}
