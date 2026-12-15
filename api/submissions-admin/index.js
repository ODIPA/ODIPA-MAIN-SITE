/**
 * Volunteer submission review, POST /api/submissions-admin
 * Admin-only (x-admin-key), used by the Articles Dashboard.
 *
 *   { action: 'set-status', slug, status, subject?, body? }
 *       status is in-review, changes-requested or approved. Adds an unsent
 *       author email for the new status (subject and body if given, else the
 *       standard text). Published is set by publishing in the Articles tool.
 *   { action: 'assign-reviewer', slug, email }   '' removes the second reviewer
 *   { action: 'send-email', slug, id, subject, body }
 *       sends one waiting author email, with the admin's edits. This is the
 *       only place a submission email is sent, and only on this explicit call.
 *   { action: 'discard-email', slug, id }
 */
const { isAdminRequest } = require('../_shared/adminAuth')
const { respond, sendHtmlEmail } = require('../_shared/mailer')
const { allowedDomain } = require('../_shared/volunteerAuth')
const A = require('../_shared/articles')
const S = require('../_shared/submissions')

const FROM = {
  'in-review': ['submitted'],
  'changes-requested': ['submitted', 'in-review', 'approved'],
  approved: ['submitted', 'in-review'],
}

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  if (req.method !== 'POST') return respond(context, 405, { error: 'Method not allowed' })
  if (!isAdminRequest(req)) return respond(context, 401, { error: 'Unauthorized' })

  try {
    const b = req.body || {}
    const action = String(b.action || '')
    const ent = await A.getArticle(String(b.slug || ''))
    if (!ent || !S.isSubmission(ent)) return respond(context, 404, { error: 'Submission not found' })

    if (action === 'set-status') {
      const status = String(b.status || '')
      if (!FROM[status]) return respond(context, 400, { error: 'That status cannot be set here.' })
      if (ent.status === 'published') return respond(context, 409, { error: 'This article is live. Unpublish it first.' })
      if (!FROM[status].includes(ent.review)) return respond(context, 409, { error: `It cannot move from ${S.LABELS[ent.review] || ent.review} to ${S.LABELS[status]}.` })
      if (status === 'approved' && ent.reviewer && ent.reviewerDecision !== 'approved') {
        return respond(context, 409, { error: `The second reviewer (${ent.reviewer}) has not approved it yet. Wait for them, or remove them as reviewer.` })
      }
      const opts = { by: 'admin' }
      if (b.subject && b.body) { opts.subject = String(b.subject); opts.body = String(b.body) }
      await A.patchArticle(ent.rowKey, S.statusPatch(ent, status, opts))
      return respond(context, 200, { ok: true, review: status })
    }

    if (action === 'assign-reviewer') {
      const email = String(b.email || '').trim().toLowerCase()
      if (email) {
        const domain = allowedDomain()
        if (!/^[^\s@]+@[^\s@]+$/.test(email) || !email.endsWith('@' + domain)) return respond(context, 400, { error: `Use the reviewer's ${domain} address.` })
        if (email === ent.submittedBy) return respond(context, 400, { error: 'The author cannot be the second reviewer.' })
      }
      await A.patchArticle(ent.rowKey, { reviewer: email, reviewerDecision: '', reviewerNote: '', reviewerAt: '' })
      return respond(context, 200, { ok: true, reviewer: email })
    }

    if (action === 'send-email' || action === 'discard-email') {
      const emails = S.parseList(ent.emails)
      const m = emails.find(x => x.id === String(b.id || ''))
      if (!m) return respond(context, 404, { error: 'Email not found' })
      if (m.sentAt) return respond(context, 409, { error: 'Already sent' })
      if (action === 'discard-email') {
        m.discardedAt = new Date().toISOString()
      } else {
        const subject = String(b.subject || m.subject).replace(/\s+/g, ' ').trim().slice(0, 200)
        const body = String(b.body || m.body).slice(0, 4000)
        if (!subject || !body.trim()) return respond(context, 400, { error: 'The email needs a subject and a message.' })
        const team = (process.env.SUBMISSIONS_REPLY_TO || 'info@odipa.org').trim()
        const copyTo = (process.env.EMAIL_COPY_TO || team).trim()
        await sendHtmlEmail({
          to: ent.submittedBy,
          bcc: copyTo.toLowerCase() === 'off' ? undefined : copyTo,
          replyTo: team,
          subject,
          html: S.emailHtml(body, team),
          plainText: `${body}\n\nReplies reach our team at ${team}.`,
        })
        Object.assign(m, { subject, body, sentAt: new Date().toISOString(), discardedAt: '' })
      }
      await A.patchArticle(ent.rowKey, { emails: S.packEmails(emails) })
      return respond(context, 200, { ok: true })
    }

    return respond(context, 400, { error: 'Unknown action' })
  } catch (err) {
    context.log.error('submissions-admin error:', err.message)
    return respond(context, 500, { error: err.code === 'EMAIL_NOT_SENT' ? 'The email was not sent. Try again later.' : 'Action failed' })
  }
}
