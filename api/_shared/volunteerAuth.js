/**
 * Who is signed in, for the volunteer pages.
 *
 * Volunteers sign in with their ODIPA Microsoft 365 account through Azure
 * Static Web Apps' built-in sign-in (/.auth/login/aad). Static Web Apps then
 * adds an x-ms-client-principal header to every API request it forwards. It
 * removes any copy of that header sent by the browser, so the header can only
 * come from Static Web Apps itself.
 *
 * This file is the one place that decides whether that person is an ODIPA
 * volunteer. The rules:
 *   - the sign-in must be Microsoft (identityProvider 'aad'), never GitHub or X
 *   - the account must be on the ODIPA domain (SUBMIT_ALLOWED_DOMAIN, default
 *     odipa.org)
 *   - when ODIPA_TENANT_ID is set, the sign-in must also carry that tenant id.
 *     Leave it unset on the built-in sign-in, which does not always pass the
 *     tenant claim. Set it once the site uses its own ODIPA app registration.
 *
 * A volunteer sign-in never grants anything in the admin portal. The admin
 * tools still check the admin key, and nothing here reads or sets it.
 */

const TENANT_CLAIMS = ['tid', 'http://schemas.microsoft.com/identity/claims/tenantid']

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
  const tenant = String(process.env.ODIPA_TENANT_ID || '').trim().toLowerCase()
  const claims = Array.isArray(p.claims) ? p.claims : []
  if (tenant) {
    const tid = claims.find(c => c && TENANT_CLAIMS.includes(c.typ))
    if (!tid || String(tid.val).toLowerCase() !== tenant) return { status: 403, error: `Only ${domain} accounts can use this page.` }
  }
  const nameClaim = claims.find(c => c && c.typ === 'name')
  const name = String((nameClaim && nameClaim.val) || '').replace(/\s+/g, ' ').trim().slice(0, 120)
  return { email, name }
}

module.exports = { volunteerFromRequest, readPrincipal, allowedDomain }
