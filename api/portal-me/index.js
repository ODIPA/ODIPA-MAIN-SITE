/**
 * /api/portal-me, tells an admin page whether the signed-in person is an admin.
 * The name must not start with "admin": Azure Functions reserves that prefix.
 * It only reports. Every admin endpoint makes its own check (adminAuth.js).
 */
const { adminAccount } = require('../_shared/adminAuth')

module.exports = async function handler(context, req) {
  const who = adminAccount(req)
  context.res = {
    status: who.error ? who.status : 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: who.error ? { error: who.error } : { email: who.email, name: who.name },
  }
}
