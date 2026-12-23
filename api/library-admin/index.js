/**
 * The ODIPA Library for the admin, /api/library-admin
 * Requires header x-admin-key matching NEWSLETTER_ADMIN_KEY.
 *
 *   GET                       every document, who can read it, and recent activity
 *   POST { action: 'upload', title, name, data, allowVolunteers, emails, days, allowDownload }
 *                             data is a PDF as base64. It is encrypted before it is stored.
 *   POST { action: 'update', id, title, allowVolunteers, emails, days, allowDownload }
 *                             days, when sent, sets a new end date counted from today.
 *                             Without it the current end date stays.
 *   POST { action: 'revoke', id }    nobody can open it until it is restored
 *   POST { action: 'restore', id }
 *   POST { action: 'delete', id }    removes the record and the stored file for good
 *   POST { action: 'notify', id }    emails each outside reader that the document is
 *                                    waiting for them, with the library link. Only when
 *                                    the admin presses the button.
 */
const { respond, sendHtmlEmail } = require('../_shared/mailer')
const { isAdminRequest } = require('../_shared/adminAuth')
const L = require('../_shared/library')

function reply(context, status, body) {
  respond(context, status, body)
  context.res.headers['Cache-Control'] = 'no-store'
}

const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const day = ms => new Date(ms).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/Los_Angeles' })
const LINK = 'https://www.odipa.org/library/'

/** Reads the who-can-read fields. Returns { value } or { error }. */
function access(b, current) {
  const allowVolunteers = b.allowVolunteers === true
  const parsed = L.parseEmails(b.emails)
  if (parsed.error) return { error: parsed.error }
  let until = current ? current.outsideUntil : 0
  // On a change, days is sent only when the admin wants a new end date. Otherwise the current one stays.
  const hasDays = b.days !== undefined && b.days !== null && b.days !== ''
  if (parsed.emails.length && (hasDays || !current)) {
    const u = L.outsideUntil(b.days)
    if (u.error) return { error: u.error }
    until = u.at
  }
  if (!parsed.emails.length) until = 0
  else if (until <= Date.now()) return { error: 'Choose how many days outside readers can open it.' }
  if (!allowVolunteers && !parsed.emails.length) return { error: 'Share it with volunteers, with at least one outside address, or both.' }
  return { value: { allowVolunteers, allowedEmails: parsed.emails, outsideUntil: until, allowDownload: b.allowDownload === true } }
}

async function notify(f) {
  const sent = [], failed = []
  for (const email of f.allowedEmails) {
    const lines = [
      `ODIPA Foundation shared "${f.title}" with you in the ODIPA Library.`,
      `Open ${LINK} and sign in with this email address. We will send you a one time code to enter there.`,
      `Your access lasts until ${day(f.outsideUntil)}. Please keep the document to yourself.`,
    ]
    try {
      await sendHtmlEmail({
        to: email,
        subject: `A document is waiting for you in the ODIPA Library`,
        plainText: `Hello,\n\n${lines.join('\n\n')}\n\nODIPA Foundation`,
        html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:540px;margin:0 auto;color:#1C2536">
          <div style="background:#0B1F3A;padding:16px 20px;margin-bottom:22px;border-radius:8px">
            <img src="https://www.odipa.org/logo-dark-sm.png" alt="ODIPA" height="36" style="display:block;height:36px" />
          </div>
          <p style="font-size:15px;margin:0 0 14px">Hello,</p>
          <p style="font-size:14px;line-height:1.7;margin:0 0 14px">${esc(lines[0])}</p>
          <p style="font-size:14px;line-height:1.7;margin:0 0 14px">Open <a href="${LINK}">the ODIPA Library</a> and sign in with this email address. We will send you a one time code to enter there.</p>
          <p style="font-size:14px;line-height:1.7;margin:0 0 14px">${esc(lines[2])}</p>
          <p style="font-size:14px;margin:18px 0 0">ODIPA Foundation</p>
        </div>`,
      })
      sent.push(email)
    } catch (e) { failed.push(email) }
  }
  return { sent, failed }
}

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  if (!isAdminRequest(req)) return reply(context, 401, { error: 'Unauthorized' })

  try {
    if (req.method === 'GET') {
      if (!L.isSetUp()) return reply(context, 200, { setUp: false, files: [], activity: [] })
      await L.prune({ force: true })
      const now = Date.now()
      return reply(context, 200, { setUp: true, files: (await L.listFiles()).map(f => L.forAdmin(f, now)), activity: await L.listActivity() })
    }
    if (req.method !== 'POST') return reply(context, 405, { error: 'Method not allowed' })
    if (!L.isSetUp()) return reply(context, 503, { error: 'Add the LIBRARY_ENCRYPTION_KEY setting before using the library.' })

    const b = req.body || {}
    const action = String(b.action || '')

    if (action === 'upload') {
      const pdf = L.validatePdf(b.data)
      if (pdf.error) return reply(context, 400, { error: pdf.error })
      const a = access(b, null)
      if (a.error) return reply(context, 400, { error: a.error })
      const f = await L.addFile({ title: b.title, name: b.name, buffer: pdf.buffer, allowVolunteers: a.value.allowVolunteers, emails: a.value.allowedEmails, until: a.value.outsideUntil, allowDownload: a.value.allowDownload })
      await L.logActivity('uploaded', 'admin', { fileId: f.id, fileTitle: f.title })
      return reply(context, 200, { ok: true, file: L.forAdmin(f) })
    }

    const f = await L.getFile(String(b.id || ''))
    if (!f) return reply(context, 404, { error: 'Document not found' })

    if (action === 'update') {
      const a = access(b, f)
      if (a.error) return reply(context, 400, { error: a.error })
      const title = L.cleanTitle(b.title)
      Object.assign(f, a.value, title ? { title } : {})
      await L.saveFile(f)
      await L.logActivity('access-changed', 'admin', { fileId: f.id, fileTitle: f.title })
      return reply(context, 200, { ok: true, file: L.forAdmin(f) })
    }

    if (action === 'revoke' || action === 'restore') {
      f.revoked = action === 'revoke'
      await L.saveFile(f)
      await L.logActivity(action === 'revoke' ? 'revoked' : 'restored', 'admin', { fileId: f.id, fileTitle: f.title })
      return reply(context, 200, { ok: true, file: L.forAdmin(f) })
    }

    if (action === 'delete') {
      await L.removeFile(f)
      await L.logActivity('deleted', 'admin', { fileId: f.id, fileTitle: f.title })
      return reply(context, 200, { ok: true })
    }

    if (action === 'notify') {
      if (f.revoked) return reply(context, 409, { error: 'This document is revoked. Restore it before telling anyone.' })
      if (!f.allowedEmails.length || f.outsideUntil <= Date.now()) return reply(context, 409, { error: 'No outside reader has access to this document right now.' })
      const out = await notify(f)
      await L.logActivity('notified', 'admin', { fileId: f.id, fileTitle: f.title })
      return reply(context, out.sent.length ? 200 : 502, out.sent.length ? { ok: true, sent: out.sent, failed: out.failed } : { error: 'No email could be sent. Please try again.', failed: out.failed })
    }

    return reply(context, 400, { error: 'Unknown action' })
  } catch (err) {
    context.log.error('library admin error:', err.message)
    return reply(context, 500, { error: 'The library is unavailable right now. Please try again later.' })
  }
}
