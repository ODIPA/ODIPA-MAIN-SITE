/**
 * Social post drafting for the digest. Run with  node tests/newsletter-generate.test.js
 * No network. The model call is faked.
 */
const path = require('path'), assert = require('assert')
process.env.NEWSLETTER_ADMIN_KEY = 'k'
process.env.ANTHROPIC_API_KEY = 'test'
const handler = require(path.join(__dirname, '..', 'newsletter-generate/index.js'))

let reply, asked
global.fetch = async (url, opts) => { asked = JSON.parse(opts.body); return { ok: true, json: async () => reply } }

async function call() {
  const context = { log: Object.assign(() => {}, { error: () => {}, warn: () => {} }) }
  await handler(context, { method: 'POST', headers: { 'x-admin-key': 'k' }, body: { section: 'social', month: 'December 2026', context: 'News' } })
  return { status: context.res.status, body: JSON.parse(context.res.body || '{}') }
}

;(async () => {
  reply = { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"linkedin":"Long post","short":"Short post"}' }] }
  let r = await call()
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.body.short, 'Short post')
  assert.ok(asked.max_tokens >= 2500, 'enough room for both posts')

  reply = { stop_reason: 'max_tokens', content: [] }
  r = await call()
  assert.strictEqual(r.status, 502)
  assert.ok(r.body.error.includes('ran out of room'))

  reply = { stop_reason: 'refusal', content: [] }
  r = await call()
  assert.ok(r.body.error.includes('stop reason: refusal'))
  console.log('all passed')
})().catch(e => { console.log(e.stack); process.exit(1) })
