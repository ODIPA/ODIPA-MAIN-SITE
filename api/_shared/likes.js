/**
 * Article like counts. One row per article holds a number and nothing else, so
 * there is no record of who liked what. Kept in its own partition, apart from
 * the article itself, so a like never changes an article row.
 */
const { TableClient } = require('@azure/data-tables')

const TABLE = 'subscribers'
const PARTITION = 'article-like'

function getTable() {
  const conn = process.env.SUBSCRIBERS_TABLE_CONNECTION || process.env.AzureWebJobsStorage
  if (!conn) throw new Error('SUBSCRIBERS_TABLE_CONNECTION is not set.')
  return TableClient.fromConnectionString(conn, TABLE)
}

async function read(client, slug) {
  try { return await client.getEntity(PARTITION, slug) } catch (e) { if (e && e.statusCode === 404) return null; throw e }
}

async function getLikes(slug) {
  const row = await read(getTable(), slug)
  return row ? Number(row.count) || 0 : 0
}

/** Like counts for every article that has any, as { slug: count }. One query for the article list. */
async function allLikes() {
  const out = {}
  for await (const e of getTable().listEntities({ queryOptions: { filter: `PartitionKey eq '${PARTITION}'` } })) out[e.rowKey] = Number(e.count) || 0
  return out
}

/** Add or take away one like. Retries when two people press at the same moment. */
async function changeLikes(slug, delta) {
  const client = getTable()
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = await read(client, slug)
    const count = Math.max(0, (row ? Number(row.count) || 0 : 0) + delta)
    const entity = { partitionKey: PARTITION, rowKey: slug, count }
    try {
      if (row) await client.updateEntity(entity, 'Replace', { etag: row.etag })
      else await client.createEntity(entity)
      return count
    } catch (e) {
      // 409: someone else created the row first. 412: someone else changed it first.
      if (!e || (e.statusCode !== 409 && e.statusCode !== 412)) throw e
    }
  }
  throw new Error('Too many likes at once')
}

/** Used when an article is deleted, so a new article with the same address starts at zero. */
async function deleteLikes(slug) {
  try { await getTable().deleteEntity(PARTITION, slug) } catch (e) { if (!e || e.statusCode !== 404) throw e }
}

module.exports = { getLikes, allLikes, changeLikes, deleteLikes }
