/**
 * Article comments. Run with  node tests/article-comments.test.js
 * Table Storage and the AI screen are replaced with fakes. ODIPA code is real.
 */
const path = require('path'), assert = require('assert'), crypto = require('crypto')
const api = path.join(__dirname, '..')
process.env.SUBSCRIBERS_TABLE_CONNECTION = 'x'
process.env.NEWSLETTER_ADMIN_KEY = 'test-key'
process.env.ABUSE_TOKEN_SECRET = 'test-secret'
process.env.ANTHROPIC_API_KEY = 'fake'
process.env.SIGNUP_MIN_AGE_MS = '0'
const { rows, store } = require('./fake-tables')

let screen = { ok: true, reject: false }, asked = []
global.fetch = async (url, init) => {
  asked.push(JSON.parse(init.body))
  if (screen.throws) throw new Error('timeout')
  return { ok: screen.ok, status: screen.ok ? 200 : 500, json: async () => ({ content: [{ type: 'text', text: screen.raw || `{"reject":${screen.reject}}` }] }) }
}

const comments = require(path.join(api, 'article-comments/index.js'))
const articles = require(path.join(api, 'articles/index.js'))
const { issueChallenge } = require(path.join(api, '_shared/abuse'))
const { resetRateLimits } = require(path.join(api, '_shared/rateLimiter'))

function solve() {
  const c = issueChallenge()
  let n = 0
  while (crypto.createHash('sha256').update(c.salt + n).digest('hex') !== c.challenge) n++
  return Buffer.from(JSON.stringify({ algorithm: c.algorithm, challenge: c.challenge, salt: c.salt, signature: c.signature, number: n })).toString('base64')
}

let pass = 0, fail = 0, logged = []
async function t(label, fn) { try { await fn(); console.log('  PASS', label); pass++ } catch (e) { console.log('  FAIL', label, '\n      ', e.message.split('\n')[0]); fail++ } }
let ip = 0
async function call(fn, req) {
  const keep = (...a) => logged.push(a.join(' '))
  const ctx = { log: Object.assign(keep, { warn: keep, error: keep, info: keep }) }
  await fn(ctx, Object.assign({ headers: { 'x-forwarded-for': `10.8.0.${++ip}` }, query: {} }, req))
  return { status: ctx.res.status, body: JSON.parse(ctx.res.body) }
}
const admin = { 'x-admin-key': 'test-key' }
const send = (extra, headers) => call(comments, Object.assign({ method: 'POST', body: Object.assign({ slug: 'live', name: 'Sam', text: 'Very helpful, thank you.', challenge: solve() }, extra) }, headers ? { headers } : {}))
const publicList = slug => call(comments, { method: 'GET', query: { slug } })
const adminList = () => call(comments, { method: 'GET', query: { all: '1' }, headers: admin })
const act = (action, id, headers = admin) => call(comments, { method: 'POST', body: { action, id }, headers })
const stored = () => [...rows.values()].filter(r => r.partitionKey === 'article-comment')
const reset = () => {
  rows.clear(); resetRateLimits(); asked = []; logged = []; screen = { ok: true, reject: false }
  store({ partitionKey: 'article', rowKey: 'live', status: 'published', title: 'Live' })
  store({ partitionKey: 'article', rowKey: 'hidden', status: 'draft', title: 'Hidden' })
}

;(async () => {
  console.log('\narticle comments')
  await t('a comment waits for an admin and is public only after approval', async () => {
    reset()
    assert.strictEqual((await send()).status, 200)
    assert.strictEqual((await publicList('live')).body.comments.length, 0)
    const [c] = (await adminList()).body.comments
    assert.deepStrictEqual([c.status, c.screened], ['pending', true])
    assert.strictEqual((await act('approve', c.id)).status, 200)
    const shown = (await publicList('live')).body.comments
    assert.deepStrictEqual(Object.keys(shown[0]).sort(), ['createdAt', 'id', 'name', 'text'])
  })
  await t('a rejected comment is refused and nothing is kept', async () => {
    reset(); screen.reject = true
    const r = await send({ text: 'You people are idiots.' })
    assert.strictEqual(r.status, 422)
    assert(/comment rules/.test(r.body.error))
    assert.strictEqual(stored().length, 0)
  })
  await t('the screen is told to reject derogatory and political comments, and gets no visitor address', async () => {
    reset()
    await send()
    assert(/derogatory/.test(asked[0].system) && /political/.test(asked[0].system))
    assert(!/10\.8\./.test(JSON.stringify(asked[0])))
  })
  await t('if the screen cannot run, the comment is held and marked not screened', async () => {
    for (const broken of [{ ok: false }, { ok: true, throws: true }, { ok: true, raw: 'sure' }]) {
      reset(); screen = broken
      assert.strictEqual((await send()).status, 200)
      const [c] = (await adminList()).body.comments
      assert.deepStrictEqual([c.status, c.screened], ['pending', false])
    }
  })
  await t('links, empty text, long text, drafts and a missing security check are refused', async () => {
    reset()
    assert.strictEqual((await send({ text: 'see https://spam.example' })).status, 400)
    assert.strictEqual((await send({ name: 'www.spam.example' })).status, 400)
    assert.strictEqual((await send({ text: ' ' })).status, 400)
    assert.strictEqual((await send({ text: 'a'.repeat(1501) })).status, 400)
    assert.strictEqual((await send({ slug: 'hidden' })).status, 404)
    assert.strictEqual((await send({ challenge: '' })).status, 400)
    assert.strictEqual(stored().length, 0)
    assert.strictEqual(asked.length, 0)
  })
  await t('a filled trap field looks successful but stores nothing', async () => {
    reset()
    assert.strictEqual((await send({ odipa_ref_note: 'x' })).status, 200)
    assert.strictEqual(stored().length, 0)
  })
  await t('one address is limited, and a full queue pauses comments', async () => {
    reset()
    const same = { 'x-forwarded-for': '10.9.9.9' }
    const seen = []
    for (let i = 0; i < 4; i++) seen.push((await send({}, same)).status)
    assert.deepStrictEqual(seen, [200, 200, 200, 429])
    reset()
    for (let i = 0; i < 200; i++) store({ partitionKey: 'article-comment', rowKey: `r${i}`, status: 'pending', slug: 'live' })
    assert.strictEqual((await send()).status, 503)
  })
  await t('only the admin can list everything, approve or delete', async () => {
    reset()
    await send()
    const id = (await adminList()).body.comments[0].id
    assert.strictEqual((await call(comments, { method: 'GET', query: { all: '1' } })).status, 401)
    for (const a of ['approve', 'delete']) assert.strictEqual((await act(a, id, { 'x-admin-key': 'wrong' })).status, 401)
    assert.strictEqual(stored().length, 1)
    assert.strictEqual((await act('delete', id)).status, 200)
    assert.strictEqual(stored().length, 0)
    assert.strictEqual((await act('approve', id)).status, 404)
  })
  await t('the row holds no visitor details, and nothing typed is logged', async () => {
    reset()
    screen.ok = false
    await send({ text: 'a very private sentence' })
    assert.deepStrictEqual(Object.keys(stored()[0]).sort(), ['createdAt', 'etag', 'name', 'partitionKey', 'rowKey', 'screened', 'slug', 'status', 'text'])
    assert(logged.length > 0 && !logged.join(' ').includes('private sentence'))
  })
  await t('deleting an article removes its comments', async () => {
    reset()
    await send()
    await call(articles, { method: 'POST', headers: admin, body: { action: 'delete', slug: 'live' } })
    assert.strictEqual(stored().length, 0)
  })

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
