/**
 * Volunteer submissions.
 *
 * A submission of any type (article, research brief and so on) is kept in its
 * own store (submissionStore.js) and reviewed in the Submissions Pipeline.
 * These fields track the review:
 *
 *   submittedBy      the volunteer's odipa.org address (the author contact)
 *   review           submitted | in-review | changes-requested | approved | handed-off
 *   version          goes up each time the volunteer sends a new version
 *   reviewedVersion  the version the automatic review last read
 *   reviewNotes      the automatic review, as plain text for the editor
 *   suggestedSubject / suggestedBody   the reply the automatic review drafted
 *   reviewer, reviewerDecision, reviewerNote   the optional second reviewer
 *   emails           JSON list of author emails. Each status change adds one,
 *                    and none is sent until an admin presses Send.
 *   history          JSON list of status changes, newest last
 *
 * Nothing in this file sends email or publishes anything.
 */
const A = require('./articles')
const store = require('./submissionStore')

const STATUSES = ['submitted', 'in-review', 'changes-requested', 'approved', 'handed-off']
const LABELS = {
  submitted: 'Submitted', 'in-review': 'In review', 'changes-requested': 'Changes requested',
  approved: 'Approved', 'handed-off': 'Handed off',
}
const TOPICS = [
  'Data breaches', 'Scams and phishing', 'Apps, phones and devices', 'Privacy laws and your rights',
  'AI and privacy', 'Kids, teens and families', 'Workplace privacy', 'Health and money privacy', 'Other',
]
// What the writeup is. The volunteer picks one. Research types get the research
// review and, once approved, go on to the research release process. An approved
// Article is handed off as a draft in the Articles Dashboard.
const KINDS = [
  { value: 'article', label: 'Article', research: false },
  { value: 'research-brief', label: 'Research Brief', research: true },
  { value: 'privacy-digest', label: 'Privacy Digest', research: true },
  { value: 'special-investigation', label: 'Special Investigation', research: true },
  { value: 'annual-report', label: 'Annual Report', research: true },
  { value: 'other', label: 'Something else', research: false },
]
const kindOf = v => KINDS.find(k => k.value === String(v || '')) || KINDS[0]
const isResearch = e => kindOf(e && e.kind).research
// Articles keep the Articles Dashboard limit, because they are handed off to it.
// Reports and other writeups can be much longer.
const limitsFor = kind => (kindOf(kind).value === 'article' ? { body: A.LIMITS.body, sources: A.LIMITS.sources } : { body: 100000, sources: 10000 })
const MAX_OPEN_PER_PERSON = 10
const SITE = () => String(process.env.SITE_URL || 'https://www.odipa.org').replace(/\/+$/, '')
const SUBMIT_PAGE = () => `${SITE()}/admin/submit/`

const parseList = s => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : [] } catch (e) { return [] } }
const firstName = author => String(author || '').trim().split(/\s+/)[0] || 'there'
const oneLine = (v, max) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max)
const isSubmission = e => !!(e && e.submittedBy)

/**
 * The email list as JSON, dropping the oldest until it fits. A text field in
 * Azure Table storage holds at most 64 KB, which is 32,000 characters.
 */
function packEmails(list) {
  let l = list.slice(-20)
  let json = JSON.stringify(l)
  while (json.length > 30000 && l.length > 1) { l = l.slice(1); json = JSON.stringify(l) }
  return json
}

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const REMIND_DAYS = 7
const MAX_ANSWER = 3000

/** The questions put to the writer: { id, text, source, askedAt ('' until the email is sent), answer, answeredAt, resolvedAt }. */
const qaList = e => parseList(e.qa).map(q => Object.assign({ type: 'question' }, q))
const packQa = list => JSON.stringify(list.slice(-40))
/** Notes and answers that are not in the email list or the status history. */
const threadList = e => parseList(e.thread)
function packThread(list) {
  let l = list.slice(-60)
  let json = JSON.stringify(l)
  while (json.length > 30000 && l.length > 1) { l = l.slice(1); json = JSON.stringify(l) }
  return json
}
const trim = (v, n) => String(v == null ? '' : v).replace(/\u0000/g, '').trim().slice(0, n)

/**
 * One list of everything that happened, oldest first, for the admin, the writer
 * or the second reviewer. 'team' entries (a second reviewer's note) are never shown to the writer.
 * `by` is editor, writer, reviewer or system.
 */
function timelineFor(e, audience) {
  const out = []
  for (const h of parseList(e.history)) {
    out.push({ at: h.at, by: h.by === 'automatic review' ? 'system' : (h.by === e.submittedBy ? 'writer' : 'editor'), kind: 'status', text: h.by === 'automatic review' ? 'The automatic review finished' : `Moved to ${LABELS[h.status] || h.status}`, audience: h.by === 'automatic review' ? 'team' : 'all' })
  }
  for (const m of parseList(e.emails)) if (m.sentAt) out.push({ at: m.sentAt, by: 'editor', kind: 'email', text: m.subject, audience: 'all' })
  for (const q of qaList(e)) {
    if (q.askedAt) out.push({ at: q.askedAt, by: 'editor', kind: 'question', text: q.text, audience: 'all' })
  }
  // An editor's message reaches the writer only when its notice email is sent, so it is flagged until then.
  for (const t of threadList(e)) out.push({ at: t.at, by: t.by === 'author' ? 'writer' : t.by === 'admin' ? 'editor' : t.by, kind: t.kind, text: t.text, audience: t.audience || 'all', unsent: !!t.unsent })
  return out.filter(x => x.at && (audience === 'team' || (x.audience === 'all' && !x.unsent))).sort((a, b) => String(a.at).localeCompare(String(b.at)))
}

/** A saved JSON object, or null. */
function parseList2(v) { try { const o = JSON.parse(v || 'null'); return o && typeof o === 'object' && !Array.isArray(o) ? o : null } catch (e) { return null } }

/** Questions and change requests the writer has been sent and has not yet dealt with. */
const openItems = e => qaList(e).filter(q => q.askedAt && !q.resolvedAt && !q.answer)
/** The writer can edit while the piece is theirs, or while a change request is not yet resolved. */
// A ticked change stays open until the team resolves it, so the new version can still be sent after the tick.
// It is also theirs once a request email has gone out that asks for changes, even one sent before the requests were kept on the page.
// Only an email sent after the latest version counts, so a writer who has already sent the new version is not told to revise again.
const lastSubmittedAt = e => parseList(e.history).filter(h => h.status === 'submitted' && h.at).map(h => String(h.at)).sort().pop() || ''
const askedByEmail = e => {
  if (e.recommendation !== 'request-changes') return false
  const since = [String(e.reviewedAt || ''), lastSubmittedAt(e)].sort().pop()
  return parseList(e.emails).some(m => m.sentAt && ['feedback', 'clarification', 'changes-requested'].includes(m.status) && m.sentAt >= since)
}
const canEditNow = e => e.review === 'submitted' || e.review === 'changes-requested' || (e.review === 'in-review' && (qaList(e).some(q => q.type === 'change' && q.askedAt && !q.resolvedAt) || askedByEmail(e)))

/** The numbered list in an email, as separate items. A line ending in a question mark is a question, the rest are changes. */
function itemsFromEmail(body) {
  const items = []
  for (const line of String(body || '').replace(/\r/g, '').split('\n')) {
    const m = /^\s*\d+[.)]\s+(\S.*)$/.exec(line)
    if (m) { items.push(m[1].trim()); continue }
    if (items.length && line.trim() && !/^(thanks|thank you|the odipa team|what you need|what happens)/i.test(line.trim())) items[items.length - 1] += ` ${line.trim()}`
    else if (!line.trim() && items.length) break
  }
  return items.slice(0, 12).map(t => ({ text: t.slice(0, 500), type: /\?\s*$/.test(t) ? 'question' : 'change' }))
}

/** What the writer should do next, for the panel on their page. */
function nextStepFor(e) {
  const open = openItems(e)
  if (e.review === 'handed-off') return 'done'
  if (e.review === 'approved') return 'approved'
  if (open.length === 0 && qaList(e).length === 0 && askedByEmail(e)) return 'revise'
  if (e.review === 'changes-requested') return open.length ? 'answer' : (e.revisedSharedAt && e.revisedBody ? 'check-edits' : 'revise')
  if (open.length) return 'answer'
  if (e.review === 'in-review') return 'reviewing'
  return Number(e.version || 1) > 1 ? 'resubmitted' : 'received'
}

/**
 * Every email to a writer is a notification. The work happens on their page, so each one ends
 * by saying so. `counts` adds how many questions and changes are waiting there.
 */
function withPageNotice(body, counts) {
  const text = String(body || '').trimEnd()
  const c = counts || {}
  const waiting = [c.questions ? `${c.questions} question${c.questions === 1 ? '' : 's'}` : '', c.changes ? `${c.changes} change${c.changes === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ')
  const page = SUBMIT_PAGE()
  if (text.includes(page) && !waiting) return text
  const lines = []
  if (waiting) {
    lines.push(`There ${(c.questions || 0) + (c.changes || 0) === 1 ? 'is' : 'are'} ${waiting} waiting for you.`)
    lines.push(`Please open your page to answer and make changes, all in one place: ${page}`)
    lines.push('You can also reply to this email, but answers on the page reach the right person faster.')
  } else {
    // Approval and published emails go through here too, so do not tell the writer they have work to do.
    lines.push(`Your page shows everything about this writeup, and it is where you answer anything we ask: ${page}`)
  }
  // The sign-off stays last.
  const m = /\n+(The ODIPA Team)\s*$/.exec(text)
  const main = m ? text.slice(0, m.index).trimEnd() : text
  return `${main}\n\n${lines.join(' ')}${m ? '\n\nThe ODIPA Team' : ''}`
}

/** Numbered lists of what the writer is being asked, as text for the notice emails. */
function listItems(e) {
  const out = []
  if ((e.questions || []).length) out.push('Questions:', ...e.questions.map((q, n) => `${n + 1}. ${q}`))
  if ((e.changes || []).length) out.push(...(out.length ? [''] : []), 'Changes:', ...e.changes.map((q, n) => `${n + 1}. ${q}`))
  return out.length ? out.join('\n') : '1. '
}

/** The standard email for each status. The automatic review's reply can replace it. */
function emailTemplate(status, e) {
  const noun = kindOf(e.kind).label.toLowerCase().replace('something else', 'writeup')
  const hi = `Hi ${firstName(e.author)},`
  const t = `"${e.title}"`
  const end = 'The ODIPA Team'
  // Every email says what happened, the one thing the writer needs to do, and what happens next.
  switch (status) {
    case 'submitted':
      return {
        subject: `We received ${t}`,
        body: `${hi}\n\nThank you for sending ${t}. We have it.\n\nWhat you need to do: nothing yet.\n\nWhat happens next: we check the facts, sources and style, then an editor reads it. We will write again if we need anything. You can follow its status any time at ${SUBMIT_PAGE()}\n\n${end}`,
      }
    case 'in-review':
      return {
        subject: `${t} is being reviewed`,
        body: `${hi}\n\nYour ${noun} ${t} has passed our first checks and an editor is reading it.\n\nWhat you need to do: nothing yet.\n\nWhat happens next: we will write again when we need something from you, or when it is approved.\n\n${end}`,
      }
    case 'changes-requested':
      return {
        subject: `Changes needed for ${t}`,
        body: `${hi}\n\nThank you for ${t}. Before we can move it forward, we need the following from you.\n\n1. \n\nWhat you need to do: make these changes, then open your writeup at ${SUBMIT_PAGE()} and send the new version. If anything is unclear, reply to this email.\n\nWhat happens next: we review the new version and write to you again.\n\n${end}`,
      }
    case 'approved':
      return {
        subject: `${t} is approved`,
        body: `${hi}\n\nGood news. Your ${noun} ${t} is approved.\n\nWhat you need to do: nothing.\n\nWhat happens next: ${kindOf(e.kind).research ? 'it goes to our publishing step, and we will tell you when it is scheduled.' : 'it will go live on the ODIPA site soon, and we will send you the link when it does.'}\n\nThank you for your work on it.\n\n${end}`,
      }
    case 'clarification':
      return {
        subject: `${(e.changes || []).length ? 'Questions and changes' : 'Questions'} about ${t}`,
        body: `${hi}\n\nThank you for ${t}. Before we can move it forward, we need a few things from you.\n\n${listItems(e)}\n\nWhat you need to do: open ${SUBMIT_PAGE()}. Answer each question and make each change there, all in one place. You do not need to resend the writeup separately.\n\nWhat happens next: we are told when you answer, and we will write again if we need anything more.\n\n${end}`,
      }
    case 'message':
      return {
        subject: `A message about ${t}`,
        body: `${hi}\n\nYou have a new message from the ODIPA team about ${t}.\n\nWhat you need to do: open ${SUBMIT_PAGE()} to read it and reply there.\n\n${end}`,
      }
    case 'reminder':
      return {
        subject: `A reminder about ${t}`,
        body: `${hi}\n\nA few days ago we asked you for some things about ${t}. They are still waiting.\n\n${listItems(e)}\n\nWhat you need to do: open ${SUBMIT_PAGE()} and answer or make each one there.\n\nWhat happens next: once you do, we pick it up again. If you no longer want to go ahead, reply and tell us.\n\n${end}`,
      }
    case 'revised-draft':
      return {
        subject: `Please check the final edits to ${t}`,
        body: `${hi}\n\nWe have made some small edits to ${t}: ${e.revisedChanges || 'wording and link fixes'}.\n\nWhat you need to do: open ${SUBMIT_PAGE()}, read the revised draft and check each edit, including any suggested sources. If you are happy with it, choose Start from our suggested edits and send it as your new version. If you disagree with an edit, change it back and tell us why. We do not send documents by email.\n\nWhat happens next: we check your new version and, if everything is in order, approve it.\n\n${end}`,
      }
    case 'published':
      return {
        subject: `${t} is live`,
        body: `${hi}\n\nYour ${noun} ${t} is now live on the ODIPA site.\n\nHere is the link: [add the link]\n\nWhat you need to do: nothing. You are welcome to share it.\n\nThank you for your work on it.\n\n${end}`,
      }
    default:
      return null
  }
}

/**
 * The fields to merge into the row when the review status changes. Adds one
 * unsent author email for the new status and a history entry. Older unsent
 * emails stay in the list until an admin sends or discards them.
 */
function statusPatch(e, status, opts) {
  const o = opts || {}
  const now = new Date().toISOString()
  const patch = { review: status }
  const history = parseList(e.history)
  history.push({ status, at: now, by: o.by || 'admin' })
  patch.history = JSON.stringify(history.slice(-30))
  const tpl = emailTemplate(status, Object.assign({}, e, o.fields || {}))
  if (tpl && !o.noEmail) {
    const subject = oneLine(o.subject || tpl.subject, 200)
    const body = String(o.body || tpl.body).slice(0, 4000)
    const emails = parseList(e.emails)
    emails.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, status, subject, body, createdAt: now, sentAt: '', discardedAt: '' })
    patch.emails = packEmails(emails)
  }
  return patch
}

/** Check a volunteer's fields. Returns { error } or { value }. */
function validateSubmission(input) {
  // Never cut a writeup short without saying so.
  const src = input || {}
  const max = limitsFor(src.kind)
  const n = x => x.toLocaleString('en-US')
  const body = String(src.body || ''), sources = String(src.sources || '')
  if (body.length > max.body) return { error: `Your text is ${n(body.length)} characters and the limit is ${n(max.body)}. Please shorten it, or split it into parts and submit each part.` }
  if (sources.length > max.sources) return { error: `Your sources are ${n(sources.length)} characters and the limit is ${n(max.sources)}. Please list the most important ones.` }
  const v = A.validateFields(input)
  if (v.error) return v
  // validateFields cuts to the Articles Dashboard limits, so put the full text back.
  const f = Object.assign({}, v.value, { body, sources })
  const missing = []
  if (!f.author) missing.push('your name as it should appear')
  if (!f.summary) missing.push('a one or two sentence summary')
  if (!String(f.body).trim()) missing.push('the text of your writeup')
  if (A.parseSources(f.sources).length < 1) missing.push('at least one source as "Label | https://link"')
  if (missing.length) return { error: `Please add ${missing.join(', ')}.` }
  const topic = TOPICS.includes(String(input && input.topic)) ? String(input.topic) : 'Other'
  const kind = kindOf(input && input.kind).value
  return { value: Object.assign({}, f, { topic, kind }) }
}

/** What the author may see about their own piece. Unsent emails stay private. */
function toVolunteer(e) {
  const messages = parseList(e.emails).filter(m => m.sentAt).map(m => ({ subject: m.subject, body: m.body, sentAt: m.sentAt, status: m.status }))
  return {
    slug: e.rowKey, title: e.title, summary: e.summary, author: e.author, body: e.body, sources: e.sources,
    topic: e.topic || 'Other', kind: kindOf(e.kind).value, kindLabel: kindOf(e.kind).label,
    review: e.review, reviewLabel: LABELS[e.review] || e.review,
    submittedAt: e.submittedAt || '', updatedAt: e.updatedAt || '', handedOffAt: e.handedOffAt || '',
    canEdit: canEditNow(e),
    questions: qaList(e).filter(q => q.askedAt).map(q => ({ id: q.id, type: q.type, text: q.text, askedAt: q.askedAt, answer: q.answer || '', answeredAt: q.answeredAt || '', resolved: !!q.resolvedAt })),
    nextStep: nextStepFor(e), timeline: timelineFor(e, 'all'),
    revised: e.revisedSharedAt && e.revisedBody ? { body: e.revisedBody, sources: e.revisedSources || e.sources, changes: e.revisedChanges || '', edits: parseList(e.revisedEdits) } : null,
    messages,
  }
}

/** What an assigned second reviewer sees. */
function toReviewer(e) {
  return {
    slug: e.rowKey, title: e.title, summary: e.summary, author: e.author, body: e.body, sources: e.sources,
    topic: e.topic || 'Other', kind: kindOf(e.kind).value, kindLabel: kindOf(e.kind).label,
    review: e.review, reviewLabel: LABELS[e.review] || e.review,
    reviewNotes: e.reviewNotes || '', reviewerDecision: e.reviewerDecision || '', reviewerNote: e.reviewerNote || '',
    canDecide: e.review === 'submitted' || e.review === 'in-review',
    timeline: timelineFor(e, 'team'),
  }
}

/** A submission as the Submissions Pipeline shows it to an admin. */
function adminFields(e) {
  if (!isSubmission(e)) return {}
  return {
    slug: e.rowKey, title: e.title, summary: e.summary, author: e.author, body: e.body, sources: e.sources,
    questions: parseList(e.authorQuestions), changes: parseList(e.authorChanges), revisedEdits: parseList(e.revisedEdits), revisedChanges: e.revisedChanges || '', hasRevised: !!e.revisedBody,
    revisedBody: e.revisedBody || '', revisedSources: e.revisedSources || '', revisedSharedAt: e.revisedSharedAt || '',
    exportedAt: e.exportedAt || '', handedOffAt: e.handedOffAt || '', handedOffSlug: e.handedOffSlug || '',
    submittedBy: e.submittedBy, submittedAt: e.submittedAt || '', topic: e.topic || 'Other',
    kind: kindOf(e.kind).value, kindLabel: kindOf(e.kind).label, research: isResearch(e), review: e.review || '',
    version: e.version || 1, reviewedVersion: e.reviewedVersion || 0, reviewedAt: e.reviewedAt || '',
    reviewNotes: e.reviewNotes || '', recommendation: e.recommendation || '',
    suggestedSubject: e.suggestedSubject || '', suggestedBody: e.suggestedBody || '',
    reviewer: e.reviewer || '', reviewerDecision: e.reviewerDecision || '', reviewerNote: e.reviewerNote || '', reviewerAt: e.reviewerAt || '',
    emails: parseList(e.emails), history: parseList(e.history),
    qa: qaList(e), timeline: timelineFor(e, 'team'),
    suggestion: (() => { const g = parseList2(e.suggestion); return g && g.status === 'pending' ? g : null })(),
    analysisPending: e.analysisPending || '',
    // The writer wrote last, and nobody on the team has answered since.
    writerMessaged: (() => { const m = threadList(e).filter(t => t.kind === 'message'); const last = m[m.length - 1]; return !!last && last.by === 'author' })(),
    answersWaiting: qaList(e).filter(q => q.answer && !q.resolvedAt).length,
    unanswered: qaList(e).filter(q => q.askedAt && !q.answer && !q.resolvedAt).length,
  }
}

/** Plain text to email HTML, escaped, one <p> per paragraph. */
function emailHtml(text, teamAddress) {
  const paras = String(text).replace(/\r/g, '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
    .map(p => `<p style="font-size:14px;line-height:1.7;color:#1C2536;margin:0 0 14px">${A.esc(p).replace(/\n/g, '<br>')}</p>`).join('')
  return `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1C2536">
      <div style="background:#0B1F3A;padding:16px 20px;margin-bottom:22px;border-radius:8px">
        <img src="https://www.odipa.org/logo-dark-sm.png" alt="ODIPA" height="36" style="display:block;height:36px" />
      </div>
      ${paras}
      <p style="font-size:12px;color:#667;margin:20px 0 0">Replies reach our team at ${A.esc(teamAddress)}.</p>
    </div>`
}

async function listSubmissions() {
  return (await store.list()).filter(isSubmission)
}

/**
 * The text file the research intake task reads. Plain markdown: the writer's
 * headline, byline, type, date, summary, the text and the sources. Sections use
 * ## headings, lists use 1. and -, links use [text](https://...).
 */
function exportMarkdown(e) {
  const date = String(e.submittedAt || '').slice(0, 10)
  const sources = A.parseSources(e.sources).map(x => `- ${x.label}: ${x.href}`).join('\n')
  const text = [`# ${e.title}`, '', `By ${e.author}`, `Type: ${kindOf(e.kind).label}`, date ? `Date: ${date}` : '', '', e.summary, '', e.body, '', '## Sources', '', sources]
    .filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n') + '\n'
  const stem = A.slugify(e.title).slice(0, 60).replace(/-+$/, '') || 'writeup'
  return { filename: `${stem}.md`, text }
}

module.exports = {
  parseObject: parseList2,
  itemsFromEmail, askedByEmail,
  openItems, canEditNow,
  withPageNotice,
  newId, REMIND_DAYS, MAX_ANSWER, qaList, packQa, threadList, packThread, trim, timelineFor, nextStepFor,
  STATUSES, LABELS, TOPICS, KINDS, limitsFor, kindOf, isResearch, MAX_OPEN_PER_PERSON, SUBMIT_PAGE, parseList, packEmails, isSubmission,
  emailTemplate, exportMarkdown, statusPatch, validateSubmission, toVolunteer, toReviewer, adminFields, emailHtml, listSubmissions,
}
