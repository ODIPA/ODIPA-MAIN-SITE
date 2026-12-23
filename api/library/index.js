/**
 * The ODIPA Library for readers, /api/library
 *
 * A reader is either
 *   - a volunteer or director signed in with an odipa.org Microsoft account, who
 *     sees documents shared with volunteers, or
 *   - an outside reader holding a session token from the email code sign-in, sent
 *     in the x-library-token header, who sees documents shared with that address
 *     while their outside access lasts.
 * Someone can be both. Then they see what either sign-in allows.
 *
 *   GET                              the documents this reader may open
 *   POST { action: 'code', email, requestId? }   send a 6 digit code, only if the address has access.
 *                                    The answer is the same either way, so the form never
 *                                    reveals who has access. It returns a request id.
 *   POST { action: 'verify', email, code, requestId }   a session token for 2 hours
 *   POST { action: 'open', id }      the document, decrypted, as base64, plus the reader's
 *                                    email for the watermark. Every open is logged.
 *   POST { action: 'signout' }       ends the code session
 */
const { respond, sendHtmlEmail } = require('../_shared/mailer')
const { volunteerFromRequest } = require('../_shared/volunteerAuth')
const { checkRateLimit, getClientIp } = require('../_shared/rateLimiter')
const L = require('../_shared/library')

/** How long every code answer takes, in milliseconds. */
const minCodeMs = () => { const n = Number(process.env.LIBRARY_CODE_MIN_MS); return Number.isFinite(n) && n >= 0 && process.env.LIBRARY_CODE_MIN_MS !== '' && process.env.LIBRARY_CODE_MIN_MS !== undefined ? n : 5000 }

function reply(context, status, body) {
  respond(context, status, body)
  context.res.headers['Cache-Control'] = 'no-store'
  context.res.headers['X-Robots-Tag'] = 'noindex, nofollow'
}

const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function tokenOf(req) {
  const h = req && req.headers ? (req.headers['x-library-token'] || req.headers['X-Library-Token']) : ''
  return typeof h === 'string' ? h.trim() : ''
}

/** Every sign-in this request carries, as readers. */
async function readersOf(req) {
  const out = []
  const v = volunteerFromRequest(req)
  if (!v.error) out.push({ email: v.email, name: v.name, volunteer: true })
  const t = tokenOf(req)
  if (t) {
    const email = await L.sessionEmail(t)
    if (email && !out.some(r => r.email === email && !r.volunteer)) out.push({ email, volunteer: false })
  }
  return out
}

async function sendCode(email, code) {
  const minutes = Math.round(L.CODE_TTL_MS / 60000)
  const lines = [
    `Your ODIPA Library sign-in code is ${code}.`,
    `It works once, for ${minutes} minutes. Enter it on the page where you asked for it.`,
    'If you did not ask for this code, you can ignore this email. Nobody can sign in without it.',
  ]
  await sendHtmlEmail({
    to: email,
    subject: `Your ODIPA Library code: ${code}`,
    plainText: `${lines.join('\n\n')}\n\nODIPA Foundation`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#1C2536">
      <div style="background:#0B1F3A;padding:16px 20px;margin-bottom:22px;border-radius:8px">
        <img src="https://www.odipa.org/logo-dark-sm.png" alt="ODIPA" height="36" style="display:block;height:36px" />
      </div>
      <p style="font-size:15px;margin:0 0 14px">Your ODIPA Library sign-in code is</p>
      <p style="font-size:30px;font-weight:700;letter-spacing:6px;margin:0 0 18px;color:#0B1F3A">${esc(code)}</p>
      <p style="font-size:14px;line-height:1.7;margin:0 0 14px">${esc(lines[1])}</p>
      <p style="font-size:13px;line-height:1.7;color:#667;margin:0 0 14px">${esc(lines[2])}</p>
      <p style="font-size:14px;margin:18px 0 0">ODIPA Foundation</p>
    </div>`,
  })
}

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  if (!L.isSetUp()) return reply(context, 503, { error: 'The library is not open yet. Please check back soon.' })
  const ip = getClientIp(req)

  try {
    if (req.method === 'GET') {
      const readers = await readersOf(req)
      if (!readers.length) return reply(context, 401, { error: 'Please sign in to see the library.' })
      const now = Date.now()
      const files = (await L.listFiles()).filter(f => readers.some(r => L.canRead(f, r, now))).map(L.forReader)
      return reply(context, 200, {
        readers: readers.map(r => ({ email: r.email, name: r.name || '', kind: r.volunteer ? 'volunteer' : 'guest' })),
        files,
      })
    }
    if (req.method !== 'POST') return reply(context, 405, { error: 'Method not allowed' })

    const b = req.body || {}
    const action = String(b.action || '')

    if (action === 'code') {
      // Every answer goes out after the same wait, so the time taken does not show
      // whether the address has access and an email went out.
      const started = Date.now()
      const settle = () => new Promise(r => setTimeout(r, Math.max(0, minCodeMs() - (Date.now() - started))))
      if (checkRateLimit(ip, 'library-code', { max: 5, windowMs: 10 * 60 * 1000 }).limited)
        return reply(context, 429, { error: 'Too many requests. Please wait a few minutes and try again.' })
      const email = L.normEmail(b.email)
      if (!email) return reply(context, 400, { error: 'Enter a valid email address.' })
      // The page sends its earlier id when asking again, so a code already sent stays usable.
      const requestId = L.requestIdOk(b.requestId) ? b.requestId : L.newRequestId()
      const work = (async () => {
        if (await L.hasOutsideAccess(email)) {
          const made = await L.newCode(email, { ip, requestId })
          if (made.code) {
            await sendCode(email, made.code)
            await L.logActivity('code-sent', email, { ip })
          }
        }
      })().catch(e => context.log.error('library code error:', e.message))
      // Do not wait past the fixed time for a slow send. The message has been handed
      // to the mail service by then, and only its confirmation is still pending.
      const wait = minCodeMs()
      if (wait) await Promise.race([work, new Promise(r => setTimeout(r, wait))])
      else await work
      await settle()
      return reply(context, 200, { ok: true, requestId })
    }

    if (action === 'verify') {
      if (checkRateLimit(ip, 'library-verify', { max: 10, windowMs: 10 * 60 * 1000 }).limited)
        return reply(context, 429, { error: 'Too many tries. Please wait a few minutes and ask for a new code.' })
      const email = L.normEmail(b.email)
      const code = String(b.code || '').replace(/\s+/g, '')
      if (!email || !/^\d{6}$/.test(code)) return reply(context, 400, { error: 'Enter the 6 digit code from your email.' })
      const ok = await L.checkCode(email, code, { ip, requestId: String(b.requestId || '') })
      // Access can end between the code and the sign-in, so check it again.
      if (!ok || !(await L.hasOutsideAccess(email))) {
        await L.logActivity('signin-failed', email, { ip })
        return reply(context, 400, { error: 'That code is not valid or has expired. Ask for a new one.' })
      }
      const token = await L.newSession(email)
      await L.logActivity('signin', email, { ip })
      return reply(context, 200, { ok: true, token, expiresInMinutes: Math.round(L.SESSION_TTL_MS / 60000) })
    }

    if (action === 'open') {
      const readers = await readersOf(req)
      if (!readers.length) return reply(context, 401, { error: 'Your sign-in has ended. Please sign in again.' })
      const f = await L.getFile(String(b.id || ''))
      const now = Date.now()
      const reader = f && readers.find(r => L.canRead(f, r, now))
      if (!reader) return reply(context, 404, { error: 'This document is not available to you.' })
      const data = await L.readFile(f)
      await L.logActivity('open', reader.email, { ip, fileId: f.id, fileTitle: f.title })
      return reply(context, 200, Object.assign(L.forReader(f), { contentType: 'application/pdf', watermark: reader.email, data: data.toString('base64') }))
    }

    if (action === 'signout') {
      await L.endSession(tokenOf(req))
      return reply(context, 200, { ok: true })
    }

    return reply(context, 400, { error: 'Unknown action' })
  } catch (err) {
    context.log.error('library error:', err.message)
    return reply(context, 500, { error: 'The library is unavailable right now. Please try again later.' })
  }
}
