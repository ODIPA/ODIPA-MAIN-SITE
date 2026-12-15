/**
 * Newsletter archive tests.
 * Run with  node tests/newsletter-archive.test.js
 * Table Storage is replaced with a fake. All ODIPA code is real.
 */
const path = require('path'), assert = require('assert')
const api = path.join(__dirname, '..')
process.env.SUBSCRIBERS_TABLE_CONNECTION = 'x'

const rows = [
  { subject: 'Old digest', sentAt: '2026-08-01T00:00:00.000Z', html: '<p>a</p>' },
  { subject: 'New digest', sentAt: '2026-11-01T00:00:00.000Z', html: '<p>b</p>', kind: 'newsletter' },
  { subject: 'Article announcement', sentAt: '2026-12-01T00:00:00.000Z', html: '<p>c</p>', kind: 'article' },
]
const tables = require(path.join(api, 'node_modules/@azure/data-tables'))
tables.TableClient.fromConnectionString = () => ({
  listEntities: async function* () { for (const r of rows) yield { ...r } },
})

const archiveFn = require(path.join(api, 'newsletter-archive/index.js'))

;(async () => {
  console.log('newsletter-archive')
  const ctx = { log: { error() {} } }
  await archiveFn(ctx, { method: 'GET' })
  assert.strictEqual(ctx.res.status, 200)
  assert.deepStrictEqual(ctx.res.body.issues.map(i => i.subject), ['New digest', 'Old digest'])
  console.log('  PASS lists digests newest first and leaves out article announcements')
})().catch(e => { console.log('  FAIL', e.message); process.exit(1) })
