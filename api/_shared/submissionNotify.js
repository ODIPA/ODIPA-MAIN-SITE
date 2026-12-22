/**
 * A short email to ODIPA's team when a writer or a second reviewer does something.
 * It goes only to the team address (SUBMISSIONS_NUDGE_EMAIL, else INQUIRY_NUDGE_EMAIL),
 * never to the writer. A failure is logged with the slug only and never stops the action.
 */
const { sendHtmlEmail } = require('../_shared/mailer')
const A = require('./articles')
const S = require('./submissions')

async function notifyTeam(context, slug, subject, text) {
  const to = process.env.SUBMISSIONS_NUDGE_EMAIL || process.env.INQUIRY_NUDGE_EMAIL
  if (!to) return false
  try {
    await sendHtmlEmail({
      to, subject: String(subject).replace(/\s+/g, ' ').slice(0, 200),
      html: `<pre style="font-family:sans-serif;font-size:14px;white-space:pre-wrap">${A.esc(text)}</pre>`,
      plainText: text,
    })
    return true
  } catch (e) {
    context.log.warn(`Team notice failed for ${slug}: ${e.message}`)
    return false
  }
}

/**
 * A short notice to the writer that something new is waiting on their page. It carries no
 * content: the page is where the conversation is. Sent when an editor posts, so it follows
 * an action the editor took. The team is copied, like every other email to a writer.
 */
async function notifyWriter(context, ent) {
  try {
    const tpl = S.emailTemplate('message', ent)
    const team = (process.env.SUBMISSIONS_REPLY_TO || 'info@odipa.org').trim()
    const copyTo = (process.env.EMAIL_COPY_TO || team).trim()
    await sendHtmlEmail({
      to: ent.submittedBy, bcc: copyTo.toLowerCase() === 'off' ? undefined : copyTo, replyTo: team,
      subject: tpl.subject, html: S.emailHtml(tpl.body, team), plainText: `${tpl.body}\n\nReplies reach our team at ${team}.`,
    })
    return true
  } catch (e) {
    context.log.warn(`Writer notice failed for ${ent.rowKey}: ${e.message}`)
    return false
  }
}

module.exports = { notifyTeam, notifyWriter }
