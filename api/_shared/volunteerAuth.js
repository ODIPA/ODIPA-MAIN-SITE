/**
 * Who is signed in, for the volunteer pages.
 *
 * Volunteers sign in with their ODIPA Microsoft 365 account through Azure Static
 * Web Apps (/.auth/login/aad), set up in staticwebapp.config.json as a custom
 * sign-in locked to ODIPA's own tenant (the app registration named by the
 * AAD_CLIENT_ID and AAD_CLIENT_SECRET settings). Only accounts in that tenant can
 * complete it. Static Web Apps then adds an x-ms-client-principal header to every
 * API request it forwards, and removes any copy sent by the browser, so the header
 * can only come from Static Web Apps itself. That header carries the provider, the
 * email address and the roles. It does not carry claims such as the tenant id, so
 * the tenant lock has to come from the sign-in set-up and not from this code.
 *
 * This file is the one place that decides whether that person is an ODIPA
 * volunteer. The rules:
 *   - the tenant-locked sign-in must be configured (AAD_CLIENT_ID is set). With
 *     the built-in sign-in, which takes accounts from any tenant, an email address
 *     proves nothing, so with it unset nobody is let in
 *   - the sign-in must be Microsoft (identityProvider 'aad'), never GitHub or X
 *   - the account must be on the ODIPA domain (SUBMIT_ALLOWED_DOMAIN, default
 *     odipa.org)
 *
 * Being a volunteer grants nothing in the admin portal. The admin tools also
 * require the address to be listed in ADMIN_EMAILS (see adminAuth.js).
 */

/** The decoded principal object, or null. */
function readPrincipal(req) {
  const raw = req && req.headers ? (req.headers['x-ms-client-principal'] || req.headers['X-MS-CLIENT-PRINCIPAL']) : ''
  if (!raw || typeof raw !== 'string' || raw.length > 16000) return null
  try {
    const p = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'))
    return p && typeof p === 'object' ? p : null
  } catch (e) { return null }
}

const allowedDomain = () => String(process.env.SUBMIT_ALLOWED_DOMAIN || 'odipa.org').trim().toLowerCase().replace(/^@/, '')

/**
 * Returns { email, name } for a signed-in ODIPA account, { error, status } otherwise.
 * status 401 means nobody is signed in, 403 means the wrong kind of account.
 */
function volunteerFromRequest(req) {
  const p = readPrincipal(req)
  if (!p || !p.userDetails) return { status: 401, error: 'Please sign in with your ODIPA Microsoft account.' }
  const email = String(p.userDetails).trim().toLowerCase()
  const domain = allowedDomain()
  if (String(p.identityProvider || '').toLowerCase() !== 'aad' || !/^[^\s@]+@[^\s@]+$/.test(email) || !email.endsWith('@' + domain)) {
    return { status: 403, error: `Only ${domain} accounts can use this page. Sign out and sign in with your ${domain} Microsoft account.` }
  }
  // Without the tenant-locked sign-in the email address proves nothing, so fail closed.
  if (!String(process.env.AAD_CLIENT_ID || '').trim()) return { status: 403, error: 'Sign-in for this page is not set up yet. Please tell the ODIPA team.' }
  const claims = Array.isArray(p.claims) ? p.claims : []
  const nameClaim = claims.find(c => c && c.typ === 'name')
  const name = String((nameClaim && nameClaim.val) || '').replace(/\s+/g, ' ').trim().slice(0, 120)
  return { email, name }
}

module.exports = { volunteerFromRequest, readPrincipal, allowedDomain }
