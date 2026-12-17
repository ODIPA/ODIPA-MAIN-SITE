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

/** The standard email for each status. The automatic review's reply can replace it. */
function emailTemplate(status, e) {
  const noun = kindOf(e.kind).label.toLowerCase().replace('something else', 'writeup')
  const hi = `Hi ${firstName(e.author)},`
  const t = `"${e.title}"`
  const end = 'The ODIPA Team'
  switch (status) {
    case 'submitted':
      return {
        subject: `We received ${t}`,
        body: `${hi}\n\nThank you for sending ${t}. It is in our review queue now. We first check the facts, sources and style, then an editor reads it.\n\nYou can follow its status any time at ${SUBMIT_PAGE()}\n\n${end}`,
      }
    case 'in-review':
      return {
        subject: `${t} is in review`,
        body: `${hi}\n\nYour ${noun} ${t} is in review. We will write again when it is approved or if we need any changes.\n\n${end}`,
      }
    case 'changes-requested':
      return {
        subject: `A few changes for ${t}`,
        body: `${hi}\n\nThank you for ${t}. Before we can publish it, please make the changes below.\n\n1. \n\nWhen you are done, open your article at ${SUBMIT_PAGE()} and send the new version.\n\n${end}`,
      }
    case 'approved':
      return {
        subject: `${t} is approved`,
        body: `${hi}\n\nGood news. Your ${noun} ${t} is approved. ${kindOf(e.kind).research ? 'It now goes to our publishing step, and we will tell you when it is scheduled.' : 'It will go live on the ODIPA site soon, and we will send you the link when it does.'}\n\nThank you for your work on it.\n\n${end}`,
      }
    case 'clarification':
      return {
        subject: `A question about ${t}`,
        body: `${hi}\n\nThank you for ${t}. Before we can move it forward we need a little more from you.\n\n${(e.questions || []).length ? e.questions.map((q, n) => `${n + 1}. ${q}`).join('\n') : '1. '}\n\nYou can reply to this email, or open your writeup at ${SUBMIT_PAGE()} and send a new version.\n\n${end}`,
      }
    case 'revised-draft':
      return {
        subject: `A revised draft of ${t} for your review`,
        body: `${hi}\n\nWe suggest some edits to ${t}: ${e.revisedChanges || 'wording and link fixes'}. Please check each one, including any suggested sources.\n\nYour revised draft is waiting for you at ${SUBMIT_PAGE()}. We do not send documents by email. Please open the page, read the revised draft, load it into the form if you are happy with it, and send it as your new version. If you disagree with any edit, change it back and tell us why.\n\n${end}`,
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
    canEdit: (e.review === 'submitted' || e.review === 'changes-requested'),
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
  }
}

/** A submission as the Submissions Pipeline shows it to an admin. */
function adminFields(e) {
  if (!isSubmission(e)) return {}
  return {
    slug: e.rowKey, title: e.title, summary: e.summary, author: e.author, body: e.body, sources: e.sources,
    questions: parseList(e.authorQuestions), revisedEdits: parseList(e.revisedEdits), revisedChanges: e.revisedChanges || '', hasRevised: !!e.revisedBody,
    revisedBody: e.revisedBody || '', revisedSources: e.revisedSources || '', revisedSharedAt: e.revisedSharedAt || '',
    exportedAt: e.exportedAt || '', handedOffAt: e.handedOffAt || '', handedOffSlug: e.handedOffSlug || '',
    submittedBy: e.submittedBy, submittedAt: e.submittedAt || '', topic: e.topic || 'Other',
    kind: kindOf(e.kind).value, kindLabel: kindOf(e.kind).label, research: isResearch(e), review: e.review || '',
    version: e.version || 1, reviewedVersion: e.reviewedVersion || 0, reviewedAt: e.reviewedAt || '',
    reviewNotes: e.reviewNotes || '', recommendation: e.recommendation || '',
    suggestedSubject: e.suggestedSubject || '', suggestedBody: e.suggestedBody || '',
    reviewer: e.reviewer || '', reviewerDecision: e.reviewerDecision || '', reviewerNote: e.reviewerNote || '', reviewerAt: e.reviewerAt || '',
    emails: parseList(e.emails), history: parseList(e.history),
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
  STATUSES, LABELS, TOPICS, KINDS, limitsFor, kindOf, isResearch, MAX_OPEN_PER_PERSON, SUBMIT_PAGE, parseList, packEmails, isSubmission,
  emailTemplate, exportMarkdown, statusPatch, validateSubmission, toVolunteer, toReviewer, adminFields, emailHtml, listSubmissions,
}
