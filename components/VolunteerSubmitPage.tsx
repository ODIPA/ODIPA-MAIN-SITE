'use client'

/**
 * ODIPA volunteer article submissions, /admin/submit
 *
 * Volunteers sign in with their odipa.org Microsoft account (Azure Static Web
 * Apps sign-in), then submit an article, follow its review status, and send a
 * new version when the editors ask for changes. A volunteer assigned as second
 * reviewer records their decision here too.
 *
 * This page reaches only /api/submissions, which checks the sign-in and shows
 * each person only their own pieces. It never asks for or uses the admin key,
 * so signing in here gives no access to any other admin tool.
 */

import { useCallback, useEffect, useState } from 'react'
import guide from '@/api/_shared/writing-guide.json'

type Question = { id: string; type: string; text: string; askedAt: string; answer: string; answeredAt: string; resolved: boolean }
type TimelineItem = { at: string; by: string; kind: string; text: string; unsent?: boolean }
type Message = { subject: string; body: string; sentAt: string; status: string }
type Mine = {
  slug: string; title: string; summary: string; author: string; body: string; sources: string; topic: string
  kind: string; kindLabel: string; review: string; reviewLabel: string; submittedAt: string; updatedAt: string; handedOffAt: string; canEdit: boolean; questions: Question[]; nextStep: string; timeline: TimelineItem[]; revised: { body: string; sources: string; changes: string; edits: { find: string; replace: string; reason: string }[] } | null; messages: Message[]
}
type Assigned = {
  slug: string; title: string; summary: string; author: string; body: string; sources: string; topic: string
  kindLabel: string; review: string; reviewLabel: string; reviewNotes: string; reviewerDecision: string; reviewerNote: string; canDecide: boolean
}

const STEPS = ['submitted', 'in-review', 'changes-requested', 'approved', 'handed-off']
// What each status means for the writer, in plain words.
const STEP_LABELS: Record<string, string> = { submitted: 'We have it', 'in-review': 'Being reviewed', 'changes-requested': 'Your turn', approved: 'Approved', 'handed-off': 'Being published' }
const blank = { slug: '', kind: 'article', title: '', author: '', topic: 'Other', summary: '', body: '', sources: '', note: '' }
const LOGIN = '/.auth/login/aad?post_login_redirect_uri=/admin/submit/'
const LOGOUT = '/.auth/logout?post_logout_redirect_uri=/admin/submit/'
const fmt = (iso: string) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')

/** The only API this page calls. Static Web Apps adds who is signed in. */
async function call(init?: { method?: string; body?: object }) {
  const res = await fetch('/api/submissions', {
    method: init?.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: init?.body ? JSON.stringify(init.body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) { const e = new Error(data.error || 'Something went wrong.') as Error & { status?: number; data?: Record<string, unknown> }; e.status = res.status; e.data = data; throw e }
  return data
}

type KindGuide = { min?: number; max?: number; rules: string[] }

// The same guide the first review checks against, shown before the writer starts.
function WritingGuide({ kind, label }: { kind: string; label: string }) {
  const g = (guide.kinds as Record<string, KindGuide>)[kind]
  const list = (items: string[]) => <ul className="list-disc ml-5 space-y-1">{items.map(r => <li key={r}>{r}</li>)}</ul>
  return (
    <details className="bg-white rounded-xl border border-slate-200 p-5 text-[14px] text-slate-600">
      <summary className="cursor-pointer font-display text-xl font-bold text-navy">Writing guide. Read this before you start</summary>
      <div className="mt-3 space-y-3">
        {g && (
          <div>
            <h3 className="font-semibold text-navy mb-1">{label}{g.max ? `, ${g.min} to ${g.max} words` : ''}</h3>
            {list(g.rules)}
          </div>
        )}
        <div>
          <h3 className="font-semibold text-navy mb-1">Every write-up</h3>
          {list(guide.all)}
        </div>
      </div>
    </details>
  )
}

export default function VolunteerSubmitPage() {
  const [stage, setStage] = useState<'loading' | 'signin' | 'denied' | 'ready'>('loading')
  const [denied, setDenied] = useState('')
  const [me, setMe] = useState<{ email: string; name: string } | null>(null)
  const [topics, setTopics] = useState<string[]>(['Other'])
  const [kinds, setKinds] = useState<{ value: string; label: string }[]>([{ value: 'article', label: 'Article' }])
  const [mine, setMine] = useState<Mine[]>([])
  const [assigned, setAssigned] = useState<Assigned[]>([])
  const [form, setForm] = useState(blank)
  const [openSlug, setOpenSlug] = useState('')
  const [reviewOpen, setReviewOpen] = useState('')
  const [reviewNote, setReviewNote] = useState('')
  // The inline editor and the ticked changes, so a writer answers and edits in one place.
  const [ed, setEd] = useState<{ slug: string; kind: string; title: string; author: string; topic: string; summary: string; body: string; sources: string; note: string; original: string } | null>(null)
  const [ticks, setTicks] = useState<Record<string, { done: boolean; note: string }>>({})
  const [msgText, setMsgText] = useState('')
  const [dup, setDup] = useState<{ slug: string; title: string; reviewLabel: string; canEdit: boolean } | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState('')
  // The name of the last file read into the form. The file box is cleared after each pick, so it cannot show it.
  const [readName, setReadName] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const d = await call()
      setMe(d.me); setTopics(d.topics); if (d.kinds) setKinds(d.kinds); setMine(d.submissions); setAssigned(d.assigned)
      setForm(f => (f.author ? f : { ...f, author: d.me.name || '' }))
      setStage('ready')
    } catch (e) {
      const err = e as Error & { status?: number }
      if (err.status === 401) setStage('signin')
      else if (err.status === 403) { setDenied(err.message); setStage('denied') }
      else { setMsg(err.message); setStage('ready') }
    }
  }, [])

  useEffect(() => {
    // Static Web Apps answers /.auth/me with who is signed in, or null.
    fetch('/.auth/me', { credentials: 'same-origin' })
      .then(r => r.json()).then(d => (d && d.clientPrincipal ? load() : setStage('signin')))
      .catch(() => setStage('signin'))
  }, [load])

  async function run(fn: () => Promise<void>) {
    setBusy(true); setMsg('')
    try { await fn() } catch (e) { setMsg((e as Error).message || 'Something went wrong.') } finally { setBusy(false) }
  }

  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }))

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!file) return
    setReadName('')
    if (!/\.(docx|md|txt)$/i.test(file.name)) { setMsg('Please choose a Word file (.docx), a Markdown file (.md) or a text file (.txt), or paste the text. PDF files are not read here, so save it as Word or paste the text.'); return }
    if (file.size > 10 * 1024 * 1024) { setMsg('That file is larger than 10 MB. Paste the text instead.'); return }
    const reader = new FileReader()
    if (/\.(md|txt)$/i.test(file.name)) {
      reader.onload = () => {
        const text = String(reader.result || '').replace(/\r/g, '')
        const m = /^#\s+(.+)\n+/.exec(text)
        setForm(f => ({ ...f, title: f.title || (m ? m[1].trim() : ''), body: m ? text.slice(m[0].length) : text }))
        setReadName(file.name)
        setMsg('Your file was read into the text box below. Check it, then submit. The file itself is not kept.')
      }
      reader.onerror = () => setMsg('The file could not be read. Paste the text instead.')
      reader.readAsText(file)
      return
    }
    reader.onload = () => run(async () => {
      const d = await call({ method: 'POST', body: { action: 'convert', file: String(reader.result || '') } })
      setForm(f => ({ ...f, title: f.title || d.title || '', body: d.body || f.body, sources: f.sources || d.sources || '' }))
      setReadName(file.name)
      setMsg('Your Word file was turned into text below. Check the headings, lists and links, then submit. The file itself is not kept.')
    })
    reader.onerror = () => setMsg('The file could not be read. Paste the text instead.')
    reader.readAsDataURL(file)
  }

  const submit = (allowDuplicate = false) => run(async () => {
    const action = form.slug ? 'resubmit' : 'submit'
    setDup(null)
    try {
      await call({ method: 'POST', body: { action, ...form, ...(allowDuplicate ? { allowDuplicate: true } : {}) } })
    } catch (e) {
      const d = (e as Error & { data?: { duplicate?: { slug: string; title: string; reviewLabel: string; canEdit: boolean } } }).data
      if (d && d.duplicate) { setDup(d.duplicate); setMsg(''); return }
      throw e
    }
    setForm({ ...blank, author: form.author })
    setReadName('')
    await load()
    setMsg(action === 'resubmit' ? 'Your new version is in. It goes through review again.' : 'Thank you. Your writeup is in the review queue. You can follow its status below.')
  })

  const sendMessage = (s: Mine) => run(async () => {
    await call({ method: 'POST', body: { action: 'message', slug: s.slug, text: msgText } })
    setMsgText('')
    await load()
    setMsg('Your message is with the team. We will answer here.')
  })

  const startEdit = (s: Mine, useRevised = false) => {
    const body = useRevised && s.revised ? s.revised.body : s.body
    const sources = useRevised && s.revised ? s.revised.sources : s.sources
    setEd({ slug: s.slug, kind: s.kind, title: s.title, author: s.author, topic: s.topic, summary: s.summary, body, sources, note: '', original: s.body + '\u0000' + s.sources + '\u0000' + s.title + '\u0000' + s.summary })
  }
  const edited = (s: Mine) => !!ed && ed.slug === s.slug && (ed.body + '\u0000' + ed.sources + '\u0000' + ed.title + '\u0000' + ed.summary) !== ed.original
  const typedAnswers = (s: Mine) => [
    // Only what is new or changed is sent. Answers saved earlier stay as they are.
    ...s.questions.filter(q => !q.resolved && q.type !== 'change' && answers[q.id] !== undefined && answers[q.id].trim() !== q.answer.trim()).map(q => ({ id: q.id, text: answers[q.id] })),
    ...s.questions.filter(q => !q.resolved && q.type === 'change' && !q.answer && ticks[q.id]?.done).map(q => ({ id: q.id, done: true, text: ticks[q.id]?.note || '' })),
  ].filter(a => ('done' in a) || (a.text && a.text.trim()))
  // One button sends the answers and the new version together.
  const sendAll = (s: Mine) => run(async () => {
    const list = typedAnswers(s)
    let answered = 0
    if (list.length) answered = (await call({ method: 'POST', body: { action: 'answer', slug: s.slug, answers: list } })).answered
    const sendVersion = edited(s)
    if (sendVersion && ed) await call({ method: 'POST', body: { action: 'resubmit', slug: s.slug, kind: ed.kind, title: ed.title, author: ed.author, topic: ed.topic, summary: ed.summary, body: ed.body, sources: ed.sources, note: ed.note } })
    setAnswers({}); setTicks({}); setEd(null)
    await load()
    setMsg(sendVersion ? `Sent${answered ? ' with your answers' : ''}. It goes through review again.` : 'Thank you. Your answers are with the team now. You do not need to resend your writeup.')
  })

  const decide = (slug: string, decision: 'approve' | 'changes') => run(async () => {
    await call({ method: 'POST', body: { action: 'second-review', slug, decision, note: reviewNote } })
    setReviewNote('')
    await load()
    setMsg(decision === 'approve' ? 'Recorded your approval. The editor sees it now.' : 'Recorded your requested changes. The editor sees them now.')
  })

  // Reports can be much longer than articles, which the Articles Dashboard limits.
  const bodyMax = form.kind === 'article' ? 20000 : 100000

  // The character count shows only when a writeup is close to the limit.
  const nearLimit = form.body.length > bodyMax * 0.9
  const field = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-gold'
  const label = 'font-mono text-[10px] uppercase tracking-[2px] text-slate-500 block mb-1.5'
  const btn = 'font-mono text-[12px] font-semibold px-4 py-2.5 rounded-lg disabled:opacity-40 hover:opacity-90 transition-opacity'

  return (
    <div className="bg-cream min-h-screen">
      <div className="bg-navy">
        <div className="max-w-4xl mx-auto px-6 pt-28 pb-10">
          <div className="inline-flex items-center gap-2.5 font-mono text-[11px] text-gold-light uppercase tracking-[3px] mb-3">
            <span className="block w-5 h-px bg-gold-light" />
            Volunteers
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-bold text-white">Submit an Article</h1>
          <p className="text-white/60 text-[14px] mt-2 max-w-xl">Send your article for review. We check facts, sources and style first, then an editor reads it. Nothing goes live until the editor publishes it.</p>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-10 space-y-6">
        <div className={msg ? 'fixed bottom-4 left-4 right-4 md:left-auto md:max-w-md z-50 text-[13px] bg-navy text-white border border-gold rounded-lg shadow-lg px-4 py-3 flex items-start gap-3' : 'sr-only'}>
          <p role="status" aria-live="polite" className="flex-1">{msg}</p>
          {msg && <button type="button" onClick={() => setMsg('')} aria-label="Dismiss message" className="font-mono text-[11px] underline flex-shrink-0">Dismiss</button>}
        </div>

        {stage === 'loading' && <p className="text-[14px] text-slate-500">Loading…</p>}

        {stage === 'signin' && (
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="font-display text-xl font-bold text-navy">Sign in to continue</h2>
            <p className="text-[14px] text-slate-600">Use your ODIPA Microsoft account, the one that ends in @odipa.org.</p>
            <a href={LOGIN} className={`${btn} inline-block bg-navy text-white`}>Sign in with your ODIPA account</a>
          </div>
        )}

        {stage === 'denied' && (
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
            <h2 className="font-display text-xl font-bold text-navy">This account cannot submit</h2>
            <p className="text-[14px] text-slate-600">{denied}</p>
            <a href={LOGOUT} className={`${btn} inline-block border border-navy text-navy`}>Sign out</a>
          </div>
        )}

        {stage === 'ready' && me && (
          <>
            <WritingGuide kind={form.kind} label={kinds.find(k => k.value === form.kind)?.label || ''} />

            <div className="flex flex-wrap items-center gap-3 text-[13px] text-slate-600">
              <span>Signed in as <strong className="text-navy">{me.email}</strong></span>
              <a href={LOGOUT} className="font-mono text-[11px] underline ml-auto">Sign out</a>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h2 className="font-display text-xl font-bold text-navy">{form.slug ? 'Send a new version' : 'New writeup'}</h2>
              <div>
                <label htmlFor="s-kind" className={label}>What are you submitting?</label>
                <select id="s-kind" value={form.kind} onChange={set('kind')} className={field}>
                  {kinds.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">Articles are practical guidance for the public. Research Briefs, Privacy Digests, Special Investigations and Annual Reports go through a research review and need a source for every claim.</p>
              </div>
              <div>
                <label htmlFor="s-file" className={label}>Upload your document, up to 10 MB (optional)</label>
                <input id="s-file" type="file" accept=".docx,.md,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain" onChange={onFile} disabled={busy} className="text-[13px]" />
                {readName && <p className="text-[13px] font-semibold text-navy mt-2 break-all">Added: {readName}. Its text is in the form below.</p>}
                <p className="text-[11px] text-slate-500 mt-1">A Word (.docx), Markdown (.md) or text (.txt) file is turned into text in the form below so you can check it. Only the text is kept, so pictures and charts are left out. You can also paste your text straight in. The file itself is not kept.</p>
              </div>
              <div><label htmlFor="s-title" className={label}>Title (required)</label><input id="s-title" aria-required="true" value={form.title} onChange={set('title')} maxLength={160} className={field} /></div>
              <div className="grid md:grid-cols-2 gap-4">
                <div><label htmlFor="s-author" className={label}>Your name as it should appear (required)</label><input id="s-author" aria-required="true" value={form.author} onChange={set('author')} maxLength={120} className={field} /></div>
                <div>
                  <label htmlFor="s-topic" className={label}>Topic</label>
                  <select id="s-topic" value={form.topic} onChange={set('topic')} className={field}>
                    {topics.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>
              <div><label htmlFor="s-summary" className={label}>Summary, one or two sentences (required)</label><textarea id="s-summary" aria-required="true" value={form.summary} onChange={set('summary')} rows={2} maxLength={400} className={field} /></div>
              <div>
                <label htmlFor="s-body" className={label}>Text of your writeup (required)</label>
                <textarea id="s-body" aria-required="true" aria-describedby={nearLimit ? 's-body-count' : undefined} value={form.body} onChange={set('body')} rows={18} className={`${field} font-mono text-[13px]`} />
                {nearLimit && <p id="s-body-count" className={`text-[11px] mt-1 ${form.body.length > bodyMax ? 'text-red-700 font-semibold' : 'text-slate-500'}`}>{form.body.length.toLocaleString('en-US')} of {bodyMax.toLocaleString('en-US')} characters{form.body.length > bodyMax ? '. Too long: please shorten it, or split it into parts.' : '.'}</p>}
                <p className="text-[11px] text-slate-500 mt-1">Start a heading with ##. Leave a blank line between paragraphs. Start lines with 1. or - for lists. Links look like [text](https://...). Please do not use em dashes, and keep to privacy topics, not politics.</p>
              </div>
              {form.slug && (
                <div>
                  <label htmlFor="s-note" className={label}>What did you change? (optional)</label>
                  <textarea id="s-note" rows={2} maxLength={600} value={form.note} onChange={set('note')} className={field} />
                  <p className="text-[11px] text-slate-500 mt-1">A short note helps the team see what is new.</p>
                </div>
              )}
              <div>
                <label htmlFor="s-sources" className={label}>Sources, one per line, written as Name of the page | https://link (required, at least one)</label>
                <textarea id="s-sources" aria-required="true" value={form.sources} onChange={set('sources')} rows={4} className={`${field} font-mono text-[13px]`} />
                <p className="text-[11px] text-slate-500 mt-1">Every number and fact needs a source. Prefer the original report, company or government page.</p>
              </div>
              {dup && (
                <div role="alert" className="bg-amber-50 border border-amber-300 rounded-lg p-3 space-y-2 text-[13px]">
                  <p className="font-semibold text-navy">You already sent a writeup called &quot;{dup.title}&quot; ({dup.reviewLabel}).</p>
                  <p>{dup.canEdit ? 'To change it, open it in your list below and send a new version. That keeps one copy, with its history and answers.' : 'It is with our team now. If something needs changing, reply to our email or answer our questions on that writeup below. Filing it again creates a second copy that someone has to clear up.'}</p>
                  <div className="flex flex-wrap gap-3">
                    <button onClick={() => { const slug = dup.slug; setOpenSlug(slug); setDup(null); setTimeout(() => { const el = document.getElementById(`mine-${slug}`); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus() } }, 0) }} className={`${btn} bg-gold text-navy`}>Open the one I already sent</button>
                    <button onClick={() => submit(true)} disabled={busy} className={`${btn} border border-slate-400 text-slate-700`}>This is a different writeup, submit it anyway</button>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap gap-3">
                <button onClick={() => submit()} aria-describedby={!form.title.trim() || !form.body.trim() ? 'submit-hint' : undefined} disabled={busy || !form.title.trim() || !form.body.trim()} className={`${btn} bg-gold text-navy`}>{form.slug ? 'Send the new version' : 'Submit for review'}</button>
                {form.slug && <button onClick={() => { setForm({ ...blank, author: form.author }); setMsg(''); setReadName('') }} className={`${btn} border border-navy text-navy`}>Cancel</button>}
                {(!form.title.trim() || !form.body.trim()) && <p id="submit-hint" className="text-[12px] text-slate-500 self-center">The button turns on once you add a title and the text. Your name, a summary and at least one source are also needed.</p>}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h2 className="font-display text-xl font-bold text-navy mb-4">Your writeups</h2>
              {mine.length === 0 ? <p className="text-[14px] text-slate-500">Nothing submitted yet.</p> : (
                <ul className="divide-y divide-slate-100">
                  {mine.map(s => (
                    <li key={s.slug} className="py-3 space-y-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <button id={`mine-${s.slug}`} onClick={() => { setOpenSlug(openSlug === s.slug ? '' : s.slug); setMsgText('') }} aria-expanded={openSlug === s.slug} className="text-left text-[15px] font-semibold text-navy underline decoration-gold underline-offset-2">{s.title}</button>
                        <span className="font-mono text-[10px] uppercase tracking-widest px-2 py-0.5 rounded bg-slate-100 text-slate-700">{s.kindLabel}</span>
                        <span className={`font-mono text-[10px] uppercase tracking-widest px-2 py-0.5 rounded ${s.review === 'handed-off' ? 'bg-green-100 text-green-800' : s.review === 'changes-requested' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>{s.reviewLabel}</span>
                        <span className="font-mono text-[11px] text-slate-500 ml-auto">sent {fmt(s.submittedAt)}</span>
                      </div>
                      {openSlug === s.slug && (
                        <div className="space-y-3 text-[14px]">
                          <ol className="flex flex-wrap gap-2 font-mono text-[11px]" aria-label="Review steps">
                            {STEPS.map(st => <li key={st} aria-current={st === s.review ? 'step' : undefined} className={`px-2 py-0.5 rounded border ${st === s.review ? 'border-navy bg-navy text-white' : 'border-slate-200 text-slate-500'}`}>{STEP_LABELS[st]}</li>)}
                          </ol>
                          {(() => {
                            const open = s.questions.filter(q => !q.resolved)
                            const qs = open.filter(q => q.type !== 'change')
                            const changes = open.filter(q => q.type === 'change')
                            const text: Record<string, string> = {
                              received: 'We have your writeup and an editor will read it. Nothing is needed from you yet.',
                              reviewing: 'An editor is reading your writeup. Nothing is needed from you yet. We will write if we need anything.',
                              resubmitted: 'We have your new version and will read it again. Nothing is needed from you yet.',
                              answer: 'We need a few things from you. Answer, make the changes and send it all from this page. You do not need to reply by email.',
                              revise: 'We asked for changes. Make them below and send your new version from this page.',
                              'check-edits': 'We suggested some edits. Check them below, change anything you disagree with, then send your new version.',
                              approved: 'Approved. We are getting it ready to publish, and we will email you when it is live. Nothing is needed from you.',
                              done: 'Finished. Thank you for your work on it.',
                            }
                            const can = typedAnswers(s).length > 0 || edited(s)
                            return (
                              <div className="bg-navy/5 border border-navy/20 rounded-lg p-3 space-y-3">
                                <p aria-live="polite"><span className="font-semibold text-navy">What happens next: </span>{text[s.nextStep] || text.received}</p>
                                {qs.length > 0 && (
                                  <div className="space-y-3">
                                    <h3 className="font-semibold text-navy">Questions for you</h3>
                                    {qs.map((q, n) => (
                                      <div key={q.id}>
                                        <label htmlFor={`q-${q.id}`} className="block text-[13px] font-semibold text-navy">{n + 1}. {q.text}</label>
                                        <textarea id={`q-${q.id}`} rows={3} maxLength={3000} value={answers[q.id] ?? q.answer} onChange={e => setAnswers(a => ({ ...a, [q.id]: e.target.value }))} className={field} />
                                        {q.answeredAt && <p className="text-[11px] text-slate-500">You answered {fmt(q.answeredAt)}. You can change your answer until we mark it resolved.</p>}
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {changes.length > 0 && (
                                  <div className="space-y-2">
                                    <h3 className="font-semibold text-navy">Changes we asked for</h3>
                                    <p className="text-[12px] text-slate-600">Make each change in your text with the editor below, then tick it. Add a short note if you did it differently.</p>
                                    {changes.map((q, n) => (
                                      <div key={q.id} className="border border-slate-200 rounded-lg bg-white p-2">
                                        <label className="flex items-start gap-2 text-[13px]">
                                          <input type="checkbox" checked={!!ticks[q.id]?.done || !!q.answer} disabled={!!q.answer} onChange={e => setTicks(t => ({ ...t, [q.id]: { done: e.target.checked, note: t[q.id]?.note || '' } }))} className="mt-1" />
                                          <span><span className="font-semibold text-navy">{n + 1}. {q.text}</span>{q.answer && <span className="text-slate-500"> (you marked this done {fmt(q.answeredAt)})</span>}</span>
                                        </label>
                                        {ticks[q.id]?.done && !q.answer && <input aria-label={`Note for change ${n + 1}`} value={ticks[q.id]?.note || ''} onChange={e => setTicks(t => ({ ...t, [q.id]: { done: true, note: e.target.value } }))} maxLength={300} placeholder="Optional note" className={`${field} mt-1`} />}
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {s.canEdit && (
                                  <div className="space-y-2">
                                    {!ed || ed.slug !== s.slug ? (
                                      <div className="flex flex-wrap gap-3">
                                        <button onClick={() => startEdit(s)} className={`${btn} border border-navy text-navy`}>Edit my writeup here</button>
                                        {s.revised && <button onClick={() => startEdit(s, true)} className={`${btn} border border-navy text-navy`}>Start from our suggested edits</button>}
                                      </div>
                                    ) : (
                                      <div className="space-y-2 bg-white border border-slate-200 rounded-lg p-3">
                                        <h3 className="font-semibold text-navy">Your writeup</h3>
                                        <div><label htmlFor="e-title" className={label}>Title</label><input id="e-title" value={ed.title} onChange={e => setEd({ ...ed, title: e.target.value })} maxLength={160} className={field} /></div>
                                        <div><label htmlFor="e-summary" className={label}>Summary</label><textarea id="e-summary" rows={2} value={ed.summary} onChange={e => setEd({ ...ed, summary: e.target.value })} maxLength={400} className={field} /></div>
                                        <div><label htmlFor="e-body" className={label}>Text</label><textarea id="e-body" rows={16} value={ed.body} onChange={e => setEd({ ...ed, body: e.target.value })} className={`${field} font-mono text-[13px]`} /></div>
                                        <div><label htmlFor="e-sources" className={label}>Sources, one per line, written as Name of the page | https://link</label><textarea id="e-sources" rows={4} value={ed.sources} onChange={e => setEd({ ...ed, sources: e.target.value })} className={`${field} font-mono text-[13px]`} /></div>
                                        <div><label htmlFor="e-note" className={label}>What did you change? (optional)</label><textarea id="e-note" rows={2} value={ed.note} onChange={e => setEd({ ...ed, note: e.target.value })} maxLength={600} className={field} /></div>
                                        <button onClick={() => setEd(null)} className={`${btn} border border-slate-300 text-slate-600`}>Close the editor without saving</button>
                                      </div>
                                    )}
                                  </div>
                                )}
                                {(qs.length > 0 || changes.length > 0 || s.canEdit) && (
                                  <div>
                                    <button onClick={() => sendAll(s)} disabled={busy || !can} className={`${btn} bg-gold text-navy`}>{edited(s) ? (typedAnswers(s).length ? 'Send my answers and new version' : 'Send my new version') : 'Send my answers'}</button>
                                    {!can && <span className="ml-3 text-[12px] text-slate-500">Answer a question, tick a change or edit your text first.</span>}
                                  </div>
                                )}
                              </div>
                            )
                          })()}
                          {s.revised && s.canEdit && (
                            <details className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                              <summary className="cursor-pointer font-semibold text-navy">Suggested edits from the team ({(s.revised.edits || []).length || 'link and wording fixes'})</summary>
                              <p className="mt-2">{s.revised.changes || 'Wording and link fixes'}. Check each one, including any line marked as a suggested source.</p>
                              <ul className="space-y-1 text-[13px] mt-2">{(s.revised.edits || []).map((e, n) => <li key={n}><del><span className="sr-only">Remove: </span>{e.find}</del> <ins className="no-underline font-semibold"><span className="sr-only">Replace with: </span>{e.replace}</ins></li>)}</ul>
                            </details>
                          )}
                          <section aria-label="Conversation" className="space-y-2">
                            <h3 className="font-semibold text-navy">Conversation with the team</h3>
                            {s.timeline.length === 0 && <p className="text-[13px] text-slate-500">Nothing yet. Anything you or the team write will show here.</p>}
                            <ol tabIndex={0} className="space-y-1.5 max-h-[420px] overflow-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-navy" aria-label="Messages and updates">
                              {s.timeline.map((t, i) => {
                                const chat = ['message', 'answer', 'version', 'question', 'resolved'].includes(t.kind)
                                return chat ? (
                                  <li key={i} className={`rounded-lg border p-2 ${t.by === 'writer' ? 'border-slate-200 bg-white' : 'border-navy/30 bg-navy/5'}`}>
                                    <p className="font-mono text-[11px] text-slate-500">{fmt(t.at)} · {t.by === 'writer' ? 'You' : 'ODIPA team'}{t.kind === 'question' ? ' · asked you' : t.kind === 'resolved' ? ' · settled' : ''}</p>
                                    <p className="whitespace-pre-wrap mt-0.5">{t.text}</p>
                                  </li>
                                ) : (
                                  <li key={i} className="text-[11px] text-slate-500 font-mono px-1">{fmt(t.at)} · {t.text}</li>
                                )
                              })}
                            </ol>
                            {s.review !== 'handed-off' && (
                              <div className="space-y-2">
                                <label htmlFor={`msg-${s.slug}`} className="block text-[13px] font-semibold text-navy">Write to the team</label>
                                <textarea id={`msg-${s.slug}`} rows={3} maxLength={3000} value={msgText} onChange={e => setMsgText(e.target.value)} className={field} placeholder="Ask us something, or tell us anything about this writeup" />
                                <button onClick={() => sendMessage(s)} disabled={busy || !msgText.trim()} className={`${btn} border border-navy text-navy`}>Send message</button>
                              </div>
                            )}
                          </section>
                          {s.messages.length > 0 && (
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center gap-3">
                                <h3 className="font-semibold text-navy">Emails we sent you</h3>
                                {s.review !== 'handed-off' && <button onClick={() => { const el = document.getElementById(`msg-${s.slug}`); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus() } }} className={`${btn} border border-navy text-navy !py-1.5`}>Reply to the team</button>}
                              </div>
                              {s.messages.slice().reverse().map((m, i) => (
                                <div key={i} className="border border-slate-200 rounded-lg p-3">
                                  <p className="font-mono text-[11px] text-slate-500">{fmt(m.sentAt)} · {m.subject}</p>
                                  <p className="whitespace-pre-wrap mt-1">{m.body}</p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {assigned.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <h2 className="font-display text-xl font-bold text-navy mb-1">Writeups you are reviewing</h2>
                <p className="text-[13px] text-slate-600 mb-4">The editor asked you to read these as a second reviewer. Your decision goes to the editor, not to the author.</p>
                <ul className="divide-y divide-slate-100">
                  {assigned.map(a => (
                    <li key={a.slug} className="py-3 space-y-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <button onClick={() => { setReviewOpen(reviewOpen === a.slug ? '' : a.slug); setReviewNote('') }} aria-expanded={reviewOpen === a.slug} className="text-left text-[15px] font-semibold text-navy underline decoration-gold underline-offset-2">{a.title}</button>
                        <span className="font-mono text-[11px] text-slate-500">by {a.author} · {a.topic}</span>
                        {a.reviewerDecision && <span className="font-mono text-[10px] uppercase tracking-widest px-2 py-0.5 rounded bg-slate-100 text-slate-700 ml-auto">you {a.reviewerDecision === 'approved' ? 'approved' : 'asked for changes'}</span>}
                      </div>
                      {reviewOpen === a.slug && (
                        <div className="space-y-3 text-[14px]">
                          <p className="text-slate-600">{a.summary}</p>
                          <pre className="whitespace-pre-wrap font-sans text-[14px] bg-slate-50 border border-slate-200 rounded-lg p-3 max-h-[480px] overflow-auto">{a.body}</pre>
                          <div><h3 className="font-semibold text-navy">Sources</h3><pre className="whitespace-pre-wrap font-mono text-[12px]">{a.sources}</pre></div>
                          {a.reviewNotes && <div><h3 className="font-semibold text-navy">Review notes</h3><pre className="whitespace-pre-wrap font-mono text-[12px] bg-slate-50 border border-slate-200 rounded-lg p-3">{a.reviewNotes}</pre></div>}
                          {a.canDecide ? (
                            <div className="space-y-2">
                              <label htmlFor={`note-${a.slug}`} className={label}>Your notes for the editor (needed to ask for changes)</label>
                              <textarea id={`note-${a.slug}`} value={reviewNote} onChange={e => setReviewNote(e.target.value)} rows={4} className={field} />
                              <div className="flex flex-wrap gap-3">
                                <button onClick={() => decide(a.slug, 'approve')} disabled={busy} className={`${btn} bg-navy text-white`}>Approve</button>
                                <button onClick={() => decide(a.slug, 'changes')} disabled={busy || !reviewNote.trim()} className={`${btn} border border-navy text-navy`}>Ask for changes</button>
                              </div>
                            </div>
                          ) : <p className="text-slate-500">This article has moved on from review.</p>}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
