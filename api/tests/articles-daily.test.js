/**
 * Articles daily draft: access, the two steps, and that it only ever saves a draft.
 * Run with  node tests/articles-daily.test.js
 * No network. Azure Tables and the model call are replaced with fakes.
 */
const path = require('path'), Module = require('module'), assert = require('assert')
const api = path.join(__dirname, '..')
process.env.NEWSLETTER_ADMIN_KEY = 'k'
process.env.SUBSCRIBERS_TABLE_CONNECTION = 'fake'
process.env.ANTHROPIC_API_KEY = 'sk-test'

const tables = new Map()
const oL = Module._load
Module._load = function (req, parent, ...rest) {
  if (req === '@azure/data-tables') return { TableClient: { fromConnectionString: () => ({
    createTable: async () => {},
    getEntity: async (p, r) => { const e = tables.get(`${p}|${r}`); if (!e) throw new Error('404'); return Object.assign({}, e) },
    listEntities: ({ queryOptions }) => {
      const part = /PartitionKey eq '([^']+)'/.exec(queryOptions.filter)[1]
      const rows = [...tables.values()].filter(e => e.partitionKey === part)
      return (async function* () { for (const r of rows) yield Object.assign({}, r) })()
    },
    upsertEntity: async (e, mode) => { const k = `${e.partitionKey}|${e.rowKey}`; const cur = tables.get(k) || {}; tables.set(k, Object.assign({}, mode === 'Merge' ? cur : {}, e)) },
  }) } }
  return oL.call(this, req, parent, ...rest)
}

let reply = ''
const calls = []
global.fetch = async (url, opts) => {
  calls.push(JSON.parse(opts.body))
  const content = Array.isArray(reply) ? reply.map(text => ({ type: 'text', text })) : [{ type: 'text', text: reply }]
  return { ok: true, status: 200, json: async () => ({ content }) }
}

const daily = require(path.join(api, 'articles-daily/index.js'))
const call = async (body, key) => {
  const c = { log: { error() {}, warn() {} } }
  await daily(c, { method: 'POST', body, headers: key === undefined ? {} : { 'x-admin-key': key } })
  return { status: c.res.status, body: typeof c.res.body === 'string' ? JSON.parse(c.res.body) : c.res.body }
}
const EM = String.fromCharCode(0x2014)

;(async () => {
  let r = await call({ step: 'research' })
  assert.strictEqual(r.status, 401, 'needs the admin key')
  r = await call({ step: 'research' }, 'wrong')
  assert.strictEqual(r.status, 401)
  r = await call({ step: 'nope' }, 'k')
  assert.strictEqual(r.status, 400)

  // Research: returns a cleaned brief, drops unsafe links, uses web search.
  reply = 'Here you go ' + JSON.stringify({
    topic: `A viral rumor ${EM} checked`, angle: 'What readers need to know.',
    facts: ['One.', 'Two.', 'Three.'],
    sources: [{ label: 'Apple Support', url: 'https://support.apple.com/x' }, { label: 'Bad', url: 'javascript:alert(1)' }],
  })
  r = await call({ step: 'research' }, 'k')
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.body.brief.sources.length, 1, 'unsafe links are dropped')
  assert(!r.body.brief.topic.includes(EM), 'no em dashes')
  assert(calls[0].tools && calls[0].tools[0].name === 'web_search', 'research searches the web')

  // Web search splits the text into blocks around citations, even mid JSON string.
  const whole = JSON.stringify({ topic: 'Split reply', angle: 'A.', facts: ['One.', 'Two.', 'Three.'], sources: [{ label: 'Apple Support', url: 'https://support.apple.com/x' }] })
  const cut = whole.indexOf('Two.') + 2
  reply = [whole.slice(0, cut), whole.slice(cut)]
  r = await call({ step: 'research' }, 'k')
  assert.strictEqual(r.status, 200, 'split text blocks still parse')
  assert.strictEqual(r.body.brief.facts[1], 'Two.')

  // A thin brief is rejected rather than turned into an article.
  reply = JSON.stringify({ topic: 'Thin', facts: ['Only one.'], sources: [] })
  r = await call({ step: 'research' }, 'k')
  assert.strictEqual(r.status, 502)

  // Write: saves a DRAFT with the brief's sources, never published.
  const brief = { topic: 'T', angle: 'A', facts: ['One.', 'Two.', 'Three.'], sources: [{ label: 'Apple Support', url: 'https://support.apple.com/x' }] }
  reply = JSON.stringify({ title: 'A Viral Rumor, Checked', summary: 'Short summary.', body: `First paragraph ${EM} here.\n\nSecond paragraph.\n\n## Steps\n1. Do this.` })
  const before = calls.length
  r = await call({ step: 'write', brief }, 'k')
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.body.status, 'draft')
  assert.strictEqual(r.body.slug, 'a-viral-rumor-checked')
  assert(!calls[before].tools, 'writing does not search')
  const saved = tables.get('article|a-viral-rumor-checked')
  assert.strictEqual(saved.status, 'draft', 'saved as a draft')
  assert(!saved.publishedAt, 'never published automatically')
  assert(!saved.body.includes(EM), 'no em dash in the body')
  assert.strictEqual(saved.author, 'ODIPA Team')
  assert(saved.sources.includes('Apple Support | https://support.apple.com/x'))

  // Same title again gets its own address, never overwrites.
  r = await call({ step: 'write', brief }, 'k')
  assert.strictEqual(r.body.slug, 'a-viral-rumor-checked-2')

  // A bad brief is refused before any model call.
  const n = calls.length
  r = await call({ step: 'write', brief: { topic: 'T', facts: [], sources: [] } }, 'k')
  assert.strictEqual(r.status, 400)
  assert.strictEqual(calls.length, n)
  console.log('articles-daily: all checks passed')
})().catch(e => { console.error(e); process.exit(1) })
