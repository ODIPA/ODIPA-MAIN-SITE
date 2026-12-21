/**
 * Automatic first review of volunteer submissions, POST /api/submissions-review
 * Admin-only (x-admin-key). Called every hour by
 * .github/workflows/submission-reviews.yml, and by the "Run the automatic
 * review now" button in the Submissions Pipeline.
 *
 *   { limit?: 1-2, skip?: [slug] }   works on waiting submissions (status
 *        Submitted, new version not yet reviewed). The first request starts a
 *        piece's fact check and lists it as pending. A later request collects
 *        the answer and moves the piece to In review with notes, a suggested
 *        reply and an unsent "in review" email for the author.
 *   { redo: true, dryRun?: false }   sends pieces whose review was saved without
 *        a fact check back to Submitted, so they are reviewed again. Only
 *        pieces still In review that nobody has acted on are touched, so a sent
 *        email, a shared draft or a second reviewer's decision is left as it is.
 *        Dry run unless dryRun is false.
 *   { nudge: true }                  one reminder email to the team saying how
 *        many submissions wait for a decision. Sent only when some do.
 *
 * Static Web Apps cuts a request off after 45 seconds, too short for a fact
 * check with web search, so the check runs as an Anthropic Message Batch. When
 * a try with web search fails, the next goes without search, and after three
 * failed tries the notes come from the code checks alone, so one piece can
 * never block the queue.
 * Nothing here publishes anything or emails an author.
 */
const { isAdminRequest } = require('../_shared/adminAuth')
const { respond, sendHtmlEmail } = require('../_shared/mailer')
const A = require('../_shared/articles')
const S = require('../_shared/submissions')
const store = require('../_shared/submissionStore')
const { notifyTeam } = require('../_shared/submissionNotify')
const { reviewSubmission, startFactCheck, collectFactCheck, dropFactCheck } = require('../_shared/submissionReview')

const RETENTION_DAYS = 30
const MAX_TRIES = 3
// A batch ends within a day. One still running after this is given up on.
const GIVE_UP_MS = 25 * 3600000
const waiting = e => S.isSubmission(e) && e.review === 'submitted' && Number(e.reviewedVersion || 0) !== Number(e.version || 1)

/** Send the team the findings for one reviewed writeup. No attachment, and only the slug is ever logged. */
async function emailFindings(context, ent, patch) {
  const to = process.env.SUBMISSIONS_NUDGE_EMAIL || process.env.INQUIRY_NUDGE_EMAIL
  if (!to) return
  const rec = patch.recommendation === 'approve' ? 'approve' : patch.recommendation === 'request-changes' ? 'request changes' : 'check by hand'
  const subject = `ODIPA submission reviewed: ${String(ent.title).replace(/\s+/g, ' ')} (${rec})`.slice(0, 200)
  const text = [`${S.kindOf(ent.kind).label} by ${ent.author}: ${ent.title}`, '', patch.reviewNotes, '', patch.revisedChanges ? `Revised draft: ${patch.revisedChanges}.` : 'No revised draft.', '', 'The feedback email to the writer is drafted and not sent. Open https://www.odipa.org/admin/submissions/'].join('\n')
  try {
    await sendHtmlEmail({ to, subject, html: `<pre style="font-family:sans-serif;font-size:14px;white-space:pre-wrap">${A.esc(text)}</pre>`, plainText: text })
  } catch (e) { context.log.warn(`Findings email failed for ${ent.rowKey}: ${e.message}`) }
}

/**
 * Move one piece's fact check forward. Returns { model } or { error } when the
 * piece is ready for its notes, { pending: true } while the check runs, and
 * { failed: true } when it could not start and will be tried again.
 */
async function factCheck(context, ent) {
  let tries = Number(ent.reviewAttempts || 0)
  const current = ent.reviewBatchId && Number(ent.reviewBatchVersion || 0) === Number(ent.version || 1)
  if (current) {
    let got = await collectFactCheck(ent.reviewBatchId)
    if (got.pending && Date.now() - Date.parse(ent.reviewBatchAt) > GIVE_UP_MS) got = { error: 'the fact check took too long' }
    if (got.pending) return got
    // The batch is removed by the caller only after the result is saved.
    if (got.model) return got
    context.log.warn(`Fact check failed for ${ent.rowKey}: ${got.error}`)
    tries++
    await store.patch(ent.rowKey, { reviewAttempts: tries, reviewBatchId: '' })
    await dropFactCheck(ent.reviewBatchId)
    if (tries >= MAX_TRIES) return { error: got.error }
  } else if (ent.reviewBatchId) {
    // The writer sent a new version, so the old version's check is not needed.
    await dropFactCheck(ent.reviewBatchId)
  }
  try {
    const id = await startFactCheck(ent, { search: tries === 0 })
    await store.patch(ent.rowKey, { reviewBatchId: id, reviewBatchVersion: Number(ent.version || 1), reviewBatchAt: new Date().toISOString() })
    return { pending: true }
  } catch (e) {
    context.log.warn(`Fact check did not start for ${ent.rowKey}: ${e.message}`)
    await store.patch(ent.rowKey, { reviewAttempts: tries + 1 })
    return tries + 1 >= MAX_TRIES ? { error: e.message } : { failed: true }
  }
}

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  if (req.method !== 'POST') return respond(context, 405, { error: 'Method not allowed' })
  if (!isAdminRequest(req)) return respond(context, 401, { error: 'Unauthorized' })
  const b = req.body || {}

  try {
    // Retention: a writeup is deleted 30 days after it is handed off. Dry run unless dryRun is false.
    if (b.purge === true) {
      const cutoff = Date.now() - RETENTION_DAYS * 86400000
      const old = (await S.listSubmissions()).filter(e => e.review === 'handed-off' && Date.parse(e.handedOffAt || e.updatedAt || '') < cutoff)
      if (b.dryRun !== false) return respond(context, 200, { ok: true, dryRun: true, wouldDelete: old.length })
      for (const e of old) await store.del(e.rowKey)
      return respond(context, 200, { ok: true, dryRun: false, deleted: old.length })
    }

    if (b.redo === true) {
      // Notes written without a fact check are saved with no model answer.
      // Any email sent to the writer since the review (feedback or a clarification) counts as acting on it.
      const noCheck = (await S.listSubmissions()).filter(e => e.review === 'in-review' && String(e.reviewJson || '').startsWith('{"model":null'))
      const actedOn = e => e.revisedSharedAt || e.reviewerDecision || e.reviewerNote || S.parseList(e.emails).some(m => m.sentAt && (!e.reviewedAt || m.sentAt >= e.reviewedAt))
      const unchecked = noCheck.filter(e => !actedOn(e))
      const skipped = noCheck.length - unchecked.length
      if (b.dryRun !== false) return respond(context, 200, { ok: true, dryRun: true, wouldRedo: unchecked.length, skipped })
      for (const e of unchecked) {
        const move = S.statusPatch(e, 'submitted', { by: 'fact check redo', noEmail: true })
        await store.patch(e.rowKey, Object.assign(move, { reviewedVersion: 0, reviewAttempts: 0 }))
      }
      return respond(context, 200, { ok: true, dryRun: false, redone: unchecked.length, skipped })
    }

    // Reminders: when the writer has had open questions for 7 days, draft a reminder email.
    // It is drafted only, and waits for an admin to press Send. One per week at most.
    if (b.remind === true) {
      const cutoff = Date.now() - S.REMIND_DAYS * 86400000
      let drafted = 0
      for (const e of await S.listSubmissions()) {
        if (e.review === 'handed-off') continue
        const open = S.qaList(e).filter(q => q.askedAt && !q.answer && !q.resolvedAt)
        if (!open.length || Date.parse(open.reduce((a, q) => (q.askedAt < a ? q.askedAt : a), open[0].askedAt)) > cutoff) continue
        if (e.reminderDraftedAt && Date.parse(e.reminderDraftedAt) > cutoff) continue
        const tpl = S.emailTemplate('reminder', Object.assign({}, e, { questions: open.filter(q => q.type === 'question').map(q => q.text), changes: open.filter(q => q.type === 'change').map(q => q.text) }))
        const now = new Date().toISOString()
        const emails = S.parseList(e.emails)
        emails.push({ id: S.newId(), status: 'reminder', subject: tpl.subject, body: tpl.body, createdAt: now, sentAt: '', discardedAt: '' })
        await store.patch(e.rowKey, { emails: S.packEmails(emails), reminderDraftedAt: now })
        drafted++
      }
      if (drafted) await notifyTeam(context, 'reminders', `ODIPA submissions: ${drafted} reminder${drafted === 1 ? '' : 's'} to send`, `${drafted} writer${drafted === 1 ? ' has' : 's have'} had open questions for more than ${S.REMIND_DAYS} days. A reminder is drafted on each card and waits for you to press Send.\n\nOpen https://www.odipa.org/admin/submissions/`)
      return respond(context, 200, { ok: true, drafted })
    }

    if (b.nudge === true) {
      const all = await S.listSubmissions()
      const decide = all.filter(e => e.review === 'in-review').length
      const emails = all.reduce((n, e) => n + S.parseList(e.emails).filter(m => !m.sentAt && !m.discardedAt).length, 0)
      const to = process.env.SUBMISSIONS_NUDGE_EMAIL || process.env.INQUIRY_NUDGE_EMAIL
      let sent = false
      if (to && (decide + emails) > 0) {
        try {
          const text = `${decide} volunteer writeup${decide === 1 ? '' : 's'} reviewed and waiting for your decision, and ${emails} author email${emails === 1 ? '' : 's'} waiting for your approval. Review at https://www.odipa.org/admin/submissions/`
          await sendHtmlEmail({ to, subject: `ODIPA submissions: ${decide} waiting for a decision`, html: `<p style="font-family:sans-serif;font-size:14px">${A.esc(text)}</p>`, plainText: text })
          sent = true
        } catch (e) { context.log.warn('Submission nudge failed:', e.message) }
      }
      return respond(context, 200, { ok: true, waitingDecision: decide, waitingEmails: emails, sent })
    }

    const skip = new Set(Array.isArray(b.skip) ? b.skip.map(String) : [])
    const asked = Number(b.limit)
    const limit = Number.isInteger(asked) && asked >= 1 ? Math.min(asked, 2) : 1
    const queue = (await S.listSubmissions()).filter(waiting).filter(e => !skip.has(e.rowKey))
      .sort((x, y) => String(x.submittedAt).localeCompare(String(y.submittedAt)))

    let reviewed = 0
    const failed = [], pending = []
    for (const ent of queue.slice(0, limit)) {
      let patch, check
      try {
        check = await factCheck(context, ent)
        if (check.pending) { pending.push(ent.rowKey); continue }
        if (check.failed) { failed.push(ent.rowKey); continue }
        patch = await reviewSubmission(ent, check)
      } catch (e) {
        context.log.warn(`Review failed for ${ent.rowKey}: ${e.message}`)
        failed.push(ent.rowKey)
        continue
      }
      // The volunteer may have sent a new version while the review ran.
      const now = await store.get(ent.rowKey)
      if (!now || Number(now.version || 1) !== Number(ent.version || 1) || now.review !== 'submitted') { failed.push(ent.rowKey); continue }
      // The writer's feedback is drafted now and waits, unsent, for an admin. Drafts about an older version are dropped.
      const move = S.statusPatch(now, 'in-review', { by: 'automatic review', noEmail: true })
      const stamp = new Date().toISOString()
      const emails = S.parseList(now.emails).map(m => (m.status === 'feedback' && !m.sentAt && !m.discardedAt ? Object.assign(m, { discardedAt: stamp }) : m))
      const tpl = S.emailTemplate('in-review', now)
      // What the review needs from the writer becomes questions and change requests on their page.
      // Sending the feedback email is what puts them there, so the email only tells the writer to open the page.
      // Keep unsent items that a waiting questions email still points to, so it never sends with nothing behind it.
      const inDrafts = new Set(S.parseList(now.emails).filter(m => !m.sentAt && !m.discardedAt && m.status !== 'feedback').flatMap(m => m.qids || []))
      const qa = S.qaList(now).filter(q => q.askedAt || q.source !== 'review' || inDrafts.has(q.id))
      const items = [...S.parseList(patch.authorQuestions).map(t => ({ t, type: 'question' })), ...S.parseList(patch.authorChanges).map(t => ({ t, type: 'change' }))]
      const qids = []
      for (const it of items) {
        if (qa.some(q => q.text === it.t && q.type === it.type)) continue
        const id = S.newId()
        qa.push({ id, type: it.type, text: it.t, source: 'review', askedAt: '', answer: '', answeredAt: '', resolvedAt: '' })
        qids.push(id)
      }
      // Count what will be open on the page once this email is sent, not repeats of items already answered or resolved.
      const waiting = qa.filter(q => qids.includes(q.id) || (q.askedAt && !q.answer && !q.resolvedAt))
      const feedbackBody = S.withPageNotice(patch.suggestedBody || tpl.body, { questions: waiting.filter(q => q.type === 'question').length, changes: waiting.filter(q => q.type === 'change').length })
      emails.push({ id: S.newId(), status: 'feedback', subject: patch.suggestedSubject || tpl.subject, body: feedbackBody, createdAt: stamp, sentAt: '', discardedAt: '', qids })
      await store.patch(ent.rowKey, Object.assign(patch, move, { emails: S.packEmails(emails), qa: S.packQa(qa) }))
      if (check.model) await dropFactCheck(ent.reviewBatchId)
      reviewed++
      await emailFindings(context, now, patch)
    }
    return respond(context, 200, { ok: true, reviewed, failed, pending, remaining: Math.max(queue.length - reviewed - failed.length - pending.length, 0) })
  } catch (err) {
    context.log.error('submissions-review error:', err.message)
    return respond(context, 500, { error: 'Review run failed', detail: String(err && err.message || err).slice(0, 200) })
  }
}
