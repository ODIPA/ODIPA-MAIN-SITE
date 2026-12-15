/**
 * Article likes. Run with  node tests/article-like.test.js
 * Table Storage is replaced with an in-memory fake. ODIPA code is real.
 */
const path = require('path'), assert = require('assert')
const api = path.join(__dirname, '..')
process.env.SUBSCRIBERS_TABLE_CONNECTION = 'x'
process.env.NEWSLETTER_ADMIN_KEY = 'test-key'
const { rows, store, client } = require('./fake-tables')

const like = require(path.join(api, 'article-like/index.js'))
const articles = require(path.join(api, 'articles/index.js'))
const { resetRateLimits } = require(path.join(api, '_shared/rateLimiter'))

let pass = 0, fail = 0
async function t(label, fn) { try { await fn(); console.log('  PASS', label); pass++ } catch (e) { console.log('  FAIL', label, '\n      ', e.message.split('\n')[0]); fail++ } }
async function call(fn, req) {
  const ctx = { log: Object.assign(() => {}, { warn() {}, error() {}, info() {} }) }
  await fn(ctx, Object.assign({ headers: { 'x-forwarded-for': '10.7.0.1' }, query: {} }, req))
  return { status: ctx.res.status, body: JSON.parse(ctx.res.body) }
}
const get = slug => call(like, { method: 'GET', query: { slug } })
const post = (body, ip = '10.7.0.1') => call(like, { method: 'POST', body, headers: { 'x-forwarded-for': ip } })
const reset = () => {
  rows.clear(); resetRateLimits()
  store({ partitionKey: 'article', rowKey: 'live', status: 'published', title: 'Live' })
  store({ partitionKey: 'article', rowKey: 'hidden', status: 'draft', title: 'Hidden' })
}

;(async () => {
  console.log('\narticle likes')
  await t('a like adds one, taking it back removes one, never below zero', async () => {
    reset()
    assert.strictEqual((await get('live')).body.count, 0)
    assert.strictEqual((await post({ slug: 'live' })).body.count, 1)
    assert.strictEqual((await post({ slug: 'live' }, '10.7.0.2')).body.count, 2)
    assert.strictEqual((await post({ slug: 'live', unlike: true })).body.count, 1)
    assert.strictEqual((await post({ slug: 'live', unlike: true })).body.count, 0)
    assert.strictEqual((await post({ slug: 'live', unlike: true })).body.count, 0)
  })
  await t('likes at the same moment are all counted', async () => {
    reset()
    await Promise.all([1, 2, 3, 4].map(n => post({ slug: 'live' }, `10.7.1.${n}`)))
    assert.strictEqual((await get('live')).body.count, 4)
  })
  await t('drafts and unknown articles cannot be liked', async () => {
    reset()
    for (const slug of ['hidden', 'nope', '../x', '']) {
      assert.strictEqual((await post({ slug })).status, 404, slug)
      assert.strictEqual((await get(slug)).status, 404, slug)
    }
    assert(![...rows.values()].some(r => r.partitionKey === 'article-like'))
  })
  await t('one address cannot keep pressing like on one article', async () => {
    reset()
    const seen = []
    for (let i = 0; i < 8; i++) seen.push((await post({ slug: 'live' })).status)
    assert.deepStrictEqual(seen, [200, 200, 200, 200, 429, 429, 429, 429])
    assert.strictEqual((await get('live')).body.count, 4)
  })
  await t('the stored row holds a number and nothing about the visitor', async () => {
    reset()
    await post({ slug: 'live' })
    const row = [...rows.values()].find(r => r.partitionKey === 'article-like')
    assert.deepStrictEqual(Object.keys(row).sort(), ['count', 'etag', 'partitionKey', 'rowKey'])
  })
  await t('deleting an article removes its likes', async () => {
    reset()
    await post({ slug: 'live' })
    const r = await call(articles, { method: 'POST', headers: { 'x-admin-key': 'test-key' }, body: { action: 'delete', slug: 'live' } })
    assert.strictEqual(r.status, 200)
    assert(![...rows.values()].some(r2 => r2.partitionKey === 'article-like'))
  })

  await t('the article list shows counts and puts the most liked first, then the newest', async () => {
    reset()
    store({ partitionKey: 'article', rowKey: 'live', status: 'published', title: 'Live', publishedAt: '2026-01-01' })
    store({ partitionKey: 'article', rowKey: 'newer', status: 'published', title: 'Newer', publishedAt: '2026-02-01' })
    store({ partitionKey: 'article', rowKey: 'newest', status: 'published', title: 'Newest', publishedAt: '2026-03-01' })
    store({ partitionKey: 'article-comment', rowKey: 'a', slug: 'live', status: 'approved' })
    store({ partitionKey: 'article-comment', rowKey: 'b', slug: 'live', status: 'pending' })
    await post({ slug: 'live' })
    const r = await call(articles, { method: 'GET' })
    assert.deepStrictEqual(r.body.articles.map(a => [a.slug, a.likes, a.comments]), [['live', 1, 1], ['newest', 0, 0], ['newer', 0, 0]])
  })
  await t('the article list still loads, newest first, when counts cannot be read', async () => {
    reset()
    store({ partitionKey: 'article', rowKey: 'live', status: 'published', title: 'Live', publishedAt: '2026-01-01' })
    store({ partitionKey: 'article', rowKey: 'newer', status: 'published', title: 'Newer', publishedAt: '2026-02-01' })
    const real = client.listEntities
    client.listEntities = function (opts) {
      if (/article-(like|comment)/.test(opts.queryOptions.filter)) throw new Error('down')
      return real.call(this, opts)
    }
    try {
      const r = await call(articles, { method: 'GET' })
      assert.strictEqual(r.status, 200)
      assert.deepStrictEqual(r.body.articles.map(a => [a.slug, 'likes' in a, 'comments' in a]), [['newer', false, false], ['live', false, false]])
    } finally { client.listEntities = real }
  })

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
