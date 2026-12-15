/**
 * Newsletter social posting tests.
 * Run with  node tests/newsletter-post.test.js
 * Table Storage and the social platforms are replaced with fakes. All ODIPA code
 * is real. Nothing leaves this machine.
 */
const path = require('path'), assert = require('assert')
const api = path.join(__dirname, '..')
Object.assign(process.env, { SUBSCRIBERS_TABLE_CONNECTION: 'x', NEWSLETTER_ADMIN_KEY: 'admin-key-123' })

const store = new Map()
let version = 0
const tables = require(path.join(api, 'node_modules/@azure/data-tables'))
tables.TableClient.fromConnectionString = () => ({
  createTable: async () => {},
  createEntity: async e => { const k = `${e.partitionKey}|${e.rowKey}`; if (store.has(k)) { const x = new Error('exists'); x.statusCode = 409; throw x } store.set(k, { ...e, etag: String(++version) }) },
  listEntities: ({ queryOptions }) => { const pk = queryOptions.filter.split("'")[1]; return (async function* () { for (const e of store.values()) if (e.partitionKey === pk) yield { ...e } })() },
  getEntity: async (pk, rk) => { const e = store.get(`${pk}|${rk}`); if (!e) { const x = new Error('nf'); x.statusCode = 404; throw x } return { ...e } },
  upsertEntity: async (e, mode) => { const k = `${e.partitionKey}|${e.rowKey}`; store.set(k, { ...(mode === 'Replace' ? {} : store.get(k)), ...e, etag: String(++version) }) },
  updateEntity: async (e, mode, opts) => {
    const k = `${e.partitionKey}|${e.rowKey}`, old = store.get(k)
    if (!old) { const x = new Error('nf'); x.statusCode = 404; throw x }
    if (opts && opts.etag !== old.etag) { const x = new Error('conflict'); x.statusCode = 412; throw x }
    store.set(k, { ...old, ...e, etag: String(++version) })
  },
})

let calls = [], fail = {}
global.fetch = async (url, init = {}) => {
  calls.push({ url, init })
  const rule = Object.keys(fail).find(k => url.includes(k))
  if (rule && fail[rule] === 'timeout') throw new Error('timeout')
  const status = rule ? fail[rule] : 200
  const answers = {
    createSession: { did: 'did:plc:odipa', accessJwt: 'jwt' }, createRecord: { uri: 'at://post/1' },
    'oauth/v2/accessToken': { access_token: 'li-renewed', refresh_token: 'li-refresh-2' },
    'oauth2/token': { access_token: 'x-access', refresh_token: 'x-refresh-2' }, '2/tweets': { data: { id: '42' } },
    media_publish: { id: 'ig-post' }, status_code: { status_code: 'FINISHED' }, '/media': { id: 'container-1' },
  }
  const hit = Object.keys(answers).find(k => url.includes(k))
  return { ok: status < 300, status, json: async () => answers[hit] || {}, headers: { get: () => 'urn:li:share:1' } }
}

const postFn = require(path.join(api, 'newsletter-post/index.js'))
const cardFn = require(path.join(api, 'newsletter-card/index.js'))

const log = Object.assign(() => {}, { warn() {}, error() {} })
const KEY = { 'x-admin-key': 'admin-key-123' }
async function call(body, { headers = KEY, method = 'POST', query = {} } = {}) {
  const ctx = { log }; await postFn(ctx, { method, headers, body, query })
  return { status: ctx.res.status, body: JSON.parse(ctx.res.body || '{}') }
}
const JPEG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500, 7)]).toString('base64')
const TEXT = 'This month in privacy. https://www.odipa.org/newsletter #Privacy'
const SUBJECT = 'ODIPA Privacy Monthly Digest, December 2026'
const go = (platform, extra) => call({ month: '2026-12', platform, text: TEXT, ...extra })
const picture = async month => { const ctx = { log }; await cardFn(ctx, { query: { month } }); return ctx.res.status }

function seed() {
  store.clear(); calls = []; fail = {}
  store.set('issue|1', { partitionKey: 'issue', rowKey: '1', subject: SUBJECT })
  Object.assign(process.env, { BLUESKY_HANDLE: 'h', BLUESKY_APP_PASSWORD: 'p', INSTAGRAM_USER_ID: '7', INSTAGRAM_ACCESS_TOKEN: 'ig' })
}

let pass = 0, failed = 0
async function t(label, fn) { try { seed(); await fn(); console.log('  PASS', label); pass++ } catch (e) { console.log('  FAIL', label, '\n      ', e.message.split('\n')[0]); failed++ } }

;(async () => {
  console.log('newsletter-post')
  await t('rejects a missing or wrong admin key and calls no platform', async () => {
    for (const headers of [{}, { 'x-admin-key': 'nope' }]) {
      assert.strictEqual((await call({ month: '2026-12', platform: 'bluesky', text: TEXT }, { headers })).status, 401)
      assert.strictEqual((await call(null, { headers, method: 'GET' })).status, 401)
    }
    assert.strictEqual(calls.length, 0)
  })
  await t('refuses a digest that was not sent, a bad month and an article announcement', async () => {
    assert.strictEqual((await go('bluesky', { month: '2027-01' })).status, 400)
    assert.strictEqual((await go('bluesky', { month: "x' or" })).status, 400)
    store.get('issue|1').kind = 'article'
    assert.strictEqual((await go('bluesky')).status, 400)
    assert.strictEqual(calls.length, 0)
  })
  await t('posts a sent digest once and remembers it', async () => {
    assert.strictEqual((await go('bluesky')).status, 200)
    assert.strictEqual((await go('bluesky')).status, 409)
    const r = await call(null, { method: 'GET', query: { month: '2026-12' } })
    assert.strictEqual(r.body.published, true); assert.ok(r.body.social.bluesky.at); assert.strictEqual(r.body.social.bluesky.unsure, false)
    assert.strictEqual((await go('bluesky', { again: true })).status, 200)
  })
  await t('two clicks at once post only once', async () => {
    const r = await Promise.all([go('bluesky'), go('bluesky')])
    assert.deepStrictEqual(r.map(x => x.status).sort(), [200, 409])
    assert.strictEqual(calls.filter(c => c.url.includes('createRecord')).length, 1)
  })
  await t('a refusal can be retried, a lost answer cannot without checking', async () => {
    fail = { createRecord: 401 }; assert.strictEqual((await go('bluesky')).status, 502)
    fail = { createRecord: 'timeout' }; assert.strictEqual((await go('bluesky')).status, 502)
    fail = {}; assert.strictEqual((await go('bluesky')).status, 409)
  })
  await t('Instagram gets a picture that is served only for a sent digest', async () => {
    assert.strictEqual((await go('instagram', { image: JPEG })).status, 200)
    const container = JSON.parse(calls.find(c => /\/7\/media$/.test(c.url)).init.body)
    assert.ok(container.image_url.startsWith('https://www.odipa.org/api/newsletter-card?month=2026-12&v='))
    assert.strictEqual(await picture('2026-12'), 200)
    store.delete('issue|1'); assert.strictEqual(await picture('2026-12'), 404)
  })

  console.log(`\n${pass} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
