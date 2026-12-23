/**
 * The ODIPA Library. Run with  node tests/library.test.js
 * No network. Azure Table Storage, Blob Storage and the mailer are replaced with
 * in-memory fakes. ODIPA code is real.
 */
const path = require('path'), Module = require('module'), assert = require('assert'), crypto = require('crypto')
const api = path.join(__dirname, '..')
process.env.NEWSLETTER_ADMIN_KEY = 'k'
process.env.SUBSCRIBERS_TABLE_CONNECTION = 'UseDevelopmentStorage=true'
process.env.AAD_CLIENT_ID = 'test-client'
process.env.LIBRARY_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64')
process.env.LIBRARY_CODE_MIN_MS = '0'

// ---- Fakes ---------------------------------------------------------------
const { rows } = require('./fake-tables')
const blobs = new Map()
const emails = []
let mailFail = false
let mailDelay = 0
const fakeBlobService = {
  getContainerClient: () => ({
    createIfNotExists: async () => {},
    getBlockBlobClient: name => ({
      uploadData: async buffer => { blobs.set(name, Buffer.from(buffer)) },
      downloadToBuffer: async () => { if (!blobs.has(name)) { const e = new Error('gone'); e.statusCode = 404; throw e } return blobs.get(name) },
      deleteIfExists: async () => { blobs.delete(name) },
    }),
  }),
}
const oL = Module._load
Module._load = function (req, parent, ...rest) {
  if (req === '@azure/storage-blob') return { BlobServiceClient: { fromConnectionString: () => fakeBlobService } }
  if (/_shared\/mailer$/.test(req)) return {
    sendHtmlEmail: async m => { if (mailDelay) await new Promise(r => setTimeout(r, mailDelay)); if (mailFail) throw new Error('mail down'); emails.push(m) },
    respond: (c, status, body) => { c.res = { status, body, headers: {} } },
  }
  return oL.call(this, req, parent, ...rest)
}

const L = require(path.join(api, '_shared/library.js'))
const reader = require(path.join(api, 'library/index.js'))
const admin = require(path.join(api, 'library-admin/index.js'))
const { resetRateLimits } = require(path.join(api, '_shared/rateLimiter.js'))

const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from('ODIPA Governance Rules and Charter '.repeat(40))])
const principal = (email, idp = 'aad') => Buffer.from(JSON.stringify({ identityProvider: idp, userDetails: email, claims: [{ typ: 'name', val: 'Test Volunteer' }] })).toString('base64')

let ipSeq = 0
async function call(fn, { method = 'POST', body, headers = {} } = {}) {
  const context = { log: Object.assign(() => {}, { error: () => {}, warn: () => {} }) }
  await fn(context, { method, body, headers: Object.assign({ 'x-forwarded-for': `10.0.0.${++ipSeq % 250}` }, headers), query: {} })
  return context.res
}
const asAdmin = (body, method = 'POST') => call(admin, { method, body, headers: { 'x-admin-key': 'k' } })

const tests = []
const test = (name, fn) => tests.push({ name, fn })

test('encryption round trip, and the blob holds no plain text', () => {
  const enc = L.encryptFile(pdf)
  assert.ok(!enc.blob.includes(Buffer.from('Governance')))
  assert.ok(L.decryptFile(enc.blob, enc.keyWrapped).equals(pdf))
  const bad = Buffer.from(enc.blob); bad[bad.length - 1] ^= 1
  assert.throws(() => L.decryptFile(bad, enc.keyWrapped))
})

test('without the key setting the library stays closed', async () => {
  const saved = process.env.LIBRARY_ENCRYPTION_KEY
  process.env.LIBRARY_ENCRYPTION_KEY = 'short'
  try {
    assert.strictEqual((await call(reader, { method: 'GET' })).status, 503)
    assert.strictEqual((await asAdmin({ action: 'upload', data: pdf.toString('base64'), allowVolunteers: true })).status, 503)
    assert.strictEqual((await asAdmin(undefined, 'GET')).body.setUp, false)
  } finally { process.env.LIBRARY_ENCRYPTION_KEY = saved }
})

test('admin endpoints need the admin key', async () => {
  assert.strictEqual((await call(admin, { method: 'GET' })).status, 401)
  assert.strictEqual((await call(admin, { method: 'GET', headers: { 'x-admin-key': 'wrong' } })).status, 401)
})

test('upload checks the file and the audience', async () => {
  let r = await asAdmin({ action: 'upload', name: 'a.pdf', data: Buffer.from('not a pdf').toString('base64'), allowVolunteers: true })
  assert.strictEqual(r.status, 400)
  r = await asAdmin({ action: 'upload', name: 'a.pdf', data: pdf.toString('base64') })
  assert.strictEqual(r.status, 400, 'nobody would be able to read it')
  r = await asAdmin({ action: 'upload', name: 'a.pdf', data: pdf.toString('base64'), emails: 'not-an-address', days: 30 })
  assert.strictEqual(r.status, 400)
  r = await asAdmin({ action: 'upload', name: 'a.pdf', data: pdf.toString('base64'), emails: 'a@example.com', days: 400 })
  assert.strictEqual(r.status, 400)
})

let charterId = '', volunteersOnlyId = ''
test('upload stores ciphertext only and never returns the key', async () => {
  let r = await asAdmin({ action: 'upload', title: 'ODIPA Governance Rules and Charter', name: 'Charter<script>.pdf', data: pdf.toString('base64'), allowVolunteers: true, emails: 'Edgar@Example.com, edgar@example.com', days: 30 })
  assert.strictEqual(r.status, 200)
  charterId = r.body.file.id
  assert.deepStrictEqual(r.body.file.allowedEmails, ['edgar@example.com'])
  assert.strictEqual(r.body.file.filename, 'Charterscript.pdf')
  assert.strictEqual(r.body.file.keyWrapped, undefined)
  assert.strictEqual(r.body.file.allowDownload, false)
  const stored = blobs.get(`${charterId}.bin`)
  assert.ok(stored && !stored.includes(Buffer.from('Governance')))
  r = await asAdmin({ action: 'upload', title: 'Volunteer handbook', name: 'h.pdf', data: pdf.toString('base64'), allowVolunteers: true })
  volunteersOnlyId = r.body.file.id
  r = await asAdmin(undefined, 'GET')
  assert.strictEqual(r.body.files.length, 2)
  assert.ok(r.body.files.every(f => f.keyWrapped === undefined))
})

test('a volunteer sees documents shared with volunteers', async () => {
  const headers = { 'x-ms-client-principal': principal('jane.doe@odipa.org') }
  let r = await call(reader, { method: 'GET', headers })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.body.files.length, 2)
  assert.strictEqual(r.headers['Cache-Control'], 'no-store')
  r = await call(reader, { body: { action: 'open', id: charterId }, headers })
  assert.strictEqual(r.status, 200)
  assert.ok(Buffer.from(r.body.data, 'base64').equals(pdf))
  assert.strictEqual(r.body.watermark, 'jane.doe@odipa.org')
})

test('other sign-ins are not volunteers', async () => {
  for (const p of [principal('someone@gmail.com'), principal('jane.doe@odipa.org', 'github')]) {
    const r = await call(reader, { method: 'GET', headers: { 'x-ms-client-principal': p } })
    assert.strictEqual(r.status, 401)
  }
  assert.strictEqual((await call(reader, { method: 'GET' })).status, 401)
})

async function signIn(email) {
  emails.length = 0
  await call(reader, { body: { action: 'code', email } })
  const mail = emails.find(m => m.to === email)
  if (!mail) return ''
  const code = /(\d{6})/.exec(mail.subject)[1]
  const r = await call(reader, { body: { action: 'verify', email, code } })
  return r.body.token || ''
}

test('an outside reader signs in with a code and sees only their documents', async () => {
  const token = await signIn('EDGAR@example.com'.toLowerCase())
  assert.ok(token)
  const headers = { 'x-library-token': token }
  let r = await call(reader, { method: 'GET', headers })
  assert.deepStrictEqual(r.body.files.map(f => f.id), [charterId])
  r = await call(reader, { body: { action: 'open', id: volunteersOnlyId }, headers })
  assert.strictEqual(r.status, 404)
  r = await call(reader, { body: { action: 'open', id: charterId }, headers })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.body.watermark, 'edgar@example.com')
  r = await asAdmin(undefined, 'GET')
  assert.ok(r.body.activity.some(a => a.action === 'open' && a.actor === 'edgar@example.com' && a.fileId === charterId))
  await call(reader, { body: { action: 'signout' }, headers })
  assert.strictEqual((await call(reader, { method: 'GET', headers })).status, 401)
})

test('an address without access gets the same answer and no email', async () => {
  emails.length = 0
  const r = await call(reader, { body: { action: 'code', email: 'stranger@example.com' } })
  assert.strictEqual(r.status, 200)
  assert.deepStrictEqual(r.body, { ok: true })
  assert.strictEqual(emails.length, 0)
})

test('a code works once, and five wrong tries end it', async () => {
  resetRateLimits()
  emails.length = 0
  for (const k of [...rows.keys()]) if (k.startsWith('libraryCode')) rows.delete(k)
  await call(reader, { body: { action: 'code', email: 'edgar@example.com' } })
  const code = /(\d{6})/.exec(emails[0].subject)[1]
  const wrong = code === '000000' ? '111111' : '000000'
  for (let i = 0; i < 5; i++) assert.strictEqual((await call(reader, { body: { action: 'verify', email: 'edgar@example.com', code: wrong } })).status, 400)
  assert.strictEqual((await call(reader, { body: { action: 'verify', email: 'edgar@example.com', code } })).status, 400, 'locked after five tries')
  for (const k of [...rows.keys()]) if (k.startsWith('libraryCode')) rows.delete(k)
  emails.length = 0
  await call(reader, { body: { action: 'code', email: 'edgar@example.com' } })
  const fresh = /(\d{6})/.exec(emails[0].subject)[1]
  assert.strictEqual((await call(reader, { body: { action: 'verify', email: 'edgar@example.com', code: fresh } })).status, 200)
  assert.strictEqual((await call(reader, { body: { action: 'verify', email: 'edgar@example.com', code: fresh } })).status, 400, 'used once')
})

test('a second code inside a minute is not sent', async () => {
  for (const k of [...rows.keys()]) if (k.startsWith('libraryCode')) rows.delete(k)
  emails.length = 0
  await call(reader, { body: { action: 'code', email: 'edgar@example.com' } })
  await call(reader, { body: { action: 'code', email: 'edgar@example.com' } })
  assert.strictEqual(emails.length, 1)
})

test('revoking, ending outside access and removing an address all close the door', async () => {
  resetRateLimits()
  for (const k of [...rows.keys()]) if (k.startsWith('libraryCode')) rows.delete(k)
  const token = await signIn('edgar@example.com')
  const headers = { 'x-library-token': token }
  await asAdmin({ action: 'revoke', id: charterId })
  assert.strictEqual((await call(reader, { body: { action: 'open', id: charterId }, headers })).status, 404)
  const vol = { 'x-ms-client-principal': principal('jane.doe@odipa.org') }
  assert.strictEqual((await call(reader, { body: { action: 'open', id: charterId }, headers: vol })).status, 404)
  await asAdmin({ action: 'restore', id: charterId })
  assert.strictEqual((await call(reader, { body: { action: 'open', id: charterId }, headers })).status, 200)
  // Outside access that has run out.
  const f = await L.getFile(charterId)
  f.outsideUntil = Date.now() - 1000
  await L.saveFile(f)
  assert.strictEqual((await call(reader, { body: { action: 'open', id: charterId }, headers })).status, 404)
  assert.strictEqual((await call(reader, { body: { action: 'open', id: charterId }, headers: vol })).status, 200, 'volunteers keep access')
  let r = await asAdmin({ action: 'update', id: charterId, allowVolunteers: true, emails: 'edgar@example.com' })
  assert.strictEqual(r.status, 400, 'expired access needs a new number of days')
  r = await asAdmin({ action: 'update', id: charterId, allowVolunteers: true, emails: 'edgar@example.com', days: 14 })
  assert.strictEqual(r.status, 200)
  assert.strictEqual((await call(reader, { body: { action: 'open', id: charterId }, headers })).status, 200)
  await asAdmin({ action: 'update', id: charterId, allowVolunteers: true, emails: '' })
  assert.strictEqual((await call(reader, { body: { action: 'open', id: charterId }, headers })).status, 404)
})

test('notify emails each outside reader only when pressed, and delete removes the file', async () => {
  emails.length = 0
  let r = await asAdmin({ action: 'notify', id: charterId })
  assert.strictEqual(r.status, 409, 'no outside readers now')
  await asAdmin({ action: 'update', id: charterId, allowVolunteers: true, emails: 'edgar@example.com', days: 30 })
  r = await asAdmin({ action: 'notify', id: charterId })
  assert.strictEqual(r.status, 200)
  assert.deepStrictEqual(r.body.sent, ['edgar@example.com'])
  const link = /<a href="([^"]+)"/.exec(emails[0].html)
  assert.strictEqual(link && link[1], 'https://www.odipa.org/library/')
  mailFail = true
  r = await asAdmin({ action: 'notify', id: charterId })
  assert.strictEqual(r.status, 502)
  mailFail = false
  r = await asAdmin({ action: 'delete', id: charterId })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(blobs.has(`${charterId}.bin`), false)
  assert.strictEqual(await L.getFile(charterId), null)
})

test('bad tokens and ids are refused without a lookup error', async () => {
  assert.strictEqual(await L.sessionEmail('x'), '')
  assert.strictEqual(await L.getFile('../etc'), null)
  const r = await call(reader, { body: { action: 'open', id: 'nope' }, headers: { 'x-ms-client-principal': principal('jane.doe@odipa.org') } })
  assert.strictEqual(r.status, 404)
})

test('requests sent at the same time cannot share one try', async () => {
  resetRateLimits()
  for (const k of [...rows.keys()]) if (k.startsWith('libraryCode')) rows.delete(k)
  const r0 = await asAdmin({ action: 'upload', title: 'Parallel', name: 'p.pdf', data: pdf.toString('base64'), emails: 'race@example.com', days: 5 })
  emails.length = 0
  await call(reader, { body: { action: 'code', email: 'race@example.com' } })
  const code = /(\d{6})/.exec(emails[0].subject)[1]
  // Hold the first conditional write until all guesses have read the row.
  const { client } = require('./fake-tables')
  const realUpdate = client.updateEntity
  let release, gate = new Promise(r => { release = r })
  client.updateEntity = async (...a) => { await gate; return realUpdate(...a) }
  const guesses = []
  for (let i = 0; i < 20; i++) guesses.push(L.checkCode('race@example.com', String((Number(code) + 1 + i) % 1000000).padStart(6, '0')))
  await new Promise(r => setTimeout(r, 20))
  release()
  const results = await Promise.all(guesses)
  client.updateEntity = realUpdate
  assert.ok(results.every(x => x === false))
  const row = [...rows.entries()].find(([k]) => k.startsWith('libraryCode'))[1]
  assert.strictEqual(row.tries, 1, 'only one of the parallel guesses counted, the rest were refused')
  assert.strictEqual(await L.checkCode('race@example.com', code), true)
  await asAdmin({ action: 'delete', id: r0.body.file.id })
})

test('an address gets at most 5 codes an hour, and 15 wrong codes lock it for the day', async () => {
  for (const k of [...rows.keys()]) if (k.startsWith('libraryCode')) rows.delete(k)
  const email = 'cap@example.com'
  let sent = 0
  for (let i = 0; i < 7; i++) {
    const m = await L.newCode(email)
    if (m.code) sent++
    for (const [k, v] of rows) if (k.startsWith('libraryCode')) v.sentAt = 0 // skip the one minute gap
  }
  assert.strictEqual(sent, 5)
  for (const [k, v] of rows) if (k.startsWith('libraryCode')) { v.hourStart = 0; v.dayStart = Date.now(); v.dayFails = 15 }
  assert.strictEqual((await L.newCode(email)).wait, true, 'locked for the day')
})

test('every code answer takes the same minimum time', async () => {
  process.env.LIBRARY_CODE_MIN_MS = '80'
  try {
    for (const email of ['stranger2@example.com', 'edgar@example.com']) {
      const t = Date.now()
      await call(reader, { body: { action: 'code', email } })
      assert.ok(Date.now() - t >= 75, `${email} answered too fast`)
    }
  } finally { process.env.LIBRARY_CODE_MIN_MS = '0' }
})

test('changing access without days keeps the current end date', async () => {
  const r = await asAdmin({ action: 'upload', title: 'Dates', name: 'd.pdf', data: pdf.toString('base64'), emails: 'd@example.com', days: 2 })
  const until = r.body.file.outsideUntil
  const u = await asAdmin({ action: 'update', id: r.body.file.id, emails: 'd@example.com', allowDownload: true })
  assert.strictEqual(u.status, 200)
  assert.strictEqual(u.body.file.outsideUntil, until)
  await asAdmin({ action: 'delete', id: r.body.file.id })
})

test('activity older than 90 days, ended sessions and old codes are removed', async () => {
  const day = 24 * 60 * 60 * 1000
  const put = (partitionKey, rowKey, fields) => rows.set(`${partitionKey}\u0000${rowKey}`, Object.assign({ partitionKey, rowKey }, fields))
  const has = (partitionKey, rowKey) => rows.has(`${partitionKey}\u0000${rowKey}`)
  put('libraryActivity', 'old', { action: 'open', actor: 'old@example.com', at: new Date(Date.now() - 91 * day).toISOString() })
  put('libraryActivity', 'new', { action: 'open', actor: 'new@example.com', at: new Date(Date.now() - 89 * day).toISOString() })
  put('librarySession', 'ended', { email: 'old@example.com', expiresAt: Date.now() - 1000 })
  put('librarySession', 'live', { email: 'new@example.com', expiresAt: Date.now() + 60000 })
  put('libraryCode', 'stale', { sentAt: Date.now() - 2 * day, dayStart: Date.now() - 2 * day })
  put('libraryCode', 'fresh', { sentAt: Date.now(), dayStart: Date.now() })
  assert.ok((await L.listActivity()).every(a => a.actor !== 'old@example.com'), 'never shown once expired')
  await asAdmin(undefined, 'GET')
  assert.deepStrictEqual(
    [has('libraryActivity', 'old'), has('libraryActivity', 'new'), has('librarySession', 'ended'), has('librarySession', 'live'), has('libraryCode', 'stale'), has('libraryCode', 'fresh')],
    [false, true, false, true, false, true])
})

test('a slow send does not slow the answer', async () => {
  resetRateLimits()
  await asAdmin({ action: 'upload', title: 'Slow', name: 's.pdf', data: pdf.toString('base64'), emails: 'slow@example.com', days: 2 })
  process.env.LIBRARY_CODE_MIN_MS = '60'
  mailDelay = 600
  emails.length = 0
  try {
    const t = Date.now()
    const r = await call(reader, { body: { action: 'code', email: 'slow@example.com' } })
    assert.strictEqual(r.status, 200)
    assert.ok(Date.now() - t < 400, 'answered at the fixed time')
    await new Promise(done => setTimeout(done, 700))
    assert.strictEqual(emails.length, 1, 'the email still went out')
  } finally { process.env.LIBRARY_CODE_MIN_MS = '0'; mailDelay = 0 }
})

;(async () => {
  let failed = 0
  for (const t of tests) {
    try { await t.fn(); console.log(`ok   ${t.name}`) } catch (e) { failed++; console.log(`FAIL ${t.name}\n     ${e.stack}`) }
  }
  console.log(failed ? `${failed} failed` : `all ${tests.length} passed`)
  process.exit(failed ? 1 : 0)
})()
