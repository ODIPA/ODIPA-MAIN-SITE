'use client'

/**
 * ODIPA Newsletter Admin Dashboard
 * Stats plus the Monthly Digest composer. Only a signed-in ODIPA
 * admin can use it (see AdminGate). AI drafts via server side
 * web search, a human reviews every item, and only the send buttons mail
 * anything. Aggregate counts only, no per subscriber telemetry.
 */

import { useState, useEffect } from 'react'
import SocialPublish, { SocialRecord } from './SocialPublish'
import { ADMIN_HEADERS } from '@/lib/adminSession'

type Item = { title: string; summary: string; url: string }
type Issue = { id?: string; subject: string; sent: number; failed: number; sentAt: string; remaining?: number; status?: 'sending' | 'incomplete' | 'complete' | string }
type Stats = {
  generatedAt: string
  totals: { pending: number; confirmed: number; unsubscribed: number; allTimeSignups: number }
  rates: { confirmationRate: number; unsubscribeRate: number }
  last30Days: { signups: number; confirmed: number; unsubscribed: number }
  signupsByMonth: Record<string, number>
  confirmedByMonth: Record<string, number>
  sources: Record<string, number>
  volunteers?: { total: number; confirmed: number; pending: number; unsubscribed: number; notSubscribed: number }
  members?: { confirmed: number; pending: number; unsubscribed: number; total: number; newLast30Days: number; newsletterOnlyConfirmed: number }
  issues?: Issue[]
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function realItems(items: Item[]) {
  return items.filter(i => i.title.trim() && i.summary.trim())
}

function assembleHtml(month: string, sections: { heading: string; items: Item[] }[]) {
  let html = `<p style="font-size:14px;color:#667">Your ${esc(month)} roundup of what happened in digital privacy and what to do about it.</p>`
  for (const sec of sections) {
    const items = realItems(sec.items)
    if (items.length === 0) continue
    html += `<h2 style="color:#0B1F3A;font-size:19px;border-bottom:2px solid #B98A2E;padding-bottom:6px;margin-top:28px">${esc(sec.heading)}</h2>`
    for (const it of items) {
      html += `<h3 style="color:#0B1F3A;font-size:15px;margin:16px 0 4px">${esc(it.title)}</h3>`
      html += `<p style="font-size:14px;line-height:1.7;color:#1C2536;margin:0">${esc(it.summary)}`
      if (it.url) html += ` <a href="${esc(it.url)}" style="color:#B98A2E">Source</a>`
      html += `</p>`
    }
  }
  return html
}

const DIGEST_SUBJECT = /^ODIPA Privacy Monthly Digest, (\w+) (\d{4})$/
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// Reads a sent digest back into composer sections. It is the reverse of assembleHtml,
// so keep the two in step.
function parseDigest(html: string) {
  const found: Record<string, Item[]> = {}
  const doc = new DOMParser().parseFromString(html, 'text/html')
  let heading = ''
  let item: Item | null = null
  doc.body.querySelectorAll('h2, h3, p').forEach(el => {
    if (el.tagName === 'H2') { heading = (el.textContent || '').trim(); item = null }
    else if (el.tagName === 'H3' && heading) {
      item = { title: (el.textContent || '').trim(), summary: '', url: '' }
      found[heading] = [...(found[heading] || []), item]
    } else if (el.tagName === 'P' && item) {
      const link = el.querySelector('a')
      if (link) { item.url = link.getAttribute('href') || ''; link.remove() }
      item.summary = (el.textContent || '').trim()
      item = null
    }
  })
  return found
}

function StatCard({ label, value, accent }: { label: string; value: string | number; accent?: string }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5">
      <div className="font-mono text-[10px] uppercase tracking-[2px] text-slate-400 mb-1">{label}</div>
      <div className={`font-display text-3xl font-bold ${accent || 'text-navy'}`}>{value}</div>
    </div>
  )
}

function MonthBars({ title, data }: { title: string; data: Record<string, number> }) {
  const entries = Object.entries(data).filter(([k]) => k !== 'unknown').slice(-12)
  const max = Math.max(1, ...entries.map(([, v]) => v))
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5">
      <div className="font-mono text-[10px] uppercase tracking-[2px] text-slate-400 mb-4">{title}</div>
      {entries.length === 0 ? <p className="text-[13px] text-slate-400">No data yet.</p> : (
        <div className="flex items-end gap-2 h-32">
          {entries.map(([month, v]) => (
            <div key={month} className="flex-1 flex flex-col items-center gap-1 min-w-0">
              <span className="text-[10px] font-mono text-slate-500">{v}</span>
              <div className="w-full bg-gold rounded-t" style={{ height: `${Math.max(4, (v / max) * 100)}%` }} title={`${month}: ${v}`} />
              <span className="text-[9px] font-mono text-slate-400 truncate w-full text-center">{month.slice(2)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function SectionEditor({ heading, items, setItems, hint }: {
  heading: string; items: Item[]; setItems: (i: Item[]) => void; hint?: string
}) {
  const update = (idx: number, field: keyof Item, val: string) => {
    const next = items.slice(); next[idx] = { ...next[idx], [field]: val }; setItems(next)
  }
  return (
    <div className="border border-slate-200 rounded-lg p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="font-mono text-[10px] uppercase tracking-[2px] text-navy">{heading}</span>
        <button onClick={() => setItems([...items, { title: '', summary: '', url: '' }])}
          className="font-mono text-[11px] text-gold hover:underline">+ Add item</button>
      </div>
      {hint && items.length === 0 && <p className="text-[12px] text-slate-400 mb-2">{hint}</p>}
      <div className="space-y-3">
        {items.map((it, idx) => (
          <div key={idx} className="bg-cream/60 rounded-lg p-3 space-y-2">
            <div className="flex gap-2">
              <input value={it.title} onChange={e => update(idx, 'title', e.target.value)} placeholder="Title"
                className="flex-1 border border-slate-300 rounded px-2.5 py-1.5 text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-gold" />
              <button onClick={() => setItems(items.filter((_, i) => i !== idx))}
                className="font-mono text-[11px] text-red-500 hover:underline flex-shrink-0">Remove</button>
            </div>
            <textarea value={it.summary} onChange={e => update(idx, 'summary', e.target.value)} rows={2} placeholder="Summary, two to three sentences"
              className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-gold" />
            <input value={it.url} onChange={e => update(idx, 'url', e.target.value)} placeholder="Source URL (optional)"
              className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-[12px] font-mono focus:outline-none focus:ring-2 focus:ring-gold" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function NewsletterAdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'error' | 'unauthorized'>('idle')

  // Stored as YYYY-MM for the native month picker. The human-readable label
  // ("August 2026") is derived for prompts and published HTML, so the model
  // and readers see prose while the input gets a real calendar control.
  const defaultYm = new Date().toISOString().slice(0, 7)
  const [monthYm, setMonthYm] = useState(defaultYm)
  const month = new Date(`${monthYm}-15T00:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const [extraNotes, setExtraNotes] = useState('')
  const [breaches, setBreaches] = useState<Item[]>([])
  const [laws, setLaws] = useState<Item[]>([])
  const [research, setResearch] = useState<Item[]>([])
  const [tips, setTips] = useState<Item[]>([])
  const [toolPicks, setToolPicks] = useState<Item[]>([])
  const [social, setSocial] = useState<{ linkedin: string; short: string } | null>(null)
  const [postsVersion, setPostsVersion] = useState(0)
  const [digestPost, setDigestPost] = useState<{ published: boolean; social: SocialRecord }>({ published: false, social: {} })
  const [copied, setCopied] = useState('')
  const [testTo, setTestTo] = useState('')
  const [composerMsg, setComposerMsg] = useState('')
  const [busy, setBusy] = useState<'' | 'generate' | 'test' | 'send' | 'load'>('')

  const subject = `ODIPA Privacy Monthly Digest, ${month}`
  const sections = [
    { heading: 'Breach Alerts', items: breaches },
    { heading: 'New Privacy Laws', items: laws },
    { heading: 'ODIPA Research Releases', items: research },
    { heading: 'Practical Tips', items: tips },
    { heading: 'Tools That Help', items: toolPicks },
  ]
  const bodyHtml = assembleHtml(month, sections)
  const hasContent = sections.some(s => realItems(s.items).length > 0)

  async function load() {
    setState('loading')
    try {
      const res = await fetch('/api/newsletter-stats', { headers: ADMIN_HEADERS })
      if (res.status === 401) { setState('unauthorized'); setStats(null); return }
      if (!res.ok) throw new Error(String(res.status))
      setStats(await res.json())
      setState('idle')
    } catch { setState('error'); setStats(null) }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [])

  async function adminPost(path: string, payload: object) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...ADMIN_HEADERS },
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
    return data
  }

  async function adminCall(path: string, init?: { method?: string; body?: object }) {
    if (init?.method === 'POST') return adminPost(path, init.body || {})
    const res = await fetch(path, { headers: ADMIN_HEADERS })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
    return data
  }

  // Whether this month's digest has been sent, and where it was already posted.
  async function loadDigestPost() {
    const d = await adminCall(`/api/newsletter-post?month=${monthYm}`)
    setDigestPost({ published: !!d.published, social: d.social || {} })
  }

  // Drafted posts belong to one month, so they are dropped when the month changes.
  useEffect(() => { setSocial(null) }, [monthYm])
  // Checked again when the stats reload, which happens after a send.
  useEffect(() => {
    setDigestPost({ published: false, social: {} })
    if (social) loadDigestPost().catch(e => setComposerMsg((e as Error).message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthYm, postsVersion, stats])

  async function generateDraft() {
    setBusy('generate'); setComposerMsg('Researching breaches, laws, and tips in parallel with web search. Sections appear as each finishes, usually within 30 seconds.')
    const setters: Record<string, (i: Item[]) => void> = { breaches: setBreaches, laws: setLaws, tips: setTips }
    const gathered: Record<string, Item[]> = {}
    const results = await Promise.allSettled(
      (['breaches', 'laws', 'tips'] as const).map(async section => {
        const d = await adminPost('/api/newsletter-generate', { section, month, extraNotes })
        gathered[section] = d.items || []
        setters[section](d.items || [])
        return section
      })
    )
    const failed = results
      .map((r, i) => (r.status === 'rejected' ? ['breaches', 'laws', 'tips'][i] : null))
      .filter(Boolean) as string[]
    // With the news in hand, ask for tool recommendations from ODIPA's real catalog
    const newsContext = [...(gathered.breaches || []), ...(gathered.laws || []), ...(gathered.tips || [])]
      .map(i => i.title).join('; ')
    if (newsContext) {
      try {
        const d = await adminPost('/api/newsletter-generate', { section: 'toolpicks', month, context: newsContext })
        setToolPicks(d.items || [])
      } catch { failed.push('tool picks') }
    }
    setComposerMsg(failed.length === 0
      ? 'Draft researched. Verify every item and source link, add your Research Releases, then test and send. You are the editor, the AI only drafts.'
      : `Done with issues. These sections failed and can be retried by clicking the button again: ${failed.join(', ')}. Successful sections are filled in.`)
    setBusy('')
  }

  async function generateSocial() {
    setBusy('generate'); setComposerMsg('')
    try {
      const context = `${subject}. ` + sections
        .map(s => realItems(s.items).map(i => `${s.heading}, ${i.title}`).join('; '))
        .filter(Boolean).join('; ')
      const d = await adminPost('/api/newsletter-generate', { section: 'social', month, context })
      setSocial({ linkedin: d.linkedin || '', short: d.short || '' })
      setPostsVersion(v => v + 1)
      setComposerMsg('Social posts drafted. Review and edit them, then post once the digest is sent.')
    } catch (e: any) { setComposerMsg(e.message) }
    setBusy('')
  }

  // Puts a sent digest back into the composer, for example to draft its social posts again.
  async function loadIssue(issueSubject: string, sentAt: string) {
    const match = DIGEST_SUBJECT.exec(issueSubject)
    const index = match ? MONTHS.indexOf(match[1]) : -1
    if (!match || index < 0) return
    if (hasContent && !window.confirm(`Replace what is in the composer with "${issueSubject}"?`)) return
    setBusy('load'); setComposerMsg('')
    try {
      const res = await fetch('/api/newsletter-archive', { cache: 'no-store' })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || `Request failed (${res.status})`)
      const same = (d.issues || []).filter((i: { subject: string }) => i.subject === issueSubject)
      const issue = same.find((i: { sentAt: string }) => i.sentAt === sentAt) || same[0]
      const found = issue ? parseDigest(String(issue.html || '')) : {}
      if (Object.keys(found).length === 0) throw new Error('That issue could not be read from the archive.')
      setMonthYm(`${match[2]}-${String(index + 1).padStart(2, '0')}`)
      setBreaches(found['Breach Alerts'] || [])
      setLaws(found['New Privacy Laws'] || [])
      setResearch(found['ODIPA Research Releases'] || [])
      setTips(found['Practical Tips'] || [])
      setToolPicks(found['Tools That Help'] || [])
      setSocial(null)
      setComposerMsg(`Loaded "${issueSubject}". It was already sent. Scroll to Social Posts to draft the posts again.`)
    } catch (e: any) { setComposerMsg(e.message) }
    setBusy('')
  }

  async function copyText(label: string, text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(''), 2000) } catch { /* ignore */ }
  }

  async function sendTest() {
    if (!hasContent || !testTo.trim()) { setComposerMsg('Add content and a test address first.'); return }
    setBusy('test'); setComposerMsg('')
    try {
      await adminPost('/api/newsletter-send', { subject, html: bodyHtml, testTo })
      setComposerMsg(`Test sent to ${testTo}. Check the inbox, then send to all.`)
    } catch (e: any) { setComposerMsg(e.message) }
    setBusy('')
  }

  // One send can take longer than the 45 second limit on the API, so the server sends for a
  // short time, reports what is left, and this loop calls it again with the same issue id.
  // Nobody gets the same issue twice, because the server records each delivery.
  async function runSend(payload: { subject?: string; html?: string; issueId?: string }) {
    let issueId = payload.issueId
    let last: any = null
    for (let round = 0; round < 60; round++) {
      const d = await adminPost('/api/newsletter-send', issueId ? { ...payload, issueId } : payload)
      issueId = d.issueId || issueId
      const progressed = last == null || d.sent > last.sent
      last = d
      setComposerMsg(`Sending. ${d.sent} of ${d.total} delivered${d.remaining ? `, ${d.remaining} to go` : ''}. Keep this page open.`)
      if (d.done) break
      if (!progressed) break
    }
    return last
  }

  function reportSend(d: any) {
    if (!d) return
    const unsure = d.unconfirmed ? ` ${d.unconfirmed} could not be confirmed and will not be sent again.` : ''
    const limit = d.limited ? " Azure's sending limit was reached. Wait before you resume." : ''
    if (d.done) setComposerMsg(unsure ? `Finished. ${d.sent} of ${d.total} sent.${unsure}` : `Done. Every one of the ${d.total} confirmed subscribers was sent this issue.`)
    else setComposerMsg(`Stopped with ${d.remaining} of ${d.total} not yet sent${d.failed ? ` (${d.failed} failed on the last try)` : ''}. Anyone already sent is not sent again. Use Resume in Past issues to send to the rest.${limit}${unsure}`)
  }

  async function sendAll() {
    if (!hasContent) { setComposerMsg('Add content first.'); return }
    const n = stats?.totals.confirmed ?? 0
    const again = (stats?.issues || []).some(i => i.subject === subject) ? 'This digest was already sent. ' : ''
    if (!window.confirm(`${again}Send "${subject}" to ${n} confirmed subscriber${n === 1 ? '' : 's'}? This cannot be undone.`)) return
    setBusy('send'); setComposerMsg('')
    try {
      reportSend(await runSend({ subject, html: bodyHtml }))
    } catch (e: any) { setComposerMsg(`${e.message} Check Past issues for how far it got, then use Resume.`) }
    load()
    setBusy('')
  }

  async function resumeIssue(issueId: string) {
    if (!window.confirm('Resume this issue? Only people who have not received it yet will be sent it.')) return
    setBusy('send'); setComposerMsg('')
    try {
      let d
      try { d = await runSend({ issueId }) } catch (e: any) {
        // Very long issues are not stored in full. If the composer still holds the same content, send it along.
        if (/too long to resume/.test(e.message) && hasContent) d = await runSend({ issueId, subject, html: bodyHtml })
        else throw e
      }
      reportSend(d)
    } catch (e: any) { setComposerMsg(/too long to resume/.test(e.message) ? 'This issue is too long to resume on its own. Load the same subject and body in the composer, then click Resume again.' : e.message) }
    load()
    setBusy('')
  }

  return (
    <div className="bg-cream min-h-screen">
      <div className="bg-navy">
        <div className="max-w-5xl mx-auto px-6 pt-28 pb-10">
          <div className="inline-flex items-center gap-2.5 font-mono text-[11px] text-gold-light uppercase tracking-[3px] mb-3">
            <span className="block w-5 h-px bg-gold-light" />
            Admin · Aggregate Data Only
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-bold text-white">Newsletter Dashboard</h1>
          <p className="text-white/60 text-[14px] mt-2 max-w-xl">
            Subscriber statistics and the Monthly Digest composer. No per subscriber telemetry exists.
          </p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-10 space-y-6">

        <div className="flex flex-wrap items-center gap-4">
          <button onClick={load} disabled={state === 'loading'}
            className="font-mono text-[12px] font-semibold bg-gold text-navy px-5 py-2.5 rounded-lg disabled:opacity-40 hover:opacity-90 transition-opacity">
            {state === 'loading' ? 'Loading…' : stats ? 'Refresh' : 'Load stats'}
          </button>
          <a href="/admin/subscribers" className="w-full text-[12px] text-gold underline">Look up or delete a person</a>
        </div>

        {state === 'unauthorized' && (
          <p className="text-[13px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
            You are signed out or not an admin. Reload the page and sign in again.
          </p>
        )}
        {state === 'error' && (
          <p className="text-[13px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
            Could not load stats. Confirm the newsletter-stats function is deployed and try again.
          </p>
        )}

        {stats && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard label="Confirmed" value={stats.totals.confirmed} accent="text-green-700" />
              <StatCard label="Pending" value={stats.totals.pending} accent="text-amber-600" />
              <StatCard label="Unsubscribed" value={stats.totals.unsubscribed} accent="text-slate-500" />
              <StatCard label="All-time signups" value={stats.totals.allTimeSignups} />
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard label="Confirmation rate" value={`${stats.rates.confirmationRate}%`} />
              <StatCard label="Unsubscribe rate" value={`${stats.rates.unsubscribeRate}%`} />
              <StatCard label="Signups · 30 days" value={stats.last30Days.signups} />
              <StatCard label="Confirmed · 30 days" value={stats.last30Days.confirmed} />
            </div>
            {stats.members && (
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[2px] text-slate-400 mb-2">Community members</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatCard label="Members · confirmed" value={stats.members.confirmed} accent="text-green-700" />
                  <StatCard label="Members · pending" value={stats.members.pending} accent="text-amber-600" />
                  <StatCard label="Newsletter only · confirmed" value={stats.members.newsletterOnlyConfirmed} />
                  <StatCard label="New members · 30 days" value={stats.members.newLast30Days} />
                </div>
                <p className="text-[12px] text-slate-400 mt-2">
                  Members and newsletter only subscribers share one list. The Confirmed total above includes confirmed members, and everyone confirmed receives the digest.
                  {stats.members.unsubscribed > 0 ? ` ${stats.members.unsubscribed} former member${stats.members.unsubscribed === 1 ? '' : 's'} unsubscribed.` : ''}
                </p>
              </div>
            )}
            <div className="grid md:grid-cols-2 gap-4">
              <MonthBars title="Signups by month" data={stats.signupsByMonth} />
              <MonthBars title="Confirmations by month" data={stats.confirmedByMonth} />
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="font-mono text-[10px] uppercase tracking-[2px] text-slate-400 mb-3">Signup sources</div>
              <div className="space-y-2">
                {Object.entries(stats.sources).sort((a, b) => b[1] - a[1]).map(([src, n]) => (
                  <div key={src} className="flex items-center gap-3">
                    <span className="text-[13px] text-navy w-32 truncate">{src}</span>
                    <div className="flex-1 bg-slate-100 rounded-full h-2 overflow-hidden">
                      <div className="bg-navy h-2 rounded-full" style={{ width: `${(n / Math.max(1, stats.totals.allTimeSignups)) * 100}%` }} />
                    </div>
                    <span className="font-mono text-[12px] text-slate-500 w-8 text-right">{n}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <div className="font-mono text-[10px] uppercase tracking-[2px] text-slate-400 mb-2">List check for the next send</div>
              <p className="text-[13px] text-navy">
                {stats.totals.confirmed} will receive it (confirmed). {stats.totals.pending} are left out because they have not confirmed yet, and {stats.totals.unsubscribed} are left out because they unsubscribed. {stats.totals.confirmed} + {stats.totals.pending} + {stats.totals.unsubscribed} = {stats.totals.allTimeSignups} sign ups in all.
              </p>
              {stats.volunteers && stats.volunteers.total > 0 && (
                <p className="text-[13px] text-slate-600 mt-2">
                  Volunteers: {stats.volunteers.confirmed} of {stats.volunteers.total} are on the confirmed list.
                  {stats.volunteers.pending ? ` ${stats.volunteers.pending} signed up but have not confirmed.` : ''}
                  {stats.volunteers.unsubscribed ? ` ${stats.volunteers.unsubscribed} unsubscribed.` : ''}
                  {stats.volunteers.notSubscribed ? ` ${stats.volunteers.notSubscribed} never signed up for the newsletter, and they are not added without their say so.` : ''}
                </p>
              )}
              {(() => {
                const latest = (stats.issues || [])[0]
                if (!latest) return null
                return (
                  <p className="text-[13px] text-slate-600 mt-2">
                    Last issue, "{latest.subject}": {latest.sent} sent{latest.remaining ? `, ${latest.remaining} not yet sent` : ', none left unsent'}.
                  </p>
                )
              })()}
            </div>

            {(stats.issues || []).length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <div className="font-mono text-[10px] uppercase tracking-[2px] text-slate-400 mb-3">Past issues</div>
                <div className="space-y-2">
                  {(stats.issues || []).map(issue => {
                    const open = !!issue.remaining && issue.remaining > 0 && issue.status !== 'complete'
                    return (
                      <div key={issue.id || issue.sentAt} className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2 last:border-0">
                        <span className="text-[13px] text-navy truncate">{issue.subject}</span>
                        <span className="font-mono text-[11px] text-slate-400 flex-shrink-0 flex items-center gap-3">
                          <span>
                            {new Date(issue.sentAt).toLocaleDateString()} · {issue.sent} sent
                            {open ? ` · ${issue.remaining} not yet sent` : ''}
                            {issue.failed && !open ? ` · ${issue.failed} failed` : ''}
                          </span>
                          {DIGEST_SUBJECT.test(issue.subject || '') && (
                            <button type="button" onClick={() => loadIssue(issue.subject as string, String(issue.sentAt))} disabled={busy !== ''}
                              aria-label={`Load "${issue.subject}" into the composer`}
                              className="font-semibold text-navy border border-navy rounded px-2 py-1 disabled:opacity-40 hover:bg-navy hover:text-white transition-colors">
                              Load
                            </button>
                          )}
                          {open && issue.id && (
                            <button type="button" onClick={() => resumeIssue(issue.id as string)} disabled={busy !== ''}
                              aria-label={`Resume sending "${issue.subject}"`}
                              className="font-semibold text-navy border border-navy rounded px-2 py-1 disabled:opacity-40 hover:bg-navy hover:text-white transition-colors">
                              Resume
                            </button>
                          )}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </>
        )}

          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="font-mono text-[10px] uppercase tracking-[2px] text-slate-400">Compose Monthly Digest</div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="text-[12px] text-slate-500 block mb-1">Issue month</label>
                <input type="month" value={monthYm} onChange={e => setMonthYm(e.target.value)}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-[13px] w-48 focus:outline-none focus:ring-2 focus:ring-gold" />
              </div>
              <div className="flex-1 min-w-[220px]">
                <label className="text-[12px] text-slate-500 block mb-1">Editor notes for the AI (optional)</label>
                <input value={extraNotes} onChange={e => setExtraNotes(e.target.value)}
                  placeholder="e.g. include the new tool listing policy launch"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-gold" />
              </div>
              <button onClick={generateDraft} disabled={busy !== ''}
                className="font-mono text-[12px] font-semibold border border-navy text-navy px-4 py-2.5 rounded-lg disabled:opacity-40 hover:bg-navy hover:text-white transition-colors">
                {busy === 'generate' ? 'Researching…' : 'Research and draft with AI'}
              </button>
            </div>
            <p className="text-[12px] text-slate-400 -mt-1">
              Subject is fixed as "{subject}". The AI web searches for real items with sources and fills the first, second, and fourth sections. ODIPA Research Releases is yours to fill and is left out of the email when empty.
            </p>

            <SectionEditor heading="Breach Alerts" items={breaches} setItems={setBreaches} hint="Generated by AI research, or add manually." />
            <SectionEditor heading="New Privacy Laws" items={laws} setItems={setLaws} hint="Generated by AI research, or add manually." />
            <SectionEditor heading="ODIPA Research Releases" items={research} setItems={setResearch}
              hint="Manual only. Add real ODIPA releases when you have them. Empty means the section is omitted from the email." />
            <SectionEditor heading="Practical Tips" items={tips} setItems={setTips} hint="Generated by AI research, or add manually." />
            <SectionEditor heading="Tools That Help" items={toolPicks} setItems={setToolPicks}
              hint="AI picks 2 or 3 tools from ODIPA's real directory that fit this month's news. Only catalog tools are allowed, edit freely." />

            {hasContent && (
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[2px] text-slate-400 mb-2">Preview</div>
                <div className="border border-slate-200 rounded-lg p-5 bg-cream/60" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
                <p className="text-[11px] text-slate-400 mt-2">The ODIPA logo header and the per recipient unsubscribe footer are added automatically on send.</p>
              </div>
            )}

            <div className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="text-[12px] text-slate-500 block mb-1">Send test to</label>
                <input value={testTo} onChange={e => setTestTo(e.target.value)} placeholder="you@example.org"
                  className="border border-slate-300 rounded-lg px-3 py-2 text-[13px] w-56 focus:outline-none focus:ring-2 focus:ring-gold" />
              </div>
              <button onClick={sendTest} disabled={busy !== ''}
                className="font-mono text-[12px] font-semibold border border-slate-300 text-navy px-4 py-2.5 rounded-lg disabled:opacity-40 hover:border-navy transition-colors">
                {busy === 'test' ? 'Sending…' : 'Send test'}
              </button>
              <button onClick={sendAll} disabled={busy !== '' || !stats}
                className="font-mono text-[12px] font-semibold bg-gold text-navy px-5 py-2.5 rounded-lg disabled:opacity-40 hover:opacity-90 transition-opacity"
                title={!stats ? 'Load stats first so the send count is known' : ''}>
                {busy === 'send' ? 'Sending…' : `Send to ${stats?.totals.confirmed ?? '…'} confirmed`}
              </button>
            </div>

            <div role="status" aria-live="polite">
              {composerMsg && <p className="text-[13px] text-navy bg-gold/10 border border-gold/30 rounded-lg px-4 py-2.5">{composerMsg}</p>}
            </div>

            {hasContent && (
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-mono text-[10px] uppercase tracking-[2px] text-slate-400">Social Posts</div>
                  <button onClick={generateSocial} disabled={busy !== ''}
                    className="font-mono text-[12px] font-semibold border border-navy text-navy px-4 py-2 rounded-lg disabled:opacity-40 hover:bg-navy hover:text-white transition-colors">
                    {busy === 'generate' && !social ? 'Drafting…' : social ? 'Regenerate posts' : 'Generate social posts'}
                  </button>
                </div>
                {social && (
                  <div className="grid md:grid-cols-2 gap-3">
                    <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-semibold text-navy">LinkedIn</span>
                        <button onClick={() => copyText('linkedin', social.linkedin)}
                          className="font-mono text-[11px] text-gold hover:underline">
                          {copied === 'linkedin' ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                      <textarea value={social.linkedin} onChange={e => setSocial({ ...social, linkedin: e.target.value })} rows={9}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-gold" />
                    </div>
                    <div className="border border-slate-200 rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-semibold text-navy">X / Bluesky / Mastodon</span>
                        <button onClick={() => copyText('short', social.short)}
                          className="font-mono text-[11px] text-gold hover:underline">
                          {copied === 'short' ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                      <textarea value={social.short} onChange={e => setSocial({ ...social, short: e.target.value })} rows={9}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-gold" />
                      <p className="text-[11px] text-slate-400">{social.short.length} characters</p>
                    </div>
                  </div>
                )}
                {social && (
                  <SocialPublish key={postsVersion} endpoint="/api/newsletter-post" target={{ month: monthYm }} noun="digest"
                    cardFooter="Read it at odipa.org/newsletter" unpublishedNote="Send the digest before posting, so readers can find it."
                    title={`Privacy Monthly Digest, ${month}`} published={digestPost.published}
                    linkedin={social.linkedin} short={social.short} record={digestPost.social}
                    call={adminCall} setMsg={setComposerMsg} onPosted={loadDigestPost} />
                )}
              </div>
            )}
          </div>
      </div>
    </div>
  )
}
