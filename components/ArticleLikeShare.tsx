'use client'

/**
 * Like button and share links under an article. No account, no cookie and no
 * third-party script. The browser remembers liked articles in localStorage.
 * Share links are ordinary links, so nothing loads from another site until the
 * reader chooses one.
 */

import { useEffect, useState } from 'react'
import { Heart } from 'lucide-react'

const STORE = 'odipa-liked-articles'

function readLiked(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) || '[]')
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

export default function ArticleLikeShare({ slug, title }: { slug: string; title: string }) {
  const [count, setCount] = useState<number | null>(null)
  const [liked, setLiked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    setLiked(readLiked().includes(slug))
    fetch(`/api/article-like?slug=${encodeURIComponent(slug)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d) setCount(d.count) })
      .catch(() => {})
  }, [slug])

  const toggle = async () => {
    setBusy(true); setNote('')
    try {
      const res = await fetch('/api/article-like', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug, unlike: liked }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error)
      setCount(data.count)
      setLiked(!liked)
      try {
        const others = readLiked().filter(s => s !== slug)
        localStorage.setItem(STORE, JSON.stringify(liked ? others : [...others, slug]))
      } catch { /* storage is blocked, the like still counts */ }
    } catch (e) {
      setNote((e as Error).message || 'Likes are not available right now.')
    } finally { setBusy(false) }
  }

  const url = `https://www.odipa.org/articles?a=${encodeURIComponent(slug)}`
  const shares = [
    { name: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}` },
    { name: 'X', href: `https://x.com/intent/post?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}` },
    { name: 'Bluesky', href: `https://bsky.app/intent/compose?text=${encodeURIComponent(`${title} ${url}`)}` },
  ]
  const link = 'text-[13px] text-navy underline decoration-gold underline-offset-2 hover:text-gold'

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setNote('Link copied.') } catch { setNote(`Copy this link: ${url}`) }
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="button" onClick={toggle} disabled={busy} aria-pressed={liked}
          className={`inline-flex items-center gap-2 text-[14px] font-semibold px-4 py-2 rounded-lg border focus:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:opacity-60 ${liked ? 'bg-navy text-white border-navy' : 'text-navy border-slate-300 hover:border-navy'}`}>
          <Heart size={16} aria-hidden="true" fill={liked ? 'currentColor' : 'none'} />
          Like
          {count !== null && <span className="font-mono text-[12px]">{count}<span className="sr-only"> {count === 1 ? 'like' : 'likes'}</span></span>}
        </button>
        <div className="flex flex-wrap items-center gap-4 ml-auto">
          <span className="font-mono text-[11px] uppercase tracking-[2px] text-slate-500">Share</span>
          {shares.map(s => (
            <a key={s.name} href={s.href} target="_blank" rel="noopener noreferrer" className={link}>{s.name}<span className="sr-only"> (opens in a new tab)</span></a>
          ))}
          <a href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}`} className={link}>Email</a>
          <button type="button" onClick={copy} className={link}>Copy link</button>
        </div>
      </div>
      <p role="status" aria-live="polite" className={note ? 'text-[13px] text-slate-600 mt-3 break-all' : 'sr-only'}>{note}</p>
    </div>
  )
}
