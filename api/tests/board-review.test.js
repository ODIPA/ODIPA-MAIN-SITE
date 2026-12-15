/**
 * Board application review before a call. Run with  node tests/board-review.test.js
 * No network. Azure Tables, email and blob storage are replaced with fakes.
 */
const path = require('path'), Module = require('module'), assert = require('assert'), fs = require('fs')
const api = path.join(__dirname, '..')
process.env.NEWSLETTER_ADMIN_KEY = 'k'
process.env.SUBSCRIBERS_TABLE_CONNECTION = 'fake'

const tables = new Map()
const oL = Module._load
Module._load = function (req, parent, ...rest) {
  if (req === '@azure/data-tables') return { TableClient: { fromConnectionString: () => ({
    createTable: async () => {},
    createEntity: async e => { tables.set(`${e.partitionKey}|${e.rowKey}`, Object.assign({}, e)) },
    getEntity: async (p, r) => { const e = tables.get(`${p}|${r}`); if (!e) throw new Error('404'); return Object.assign({}, e) },
    listEntities: ({ queryOptions }) => {
      const part = /PartitionKey eq '([^']+)'/.exec(queryOptions.filter)[1]
      const rows = [...tables.values()].filter(e => e.partitionKey === part)
      return (async function* () { for (const r of rows) yield Object.assign({}, r) })()
    },
    upsertEntity: async e => { tables.set(`${e.partitionKey}|${e.rowKey}`, Object.assign({}, tables.get(`${e.partitionKey}|${e.rowKey}`) || {}, e)) },
    updateEntity: async e => { const k = `${e.partitionKey}|${e.rowKey}`; tables.set(k, Object.assign({}, tables.get(k) || {}, e)) },
    deleteEntity: async (p, r) => { tables.delete(`${p}|${r}`) },
  }) } }
  if (req === '@azure/communication-email') return { EmailClient: function () {} }
  if (req === '@azure/storage-blob') return { BlobServiceClient: { fromConnectionString: () => ({}) } }
  return oL.call(this, req, parent, ...rest)
}

const B = require(path.join(api, '_shared/boardReview.js'))
const { saveInquiry } = require(path.join(api, '_shared/inquiries.js'))
const { foldFields } = require(path.join(api, '_shared/formAck.js'))
const list = require(path.join(api, 'inquiries/index.js'))
const act = require(path.join(api, 'inquiries-act/index.js'))

const call = async (fn, method, { body, query } = {}) => {
  const c = { log: Object.assign(() => {}, { error() {}, warn() {}, info() {} }) }
  await fn(c, { method, body, headers: { 'x-admin-key': 'k' }, query: query || {} })
  return { status: c.res.status, body: typeof c.res.body === 'string' ? JSON.parse(c.res.body) : c.res.body }
}
const allOk = () => Object.fromEntries(B.CHECKS.map(c => [c.id, 'ok']))
const get = id => tables.get(`inquiry|${id}`)

let pass = 0, fail = 0
async function t(label, fn) { try { await fn(); console.log('  ok  ', label); pass++ } catch (e) { console.log('  FAIL', label, '\n      ', e.message.split('\n')[0]); fail++ } }

;(async () => {
  const boardMsg = foldFields({ Position: 'Director, Technology', LinkedIn: 'https://linkedin.com/in/x', 'Current role': 'CTO', 'Relevant experience': 'Ten things', 'Time commitment': 'Monthly', Conflicts: '', References: '' })
  const boardId = await saveInquiry({ topic: 'board', name: 'Pat Doe', email: 'pat@example.com', message: boardMsg, routedTo: 'board@odipa.org' })
  await tables.set(`inquiry|${boardId}`, Object.assign(get(boardId), { status: 'needs-attention' }))
  const volId = await saveInquiry({ topic: 'volunteer', name: 'Vee', email: 'vee@example.com', message: 'Hi' })

  await t('the review drops unknown items, answers and decisions', async () => {
    const r = B.normalizeReview({ checks: { identity: 'ok', seat: 'great', bogus: 'ok' }, decision: 'yes', notes: 'n' })
    assert.deepStrictEqual(r.checks, { identity: 'ok' })
    assert.strictEqual(r.decision, '')
    assert.strictEqual(r.notes, 'n')
  })

  await t('a review is only finished when every item is answered, nothing is missing, concerns have notes and the decision is ready', async () => {
    assert(B.readyProblem(B.normalizeReview({ checks: { identity: 'ok' }, decision: 'ready' })).includes('left'))
    assert(B.readyProblem(B.normalizeReview({ checks: { ...allOk(), cv: 'missing' }, decision: 'ready' })).includes('Still missing'))
    assert(B.readyProblem(B.normalizeReview({ checks: { ...allOk(), conflicts: 'concern' }, decision: 'ready' })).includes('note'))
    assert(B.readyProblem(B.normalizeReview({ checks: allOk(), decision: 'hold' })).includes('Ready for a call'))
    assert.strictEqual(B.readyProblem(B.normalizeReview({ checks: { ...allOk(), conflicts: 'concern' }, checkNotes: { conflicts: 'Advises a vendor, will recuse' }, decision: 'ready' })), '')
  })

  await t('gaps list what the board form left out, and always the CV until it is received', async () => {
    const gaps = B.applicationGaps(boardMsg, B.normalizeReview({}))
    assert(gaps[0].startsWith('CV'), gaps.join('; '))
    assert(gaps.includes('Conflicts of interest answer') && gaps.includes('References'), gaps.join('; '))
    assert(!gaps.includes('LinkedIn profile'))
    assert(!B.applicationGaps(boardMsg, B.normalizeReview({ checks: { cv: 'ok' } }))[0].startsWith('CV'))
  })

  await t('the list returns a review only for board applications, with its gaps and what is left', async () => {
    const r = await call(list, 'GET', { query: {} })
    assert.strictEqual(r.status, 200)
    const board = r.body.inquiries.find(i => i.id === boardId)
    const vol = r.body.inquiries.find(i => i.id === volId)
    assert(board.boardReview && board.boardReview.gaps.length && board.boardReview.problem)
    assert.strictEqual(vol.boardReview, null)
  })

  await t('a call cannot be booked for a board applicant before the review is finished', async () => {
    const r = await call(act, 'POST', { body: { id: boardId, action: 'move', status: 'meeting' } })
    assert.strictEqual(r.status, 409)
    assert(/board review/i.test(r.body.error))
    assert.strictEqual(get(boardId).status, 'needs-attention')
  })

  await t('a call can still be booked for a volunteer straight away', async () => {
    const r = await call(act, 'POST', { body: { id: volId, action: 'move', status: 'meeting' } })
    assert.strictEqual(r.status, 200)
  })

  await t('ready-call cannot be set by dragging', async () => {
    const r = await call(act, 'POST', { body: { id: boardId, action: 'move', status: 'ready-call' } })
    assert.strictEqual(r.status, 400)
  })

  await t('a board review cannot be saved on another kind of inquiry', async () => {
    const r = await call(act, 'POST', { body: { id: volId, action: 'board-review', review: { checks: allOk(), decision: 'ready' } } })
    assert.strictEqual(r.status, 400)
  })

  await t('saving an unfinished review keeps the card where it is and says what is left', async () => {
    const r = await call(act, 'POST', { body: { id: boardId, action: 'board-review', review: { checks: { identity: 'ok' }, notes: 'Started' } } })
    assert.strictEqual(r.status, 200)
    assert.strictEqual(r.body.status, 'needs-attention')
    assert(r.body.problem)
    assert.strictEqual(JSON.parse(get(boardId).boardReview).notes, 'Started')
  })

  await t('a finished review moves the card to Ready for call, and then the call can be booked', async () => {
    const r = await call(act, 'POST', { body: { id: boardId, action: 'board-review', review: { checks: allOk(), decision: 'ready' } } })
    assert.strictEqual(r.body.status, 'ready-call')
    assert.strictEqual(get(boardId).status, 'ready-call')
    const listed = (await call(list, 'GET', { query: {} })).body.inquiries.find(i => i.id === boardId)
    assert.strictEqual(listed.status, 'ready-call')
    assert.strictEqual(listed.boardReview.problem, '')
  })

  await t('changing a finished review to On hold sends the card back to Personal reply', async () => {
    const r = await call(act, 'POST', { body: { id: boardId, action: 'board-review', review: { checks: allOk(), decision: 'hold' } } })
    assert.strictEqual(r.body.status, 'needs-attention')
    await call(act, 'POST', { body: { id: boardId, action: 'board-review', review: { checks: allOk(), decision: 'ready' } } })
    const m = await call(act, 'POST', { body: { id: boardId, action: 'move', status: 'meeting' } })
    assert.strictEqual(m.status, 200)
    assert.strictEqual(get(boardId).status, 'meeting')
  })

  await t('the dashboard checklist matches the server checklist', async () => {
    const src = fs.readFileSync(path.join(api, '..', 'components/BoardReviewPanel.tsx'), 'utf8')
    const block = /const CHECKS[^=]*=\s*\[([\s\S]*?)\n\]/.exec(src)[1]
    const ids = [...block.matchAll(/id: '([^']+)'/g)].map(m => m[1])
    assert.deepStrictEqual(ids, B.CHECKS.map(c => c.id))
    const ans = /const ANSWERS = \[([\s\S]*?)\n\]/.exec(src)[1]
    const vals = [...ans.matchAll(/value: '([^']*)'/g)].map(m => m[1]).filter(Boolean)
    assert.deepStrictEqual(vals, B.ANSWERS.map(a => a.value))
  })

  console.log(`\n${pass} passed, ${fail} failed`)
  if (fail) { console.log('board review tests failed'); process.exit(1) }
  console.log('board review tests passed')
})()
