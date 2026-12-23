/**
 * The one place that decides whether a request may use the admin tools.
 * Every admin endpoint uses this, so the rule lives in one file.
 *
 * There are two ways in.
 *
 * 1. A person, signed in with their ODIPA Microsoft account (see
 *    volunteerAuth.js) whose address is listed in the ADMIN_EMAILS app setting.
 *    The browser must also send the x-admin-session header. A sign-in cookie goes
 *    along with requests that other websites start, but those cannot add a custom
 *    header without permission that this API never gives.
 *
 * 2. A scheduled job, with the x-admin-key header equal to NEWSLETTER_ADMIN_KEY.
 *    The key is compared in constant time.
 *
 * Both fail closed. With ADMIN_EMAILS unset no sign-in is an admin, and with the
 * key unset no key is accepted.
 */
const crypto = require('crypto')
const { volunteerFromRequest } = require('./volunteerAuth')

/** True only if the x-admin-key header equals NEWSLETTER_ADMIN_KEY. */
function hasAdminKey(req) {
  const key = process.env.NEWSLETTER_ADMIN_KEY
  const given = req && req.headers ? req.headers['x-admin-key'] : ''
  if (!key || !given || typeof given !== 'string') return false
  const a = Buffer.from(String(key))
  const b = Buffer.from(given)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

const adminEmails = () => String(process.env.ADMIN_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean)

/**
 * { email, name } for a signed-in admin, otherwise { status, error }.
 * status 401 means nobody is signed in, 403 means signed in but not an admin.
 */
function adminAccount(req) {
  const who = volunteerFromRequest(req)
  if (who.error) return who
  if (!adminEmails().includes(who.email)) return { status: 403, error: 'This account is not set up as an ODIPA admin.' }
  return who
}

const sentByAdminPage = req => !!(req && req.headers && req.headers['x-admin-session'] === '1')

function isAdminRequest(req) {
  return hasAdminKey(req) || (sentByAdminPage(req) && !adminAccount(req).error)
}

module.exports = { isAdminRequest, adminAccount }
