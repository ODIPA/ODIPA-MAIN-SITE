'use client'

/**
 * Post buttons for the Articles and Newsletter admins. Each button posts one text to one ODIPA
 * account after a confirmation. The Instagram picture is a title card drawn here
 * in the browser with system fonts, so nothing is loaded from other sites.
 */

import { useEffect, useState } from 'react'

export type SocialRecord = Record<string, { at: string; unsure: boolean }>

type Platform = 'bluesky' | 'linkedin' | 'x' | 'instagram'
const NAMES: Record<Platform, string> = { bluesky: 'Bluesky', linkedin: 'LinkedIn', x: 'X', instagram: 'Instagram' }

/** A 1080 square card with the title, as a JPEG data URL. */
function drawCard(title: string, footer: string) {
  const size = 1080, pad = 96
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')
  if (!c) return ''
  c.fillStyle = '#0B1F3A'; c.fillRect(0, 0, size, size)
  c.fillStyle = '#B98A2E'; c.fillRect(pad, pad, 120, 10)
  c.textBaseline = 'top'
  c.font = '600 34px Arial, sans-serif'; c.fillText('ODIPA', pad, pad + 44)

  const wrap = () => {
    const lines: string[] = []
    let line = ''
    for (const word of title.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word
      if (line && c.measureText(next).width > size - pad * 2) { lines.push(line); line = word } else line = next
    }
    return [...lines, line]
  }
  let font = 88, lines: string[] = []
  do { c.font = `700 ${font}px Georgia, serif`; lines = wrap(); font -= 4 } while (lines.length * font * 1.25 > 640 && font > 36)
  c.fillStyle = '#FFFFFF'
  lines.forEach((l, i) => c.fillText(l, pad, 260 + i * (font + 4) * 1.25, size - pad * 2))
  c.fillStyle = '#B98A2E'; c.font = '600 34px Arial, sans-serif'
  c.fillText(footer, pad, size - pad - 34)
  return canvas.toDataURL('image/jpeg', 0.9)
}

export default function SocialPublish({ endpoint, target, noun, cardFooter, unpublishedNote, title, published, linkedin, short, record, call, onPosted, setMsg }: {
  endpoint: string                 // the admin API that posts
  target: Record<string, string>   // what is being posted, such as { slug } or { month }
  noun: string; cardFooter: string; unpublishedNote: string
  title: string; published: boolean; linkedin: string; short: string; record: SocialRecord
  call: (path: string, init?: { method?: string; body?: object }) => Promise<any>
  onPosted: () => Promise<void>
  setMsg: (m: string) => void
}) {
  const [configured, setConfigured] = useState<Record<string, boolean> | null>(null)
  const [caption, setCaption] = useState<string | null>(null)
  const [card, setCard] = useState('')
  const [posting, setPosting] = useState('')

  useEffect(() => {
    call(endpoint).then(d => setConfigured(d.configured)).catch(e => setMsg((e as Error).message))
    // Asked once when the posts first appear.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { setCard(drawCard(title, cardFooter)) }, [title, cardFooter])

  const igText = caption ?? linkedin
  const texts: Record<Platform, string> = { bluesky: short, linkedin, x: short, instagram: igText }

  async function post(platform: Platform) {
    const before = record[platform]
    const again = !!before?.at
    const warning = !again ? '' : before.unsure ? `An earlier try may or may not have posted. Check the ${NAMES[platform]} account first.\n\n` : `This ${noun} was already posted to ${NAMES[platform]}.\n\n`
    if (!window.confirm(`${warning}Post this to ODIPA's ${NAMES[platform]} account now?\n\n${texts[platform]}`)) return
    setPosting(platform); setMsg(`Posting to ${NAMES[platform]}. Keep this page open.`)
    try {
      await call(endpoint, { method: 'POST', body: { ...target, platform, text: texts[platform], again, image: platform === 'instagram' ? card : undefined } })
      setMsg(`Posted to ${NAMES[platform]}.`)
    } catch (e) {
      setMsg((e as Error).message || `Posting to ${NAMES[platform]} failed.`)
    }
    try { await onPosted() } catch { /* the list refreshes on the next load */ }
    setPosting('')
  }

  const button = (platform: Platform) => {
    const done = record[platform]
    return (
      <div key={platform} className="flex flex-col items-start gap-1">
        <button type="button" onClick={() => post(platform)} aria-describedby={`post-${platform}-state`} disabled={!published || !!posting || !configured?.[platform]}
          className="font-mono text-[12px] font-semibold px-4 py-2.5 rounded-lg bg-navy text-white disabled:opacity-40 hover:opacity-90 transition-opacity">
          {posting === platform ? 'Posting…' : `Post to ${NAMES[platform]}`}
        </button>
        <span id={`post-${platform}-state`} className="text-[11px] text-slate-500">
          {configured && !configured[platform] ? 'Not set up yet'
            : done?.at ? (done.unsure ? 'Unconfirmed, check the account' : `Posted ${new Date(done.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`)
            : ''}
        </span>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="p-ig" className="font-mono text-[10px] uppercase tracking-[2px] text-slate-500 block mb-1.5">Instagram caption</label>
          <textarea id="p-ig" aria-describedby="p-ig-note" value={igText} onChange={e => setCaption(e.target.value)} rows={10}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-gold" />
          <p id="p-ig-note" className="text-[11px] text-slate-500 mt-1">Links in Instagram captions cannot be clicked.</p>
        </div>
        <div>
          <span className="font-mono text-[10px] uppercase tracking-[2px] text-slate-500 block mb-1.5">Instagram picture</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {card && <img src={card} alt={`Title card reading: ${title}`} className="w-full max-w-[260px] rounded-lg border border-slate-200" />}
        </div>
      </div>
      {!published && <p className="text-[13px] text-amber-800">{unpublishedNote}</p>}
      <div className="flex flex-wrap items-start gap-3">
        {(['linkedin', 'x', 'bluesky', 'instagram'] as Platform[]).map(button)}
      </div>
    </div>
  )
}
