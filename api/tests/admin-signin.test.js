// Run with: node tests/admin-signin.test.js
const assert = require('assert')
process.env.NEWSLETTER_ADMIN_KEY = 'k'
process.env.AAD_CLIENT_ID = 'test-client'
process.env.ADMIN_EMAILS = 'boss@odipa.org, Second@odipa.org'
const { isAdminRequest } = require('../_shared/adminAuth')
const me = require('../portal-me')

const principal = (userDetails, identityProvider = 'aad') =>
  Buffer.from(JSON.stringify({ identityProvider, userDetails })).toString('base64')
const signedIn = (email, extra = {}) => ({ headers: { 'x-ms-client-principal': principal(email), 'x-admin-session': '1', ...extra } })

let passed = 0, failed = 0
async function test(name, fn) {
  try { await fn(); passed++; console.log('  PASS ' + name) } catch (e) { failed++; console.log('  FAIL ' + name + ': ' + e.message) }
}

;(async () => {
  await test('the key still works for scheduled jobs', () => assert(isAdminRequest({ headers: { 'x-admin-key': 'k' } })))
  await test('a wrong or missing key gets nothing', () => {
    assert(!isAdminRequest({ headers: { 'x-admin-key': 'x' } }))
    assert(!isAdminRequest({ headers: {} }))
  })
  await test('a listed account is an admin', () => {
    assert(isAdminRequest(signedIn('boss@odipa.org')))
    assert(isAdminRequest(signedIn('second@odipa.org')))
  })
  await test('a volunteer who is not listed is refused', () => assert(!isAdminRequest(signedIn('volunteer@odipa.org'))))
  await test('the sign-in alone, without the page header, is refused', () => {
    assert(!isAdminRequest({ headers: { 'x-ms-client-principal': principal('boss@odipa.org') } }))
  })
  await test('another provider with a listed address is refused', () => {
    assert(!isAdminRequest({ headers: { 'x-ms-client-principal': principal('boss@odipa.org', 'github'), 'x-admin-session': '1' } }))
  })
  await test('with no admin list, or no tenant lock, nobody signs in', () => {
    for (const k of ['ADMIN_EMAILS', 'AAD_CLIENT_ID']) {
      const saved = process.env[k]; delete process.env[k]
      try { assert(!isAdminRequest(signedIn('boss@odipa.org'))) } finally { process.env[k] = saved }
    }
  })
  await test('portal-me reports who may use the admin pages', async () => {
    const ask = async req => { const c = {}; await me(c, req); return c.res }
    assert.strictEqual((await ask({ headers: {} })).status, 401)
    assert.strictEqual((await ask(signedIn('volunteer@odipa.org'))).status, 403)
    assert.strictEqual((await ask(signedIn('boss@odipa.org'))).body.email, 'boss@odipa.org')
  })
  console.log(`\nResults  ${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
