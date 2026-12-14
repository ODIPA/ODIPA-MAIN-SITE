/**
 * One time-boxed round of a newsletter style send, shared by newsletter-send and
 * articles-send. Azure Static Web Apps cuts API requests off at 45 seconds, so a
 * round stops starting new batches after a budget of about 25 seconds and reports
 * what is left. The caller repeats with the same issue id until done is true.
 * Each delivery is reserved in the ledger before the email goes out, so a cut off
 * round never sends the same issue to the same person twice.
 */
const { sendHtmlEmail } = require('../_shared/mailer')
const subs = require('../_shared/subscribers')
const { wrapEmail, toPlainText } = require('../_shared/newsletterEmail')

const CHUNK = 5
const budgetMs = () => Number(process.env.NEWSLETTER_SEND_BUDGET_MS) || 25000

async function runRound({ issueId, confirmed, subject, html, label, started }) {
  const before = await subs.ledger(issueId)
  const todo = confirmed.filter(s => {
    const k = subs.emailKey(s.email)
    return !before.sent.has(k) && !before.unconfirmed.has(k)
  })
  const failures = []
  let sentNow = 0, limited = false, stop = false
  for (let i = 0; i < todo.length && !stop; i += CHUNK) {
    if (Date.now() - started > budgetMs()) break
    const batch = todo.slice(i, i + CHUNK)
    const results = await Promise.allSettled(batch.map(async s => {
      const wrapped = wrapEmail(html, subs.unsubscribeLink(s.email), label)
      // Reserve before sending. If this request is cut off mid send, Resume skips the person.
      if (!(await subs.claimSend(issueId, s.email))) return false
      try {
        await sendHtmlEmail({ to: s.email, subject, html: wrapped, plainText: toPlainText(wrapped), bulk: true })
      } catch (e) {
        if (e && e.statusCode === 429) { limited = true; stop = true }
        // Unsure whether it went out: keep the reservation and stop, so a fault cannot run through the whole list.
        if (e && e.maybeSent) stop = true
        // If the release fails the person is held back as unconfirmed; report the send error, not the release error.
        else { try { await subs.releaseSend(issueId, s.email) } catch (re) { /* reservation stays */ } }
        throw e
      }
      // The email has gone out. If this write fails twice the reservation still blocks a second copy.
      try { await subs.markSent(issueId, s.email) } catch (e) { await subs.markSent(issueId, s.email) }
      return true
    }))
    results.forEach((r, idx) => {
      if (r.status === 'rejected') failures.push({ email: batch[idx].email, error: String(r.reason && r.reason.message || r.reason) })
      else if (r.value) sentNow++
    })
  }
  // Count from the ledger so the totals are true even after a cut off round.
  const after = await subs.ledger(issueId)
  const count = set => confirmed.filter(s => set.has(subs.emailKey(s.email))).length
  const sent = count(after.sent), unconfirmed = count(after.unconfirmed)
  const remaining = confirmed.length - sent - unconfirmed
  return { sent, sentNow, remaining, unconfirmed, limited, done: remaining === 0, failures }
}

module.exports = { runRound }
