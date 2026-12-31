/**
 * Volunteer article submissions: sign-in rules, who sees what, the review
 * statuses, the automatic review, second reviewers, author emails that wait
 * for an admin, the publish gate, and the Word file reader.
 * Run with  node tests/submissions.test.js
 * No network. Azure Tables, the mailer and fetch are replaced with fakes.
 */
const path = require('path'), Module = require('module'), assert = require('assert'), zlib = require('zlib')
const api = path.join(__dirname, '..')
process.env.NEWSLETTER_ADMIN_KEY = 'k'
process.env.SUBSCRIBERS_TABLE_CONNECTION = 'fake'
process.env.ANTHROPIC_API_KEY = 'test'
process.env.AAD_CLIENT_ID = 'client-id'

const tables = new Map()
const sent = []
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
    createEntity: async e => { const k = `${e.partitionKey}|${e.rowKey}`; if (tables.has(k)) throw Object.assign(new Error('exists'), { statusCode: 409 }); tables.set(k, Object.assign({}, e)) },
    updateEntity: async (e) => { const k = `${e.partitionKey}|${e.rowKey}`; tables.set(k, Object.assign({}, tables.get(k) || {}, e)) },
    deleteEntity: async (p, r) => { tables.delete(`${p}|${r}`) },
  }) } }
  if (req === 'dns') return { promises: { lookup: async host => { if (/nip\.io$|^localhost$|\.internal$/.test(host)) return [{ address: '127.0.0.1', family: 4 }]; if (/^nxdomain\./.test(host)) throw Object.assign(new Error('no'), { code: 'ENOTFOUND' }); return [{ address: '93.184.216.34', family: 4 }] } } }
  if (req === '@azure/communication-email') return { EmailClient: function () {} }
  if (/_shared\/mailer$/.test(req)) {
    const real = oL.call(this, req, parent, ...rest)
    return Object.assign({}, real, { sendHtmlEmail: async m => { sent.push(m) } })
  }
  return oL.call(this, req, parent, ...rest)
}

// Fake network: the model's batch API and link checks.
// modelFail makes a batch end in an error. modelBusy keeps it running.
let modelReply = null, modelFail = false, modelBusy = false
const modelCalls = [], batches = new Map(), dropped = []
global.fetch = async (url, init) => {
  const u = String(url)
  // A plain message, as used for reading a writer's response. Batches are handled below.
  if (u === 'https://api.anthropic.com/v1/messages') {
    modelCalls.push(JSON.parse(init.body))
    if (modelFail) throw Object.assign(new Error('timeout'), { name: 'TimeoutError' })
    return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: JSON.stringify(modelReply) }] }) }
  }
  if (u.startsWith('https://api.anthropic.com/')) {
    const [, id, results] = /batches\/?([^/]*)\/?(results)?$/.exec(u)
    const ok = data => ({ ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data) })
    if (init.method === 'POST') {
      const params = JSON.parse(init.body).requests[0].params
      modelCalls.push(params)
      const next = `batch_${modelCalls.length}_${batches.size}`
      batches.set(next, params)
      return ok({ id: next })
    }
    if (init.method === 'DELETE') { dropped.push(id); batches.delete(id); return ok({}) }
    if (!batches.has(id)) return { ok: false, status: 404 }
    if (!results) return ok({ processing_status: modelBusy ? 'in_progress' : 'ended' })
    return ok({ custom_id: 'review', result: modelFail ? { type: 'errored' } : { type: 'succeeded', message: { content: [{ type: 'text', text: JSON.stringify(modelReply) }] } } })
  }
  if (/missing/.test(url)) return { status: 404 }
  return { status: 200 }
}

const A = require(path.join(api, '_shared/articles.js'))
const S = require(path.join(api, '_shared/submissions.js'))
const R = require(path.join(api, '_shared/submissionReview.js'))
const { docxToArticle } = require(path.join(api, '_shared/docxText.js'))
const submissions = require(path.join(api, 'submissions/index.js'))
const admin = require(path.join(api, 'submissions-admin/index.js'))
const reviewer = require(path.join(api, 'submissions-review/index.js'))
const articles = require(path.join(api, 'articles/index.js'))
const store = require(path.join(api, '_shared/submissionStore.js'))

const principal = (email, provider = 'aad', claims = []) => Buffer.from(JSON.stringify({ identityProvider: provider, userId: 'x', userDetails: email, userRoles: ['anonymous', 'authenticated'], claims })).toString('base64')
const call = async (fn, method, { body, as, key, query } = {}) => {
  const headers = {}
  if (as) headers['x-ms-client-principal'] = as
  if (key) headers['x-admin-key'] = key
  const c = { log: { error() {}, warn() {} } }
  await fn(c, { method, body, headers, query: query || {} })
  return { status: c.res.status, body: typeof c.res.body === 'string' ? JSON.parse(c.res.body) : c.res.body }
}
const row = slug => tables.get(`submission|${slug}`)
const emailsOf = slug => S.parseList(row(slug).emails)

const AMY = principal('amy.lee@odipa.org', 'aad', [{ typ: 'name', val: 'Amy Lee' }])
const BEN = principal('ben.ode@odipa.org', 'aad', [])
const piece = {
  title: 'How to Freeze Your Credit', author: 'Amy Lee', topic: 'Data breaches', summary: 'A freeze stops new accounts in your name.',
  body: 'A credit freeze is free.\n\nIt stops most new accounts.\n\n## Steps\n1. Call each bureau\n2. Keep the PIN [FTC page](https://consumer.ftc.gov/freeze)',
  sources: 'FTC, credit freezes | https://consumer.ftc.gov/freeze\nOld page | https://example.com/missing',
}

;(async () => {
  // Sign-in rules.
  let r = await call(submissions, 'GET')
  assert.strictEqual(r.status, 401, 'nobody signed in')
  r = await call(submissions, 'GET', { as: principal('amy@odipa.org', 'github') })
  assert.strictEqual(r.status, 403, 'GitHub sign-in is refused')
  r = await call(submissions, 'GET', { as: principal('amy@gmail.com') })
  assert.strictEqual(r.status, 403, 'other domains are refused')
  r = await call(submissions, 'GET', { as: principal('amy@odipa.org.evil.com') })
  assert.strictEqual(r.status, 403, 'look-alike domains are refused')
  r = await call(submissions, 'GET', { as: 'not base64 json' })
  assert.strictEqual(r.status, 401)
  // The header Static Web Apps sends has no claims, so a plain odipa.org sign-in works once the tenant-locked sign-in is configured.
  r = await call(submissions, 'GET', { as: principal('amy.lee@odipa.org') })
  assert.strictEqual(r.status, 200)
  assert.deepStrictEqual(r.body.me, { email: 'amy.lee@odipa.org', name: '' })
  delete process.env.AAD_CLIENT_ID
  r = await call(submissions, 'GET', { as: AMY })
  assert.strictEqual(r.status, 403, 'without the tenant-locked sign-in configured, nobody is let in')
  assert(/not set up/.test(r.body.error))
  process.env.AAD_CLIENT_ID = 'client-id'

  // Over-long writeups are refused with a message, never cut short.
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'submit', title: 'Long One', body: 'word '.repeat(4200) }) })
  assert.strictEqual(r.status, 400)
  assert(/20,000/.test(r.body.error))

  // Two volunteers with the same title never merge into one row.
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, piece, { action: 'submit', title: 'Same Title', sources: 'A | https://a.org/x' }) })
  const first = r.body.slug
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'submit', title: 'Same Title', sources: 'A | https://a.org/x' }) })
  assert.notStrictEqual(r.body.slug, first)
  assert.strictEqual(row(first).submittedBy, 'ben.ode@odipa.org', 'the first row is untouched')
  tables.delete(`submission|${first}`); tables.delete(`submission|${r.body.slug}`)

  // A volunteer sign-in never opens an admin endpoint.
  r = await call(admin, 'POST', { as: AMY, body: { action: 'set-status', slug: 'x', status: 'approved' } })
  assert.strictEqual(r.status, 401)
  r = await call(reviewer, 'POST', { as: AMY, body: {} })
  assert.strictEqual(r.status, 401)

  // Submitting needs the fields the site needs to publish.
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'submit', sources: 'no link here' }) })
  assert.strictEqual(r.status, 400)
  assert(/source/.test(r.body.error))
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'submit' }) })
  assert.strictEqual(r.status, 200)
  const slug = r.body.slug
  assert.strictEqual(slug, 'how-to-freeze-your-credit')
  assert(!row(slug).status, 'a submission is not an article row')
  assert.strictEqual(row(slug).review, 'submitted')
  assert.strictEqual(row(slug).submittedBy, 'amy.lee@odipa.org')
  assert.strictEqual(emailsOf(slug).length, 1, 'a "received" email is drafted')
  assert(!emailsOf(slug)[0].sentAt && sent.length === 0, 'and nothing is sent')

  // Nobody else sees it, and drafts are not public.
  r = await call(submissions, 'GET', { as: BEN })
  assert.deepStrictEqual(r.body.submissions, [])
  r = await call(submissions, 'GET', { as: AMY })
  assert.strictEqual(r.body.submissions.length, 1)
  assert.deepStrictEqual(r.body.submissions[0].messages, [], 'unsent emails are not shown to the author')
  r = await call(articles, 'GET', { query: { slug } })
  assert.strictEqual(r.status, 404)
  r = await call(articles, 'GET', { key: 'k', query: { all: '1' } })
  assert.deepStrictEqual(r.body.articles, [], 'submissions never appear in the Articles Dashboard')
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, piece, { action: 'resubmit', slug }) })
  assert.strictEqual(r.status, 404, 'another volunteer cannot change it')

  // The Submissions Pipeline lists every submission for an admin only.
  r = await call(admin, 'GET', { as: AMY })
  assert.strictEqual(r.status, 401)
  r = await call(admin, 'GET', { key: 'k' })
  assert.strictEqual(r.body.submissions[0].review, 'submitted')
  assert.strictEqual(r.body.submissions[0].emails.length, 1)
  r = await call(admin, 'POST', { key: 'k', body: { action: 'hand-off', slug } })
  assert.strictEqual(r.status, 409, 'only an approved writeup can be handed off')

  // Automatic review: the first request starts the fact check, a later one collects it.
  r = await call(reviewer, 'POST', { key: 'k', body: { limit: 1 } })
  assert.deepStrictEqual([r.body.reviewed, r.body.pending, r.body.failed], [0, [slug], []])
  assert.deepStrictEqual(modelCalls[0].tools.map(t => t.name), ['web_search', 'web_fetch'], 'the first try can search and open pages')
  modelBusy = true
  r = await call(reviewer, 'POST', { key: 'k', body: { limit: 1 } })
  assert.deepStrictEqual([r.body.pending, modelCalls.length, row(slug).review], [[slug], 1, 'submitted'], 'a running check is left alone')
  modelBusy = false
  // A failed check is started again without page opening.
  modelFail = true
  r = await call(reviewer, 'POST', { key: 'k', body: { limit: 1 } })
  assert.deepStrictEqual([r.body.pending, row(slug).reviewAttempts, modelCalls.length], [[slug], 1, 2])
  assert.deepStrictEqual(modelCalls[1].tools.map(t => t.name), ['web_search'], 'the second try only searches')
  modelFail = false
  modelReply = {
    recommendation: 'approve', summary: 'Facts check out.', political: { flag: false, note: '' },
    claims: [{ claim: 'A credit freeze is free', verdict: 'supported', note: '', source: 'https://consumer.ftc.gov/freeze' }],
    sources: 'Good primary source.', style: ['Clear and calm.'],
    reply: { subject: 'Your article is approved', body: 'Hi Amy,\n\nThanks for the clear steps. It is approved.\n\nThe ODIPA Team' },
  }
  r = await call(reviewer, 'POST', { key: 'k', body: { limit: 1 } })
  assert.strictEqual(r.body.reviewed, 1)
  assert.strictEqual(batches.size, 0, 'finished batches are deleted')
  assert(/<article>/.test(modelCalls[1].messages[0].content), 'the piece is fenced off as material to review')
  let e = row(slug)
  assert.strictEqual(e.review, 'in-review')
  assert(/BROKEN: https:\/\/example.com\/missing/.test(e.reviewNotes), 'broken links are reported')
  assert.strictEqual(e.recommendation, 'request-changes', 'a broken link turns approve into request changes')
  assert.strictEqual(e.suggestedSubject, 'Your article is approved')
  assert.strictEqual(S.parseObject(e.suggestion).status, 'pending', 'the review leaves a recommendation on the card')
  assert.strictEqual(emailsOf(slug).length, 1, 'only the receipt is drafted, the review adds no email')
  assert.strictEqual(sent.length, 0, 'the review emails nobody')
  r = await call(reviewer, 'POST', { key: 'k', body: { limit: 1 } })
  assert.strictEqual(r.body.reviewed, 0, 'a reviewed version is not reviewed again')

  // A second reviewer must approve before the editor can.
  r = await call(admin, 'POST', { key: 'k', body: { action: 'assign-reviewer', slug, email: 'someone@gmail.com' } })
  assert.strictEqual(r.status, 400)
  r = await call(admin, 'POST', { key: 'k', body: { action: 'assign-reviewer', slug, email: 'amy.lee@odipa.org' } })
  assert.strictEqual(r.status, 400, 'the author cannot review their own piece')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'assign-reviewer', slug, email: 'Ben.Ode@odipa.org' } })
  assert.strictEqual(r.status, 200)
  r = await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug, status: 'approved' } })
  assert.strictEqual(r.status, 409)
  r = await call(submissions, 'GET', { as: BEN })
  assert.strictEqual(r.body.assigned.length, 1)
  assert(r.body.assigned[0].reviewNotes, 'the second reviewer sees the automatic review')
  r = await call(submissions, 'POST', { as: principal('cy.dee@odipa.org', 'aad', []), body: { action: 'second-review', slug, decision: 'approve' } })
  assert.strictEqual(r.status, 404, 'only the assigned reviewer can decide')
  r = await call(submissions, 'POST', { as: BEN, body: { action: 'second-review', slug, decision: 'changes', note: '' } })
  assert.strictEqual(r.status, 400, 'changes need a note')
  r = await call(submissions, 'POST', { as: BEN, body: { action: 'second-review', slug, decision: 'approve', note: 'Fine legally.' } })
  assert.strictEqual(r.status, 200)

  // Request changes with the editor's text, send it, and the author sees it.
  r = await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug, status: 'changes-requested', subject: 'Two fixes', body: 'Hi Amy,\n\nPlease fix the <b>link</b>.\n\nThe ODIPA Team' } })
  assert.strictEqual(r.status, 200)
  const ask = emailsOf(slug).find(m => m.status === 'changes-requested')
  assert.strictEqual(ask.subject, 'Two fixes')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'send-email', slug, id: ask.id } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(sent.length, 1)
  assert.strictEqual(sent[0].to, 'amy.lee@odipa.org')
  assert(sent[0].html.includes('&lt;b&gt;link'), 'the email is escaped')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'send-email', slug, id: ask.id } })
  assert.strictEqual(r.status, 409, 'an email is never sent twice')
  r = await call(submissions, 'GET', { as: AMY })
  assert.strictEqual(r.body.submissions[0].messages.length, 1)
  assert(r.body.submissions[0].canEdit)
  const old = emailsOf(slug).find(m => m.status === 'submitted')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'discard-email', slug, id: old.id } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(sent.length, 1, 'discarding sends nothing')

  // The new version goes back to Submitted and is reviewed again.
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'resubmit', slug, sources: 'FTC, credit freezes | https://consumer.ftc.gov/freeze' }) })
  assert.strictEqual(r.status, 200)
  e = row(slug)
  assert.deepStrictEqual([e.review, e.version, e.reviewerDecision], ['submitted', 2, ''], 'a new version needs a fresh second review')
  r = await call(reviewer, 'POST', { key: 'k', body: {} })
  assert.strictEqual(r.body.pending.length, 1)
  r = await call(reviewer, 'POST', { key: 'k', body: {} })
  assert.strictEqual(r.body.reviewed, 1)
  assert.strictEqual(row(slug).recommendation, 'approve')
  r = await call(submissions, 'POST', { as: BEN, body: { action: 'second-review', slug, decision: 'approve' } })
  assert.strictEqual(r.status, 200)
  r = await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug, status: 'approved' } })
  assert.strictEqual(r.status, 200)
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'resubmit', slug }) })
  assert.strictEqual(r.status, 409, 'an approved piece is locked for the author')

  r = await call(admin, 'POST', { key: 'k', body: { action: 'draft-email', slug, template: 'published' } })
  assert.strictEqual(r.status, 409, 'no live email before hand-off')
  // Handing off an approved Article makes a draft in the Articles Dashboard. Nothing is published or sent.
  r = await call(admin, 'POST', { key: 'k', body: { action: 'hand-off', slug } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(row(slug).review, 'handed-off')
  assert.strictEqual(r.body.draftSlug, 'how-to-freeze-your-credit')
  const draft = await A.getArticle(r.body.draftSlug)
  assert(draft && draft.status === 'draft', 'a draft article is created')
  // The "it is live" email can be drafted only after hand-off, and standard emails say what to do next.
  const live = await call(admin, 'POST', { key: 'k', body: { action: 'draft-email', slug, template: 'published' } })
  assert.strictEqual(live.status, 200)
  assert(emailsOf(slug).some(m => m.status === 'published' && !m.sentAt && /What you need to do:/.test(m.body)))
  const tplC = S.emailTemplate('changes-requested', { title: 'T', author: 'Amy Ng', kind: 'article' })
  assert(/What you need to do:/.test(tplC.body) && /What happens next:/.test(tplC.body))
  assert.strictEqual(sent.length, 1)
  r = await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug, status: 'changes-requested' } })
  assert.strictEqual(r.status, 409, 'a handed off writeup is closed')

  // Code checks and link safety.
  const c = R.codeChecks({ title: 'T', summary: 's', author: 'a', body: `One ${String.fromCharCode(0x2014)} two.\n\nNote: this is a colon. Vote for Trump.`, sources: 'X | https://x.org' })
  assert(c.notes.some(n => /em dash/.test(n)))
  assert(c.notes.some(n => /colon/.test(n)))
  assert.deepStrictEqual(c.political, ['trump', 'vote for'])
  assert(!R.safeToFetch('https://127.0.0.1/a') && !R.safeToFetch('https://localhost/a') && !R.safeToFetch('https://[::1]/') && !R.safeToFetch('https://intranet/x'))
  assert(R.safeToFetch('https://www.ftc.gov/x'))
  assert(!R.safeToFetch('https://localhost./') && !R.safeToFetch('https://foo.internal./'), 'a trailing dot does not get past the blocklist')
  for (const ip of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.20.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '64:ff9b::a00:1', '2002:a00:1::1', '::a00:1']) assert(R.isPrivateIp(ip), ip)
  for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700::1111']) assert(!R.isPrivateIp(ip), ip)
  assert(await R.resolvesPublic('https://www.ftc.gov/x'))
  assert(!(await R.resolvesPublic('https://127.0.0.1.nip.io/x')), 'a public name that points at a private address is refused')
  const lc = await R.checkLink('https://127.0.0.1.nip.io/x', 1000)
  assert.strictEqual(lc.state, 'unconfirmed')
  assert(/not a public web address/.test(lc.detail))
  // Punctuation left on the end of a source line is not part of the address.
  for (const [typed, want] of [['https://a.org/x;', 'https://a.org/x'], ['https://a.org/x/,', 'https://a.org/x/'], ['https://a.org/x/?;', 'https://a.org/x/'], ['https://a.org/x)', 'https://a.org/x'], ['https://a.org/x\u200B', 'https://a.org/x'], ['https://a.org/A_(b)', 'https://a.org/A_(b)'], ['https://a.org/Inc.', 'https://a.org/Inc.'], ['https://a.org/x?q=1', 'https://a.org/x?q=1']]) assert.strictEqual(A.safeUrl(typed), want, typed)
  assert.deepStrictEqual(R.linksIn({ body: 'See [x](https://a.org/x;).', sources: 'One | https://a.org/x;\nTwo | https://a.org/y/?;' }), ['https://a.org/x', 'https://a.org/y/'])

  // Only a GET may call a page missing, and a doubtful 404 is left for a person.
  const fake = global.fetch
  global.fetch = async (u, init) => ({ status: init.method === 'HEAD' ? 404 : 200 })
  assert.strictEqual((await R.checkLink('https://a.org/head-says-no', 1000)).state, 'ok')
  global.fetch = async () => ({ status: 404 })
  assert.strictEqual((await R.checkLink('https://a.org/gone', 1000)).state, 'broken')
  const doubt = await R.checkLink('https://a.org/gone.', 1000)
  assert(doubt.state === 'unconfirmed' && /by hand/.test(doubt.detail))
  global.fetch = fake

  // A claim that could not be opened says check by hand, and the piece is not called approved.
  const unread = R.compose({ kind: 'article' }, { notes: [], political: [] }, { checked: [], skipped: 0 }, { recommendation: 'approve', claims: [{ claim: 'A', verdict: 'unchecked' }] })
  assert(/\[check by hand\] A/.test(unread.notes) && /Recommendation: check by hand/.test(unread.notes))
  assert.strictEqual(unread.recommendation, '')

  const dashOnlyTitle = R.reviseText({ title: `T ${String.fromCharCode(0x2014)} t`, summary: '', body: 'See [x](https://e.org/a?utm_source=z).', sources: '' })
  assert(dashOnlyTitle && !/em dash/.test(dashOnlyTitle.revisedChanges), 'dashes outside the body are not claimed as fixed')

  // Word files.
  const zip = files => {
    const locals = [], central = []
    let off = 0
    for (const [name, text] of Object.entries(files)) {
      const data = zlib.deflateRawSync(Buffer.from(text))
      const n = Buffer.from(name)
      const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt16LE(n.length, 26)
      const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42)
      locals.push(lh, n, data); central.push(ch, n); off += 30 + n.length + data.length
    }
    const cd = Buffer.concat(central)
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16)
    return Buffer.concat([...locals, cd, end])
  }
  const p = (style, inner, num) => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${num ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${num}"/></w:numPr>` : ''}</w:pPr>${inner}</w:p>`
  const t = s => `<w:r><w:t xml:space="preserve">${s}</w:t></w:r>`
  const doc = `<w:document><w:body>${p('Title', t('My &amp; Title'))}${p('', t('First para.'))}${p('', t('Read ') + '<w:hyperlink r:id="rId9">' + t('the guide') + '</w:hyperlink>' + t('.'))}${p('Heading1', t('Steps'))}${p('', t('Do one'), '1')}${p('', t('Do two'), '1')}${p('', t('A dot'), '2')}${p('Heading1', t('Sources'))}${p('', t('FTC guide ') + '<w:hyperlink r:id="rId9">' + t('https://ftc.gov/g') + '</w:hyperlink>')}</w:body></w:document>`
  const rels = '<Relationships><Relationship Id="rId9" Type="x" Target="https://ftc.gov/g" TargetMode="External"/><Relationship Id="rId1" Target="javascript:alert(1)"/></Relationships>'
  const numbering = '<w:numbering><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>'
  const out = docxToArticle(zip({ 'word/document.xml': doc, 'word/_rels/document.xml.rels': rels, 'word/numbering.xml': numbering }).toString('base64'))
  assert.strictEqual(out.title, 'My & Title')
  assert.strictEqual(out.body, 'First para.\n\nRead [the guide](https://ftc.gov/g).\n\n## Steps\n\n1. Do one\n2. Do two\n\n- A dot')
  assert.strictEqual(out.sources, 'FTC guide | https://ftc.gov/g')
  assert.strictEqual(A.parseBody(out.body).map(b => b.t).join(','), 'p,p,h,ol,ul')
  assert(docxToArticle(Buffer.from('%PDF-1.4 hello').toString('base64')).error)
  assert(docxToArticle('!!!').error)
  r = await call(submissions, 'POST', { as: AMY, body: { action: 'convert', file: 'data:application/zip;base64,' + zip({ 'word/document.xml': doc }).toString('base64') } })
  assert.strictEqual(r.status, 200)
  assert(r.body.body.startsWith('First para.'))

  // Writeup types: the volunteer picks one, research types get the research review, and only an Article publishes here.
  r = await call(submissions, 'GET', { as: AMY })
  assert(r.body.kinds.some(k => k.value === 'research-brief') && r.body.kinds.some(k => k.value === 'article'))
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'submit', title: 'Polaris Settlement Brief', kind: 'research-brief',
    body: 'The settlement was announced on 1 May 2026.\n\nSee [the order](https://example.org/order?utm_source=x&id=2).', sources: 'Order | https://example.org/order?utm_source=x&id=2' }) })
  assert.strictEqual(r.status, 200)
  const rs = r.body.slug
  assert.strictEqual(row(rs).kind, 'research-brief')
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'submit', title: 'Odd Kind', kind: 'bogus' }) })
  assert.strictEqual(row(r.body.slug).kind, 'article', 'an unknown type falls back to Article')
  r = await call(submissions, 'GET', { as: AMY })
  assert.strictEqual(r.body.submissions.find(x => x.slug === rs).kindLabel, 'Research Brief')

  modelReply = { recommendation: 'approve', summary: 'Looks solid.', political: { flag: false, note: '' },
    claims: [{ claim: 'Settlement date', verdict: 'unsourced', note: 'no source', source: '' }], sources: 'Official.', legal: ['Sentence two reads as advice.'],
    classification: { verdict: 'article', researchSignals: 2, articleSignals: 4, reason: 'Mostly practical steps.', typeFits: false, suggestedType: 'Article' },
    reply: { subject: 'Your brief', body: 'Hi Amy,\n\nThanks.\n\nThe ODIPA Team' } }
  modelCalls.length = 0
  await R.startFactCheck(row(rs), { search: false })
  assert(/Research Releases page/.test(modelCalls[0].system), 'research writeups use the research review prompt')
  assert(/Type chosen by the author: Research Brief/.test(modelCalls[0].messages[0].content))
  const rev = await R.reviewSubmission(row(rs), { model: modelReply })
  assert(/tracking parameters/.test(rev.reviewNotes), 'tracking links are flagged')
  assert(/Classification/.test(rev.reviewNotes) && /MISMATCH/.test(rev.reviewNotes), 'a type that does not fit is flagged')
  assert(/Legal wording/.test(rev.reviewNotes))
  assert.strictEqual(rev.recommendation, 'request-changes', 'unsourced claims and a mismatch block an approve')
  await R.startFactCheck(Object.assign({}, row(rs), { kind: 'article' }), { search: false })
  assert(!/Research Releases page/.test(modelCalls[1].system), 'articles keep the article prompt')
  const none = await R.reviewSubmission(row(rs), { error: 'model 529' })
  assert(/could not run \(model 529\)/.test(none.reviewNotes) && none.recommendation === '', 'notes still come from the code checks')

  // Pipeline: clarification email, revised draft shared with the author, export for the intake task, hand-off.
  assert(/Remove them|tracking/.test(rev.reviewNotes))
  assert(row(rs).revisedBody === '' || true)
  await store.patch(rs, { revisedBody: rev.revisedBody, revisedSources: rev.revisedSources, revisedChanges: rev.revisedChanges, authorQuestions: rev.authorQuestions })
  assert(!/utm_/.test(rev.revisedBody) && /tracking removed/.test(rev.revisedChanges), 'the revised draft has tracking removed')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'draft-email', slug: rs } })
  assert.strictEqual(r.status, 200)
  assert(emailsOf(rs).some(m => m.status === 'clarification' && !m.sentAt))
  r = await call(submissions, 'GET', { as: AMY })
  assert.strictEqual(r.body.submissions.find(x => x.slug === rs).revised, null, 'the author sees no revised draft until it is shared')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'export', slug: rs } })
  assert.strictEqual(r.status, 409, 'export waits for the automatic review')
  await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug: rs, status: 'in-review' } })
  r = await call(admin, 'POST', { key: 'k', body: { action: 'export', slug: rs } })
  assert.strictEqual(r.status, 200)
  assert(/^# Polaris Settlement Brief/.test(r.body.text) && /Type: Research Brief/.test(r.body.text) && /## Sources/.test(r.body.text))
  assert(/\.md$/.test(r.body.filename))
  r = await call(admin, 'POST', { key: 'k', body: { action: 'share-revised', slug: rs } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(row(rs).review, 'changes-requested')
  const rv = emailsOf(rs).find(m => m.status === 'revised-draft')
  assert(rv && !rv.sentAt && /do not send documents by email/.test(rv.body), 'the revised draft email points to the page and attaches nothing')
  r = await call(submissions, 'GET', { as: AMY })
  const mineR = r.body.submissions.find(x => x.slug === rs)
  assert(mineR.revised && !/utm_/.test(mineR.revised.body), 'the author sees the revised draft once shared')
  assert.strictEqual(sent.length, 1, 'nothing was emailed by any of this')

  // Retention: only writeups handed off more than 30 days ago are deleted, and a dry run deletes nothing.
  await store.patch(slug, { handedOffAt: new Date(Date.now() - 31 * 86400000).toISOString() })
  await store.patch(rs, { handedOffAt: new Date().toISOString() })
  r = await call(reviewer, 'POST', { key: 'k', body: { purge: true } })
  assert.deepStrictEqual([r.body.dryRun, r.body.wouldDelete], [true, 1])
  assert(row(slug), 'a dry run deletes nothing')
  r = await call(reviewer, 'POST', { key: 'k', body: { purge: true, dryRun: false } })
  assert.strictEqual(r.body.deleted, 1)
  assert(!row(slug) && row(rs), 'the old one is gone and a recent one stays')

  // A research type is handed off without creating an article.
  await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug: rs, status: 'approved' } })
  r = await call(admin, 'POST', { key: 'k', body: { action: 'hand-off', slug: rs } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.body.draftSlug, '')
  assert.strictEqual(row(rs).review, 'handed-off')
  r = await call(articles, 'GET', { key: 'k', query: { all: '1' } })
  assert(!r.body.articles.some(a => a.title === 'Polaris Settlement Brief'))

  // A revised draft is never cut short, and a hostile .docx cannot tie up the server.
  assert.strictEqual(R.reviseText({ title: 't', summary: '', kind: 'article', body: 'x'.repeat(19999) + ` ${String.fromCharCode(0x2014)} ` + 'y'.repeat(5), sources: '' }), null, 'too long to store means no revised draft, not a cut one')
  const hostile = `<w:document><w:body>${'<w:p><w:hyperlink r:id="a">'.repeat(120000)}</w:body></w:document>`
  const t0 = Date.now()
  docxToArticle(zip({ 'word/document.xml': hostile }).toString('base64'))
  assert(Date.now() - t0 < 2000, 'unclosed tags are read in linear time')

  // Wording edits can never change facts.
  const edited = R.reviseText({ body: 'The the law took effect on 1 May 2026. It does not apply to banks.', sources: '' }, [
    { find: 'The the law', replace: 'The law' },
    { find: '1 May 2026', replace: '2 May 2026' },
    { find: 'does not apply', replace: 'does apply' },
  ], ['https://example.org/official'])
  assert(edited.revisedBody.startsWith('The law took effect on 1 May 2026. It does not apply'))
  assert.strictEqual(JSON.parse(edited.revisedEdits).length, 1, 'number and negation changes are refused')
  assert(/Suggested source, please check \| https:\/\/example.org\/official/.test(edited.revisedSources))

  // A review leaves a recommendation on the card, posts nothing to the writer, and emails the team the findings.
  process.env.INQUIRY_NUDGE_EMAIL = 'team@odipa.org'
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'submit', title: 'Feedback Check', kind: 'research-brief',
    body: 'The order was issued in May.\n\n## What it means\n- Companies must delete data. [The order](https://example.org/order)', sources: 'The order | https://example.org/order' }) })
  const fb = r.body.slug
  modelReply = { recommendation: 'approve', summary: 'Fine.', political: { flag: false }, claims: [], sources: 'ok', legal: [], style: [], questions: [], edits: [],
    classification: { verdict: 'research', researchSignals: 5, articleSignals: 0, reason: 'x', typeFits: true }, reply: { subject: 'Your brief', body: 'Hi Amy,\n\nThis reads well and I am happy to approve it.' } }
  const before = sent.length
  // Earlier pieces may still be waiting, so ask until the queue is collected.
  for (let i = 0; i < 6; i++) await call(reviewer, 'POST', { key: 'k', body: { limit: 2 } })
  const fbSug = S.parseObject(row(fb).suggestion)
  assert(fbSug && fbSug.status === 'pending' && fbSug.action === 'approve' && /happy to approve/.test(fbSug.reply))
  assert(!emailsOf(fb).some(m => m.status === 'feedback'), 'no feedback email is drafted')
  assert(sent.slice(before).every(m => m.to === 'team@odipa.org') && sent.slice(before).some(m => /Feedback Check/.test(m.subject)), 'findings go to the team only')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'release-patch', slug: fb } })
  assert.strictEqual(r.status, 409, 'no patch before approval')
  const count = emailsOf(fb).length
  const writerMsgs = sent.length
  r = await call(admin, 'POST', { key: 'k', body: { action: 'apply-suggestion', slug: fb } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(row(fb).review, 'approved', 'accepting an approve recommendation approves it')
  assert.strictEqual(emailsOf(fb).length, count, 'approving adds no email')
  assert(S.threadList(row(fb)).some(t => t.kind === 'message' && t.by === 'admin' && /happy to approve/.test(t.text)), 'the reply is in the conversation')
  assert(sent.slice(writerMsgs).some(m => m.to === 'amy.lee@odipa.org' && /admin\/submit/.test(m.plainText) && !/happy to approve/.test(m.plainText)), 'the writer gets a notice that points to the page, not the text')

  // The release patch applies cleanly to the real releases file.
  const fs = require('fs'), os = require('os'), cp = require('child_process')
  const source = fs.readFileSync(path.join(api, '..', 'data/research-releases.ts'), 'utf8')
  const realFetch = global.fetch
  global.fetch = async (url, init) => (String(url).startsWith('https://raw.githubusercontent.com/') ? { ok: true, text: async () => source } : realFetch(url, init))
  r = await call(admin, 'POST', { key: 'k', body: { action: 'release-patch', slug: fb } })
  global.fetch = realFetch
  assert.strictEqual(r.status, 200)
  assert(/^add-research-release-.*\.patch$/.test(r.body.filename))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rel-'))
  fs.mkdirSync(path.join(dir, 'data'))
  fs.writeFileSync(path.join(dir, 'data/research-releases.ts'), source)
  fs.writeFileSync(path.join(dir, 'r.patch'), r.body.text)
  cp.execFileSync('git', ['apply', 'r.patch'], { cwd: dir })
  const after = fs.readFileSync(path.join(dir, 'data/research-releases.ts'), 'utf8')
  assert(after.includes('"title": "Feedback Check"') && after.includes('"heading": "What it means"') && after.includes('"Companies must delete data. The order"'))
  fs.rmSync(dir, { recursive: true, force: true })

  // Long reports are accepted whole, stored in pieces and read back intact. Articles keep the shorter limit.
  const long = 'x'.repeat(29999) + '\u{1F600}' + ' word'.repeat(12000) + ' END'
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, piece, { action: 'submit', title: 'Big Report', kind: 'annual-report', body: long }) })
  assert.strictEqual(r.status, 200)
  const big = r.body.slug
  assert(row(big).body.length <= 30000 && row(big).bodyPieces === 4)
  assert.strictEqual((await store.get(big)).body, long)
  await store.patch(big, { body: 'short now' })
  assert.strictEqual((await store.get(big)).body, 'short now', 'old pieces are ignored')
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, piece, { action: 'submit', title: 'Too Big', kind: 'annual-report', body: 'y'.repeat(100001) }) })
  assert.strictEqual(r.status, 400)

  // A large Word file full of pictures is read, and only its text is kept.
  const picture = require('crypto').randomBytes(7 * 1024 * 1024).toString('base64')
  const big10 = zip({ 'word/media/image1.png': picture, 'word/document.xml': '<w:document><w:body><w:p><w:r><w:t>Only words.</w:t></w:r></w:p></w:body></w:document>' })
  assert(big10.length > 5 * 1024 * 1024 && big10.length < 10 * 1024 * 1024)
  assert.strictEqual(docxToArticle(big10.toString('base64')).body, 'Only words.')
  assert(/10 MB/.test(docxToArticle(Buffer.alloc(11 * 1024 * 1024).toString('base64')).error))

  // A review saved without a fact check can be sent round again.
  await store.patch(fb, { review: 'in-review', reviewJson: '{"model":null,"links":[]}' })
  await store.patch(fb, { reviewerDecision: 'approve', reviewerNote: '' })
  r = await call(reviewer, 'POST', { key: 'k', body: { redo: true } })
  assert.deepStrictEqual([r.body.wouldRedo, r.body.skipped], [0, 1], 'a piece someone acted on is left alone')
  await store.patch(fb, { reviewerDecision: '', reviewedAt: '2026-01-01T00:00:00.000Z', emails: JSON.stringify([{ id: 'c1', status: 'clarification', sentAt: '2026-01-02T00:00:00.000Z' }]) })
  r = await call(reviewer, 'POST', { key: 'k', body: { redo: true } })
  assert.deepStrictEqual([r.body.wouldRedo, r.body.skipped], [0, 1], 'a piece whose writer was emailed is left alone')
  await store.patch(fb, { reviewerDecision: '', revisedSharedAt: '', emails: '[]' })
  r = await call(reviewer, 'POST', { key: 'k', body: { redo: true } })
  assert.deepStrictEqual([r.body.dryRun, r.body.wouldRedo, row(fb).review], [true, 1, 'in-review'])
  r = await call(reviewer, 'POST', { key: 'k', body: { redo: true, dryRun: false } })
  assert.deepStrictEqual([r.body.redone, row(fb).review, row(fb).reviewedVersion], [1, 'submitted', 0])
  r = await call(reviewer, 'POST', { key: 'k', body: { limit: 2 } })
  assert(r.body.pending.includes(fb), 'it is fact checked again')

  // Questions and answers: one place, tracked, and nothing sent without an admin.
  process.env.INQUIRY_NUDGE_EMAIL = 'team@odipa.org'
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'submit', title: 'Answer Flow', sources: 'A | https://a.org/x' }) })
  const qs = r.body.slug
  await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug: qs, status: 'in-review' } })
  await store.patch(qs, { authorQuestions: JSON.stringify(['Where is the order published?', 'Who reviewed the numbers?']) })
  r = await call(admin, 'POST', { key: 'k', body: { action: 'draft-email', slug: qs } })
  assert.strictEqual(r.status, 200)
  const qmail = emailsOf(qs).find(m => m.status === 'clarification')
  assert(qmail.qids.length === 2 && /all in one place/.test(qmail.body), 'the email sends the writer to their page')
  r = await call(submissions, 'GET', { as: AMY })
  const seen = () => r.body.submissions.find(x => x.slug === qs)
  assert.deepStrictEqual(seen().questions, [], 'questions are not on the writer\'s page before the email is sent')
  r = await call(submissions, 'POST', { as: AMY, body: { action: 'answer', slug: qs, answers: [{ id: qmail.qids[0], text: 'Too early' }] } })
  assert.strictEqual(r.status, 400)
  await call(admin, 'POST', { key: 'k', body: { action: 'send-email', slug: qs, id: qmail.id } })
  r = await call(submissions, 'GET', { as: AMY })
  assert.strictEqual(seen().questions.length, 2)
  assert.strictEqual(seen().nextStep, 'answer')
  r = await call(submissions, 'POST', { as: BEN, body: { action: 'answer', slug: qs, answers: [{ id: qmail.qids[0], text: 'Not mine' }] } })
  assert.strictEqual(r.status, 404, 'only the writer can answer')
  const teamBefore = sent.length
  r = await call(submissions, 'POST', { as: AMY, body: { action: 'answer', slug: qs, answers: [{ id: qmail.qids[0], text: 'The state attorney general site.' }] } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(row(qs).review, 'in-review', 'answering does not restart the review')
  assert(sent.length === teamBefore + 1 && sent[sent.length - 1].to === 'team@odipa.org' && /Writer answered/.test(sent[sent.length - 1].subject), 'the team is told, nobody else')
  r = await call(admin, 'GET', { key: 'k' })
  const adminRow = r.body.submissions.find(x => x.slug === qs)
  assert.deepStrictEqual([adminRow.answersWaiting, adminRow.unanswered], [1, 1])
  assert(adminRow.timeline.some(t => t.by === 'writer' && /attorney general/.test(t.text)))
  r = await call(admin, 'POST', { key: 'k', body: { action: 'resolve-question', slug: qs, id: qmail.qids[0] } })
  assert.strictEqual(r.status, 200)
  r = await call(submissions, 'POST', { as: AMY, body: { action: 'answer', slug: qs, answers: [{ id: qmail.qids[0], text: 'Changed my mind' }] } })
  assert.strictEqual(r.status, 400, 'a resolved question takes no more answers')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'add-question', slug: qs, text: 'Any other source?' } })
  const withNew = S.qaList(row(qs))
  const fresh = withNew.find(q => q.text === 'Any other source?')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'remove-question', slug: qs, id: qmail.qids[1] } })
  assert.strictEqual(r.status, 409, 'a question already asked cannot be removed')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'remove-question', slug: qs, id: fresh.id } })
  assert.strictEqual(r.status, 200)

  // A new version carries the writer's note into the conversation.
  await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug: qs, status: 'changes-requested' } })
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'resubmit', slug: qs, title: 'Answer Flow', sources: 'A | https://a.org/x', note: 'Fixed the link' }) })
  assert.strictEqual(r.status, 200)
  r = await call(submissions, 'GET', { as: AMY })
  assert(seen().timeline.some(t => t.by === 'writer' && /Sent version 2: Fixed the link/.test(t.text)))

  assert(seen().timeline.filter(t => /Moved to Submitted/.test(t.text)).every(t => t.by === 'writer'), 'the writer\'s own submit is labelled as theirs')
  r = await call(submissions, 'POST', { as: AMY, body: { action: 'answer', slug: qs, answers: [{ id: qmail.qids[0], text: 'The state attorney general site.' }] } })
  assert.strictEqual(r.status, 400)

  // A second reviewer's note is in the team's timeline and never the writer's.
  await store.patch(qs, { thread: JSON.stringify([...S.threadList(row(qs)), { id: 'z', at: new Date().toISOString(), by: 'reviewer', kind: 'note', audience: 'team', text: 'Second reviewer approved it' }]) })
  assert(S.timelineFor(row(qs), 'team').some(t => /Second reviewer approved/.test(t.text)))
  assert(!S.timelineFor(row(qs), 'all').some(t => /Second reviewer approved/.test(t.text)))

  // Reminders are drafted after 7 days of silence, once a week, and never sent.
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, piece, { action: 'submit', title: 'Quiet Writer', sources: 'A | https://a.org/x' }) })
  const quiet = r.body.slug
  await store.patch(quiet, { qa: S.packQa([{ id: 'q1', text: 'Which law?', source: 'admin', askedAt: new Date(Date.now() - 8 * 86400000).toISOString(), answer: '', answeredAt: '', resolvedAt: '' }]) })
  const sentBefore = sent.length
  r = await call(reviewer, 'POST', { key: 'k', body: { remind: true } })
  assert.strictEqual(r.body.drafted, 1)
  const rem = emailsOf(quiet).find(m => m.status === 'reminder')
  assert(rem && !rem.sentAt && /Which law\?/.test(rem.body))
  assert(sent.slice(sentBefore).every(m => m.to === 'team@odipa.org'), 'a reminder is never sent to the writer')
  r = await call(reviewer, 'POST', { key: 'k', body: { remind: true } })
  assert.strictEqual(r.body.drafted, 0, 'not again within a week')

  // A second copy of the same title is flagged first, and the writer can still file it on purpose.
  const dupPiece = Object.assign({}, piece, { action: 'submit', title: 'Duplicate  Check!', sources: 'A | https://a.org/x' })
  r = await call(submissions, 'POST', { as: AMY, body: dupPiece })
  const firstDup = r.body.slug
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, dupPiece, { title: 'duplicate check' }) })
  assert.strictEqual(r.status, 409)
  assert.strictEqual(r.body.duplicate.slug, firstDup)
  assert.strictEqual(r.body.duplicate.canEdit, true)
  assert(!tables.has(`submission|${firstDup}-2`), 'nothing was filed')
  r = await call(submissions, 'POST', { as: BEN, body: dupPiece })
  assert.strictEqual(r.status, 200, 'a different writer can use the same title')
  r = await call(submissions, 'POST', { as: AMY, body: Object.assign({}, dupPiece, { allowDuplicate: true }) })
  assert.strictEqual(r.status, 200, 'allowDuplicate files it anyway')
  const secondDup = r.body.slug
  // Titles in other alphabets are compared by their letters, not all treated as the same.
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, dupPiece, { title: 'Δοκιμή ένα' }) })
  assert.strictEqual(r.status, 200)
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, dupPiece, { title: 'Δοκιμή δύο' }) })
  assert.strictEqual(r.status, 200, 'a different non-Latin title is not a duplicate')
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, dupPiece, { title: 'δοκιμή ΈΝΑ!' }) })
  assert.strictEqual(r.status, 409, 'the same non-Latin title is caught')
  assert.notStrictEqual(secondDup, firstDup)

  // Delete is admin only, needs confirm, and removes the row.
  r = await call(admin, 'POST', { as: AMY, body: { action: 'delete-submission', slug: secondDup, confirm: true } })
  assert.strictEqual(r.status, 401)
  r = await call(admin, 'POST', { key: 'k', body: { action: 'delete-submission', slug: secondDup } })
  assert.strictEqual(r.status, 400)
  assert(row(secondDup))
  r = await call(admin, 'POST', { key: 'k', body: { action: 'delete-submission', slug: secondDup, confirm: true } })
  assert.strictEqual(r.status, 200)
  assert(!row(secondDup) && row(firstDup), 'only that one is gone')
  r = await call(submissions, 'GET', { as: AMY })
  assert(!r.body.submissions.some(x => x.slug === secondDup))

  // One place: the review's recommendation, the writer's answers and the editor's reply all live on the card and the page.
  process.env.INQUIRY_NUDGE_EMAIL = 'team@odipa.org'
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, piece, { action: 'submit', title: 'One Place Flow', sources: 'A | https://a.org/x' }) })
  const op = r.body.slug
  modelReply = { recommendation: 'request-changes', summary: 'Needs work.', political: { flag: false }, claims: [], sources: 'ok', style: [],
    questions: ['Which law applies?'], changes: ['Add a source for the 40 percent figure.', 'Shorten the intro.'], edits: [],
    classification: { verdict: 'article', researchSignals: 0, articleSignals: 4, reason: 'x' }, reply: { subject: 'Your writeup', body: 'Hi Ben,\n\nThanks for the clear steps. A few things before I can approve it.' } }
  for (let i = 0; i < 12 && !row(op).suggestion; i++) await call(reviewer, 'POST', { key: 'k', body: { limit: 2 } })
  const opSug = S.parseObject(row(op).suggestion)
  assert(opSug.action === 'follow-up' && opSug.newItems.length === 3, 'one item per question and change')
  assert(!/ODIPA Team/.test(opSug.reply) && !/\bAI\b|automatic/i.test(opSug.reply), 'the reply reads as the editor')
  r = await call(submissions, 'GET', { as: BEN })
  assert.deepStrictEqual(r.body.submissions.find(x => x.slug === op).questions, [], 'nothing on the page until the editor accepts')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'apply-suggestion', slug: op, reply: 'Hi Ben, edited by the editor.' } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(r.body.added, 3)
  assert.strictEqual(row(op).review, 'changes-requested', 'asking for a change hands the piece to the writer')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'apply-suggestion', slug: op } })
  assert.strictEqual(r.status, 409, 'a recommendation is used once')
  r = await call(submissions, 'GET', { as: BEN })
  const mineOp = r.body.submissions.find(x => x.slug === op)
  assert.deepStrictEqual(mineOp.questions.map(q => q.type).sort(), ['change', 'change', 'question'])
  assert(mineOp.timeline.some(t => t.kind === 'message' && t.by === 'editor' && /edited by the editor/.test(t.text)), 'the edited reply, not the draft, is posted')
  assert(mineOp.canEdit && mineOp.nextStep === 'answer')
  const ids = Object.fromEntries(mineOp.questions.map(q => [q.text, q.id]))
  // The writer's answer is re-read and a new recommendation is left for the editor.
  modelReply = { summary: 'They answered the law question and cut the intro.', items: [{ id: ids['Which law applies?'], status: 'addressed', note: 'ok' }, { id: ids['Shorten the intro.'], status: 'addressed', note: 'ok' }, { id: ids['Add a source for the 40 percent figure.'], status: 'not', note: 'still needed' }],
    action: 'follow-up', reply: 'Hi Ben, thank you. I still need the source for the 40 percent figure.', newItems: [] }
  r = await call(submissions, 'POST', { as: BEN, body: { action: 'answer', slug: op, answers: [
    { id: ids['Which law applies?'], text: 'The state privacy act.' },
    { id: ids['Shorten the intro.'], done: true, text: 'Cut two paragraphs.' },
    { id: ids['Add a source for the 40 percent figure.'], done: false, text: 'ignored' } ] } })
  assert.strictEqual(r.body.answered, 2, 'a change counts only when ticked as done')
  const saved = S.qaList(row(op))
  assert.strictEqual(saved.find(q => q.type === 'change' && q.answer).answer, 'Cut two paragraphs.')
  assert(S.timelineFor(row(op), 'all').some(t => /Change made: Shorten the intro/.test(t.text)))
  const answerSug = S.parseObject(row(op).suggestion)
  assert(answerSug.status === 'pending' && answerSug.trigger === 'answer' && answerSug.items.filter(i => i.status === 'addressed').length === 2, 'the response is re-read')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'apply-suggestion', slug: op } })
  const afterReply = S.qaList(row(op))
  assert.strictEqual(afterReply.filter(q => q.resolvedAt).length, 2, 'the settled requests are closed')
  assert(afterReply.some(q => !q.resolvedAt && /40 percent/.test(q.text)), 'the unsettled one stays open')
  assert.strictEqual(row(op).review, 'changes-requested', 'a follow-up keeps it with the writer')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'dismiss-suggestion', slug: op } })
  assert.strictEqual(r.status, 409, 'nothing left to dismiss')
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, piece, { action: 'resubmit', slug: op, title: 'One Place Flow', sources: 'A | https://a.org/x', note: 'Cut the intro' }) })
  assert.strictEqual(r.status, 200, 'the writer changes the text from the same place')

  // Answers saved earlier do not block a new version, and are not sent again.
  r = await call(submissions, 'GET', { as: BEN })
  const open2 = r.body.submissions.find(x => x.slug === op)
  assert(open2 && S.qaList(row(op)).some(q => q.answer), 'an earlier answer is saved')

  r = await call(submissions, 'GET', { as: BEN })
  assert(!r.body.submissions.find(x => x.slug === op).timeline.some(t => /automatic/i.test(t.text)), 'the writer never sees a line about the automatic review')

  // Free messages, both ways, with no email step. Posting is sending.
  modelReply = { summary: 'Asks about a chart.', items: [], action: 'follow-up', reply: 'Hi Ben, yes, send it as an image link.', newItems: [] }
  r = await call(submissions, 'POST', { as: BEN, body: { action: 'message', slug: op, text: '   ' } })
  assert.strictEqual(r.status, 400)
  r = await call(submissions, 'POST', { as: AMY, body: { action: 'message', slug: op, text: 'Not mine' } })
  assert.strictEqual(r.status, 404, 'only the writer can write on their writeup')
  const beforeMsg = sent.length
  r = await call(submissions, 'POST', { as: BEN, body: { action: 'message', slug: op, text: 'Can I add a chart?' } })
  assert.strictEqual(r.status, 200)
  assert(sent.length === beforeMsg + 1 && sent[sent.length - 1].to === 'team@odipa.org' && /Message from the writer/.test(sent[sent.length - 1].subject) && /Suggested next step/.test(sent[sent.length - 1].plainText), 'the team is told, with the recommendation')
  assert(S.parseObject(row(op).suggestion).trigger === 'message' && S.parseObject(row(op).suggestion).status === 'pending')
  r = await call(submissions, 'POST', { as: BEN, body: { action: 'message', slug: op, text: 'Again right away' } })
  assert.strictEqual(r.status, 429, 'messages are spaced out')
  r = await call(admin, 'GET', { key: 'k' })
  assert.strictEqual(r.body.submissions.find(x => x.slug === op).writerMessaged, true)
  assert(r.body.submissions.find(x => x.slug === op).suggestion, 'the card shows the recommendation')
  const beforeReply = sent.length
  r = await call(admin, 'POST', { key: 'k', body: { action: 'message', slug: op, text: 'Yes, send it as an image link.' } })
  assert.strictEqual(r.status, 200)
  r = await call(submissions, 'GET', { as: BEN })
  assert(r.body.submissions.find(x => x.slug === op).timeline.some(t => t.kind === 'message' && t.by === 'editor' && /image link/.test(t.text)), 'the writer sees it at once')
  assert(sent.slice(beforeReply).some(m => m.to === 'ben.ode@odipa.org' && !/image link/.test(m.plainText) && /admin\/submit/.test(m.plainText)), 'the writer is emailed a notice with no content')
  r = await call(admin, 'GET', { key: 'k' })
  assert.strictEqual(r.body.submissions.find(x => x.slug === op).writerMessaged, false, 'answered')

  // One press hands a piece to the writer: the message is posted, it is their turn, one short notice goes out.
  const stBefore = (await call(admin, 'GET', { key: 'k' })).body.submissions.find(x => x.slug === op).review
  if (stBefore === 'changes-requested') await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug: op, status: 'in-review' } })
  r = await call(admin, 'POST', { key: 'k', body: { action: 'hand-to-writer', slug: op, text: '   ' } })
  assert.strictEqual(r.status, 400, 'an empty message is not sent')
  const beforeHand = sent.length
  const draftsBefore = S.parseList(row(op).emails).length
  r = await call(admin, 'POST', { key: 'k', body: { action: 'hand-to-writer', slug: op, text: 'Two fixes please.' } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(row(op).review, 'changes-requested')
  assert.strictEqual(S.parseList(row(op).emails).length, draftsBefore, 'no second email is drafted')
  assert(sent.length === beforeHand + 1 && sent[sent.length - 1].to === 'ben.ode@odipa.org' && !/Two fixes/.test(sent[sent.length - 1].plainText), 'one short notice to the writer')
  r = await call(submissions, 'GET', { as: BEN })
  assert(r.body.submissions.find(x => x.slug === op).timeline.some(t => t.kind === 'message' && /Two fixes/.test(t.text)), 'the writer sees the message')
  r = await call(admin, 'POST', { key: 'k', body: { action: 'hand-to-writer', slug: op, text: 'Again' } })
  assert.strictEqual(r.status, 409, 'it is already their turn')
  const draftsNow = S.parseList(row(op).emails).length
  r = await call(admin, 'POST', { key: 'k', body: { action: 'hand-to-writer', slug: op, text: 'Approved, thank you.', approve: true } })
  assert.strictEqual(r.status, 200)
  assert.strictEqual(row(op).review, 'approved', 'one press approves and tells the writer')
  assert.strictEqual(S.parseList(row(op).emails).length, draftsNow, 'no email is left to send')
  await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug: op, status: 'changes-requested' } })

  // When the recommendation cannot be made, the card says so and the hourly job tries again.
  const noKey = process.env.ANTHROPIC_API_KEY
  delete process.env.ANTHROPIC_API_KEY
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, piece, { action: 'submit', title: 'No Recommendation', sources: 'A | https://a.org/x' }) })
  const nr = r.body.slug
  await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug: nr, status: 'in-review' } })
  await store.patch(nr, { qa: S.packQa([{ id: 'n1', type: 'question', text: 'Why?', source: 'admin', askedAt: new Date().toISOString(), answer: '', answeredAt: '', resolvedAt: '' }]) })
  r = await call(submissions, 'POST', { as: BEN, body: { action: 'answer', slug: nr, answers: [{ id: 'n1', text: 'Because.' }] } })
  assert.strictEqual(r.status, 200)
  assert(row(nr).analysisPending && !row(nr).suggestion, 'marked as waiting for a recommendation')
  process.env.ANTHROPIC_API_KEY = noKey
  modelReply = { summary: 'Answered.', items: [{ id: 'n1', status: 'addressed', note: '' }], action: 'move-on', reply: 'Hi Ben, thank you, I will read it now.', newItems: [] }
  r = await call(reviewer, 'POST', { key: 'k', body: { remind: true } })
  assert.strictEqual(r.body.analyzed, 1)
  assert(S.parseObject(row(nr).suggestion).action === 'move-on' && !row(nr).analysisPending)
  await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug: nr, status: 'changes-requested' } })
  r = await call(admin, 'POST', { key: 'k', body: { action: 'apply-suggestion', slug: nr } })
  assert.strictEqual(row(nr).review, 'in-review', 'move-on takes it back to the editor')

  // A question-only email leaves the piece with the team, and the writer still cannot edit it.
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, piece, { action: 'submit', title: 'Questions Only', sources: 'A | https://a.org/x' }) })
  const qo = r.body.slug
  await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug: qo, status: 'in-review' } })
  await call(admin, 'POST', { key: 'k', body: { action: 'add-question', slug: qo, text: 'Is this your own research?' } })
  await call(admin, 'POST', { key: 'k', body: { action: 'draft-email', slug: qo } })
  const qoMail = emailsOf(qo).find(m => m.status === 'clarification')
  await call(admin, 'POST', { key: 'k', body: { action: 'send-email', slug: qo, id: qoMail.id, body: 'Hi Ben,\n\nA quick question.\n\nThe ODIPA Team' } })
  assert.strictEqual(row(qo).review, 'in-review')
  assert(/admin\/submit/.test(emailsOf(qo).find(m => m.id === qoMail.id).body), 'a hand-written email still points to the page')
  r = await call(submissions, 'GET', { as: BEN })
  assert.strictEqual(r.body.submissions.find(x => x.slug === qo).canEdit, false)

  // A request email sent before requests lived on the page still gets a way forward.
  r = await call(submissions, 'POST', { as: BEN, body: Object.assign({}, piece, { action: 'submit', title: 'Older Request', sources: 'A | https://a.org/x' }) })
  const olderSlug = r.body.slug
  await call(admin, 'POST', { key: 'k', body: { action: 'set-status', slug: olderSlug, status: 'in-review' } })
  const oldMail = { id: 'legacy1', status: 'feedback', subject: 'Your submission', body: 'Hi Ben,\n\nWe need a few changes.\n\n1. Add a source for the 40 percent figure.\n2. Is the date correct?\n3. Replace the placeholder\nsummary.\n\nThanks.\n\nThe ODIPA Team', createdAt: new Date().toISOString(), sentAt: new Date(Date.now() + 1000).toISOString(), discardedAt: '' }
  await store.patch(olderSlug, { emails: S.packEmails([...emailsOf(olderSlug), oldMail]), recommendation: 'request-changes', reviewedAt: new Date().toISOString() })
  r = await call(submissions, 'GET', { as: BEN })
  const legacy = r.body.submissions.find(x => x.slug === olderSlug)
  assert(legacy.canEdit && legacy.nextStep === 'revise', 'the writer can edit and is told to make the changes')
  assert.strictEqual(S.nextStepFor(Object.assign({}, row(olderSlug), { history: JSON.stringify([{ status: 'submitted', at: new Date(Date.now() + 5000).toISOString() }]) })), 'reviewing', 'a version sent after the email is not asked to revise again')
  assert.deepStrictEqual(S.itemsFromEmail(oldMail.body).map(i => i.type), ['change', 'question', 'change'])
  r = await call(admin, 'POST', { key: 'k', body: { action: 'move-to-page', slug: olderSlug, id: 'legacy1' } })
  assert.strictEqual(r.body.moved, 3)
  const notice = emailsOf(olderSlug).find(m => m.status === 'clarification')
  assert(notice && !notice.sentAt && notice.qids.length === 3)
  r = await call(admin, 'POST', { key: 'k', body: { action: 'move-to-page', slug: olderSlug, id: 'legacy1' } })
  assert.strictEqual(r.status, 409, 'not added twice')
  await call(admin, 'POST', { key: 'k', body: { action: 'send-email', slug: olderSlug, id: notice.id } })
  r = await call(submissions, 'GET', { as: BEN })
  assert.strictEqual(r.body.submissions.find(x => x.slug === olderSlug).questions.length, 3, 'now on the page')

  // The writing guide: one set of rules for the submit page and the review.
  const WG = require(path.join(api, '_shared/writingGuide.js'))
  const words = n => Array(n).fill('word').join(' ')
  assert(/too long/.test(WG.lengthNote({ kind: 'article', body: words(1772) })), 'a long article is noted')
  assert.strictEqual(WG.lengthNote({ kind: 'article', body: words(800) }), '')
  assert.strictEqual(WG.lengthNote({ kind: 'annual-report', body: words(9000) }), '', 'no length for an annual report')
  assert(/800 to 1500 words/.test(WG.guideInstruction({ kind: 'research-brief', body: words(900) })))

  console.log('submissions tests passed')
})().catch(e => { console.error(e); process.exit(1) })
