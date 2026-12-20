/**
 * A short email to ODIPA's team when a writer or a second reviewer does something.
 * It goes only to the team address (SUBMISSIONS_NUDGE_EMAIL, else INQUIRY_NUDGE_EMAIL),
 * never to the writer. A failure is logged with the slug only and never stops the action.
 */
const { sendHtmlEmail } = require('../_shared/mailer')
const A = require('./articles')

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

module.exports = { notifyTeam }
