/**
 * The ODIPA Library: private documents, such as the governance charter, that only
 * the people ODIPA chooses can read.
 *
 * Who can read a document
 *   - Volunteers and directors with an odipa.org Microsoft account, when the
 *     document is shared with volunteers. They sign in through the same tenant
 *     locked sign-in as the writeup page (see volunteerAuth.js).
 *   - Outside readers, such as a board candidate, only at the email addresses the
 *     admin adds to that document, and only until its outside access ends. They
 *     sign in with a 6 digit code sent to that address.
 *
 * How documents are kept
 *   - Each file is encrypted with its own random AES-256-GCM key before it is
 *     stored. That key is itself encrypted with LIBRARY_ENCRYPTION_KEY, a 32 byte
 *     key kept only in the app settings. The blob holds ciphertext only, so a copy
 *     of the storage account alone reveals nothing.
 *   - Without LIBRARY_ENCRYPTION_KEY nothing can be stored or opened. The library
 *     fails closed.
 *   - The blob container is private. Nothing here ever builds a public link.
 *
 * Records, all in the shared table in their own partitions
 *   libraryFile      one row per document: title, file name, who can read it, until when
 *   libraryCode      sign-in codes as keyed hashes, one per request, and the counters
 *                    that limit how many can be asked for and guessed
 *   librarySession   a signed-in outside reader, keyed by a hash of the session token
 *   libraryActivity  who signed in and who opened what, newest first
 *
 * Activity is kept for 90 days. Older entries, ended sessions and old sign-in
 * codes are removed the next time the library is used (see prune).
 */
const crypto = require('crypto')
const { TableClient } = require('@azure/data-tables')

const TABLE = 'subscribers'
const P = { file: 'libraryFile', code: 'libraryCode', session: 'librarySession', activity: 'libraryActivity' }
const CONTAINER = 'library'

const MAX_BYTES = 8 * 1024 * 1024
const CODE_TTL_MS = 10 * 60 * 1000
const CODE_RESEND_MS = 60 * 1000
const CODE_MAX_TRIES = 5
const SESSION_TTL_MS = 2 * 60 * 60 * 1000
const MAX_OUTSIDE_DAYS = 90
const MAX_EMAILS = 25
const ACTIVITY_SHOWN = 200
const ACTIVITY_KEEP_DAYS = 90
const PRUNE_EVERY_MS = 60 * 60 * 1000

// ---- Settings and storage --------------------------------------------------

/** The 32 byte key that wraps every file key. Throws when it is missing or the wrong size. */
function masterKey() {
  const raw = String(process.env.LIBRARY_ENCRYPTION_KEY || '').trim()
  const key = raw ? Buffer.from(raw, 'base64') : Buffer.alloc(0)
  if (key.length !== 32) {
    const e = new Error('The library is not set up yet. LIBRARY_ENCRYPTION_KEY must be a 32 byte key in base64.')
    e.code = 'LIBRARY_NOT_SET_UP'
    throw e
  }
  return key
}

function isSetUp() {
  try { masterKey(); return true } catch (e) { return false }
}

function table() {
  const conn = process.env.SUBSCRIBERS_TABLE_CONNECTION || process.env.AzureWebJobsStorage
  if (!conn) throw new Error('SUBSCRIBERS_TABLE_CONNECTION is not set.')
  return TableClient.fromConnectionString(conn, TABLE)
}

async function ensureTable(client) {
  try { await client.createTable() } catch (e) { /* already exists */ }
}

function container() {
  const conn = process.env.LIBRARY_BLOB_CONNECTION || process.env.RESUME_BLOB_CONNECTION || process.env.SUBSCRIBERS_TABLE_CONNECTION || process.env.AzureWebJobsStorage
  if (!conn) throw new Error('No storage connection is set for the library.')
  const { BlobServiceClient } = require('@azure/storage-blob')
  return BlobServiceClient.fromConnectionString(conn).getContainerClient(CONTAINER)
}

const notFound = e => e && (e.statusCode === 404 || e.code === 'ResourceNotFound' || e.code === 'BlobNotFound')

async function getRow(partition, rowKey) {
  const client = table()
  await ensureTable(client)
  try { return await client.getEntity(partition, rowKey) } catch (e) { if (notFound(e)) return null; throw e }
}

async function listRows(partition) {
  const client = table()
  await ensureTable(client)
  const out = []
  for await (const e of client.listEntities({ queryOptions: { filter: `PartitionKey eq '${partition}'` } })) out.push(e)
  return out
}

async function putRow(partition, rowKey, fields) {
  const client = table()
  await ensureTable(client)
  await client.upsertEntity(Object.assign({}, fields, { partitionKey: partition, rowKey }), 'Replace')
}

async function deleteRow(partition, rowKey) {
  try { await table().deleteEntity(partition, rowKey) } catch (e) { if (!notFound(e)) throw e }
}

// ---- Encryption --------------------------------------------------------------

function seal(key, plain) {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([c.update(plain), c.final()])
  return { iv, body, tag: c.getAuthTag() }
}

function open(key, iv, body, tag) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(body), d.final()])
}

/** Encrypt a file under a fresh key, and wrap that key with the master key. */
function encryptFile(plain) {
  const master = masterKey()
  const fileKey = crypto.randomBytes(32)
  const file = seal(fileKey, plain)
  const wrapped = seal(master, fileKey)
  return {
    blob: Buffer.concat([file.iv, file.tag, file.body]),
    keyWrapped: Buffer.concat([wrapped.iv, wrapped.tag, wrapped.body]).toString('base64'),
    contentHash: crypto.createHash('sha256').update(plain).digest('hex'),
  }
}

/** The plain file. Throws if the key, the blob or the tag do not match. */
function decryptFile(blob, keyWrapped) {
  const master = masterKey()
  const w = Buffer.from(String(keyWrapped || ''), 'base64')
  if (w.length !== 12 + 16 + 32 || blob.length < 28) throw new Error('The stored document is damaged.')
  const fileKey = open(master, w.subarray(0, 12), w.subarray(28), w.subarray(12, 28))
  return open(fileKey, blob.subarray(0, 12), blob.subarray(28), blob.subarray(12, 28))
}

/** A keyed hash, so a copy of the table alone cannot be used to test guesses. */
function keyedHash(text) {
  return crypto.createHmac('sha256', masterKey()).update(String(text)).digest('hex')
}

// ---- Validation --------------------------------------------------------------

const EMAIL_RE = /^[^\s@<>()[\],;:"]+@[^\s@<>()[\],;:"]+\.[A-Za-z]{2,}$/

function normEmail(v) {
  const e = String(v || '').trim().toLowerCase()
  return e.length <= 200 && EMAIL_RE.test(e) ? e : ''
}

/** Several addresses separated by commas, spaces or new lines. Returns { emails } or { error }. */
function parseEmails(v) {
  const parts = (Array.isArray(v) ? v.join(',') : String(v || '')).split(/[\s,;]+/).map(s => s.trim()).filter(Boolean)
  const out = []
  for (const p of parts) {
    const e = normEmail(p)
    if (!e) return { error: `"${p.slice(0, 80)}" is not an email address.` }
    if (!out.includes(e)) out.push(e)
  }
  if (out.length > MAX_EMAILS) return { error: `A document can be shared with at most ${MAX_EMAILS} outside addresses.` }
  return { emails: out }
}

function cleanTitle(v) {
  return String(v || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140)
}

/** A plain file name: letters, numbers, spaces and . _ - ( ) only, always ending in .pdf. */
function cleanName(name) {
  const base = String(name || '').replace(/\.[^.]*$/, '')
  const plain = base.replace(/[^A-Za-z0-9 ._()-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80)
  return `${plain || 'document'}.pdf`
}

/** A PDF sent as base64. The browser's claim about the type is ignored. */
function validatePdf(b64raw) {
  const b64 = typeof b64raw === 'string' ? b64raw.replace(/^data:[^,]*,/, '') : ''
  if (!b64) return { error: 'Choose a PDF file to upload.' }
  if (b64.length > Math.ceil(MAX_BYTES * 4 / 3) + 8) return { error: 'Files are limited to 8 MB.' }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) return { error: 'The file could not be read. Please choose it again.' }
  const buffer = Buffer.from(b64, 'base64')
  if (!buffer.length) return { error: 'The file was empty.' }
  if (buffer.length > MAX_BYTES) return { error: 'Files are limited to 8 MB.' }
  if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') return { error: 'Only PDF files can go in the library.' }
  return { buffer }
}

function outsideUntil(days) {
  const n = Math.round(Number(days))
  if (!Number.isFinite(n) || n < 1 || n > MAX_OUTSIDE_DAYS) return { error: `Outside access can last 1 to ${MAX_OUTSIDE_DAYS} days.` }
  return { at: Date.now() + n * 24 * 60 * 60 * 1000 }
}

// ---- Documents ---------------------------------------------------------------

function fromRow(r) {
  let emails = []
  try { emails = JSON.parse(r.allowedEmails || '[]') } catch (e) { emails = [] }
  return {
    id: r.rowKey,
    title: r.title || '',
    filename: r.filename || 'document.pdf',
    size: Number(r.size || 0),
    contentHash: r.contentHash || '',
    blobName: r.blobName || '',
    keyWrapped: r.keyWrapped || '',
    allowVolunteers: r.allowVolunteers === true,
    allowedEmails: Array.isArray(emails) ? emails : [],
    outsideUntil: Number(r.outsideUntil || 0),
    allowDownload: r.allowDownload === true,
    revoked: r.revoked === true,
    createdAt: r.createdAt || '',
    updatedAt: r.updatedAt || '',
  }
}

function toRow(f) {
  return {
    title: f.title, filename: f.filename, size: f.size, contentHash: f.contentHash,
    blobName: f.blobName, keyWrapped: f.keyWrapped,
    allowVolunteers: f.allowVolunteers === true,
    allowedEmails: JSON.stringify(f.allowedEmails || []),
    outsideUntil: Number(f.outsideUntil || 0),
    allowDownload: f.allowDownload === true,
    revoked: f.revoked === true,
    createdAt: f.createdAt, updatedAt: new Date().toISOString(),
  }
}

async function listFiles() {
  return (await listRows(P.file)).map(fromRow).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
}

async function getFile(id) {
  if (!/^[a-f0-9]{32}$/.test(String(id || ''))) return null
  const r = await getRow(P.file, id)
  return r ? fromRow(r) : null
}

async function saveFile(f) { await putRow(P.file, f.id, toRow(f)) }

/** Encrypt and store a new document. Returns the saved record. */
async function addFile({ title, name, buffer, allowVolunteers, emails, until, allowDownload }) {
  const id = crypto.randomBytes(16).toString('hex')
  const enc = encryptFile(buffer)
  const c = container()
  await c.createIfNotExists() // private, no public access level is ever set
  const blobName = `${id}.bin`
  await c.getBlockBlobClient(blobName).uploadData(enc.blob, {
    blobHTTPHeaders: { blobContentType: 'application/octet-stream', blobContentDisposition: 'attachment' },
  })
  const now = new Date().toISOString()
  const f = {
    id, title: cleanTitle(title) || cleanName(name).replace(/\.pdf$/, ''), filename: cleanName(name),
    size: buffer.length, contentHash: enc.contentHash, blobName, keyWrapped: enc.keyWrapped,
    allowVolunteers: allowVolunteers === true, allowedEmails: emails || [], outsideUntil: until || 0,
    allowDownload: allowDownload === true, revoked: false, createdAt: now,
  }
  try {
    await saveFile(f)
  } catch (e) {
    // No record means nobody could ever open the blob, so do not leave it behind.
    try { await c.getBlockBlobClient(blobName).deleteIfExists() } catch (x) { /* best effort */ }
    throw e
  }
  return f
}

async function readFile(f) {
  if (!/^[a-f0-9]{32}\.bin$/.test(f.blobName)) throw new Error('The stored document is damaged.')
  const blob = await container().getBlockBlobClient(f.blobName).downloadToBuffer()
  return decryptFile(blob, f.keyWrapped)
}

async function removeFile(f) {
  if (/^[a-f0-9]{32}\.bin$/.test(f.blobName)) await container().getBlockBlobClient(f.blobName).deleteIfExists()
  await deleteRow(P.file, f.id)
}

// ---- Who may read what ---------------------------------------------------------

/**
 * reader is { email, volunteer: true } for an odipa.org sign-in, or
 * { email, volunteer: false } for an outside reader with a code session.
 */
function canRead(f, reader, now = Date.now()) {
  if (!f || f.revoked || !reader || !reader.email) return false
  if (reader.volunteer && f.allowVolunteers) return true
  return f.allowedEmails.includes(reader.email) && f.outsideUntil > now
}

/** True when this address could open at least one document as an outside reader. */
async function hasOutsideAccess(email) {
  const now = Date.now()
  return (await listFiles()).some(f => canRead(f, { email, volunteer: false }, now))
}

// ---- Sign-in codes and sessions -------------------------------------------------

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const CODES_PER_HOUR = 5
const FAILS_PER_DAY = 15
// Ceilings for an address across every source, so changing source does not allow
// unlimited emails or guesses. One source cannot reach them on its own.
const ADDRESS_CODES_PER_HOUR = 20
const ADDRESS_FAILS_PER_DAY = 60

/** The counters that carry over from one code to the next for an address. */
function counters(row, now) {
  const r = row || {}
  const sameHour = Number(r.hourStart || 0) > 0 && now - Number(r.hourStart) < HOUR_MS
  const sameDay = Number(r.dayStart || 0) > 0 && now - Number(r.dayStart) < DAY_MS
  return {
    hourStart: sameHour ? Number(r.hourStart) : now, hourCount: sameHour ? Number(r.hourCount || 0) : 0,
    dayStart: sameDay ? Number(r.dayStart) : now, dayFails: sameDay ? Number(r.dayFails || 0) : 0,
  }
}

/** The client address without its port, which can differ on every connection. */
function sourceOf(ip) {
  const s = String(ip || '').trim()
  const bracketed = /^\[([^\]]+)\]/.exec(s)
  if (bracketed) return bracketed[1]
  return /^[0-9.]+:\d+$/.test(s) ? s.split(':')[0] : s
}

const requestIdOk = id => /^[a-f0-9]{32}$/.test(String(id || ''))
const newRequestId = () => crypto.randomBytes(16).toString('hex')

/** The two counter rows for a request: this source asking for this address, and the address overall. */
function counterKeys(email, ip) {
  return { own: keyedHash(`from:${email}:${sourceOf(ip)}`), all: keyedHash(`addr:${email}`) }
}

/**
 * Make a new code for this address, tied to the request id the asker was given.
 * Limits are counted per address and source, so one person cannot use up another
 * reader's codes or tries. Returns { code }, or { wait: true } inside the one
 * minute resend gap, after 5 codes in an hour, or after 15 wrong codes in a day.
 */
async function newCode(email, { ip = '', requestId } = {}) {
  if (!requestIdOk(requestId)) throw new Error('A request id is needed.')
  const keys = counterKeys(email, ip)
  const now = Date.now()
  const [own, all] = [await getRow(P.code, keys.own), await getRow(P.code, keys.all)]
  const c = counters(own, now)
  const a = counters(all, now)
  if (own && now - Number(own.sentAt || 0) < CODE_RESEND_MS) return { wait: true }
  if (c.hourCount >= CODES_PER_HOUR || c.dayFails >= FAILS_PER_DAY) return { wait: true }
  if (a.hourCount >= ADDRESS_CODES_PER_HOUR || a.dayFails >= ADDRESS_FAILS_PER_DAY) return { wait: true }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0')
  // Merge only the send fields, so a wrong code counted at the same moment by
  // countFail is not overwritten with the older count read above.
  const client = table()
  await client.upsertEntity({ partitionKey: P.code, rowKey: keys.own, sentAt: now, hourStart: c.hourStart, hourCount: c.hourCount + 1 }, 'Merge')
  await client.upsertEntity({ partitionKey: P.code, rowKey: keys.all, sentAt: now, hourStart: a.hourStart, hourCount: a.hourCount + 1 }, 'Merge')
  await putRow(P.code, keyedHash(`request:${email}:${requestId}`), {
    codeHash: keyedHash(`code:${email}:${code}`), sentAt: now, expiresAt: now + CODE_TTL_MS, tries: 0,
  })
  return { code }
}

/**
 * Add to (or take back from) the wrong code count on one counter row, with a
 * conditional write so that guesses arriving together are each counted. Returns
 * false, counting nothing, when the count is already at max or the row stays busy.
 */
async function countFail(rowKey, by, now, max = Infinity) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await getRow(P.code, rowKey)
    const c = counters(row, now)
    if (by > 0 && c.dayFails >= max) return false
    const next = { partitionKey: P.code, rowKey, dayStart: c.dayStart, dayFails: Math.max(0, c.dayFails + by) }
    try {
      if (row) await table().updateEntity(next, 'Merge', { etag: row.etag })
      else await table().createEntity(next)
      return true
    } catch (e) {
      if (!e || (e.statusCode !== 412 && e.statusCode !== 409 && e.statusCode !== 404)) throw e
    }
  }
  return false
}

/**
 * Check a code. It only works with the request id it was made for, works once,
 * and five wrong tries end it. Each try is counted with a conditional write
 * before the code is compared, so requests sent at the same time cannot share
 * one try. Without a matching request nothing is counted against anyone.
 */
async function checkCode(email, code, { ip = '', requestId } = {}) {
  if (!requestIdOk(requestId)) return false
  const rowKey = keyedHash(`request:${email}:${requestId}`)
  const row = await getRow(P.code, rowKey)
  const now = Date.now()
  if (!row || !row.codeHash || Number(row.expiresAt || 0) < now || Number(row.tries || 0) >= CODE_MAX_TRIES) return false
  const keys = counterKeys(email, ip)
  try {
    await table().updateEntity({ partitionKey: P.code, rowKey, tries: Number(row.tries || 0) + 1 }, 'Merge', { etag: row.etag })
  } catch (e) {
    if (e && (e.statusCode === 412 || e.statusCode === 404)) return false // someone else used this try
    throw e
  }
  // Count the failure before comparing, and refuse the try once a limit is reached.
  if (!(await countFail(keys.own, 1, now, FAILS_PER_DAY))) return false
  if (!(await countFail(keys.all, 1, now, ADDRESS_FAILS_PER_DAY))) return false
  const given = Buffer.from(keyedHash(`code:${email}:${String(code || '').trim()}`))
  const want = Buffer.from(String(row.codeHash || ''))
  const ok = given.length === want.length && crypto.timingSafeEqual(given, want)
  if (ok) {
    // Spend the code, and give back the failure counted above.
    try {
      await table().updateEntity({ partitionKey: P.code, rowKey, codeHash: '', expiresAt: 0 }, 'Merge')
    } catch (e) { if (!notFound(e)) throw e }
    await countFail(keys.own, -1, now)
    await countFail(keys.all, -1, now)
  }
  return ok
}

async function newSession(email) {
  const token = crypto.randomBytes(32).toString('base64url')
  await putRow(P.session, keyedHash(`session:${token}`), { email, expiresAt: Date.now() + SESSION_TTL_MS })
  return token
}

/** The email address of a live session, or ''. */
async function sessionEmail(token) {
  const t = String(token || '')
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(t)) return ''
  const row = await getRow(P.session, keyedHash(`session:${t}`))
  if (!row) return ''
  if (Number(row.expiresAt || 0) < Date.now()) { await deleteRow(P.session, row.rowKey); return '' }
  return String(row.email || '')
}

async function endSession(token) {
  const t = String(token || '')
  if (/^[A-Za-z0-9_-]{40,60}$/.test(t)) await deleteRow(P.session, keyedHash(`session:${t}`))
}

// ---- Activity -----------------------------------------------------------------

const activityCutoff = now => now - ACTIVITY_KEEP_DAYS * 24 * 60 * 60 * 1000
let prunedAt = 0

/**
 * Remove records that are past their use: activity older than 90 days, sessions
 * that have ended, and sign-in codes untouched for a day. Runs at most once an
 * hour unless forced, and never throws.
 */
async function prune({ force = false, now = Date.now() } = {}) {
  if (!force && now - prunedAt < PRUNE_EVERY_MS) return
  prunedAt = now
  const stale = [
    [P.activity, r => Date.parse(r.at) < activityCutoff(now)],
    [P.session, r => Number(r.expiresAt || 0) < now],
    [P.code, r => now - Math.max(Number(r.sentAt || 0), Number(r.dayStart || 0)) > DAY_MS],
  ]
  for (const [partition, isStale] of stale) {
    try {
      for (const r of await listRows(partition)) if (isStale(r)) await deleteRow(partition, r.rowKey)
    } catch (e) { /* best effort, the next run tries again */ }
  }
}

/** Record one event. Never throws, so a logging problem never blocks a reader. */
async function logActivity(action, actor, extra = {}) {
  try {
    // Newest first when the rows are read in key order.
    const rowKey = `${String(9e15 - Date.now()).padStart(16, '0')}-${crypto.randomBytes(4).toString('hex')}`
    await putRow(P.activity, rowKey, {
      action: String(action).slice(0, 40), actor: String(actor || '').slice(0, 200),
      fileId: String(extra.fileId || '').slice(0, 40), fileTitle: String(extra.fileTitle || '').slice(0, 140),
      ip: String(extra.ip || '').slice(0, 64), at: new Date().toISOString(),
    })
  } catch (e) { /* best effort */ }
  // Not while answering a code request: only addresses with access log there, so
  // the extra time could show who has access.
  if (action !== 'code-sent') await prune()
}

async function listActivity() {
  const cutoff = activityCutoff(Date.now())
  return (await listRows(P.activity))
    .filter(r => Date.parse(r.at) >= cutoff)
    .sort((a, b) => String(a.rowKey).localeCompare(String(b.rowKey)))
    .slice(0, ACTIVITY_SHOWN)
    .map(r => ({ action: r.action, actor: r.actor, fileId: r.fileId, fileTitle: r.fileTitle, ip: r.ip, at: r.at }))
}

/** What a reader is shown about a document. Never the storage or key details. */
function forReader(f) {
  return { id: f.id, title: f.title, filename: f.filename, size: f.size, allowDownload: f.allowDownload }
}

/** What the admin is shown about a document. Never the wrapped key. */
function forAdmin(f, now = Date.now()) {
  return {
    id: f.id, title: f.title, filename: f.filename, size: f.size, contentHash: f.contentHash,
    allowVolunteers: f.allowVolunteers, allowedEmails: f.allowedEmails, outsideUntil: f.outsideUntil,
    outsideActive: f.allowedEmails.length > 0 && f.outsideUntil > now,
    allowDownload: f.allowDownload, revoked: f.revoked, createdAt: f.createdAt, updatedAt: f.updatedAt,
  }
}

module.exports = {
  P, ACTIVITY_KEEP_DAYS, prune, MAX_BYTES, MAX_OUTSIDE_DAYS, CODE_TTL_MS, SESSION_TTL_MS,
  isSetUp, masterKey, encryptFile, decryptFile,
  normEmail, parseEmails, cleanTitle, cleanName, validatePdf, outsideUntil,
  listFiles, getFile, saveFile, addFile, readFile, removeFile,
  canRead, hasOutsideAccess, sourceOf, requestIdOk, newRequestId, newCode, checkCode, newSession, sessionEmail, endSession,
  logActivity, listActivity, forReader, forAdmin,
}
