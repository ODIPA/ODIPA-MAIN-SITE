/**
 * Automatic first review of volunteer submissions, POST /api/submissions-review
 * Admin-only (x-admin-key). Called every hour by
 * .github/workflows/submission-reviews.yml, and by the "Run the automatic
 * review now" button in the Submissions Pipeline.
 *
 *   { limit?: 1-2, skip?: [slug] }   reviews waiting submissions (status
 *        Submitted, new version not yet reviewed), one model call each, and
 *        moves each to In review with notes, a suggested reply and an unsent
 *        "in review" email for the author.
 *   { nudge: true }                  one reminder email to the team saying how
 *        many submissions wait for a decision. Sent only when some do.
 *
 * Static Web Apps cuts a request off after 45 seconds, so each request reviews
 * one piece by default. When a review with web search fails or runs out of
 * time, the next try goes without search, and the third writes notes from the
 * code checks alone, so one piece can never block the queue.
 * Nothing here publishes anything or emails an author.
 */
const { isAdminRequest } = require('../_shared/adminAuth')
const { respond, sendHtmlEmail } = require('../_shared/mailer')
const A = require('../_shared/articles')
const S = require('../_shared/submissions')
const store = require('../_shared/submissionStore')
const { reviewSubmission } = require('../_shared/submissionReview')

const RETENTION_DAYS = 30
const waiting = e => S.isSubmission(e) && e.review === 'submitted' && Number(e.reviewedVersion || 0) !== Number(e.version || 1)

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
    const failed = []
    for (const ent of queue.slice(0, limit)) {
      const tries = Number(ent.reviewAttempts || 0)
      let patch
      // Counted before the work starts, so a piece that runs out of time still moves toward the no-search and code-only tries.
      await store.patch(ent.rowKey, { reviewAttempts: tries + 1 })
      try {
        patch = await reviewSubmission(ent, { search: tries === 0, allowFail: tries >= 2 })
      } catch (e) {
        context.log.warn(`Review failed for ${ent.rowKey}: ${e.message}`)
        failed.push(ent.rowKey)
        continue
      }
      // The volunteer may have sent a new version while the review ran.
      const now = await store.get(ent.rowKey)
      if (!now || Number(now.version || 1) !== Number(ent.version || 1) || now.review !== 'submitted') { failed.push(ent.rowKey); continue }
      await store.patch(ent.rowKey, Object.assign(patch, S.statusPatch(now, 'in-review', { by: 'automatic review' })))
      reviewed++
    }
    return respond(context, 200, { ok: true, reviewed, failed, remaining: Math.max(queue.length - reviewed - failed.length, 0) })
  } catch (err) {
    context.log.error('submissions-review error:', err.message)
    return respond(context, 500, { error: 'Review run failed', detail: String(err && err.message || err).slice(0, 200) })
  }
}
