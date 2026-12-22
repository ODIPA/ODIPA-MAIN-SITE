/**
 * No duplicate emails from list sends. Run with  node tests/bulk-send.test.js
 * The real Azure email SDK runs against a fake network. Table Storage is in memory.
 */
const path = require('path'), assert = require('assert')
const api = path.join(__dirname, '..')
process.env.SUBSCRIBERS_TABLE_CONNECTION = 'x'
process.env.NEWSLETTER_TOKEN_SECRET = 's'
const { rows } = require('./fake-tables')
const { EmailClient } = require(path.join(api, 'node_modules/@azure/communication-email'))
const { createHttpHeaders } = require(path.join(api, 'node_modules/@azure/core-rest-pipeline'))
const mailer = require(path.join(api, '_shared/mailer.js'))

// Replace the mail call used by the rounds, before they are loaded.
let behave = () => {}, outbox = []
mailer.sendHtmlEmail = async msg => { assert(msg.bulk, 'list sends must use the bulk path'); await behave(msg.to) }
const { runRound } = require(path.join(api, '_shared/sendRounds.js'))

let pass = 0, fail = 0
async function t(label, fn) { try { await fn(); console.log('  PASS', label); pass++ } catch (e) { console.log('  FAIL', label, '\n      ', e.message.split('\n')[0]); fail++ } }
const people = n => Array.from({ length: n }, (_, i) => ({ email: `p${i}@example.com` }))
const round = list => runRound({ issueId: '1', confirmed: list, subject: 's', html: '<p>x</p>', started: Date.now() })
const reset = () => { rows.clear(); outbox = []; behave = to => { outbox.push(to) } }
const error = props => Object.assign(new Error('x'), props)

/** An SDK client whose network answers with the given function. */
function sdk(answer) {
  const calls = []
  const client = new EmailClient('endpoint=https://x.communication.azure.com/;accesskey=eA==', Object.assign({
    httpClient: { sendRequest: async request => {
      calls.push(request.method)
      const a = answer(request)
      return { request, status: a.status, headers: createHttpHeaders(a.headers || {}), bodyAsText: JSON.stringify(a.body || {}) }
    } },
  }, mailer.BULK_OPTIONS))
  return { client, calls }
}
const message = { senderAddress: 'a@example.com', content: { subject: 's', html: 'x' }, recipients: { to: [{ address: 'b@example.com' }] } }
const accepted = { status: 202, headers: { 'operation-location': 'https://x.communication.azure.com/emails/operations/1', 'retry-after': '0' }, body: { id: '1', status: 'Running' } }
const thrown = async p => { try { await p } catch (e) { return e } throw new Error('expected an error') }

;(async () => {
  console.log('\nlist sends do not repeat an email')
  await t('a send cut off before Azure answers is not sent again on resume', async () => {
    reset()
    behave = to => { outbox.push(to); return new Promise(() => {}) }
    round(people(3)) // never finishes, like a request killed at the time limit
    await new Promise(r => setTimeout(r, 20))
    behave = to => { outbox.push(to) }
    const r = await round(people(3))
    assert.strictEqual(outbox.length, 3)
    assert.deepStrictEqual([r.sent, r.unconfirmed, r.remaining, r.done], [0, 3, 0, true])
  })
  await t('an unknown outcome is held back and stops the round', async () => {
    reset()
    behave = to => { outbox.push(to); throw error({ maybeSent: true }) }
    const first = await round(people(12))
    assert.deepStrictEqual([outbox.length, first.unconfirmed, first.remaining], [5, 5, 7])
    behave = to => { outbox.push(to) }
    const second = await round(people(12))
    assert.strictEqual(new Set(outbox).size, outbox.length)
    assert.deepStrictEqual([second.sent, second.unconfirmed, second.done], [7, 5, true])
  })
  await t('a sending limit stops the round and the rest go on resume', async () => {
    reset()
    behave = () => { throw error({ statusCode: 429 }) }
    const first = await round(people(12))
    assert.deepStrictEqual([first.limited, first.sent, first.unconfirmed, first.remaining], [true, 0, 0, 12])
    behave = to => { outbox.push(to) }
    assert.strictEqual((await round(people(12))).sent, 12)
    assert.strictEqual(new Set(outbox).size, 12)
  })
  await t('rows recorded before this change still count as sent', async () => {
    reset()
    await round(people(2))
    for (const [k, v] of rows) if (v.partitionKey === 'sent-1') { delete v.state; rows.set(k, v) }
    outbox = []
    assert.strictEqual((await round(people(2))).sent, 2)
    assert.strictEqual(outbox.length, 0)
  })
  await t('a sending limit answer is not retried by the SDK and is marked as not sent', async () => {
    const { client, calls } = sdk(() => ({ status: 429, headers: { 'retry-after': '3600' }, body: { error: { code: 'TooManyRequests' } } }))
    const e = await thrown(mailer.sendOnce(client, message))
    assert.deepStrictEqual([e.statusCode, !!e.maybeSent, calls.length], [429, false, 1])
  })
  await t('a server error is treated as possibly sent', async () => {
    const { client, calls } = sdk(() => ({ status: 500 }))
    const e = await thrown(mailer.sendOnce(client, message))
    assert.deepStrictEqual([!!e.maybeSent, calls.length], [true, 1])
  })
  await t('an accepted email whose status check fails still counts as sent', async () => {
    const { client, calls } = sdk(q => (q.method === 'POST' ? accepted : { status: 429, body: {} }))
    await mailer.sendOnce(client, message)
    assert.strictEqual(calls.filter(m => m === 'POST').length, 1)
  })
  await t('an email Azure reports as failed can be sent again', async () => {
    const { client } = sdk(q => (q.method === 'POST' ? accepted : { status: 200, body: { id: '1', status: 'Failed', error: { code: 'x', message: 'y' } } }))
    const e = await thrown(mailer.sendOnce(client, message))
    assert.deepStrictEqual([e.code, !!e.maybeSent], ['EMAIL_NOT_SENT', false])
  })

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
