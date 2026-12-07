/**
 * Social posting tests.
 * Run with  node tests/articles-post.test.js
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

const S = require(path.join(api, '_shared/social.js'))
const postFn = require(path.join(api, 'articles-post/index.js'))
const cardFn = require(path.join(api, 'articles-card/index.js'))

const log = Object.assign(() => {}, { warn() {}, error() {} })
const KEY = { 'x-admin-key': 'admin-key-123' }
async function call(body, { headers = KEY, method = 'POST' } = {}) {
  const ctx = { log }; await postFn(ctx, { method, headers, body })
  return { status: ctx.res.status, body: JSON.parse(ctx.res.body || '{}') }
}
const row = () => store.get('article|test-article')
const JPEG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(60000, 7)]).toString('base64')
const LINK = 'https://www.odipa.org/articles?a=test-article'
const TEXT = `Read this. ${LINK} #Privacy`

function seed(status = 'published') {
  store.clear(); calls = []; fail = {}
  store.set('article|test-article', { partitionKey: 'article', rowKey: 'test-article', title: 'Test', summary: 'Sum', status, etag: String(++version) })
  for (const k of ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET', 'LINKEDIN_REFRESH_TOKEN']) delete process.env[k]
  Object.assign(process.env, {
    BLUESKY_HANDLE: 'h', BLUESKY_APP_PASSWORD: 'p', LINKEDIN_ACCESS_TOKEN: 'li', LINKEDIN_ORG_ID: '99',
    X_CLIENT_ID: 'id', X_CLIENT_SECRET: 'secret', X_REFRESH_TOKEN: 'x-refresh-1', INSTAGRAM_USER_ID: '7', INSTAGRAM_ACCESS_TOKEN: 'ig-old',
  })
}
const go = (platform, extra) => call({ slug: 'test-article', platform, text: TEXT, ...extra })

let pass = 0, failed = 0
async function t(label, fn) { try { seed(); await fn(); console.log('  PASS', label); pass++ } catch (e) { console.log('  FAIL', label, '\n      ', e.message.split('\n')[0]); failed++ } }

;(async () => {
  console.log('articles-post')
  await t('rejects a missing or wrong admin key and calls no platform', async () => {
    for (const headers of [{}, { 'x-admin-key': 'nope' }]) {
      assert.strictEqual((await call({ slug: 'test-article', platform: 'x', text: TEXT }, { headers })).status, 401)
      assert.strictEqual((await call(null, { headers, method: 'GET' })).status, 401)
    }
    assert.strictEqual(calls.length, 0)
  })
  await t('reports which platforms are set up', async () => {
    delete process.env.LINKEDIN_ORG_ID
    const r = await call(null, { method: 'GET' })
    assert.deepStrictEqual(r.body.configured, { bluesky: true, linkedin: false, x: true, instagram: true })
    assert.strictEqual((await go('linkedin')).status, 400)
  })
  await t('refuses a draft, an em dash and text that is too long', async () => {
    seed('draft'); assert.strictEqual((await go('bluesky')).status, 400)
    seed(); assert.strictEqual((await go('bluesky', { text: 'a — b' })).status, 400)
    assert.strictEqual((await go('x', { text: 'a'.repeat(281) })).status, 400)
    assert.strictEqual((await go('bluesky', { text: 'a'.repeat(301) })).status, 400)
    assert.strictEqual(calls.length, 0)
  })
  await t('X counts a long link as 23 characters', async () => { assert.strictEqual(S.xLength(`hi https://example.org/${'a'.repeat(300)}`), 26) })
  await t('Bluesky link and hashtag positions are in bytes', async () => {
    const text = 'Café https://a.org/x. #Privacy'
    const bytes = Buffer.from(text)
    const got = S.blueskyFacets(text).map(f => bytes.subarray(f.index.byteStart, f.index.byteEnd).toString())
    assert.deepStrictEqual(got, ['https://a.org/x', '#Privacy'])
  })
  await t('LinkedIn markup characters are escaped and hashtags kept', async () => {
    assert.strictEqual(S.linkedinEscape('a (b) @c #Privacy # 1'), 'a \\(b\\) \\@c #Privacy \\# 1')
  })
  await t('LinkedIn length is checked after escaping', async () => {
    assert.strictEqual((await go('linkedin', { text: '('.repeat(1600) })).status, 400); assert.strictEqual(calls.length, 0)
  })
  await t('deleting an article while posting does not leave an empty row', async () => {
    const real = global.fetch
    global.fetch = async (url, init) => { if (url.includes('createRecord')) store.delete('article|test-article'); return real(url, init) }
    try { assert.strictEqual((await go('bluesky')).status, 200) } finally { global.fetch = real }
    assert.strictEqual(row(), undefined)
  })
  await t('Instagram does not start publishing close to the request limit', async () => {
    const real = Date.now; let skew = 0
    Date.now = () => real() + skew
    try {
      const fetched = global.fetch
      global.fetch = async (url, init) => { if (url.includes('status_code')) skew = 30000; return fetched(url, init) }
      try { assert.strictEqual((await go('instagram', { image: JPEG })).status, 502) } finally { global.fetch = fetched }
    } finally { Date.now = real }
    assert.ok(!calls.some(c => c.url.includes('media_publish'))); assert.strictEqual(row().socialInstagramAt, '')
  })
  await t('posts to Bluesky once and refuses a second click', async () => {
    assert.strictEqual((await go('bluesky')).status, 200)
    assert.ok(row().socialBlueskyAt); assert.strictEqual(row().socialBlueskyUnsure, false)
    const n = calls.length
    assert.strictEqual((await go('bluesky')).status, 409); assert.strictEqual(calls.length, n)
    assert.strictEqual((await go('bluesky', { again: true })).status, 200)
  })
  await t('two clicks at once post only once', async () => {
    const r = await Promise.all([go('linkedin'), go('linkedin')])
    assert.deepStrictEqual(r.map(x => x.status).sort(), [200, 409])
    assert.strictEqual(calls.filter(c => c.url.includes('rest/posts')).length, 1)
  })
  await t('a refusal can be retried', async () => {
    fail = { createRecord: 401 }
    assert.strictEqual((await go('bluesky')).status, 502); assert.strictEqual(row().socialBlueskyAt, '')
    fail = {}; assert.strictEqual((await go('bluesky')).status, 200)
  })
  await t('a lost answer is not retried without checking', async () => {
    fail = { 'rest/posts': 'timeout' }
    const r = await go('linkedin')
    assert.ok(/may still have posted/.test(r.body.error)); assert.strictEqual(row().socialLinkedinUnsure, true)
    fail = {}; assert.strictEqual((await go('linkedin')).status, 409)
  })
  await t('X keeps its replacement token encrypted and uses it next time', async () => {
    await go('x')
    const saved = store.get('socialtoken|x')
    assert.ok(saved.token && !saved.token.includes('x-refresh-2'))
    calls = []; await go('x', { again: true })
    assert.ok(calls[0].init.body.includes('refresh_token=x-refresh-2'))
  })
  await t('LinkedIn renews its token when the renewal settings are there', async () => {
    delete process.env.LINKEDIN_ACCESS_TOKEN
    assert.strictEqual((await call(null, { method: 'GET' })).body.configured.linkedin, false)
    Object.assign(process.env, { LINKEDIN_CLIENT_ID: 'li-id', LINKEDIN_CLIENT_SECRET: 'li-secret', LINKEDIN_REFRESH_TOKEN: 'li-refresh-1' })
    assert.strictEqual((await call(null, { method: 'GET' })).body.configured.linkedin, true)
    assert.strictEqual((await go('linkedin')).status, 200)
    assert.ok(calls[0].init.body.includes('refresh_token=li-refresh-1'))
    assert.strictEqual(calls[1].init.headers.Authorization, 'Bearer li-renewed')
    assert.ok(!JSON.stringify([...store.values()]).includes('li-refresh-2'))
    calls = []; await go('linkedin', { again: true })
    assert.ok(calls[0].init.body.includes('refresh_token=li-refresh-2'))
  })
  await t('a failed LinkedIn renewal falls back to the pasted token, or posts nothing', async () => {
    Object.assign(process.env, { LINKEDIN_CLIENT_ID: 'li-id', LINKEDIN_CLIENT_SECRET: 'li-secret', LINKEDIN_REFRESH_TOKEN: 'li-refresh-9' })
    fail = { 'oauth/v2/accessToken': 400 }
    assert.strictEqual((await go('linkedin')).status, 200)
    assert.strictEqual(calls[1].init.headers.Authorization, 'Bearer li')
    delete process.env.LINKEDIN_ACCESS_TOKEN
    calls = []; const r = await go('linkedin', { again: true })
    assert.strictEqual(r.status, 502); assert.ok(/would not renew/.test(r.body.error))
    assert.ok(!calls.some(c => c.url.includes('rest/posts')))
    fail = {}
  })
  await t('Instagram needs a real JPEG, posts it, and serves it from odipa.org', async () => {
    assert.strictEqual((await go('instagram')).status, 400)
    assert.strictEqual((await go('instagram', { image: 'data:image/jpeg;base64,aGVsbG8=' })).status, 400)
    assert.strictEqual((await go('instagram', { image: JPEG })).status, 200)
    assert.ok(calls.length >= 3 && calls.every(c => c.url.startsWith('https://graph.facebook.com/v27.0/') && c.init.headers.Authorization === 'Bearer ig-old'))
    const container = JSON.parse(calls.find(c => /\/7\/media$/.test(c.url)).init.body)
    assert.ok(container.image_url.startsWith('https://www.odipa.org/api/articles-card?slug=test-article&v='))
    const ctx = { log }; await cardFn(ctx, { query: { slug: 'test-article' } })
    assert.strictEqual(ctx.res.status, 200); assert.strictEqual(ctx.res.body.length, 60003)
  })
  await t('the picture of an unpublished article is not served', async () => {
    await go('instagram', { image: JPEG })
    row().status = 'draft'
    const ctx = { log }; await cardFn(ctx, { query: { slug: 'test-article' } })
    assert.strictEqual(ctx.res.status, 404)
  })

  console.log(`\n${pass} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
