/**
 * Article comments. A comment holds the article, an optional name and the text,
 * nothing else about the person who wrote it. Every comment waits as 'pending'
 * until an admin approves it. Removing a comment deletes the row for good.
 */
const crypto = require('crypto')
const { TableClient } = require('@azure/data-tables')

const TABLE = 'subscribers'
const PARTITION = 'article-comment'
const LIMITS = { name: 60, text: 1500, pending: 200 }

function getTable() {
  const conn = process.env.SUBSCRIBERS_TABLE_CONNECTION || process.env.AzureWebJobsStorage
  if (!conn) throw new Error('SUBSCRIBERS_TABLE_CONNECTION is not set.')
  return TableClient.fromConnectionString(conn, TABLE)
}

/** Time first, so comments sort in the order they arrived. */
const newId = () => `${Date.now().toString(36).padStart(9, '0')}-${crypto.randomBytes(5).toString('hex')}`
const validId = id => /^[a-z0-9]{9}-[a-f0-9]{10}$/.test(String(id || ''))

async function query(extra) {
  const out = []
  const filter = `PartitionKey eq '${PARTITION}'${extra || ''}`
  for await (const e of getTable().listEntities({ queryOptions: { filter } })) out.push(e)
  return out.sort((a, b) => String(a.rowKey).localeCompare(String(b.rowKey)))
}

// Slugs are checked against a real article before they get here, so they are safe in a filter.
const listApproved = slug => query(` and slug eq '${slug}' and status eq 'approved'`)
const listAll = () => query()
const countPending = async () => (await query(` and status eq 'pending'`)).length

/** Approved comment counts as { slug: count }. Pending comments are not counted. */
async function approvedCounts() {
  const out = {}
  for (const c of await query(` and status eq 'approved'`)) out[c.slug] = (out[c.slug] || 0) + 1
  return out
}

async function addPending({ slug, name, text, screened }) {
  await getTable().createEntity({
    partitionKey: PARTITION, rowKey: newId(), slug, name, text, screened,
    status: 'pending', createdAt: new Date().toISOString(),
  })
}

/** Returns false when the comment no longer exists. */
async function approve(id) {
  if (!validId(id)) return false
  try { await getTable().updateEntity({ partitionKey: PARTITION, rowKey: id, status: 'approved' }, 'Merge'); return true }
  catch (e) { if (e && e.statusCode === 404) return false; throw e }
}

async function remove(id) {
  if (!validId(id)) return false
  try { await getTable().deleteEntity(PARTITION, id); return true }
  catch (e) { if (e && e.statusCode === 404) return false; throw e }
}

async function deleteForArticle(slug) {
  for (const c of await query(` and slug eq '${slug}'`)) await remove(c.rowKey)
}

module.exports = { LIMITS, approvedCounts, listApproved, listAll, countPending, addPending, approve, remove, deleteForArticle }
