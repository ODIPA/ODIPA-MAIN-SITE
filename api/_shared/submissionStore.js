/**
 * Storage for volunteer submissions. Same ODIPA-owned Azure table as the
 * articles, in its own partition 'submission', so a submission of any type
 * (article, research brief, digest and so on) never mixes with the Articles
 * Dashboard. Nothing else stores anything.
 */
const { TableClient } = require('@azure/data-tables')
const A = require('./articles')

const TABLE = 'subscribers'
const PARTITION = 'submission'

function getTable() {
  const conn = process.env.SUBSCRIBERS_TABLE_CONNECTION || process.env.AzureWebJobsStorage
  if (!conn) throw new Error('SUBSCRIBERS_TABLE_CONNECTION is not set.')
  return TableClient.fromConnectionString(conn, TABLE)
}

// One Azure Table text field holds at most 32,000 characters, so long texts are stored in pieces.
const LONG = ['body', 'revisedBody']
const PIECE = 30000

function pack(fields) {
  const out = Object.assign({}, fields)
  for (const name of LONG) {
    if (typeof out[name] !== 'string') continue
    const pieces = []
    for (let at = 0; at < out[name].length;) {
      let end = Math.min(at + PIECE, out[name].length)
      // Never split a character that takes two code units, such as an emoji.
      if (end < out[name].length && /[\uD800-\uDBFF]/.test(out[name][end - 1])) end--
      pieces.push(out[name].slice(at, end))
      at = end
    }
    out[name] = pieces[0] || ''
    for (let i = 1; i < pieces.length; i++) out[`${name}_${i}`] = pieces[i]
    // The count tells a later read to ignore pieces left over from a longer version.
    out[`${name}Pieces`] = pieces.length
  }
  return out
}

function unpack(entity) {
  for (const name of LONG) {
    for (let i = 1; i < Number(entity[`${name}Pieces`] || 0); i++) entity[name] += entity[`${name}_${i}`] || ''
  }
  return entity
}

async function ensureTable(client) {
  try { await client.createTable() } catch (e) { /* already exists */ }
}

async function get(slug) {
  if (!A.validSlug(slug)) return null
  const client = getTable()
  await ensureTable(client)
  try { return unpack(await client.getEntity(PARTITION, slug)) } catch (e) { return null }
}

async function list() {
  const client = getTable()
  await ensureTable(client)
  const out = []
  for await (const ent of client.listEntities({ queryOptions: { filter: `PartitionKey eq '${PARTITION}'` } })) out.push(unpack(ent))
  return out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
}

async function save(slug, fields) {
  const client = getTable()
  await ensureTable(client)
  const now = new Date().toISOString()
  const existing = await get(slug)
  const entity = Object.assign(pack(fields), { partitionKey: PARTITION, rowKey: slug, updatedAt: now })
  if (!existing) entity.createdAt = now
  await client.upsertEntity(entity, 'Merge')
  return entity
}

/** Insert only. Returns false when the slug is already taken, so two writers never merge into one row. */
async function create(slug, fields) {
  const client = getTable()
  await ensureTable(client)
  const now = new Date().toISOString()
  try {
    await client.createEntity(Object.assign(pack(fields), { partitionKey: PARTITION, rowKey: slug, updatedAt: now, createdAt: now }))
    return true
  } catch (e) {
    if (e && (e.statusCode === 409 || e.code === 'EntityAlreadyExists')) return false
    throw e
  }
}

async function patch(slug, fields) {
  const client = getTable()
  await client.upsertEntity(Object.assign({ partitionKey: PARTITION, rowKey: slug, updatedAt: new Date().toISOString() }, pack(fields)), 'Merge')
}

async function del(slug) {
  await getTable().deleteEntity(PARTITION, slug)
}

module.exports = { get, list, save, create, patch, del, PARTITION }
