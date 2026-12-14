'use client'

/** Waiting and approved article comments, inside the Articles Dashboard. */

import { useEffect, useState } from 'react'

type Item = { id: string; slug: string; name: string; text: string; status: 'pending' | 'approved'; screened: boolean; createdAt: string }
type Call = (path: string, init?: { method?: string; body?: object }) => Promise<any>

const btn = 'font-mono text-[12px] font-semibold px-3 py-1.5 rounded-lg disabled:opacity-40 hover:opacity-90'
const fmt = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export default function CommentModerationPanel({ call, setMsg }: { call: Call; setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try { await fn() } catch (e) { setMsg((e as Error).message || 'Something went wrong.') } finally { setBusy(false) }
  }
  const load = () => run(async () => setItems((await call('/api/article-comments?all=1')).comments))
  useEffect(() => { load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const act = (action: 'approve' | 'delete', c: Item) => run(async () => {
    if (action === 'delete' && !window.confirm('Delete this comment for good? This cannot be undone.')) return
    await call('/api/article-comments', { method: 'POST', body: { action, id: c.id } })
    setItems((await call('/api/article-comments?all=1')).comments)
    setMsg(action === 'approve' ? 'Approved. The comment is now public.' : 'Comment deleted.')
  })

  const waiting = items?.filter(c => c.status === 'pending') || []
  const approved = items?.filter(c => c.status === 'approved').reverse() || []

  const row = (c: Item) => (
    <li key={c.id} className="py-3 space-y-1.5">
      <p className="font-mono text-[11px] text-slate-500">
        {c.name || 'No name'} · {fmt(c.createdAt)} · <a href={`/articles?a=${encodeURIComponent(c.slug)}`} target="_blank" rel="noopener noreferrer" className="underline">{c.slug}<span className="sr-only"> (opens in a new tab)</span></a>
        {c.status === 'pending' && !c.screened && <span className="ml-2 px-2 py-0.5 rounded bg-amber-100 text-amber-800">Not screened, read carefully</span>}
      </p>
      <p className="text-[14px] text-slate-700 whitespace-pre-wrap break-words">{c.text}</p>
      <div className="flex gap-2">
        {c.status === 'pending' && <button type="button" onClick={() => act('approve', c)} disabled={busy} aria-label={`Approve comment from ${c.name || 'no name'} on ${c.slug}`} className={`${btn} bg-navy text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-gold`}>Approve</button>}
        <button type="button" onClick={() => act('delete', c)} disabled={busy} aria-label={`${c.status === 'pending' ? 'Reject' : 'Delete'} comment from ${c.name || 'no name'} on ${c.slug}`} className={`${btn} border border-red-300 text-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold`}>{c.status === 'pending' ? 'Reject' : 'Delete'}</button>
      </div>
    </li>
  )

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5">
      <div className="flex items-center gap-3 mb-2">
        <h2 className="font-display text-xl font-bold text-navy mr-auto">Comments{items ? `, ${waiting.length} waiting` : ''}</h2>
        <button type="button" onClick={load} disabled={busy} className={`${btn} border border-navy text-navy focus:outline-none focus-visible:ring-2 focus-visible:ring-gold`}>Refresh comments</button>
      </div>
      <p className="text-[12px] text-slate-500 mb-2">Reject anything derogatory or politically attacking, even if the automatic screen let it through. Rejected comments are deleted.</p>
      {items && waiting.length === 0 && <p className="text-[14px] text-slate-500">Nothing is waiting.</p>}
      <ul className="divide-y divide-slate-100">{waiting.map(row)}</ul>
      {approved.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[13px] font-semibold text-navy">Approved comments ({approved.length})</summary>
          <ul className="divide-y divide-slate-100">{approved.map(row)}</ul>
        </details>
      )}
    </div>
  )
}
