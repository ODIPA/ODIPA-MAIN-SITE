/**
 * The Monthly Digest of one month, for social posting. A digest can be posted
 * only once it has been sent, because that is when the archive page shows it.
 * What was posted is kept per month in its own partition.
 */
const { TableClient } = require('@azure/data-tables')
const { socialKeys } = require('./articles')

const PARTITION = 'digestpost'
const table = () => TableClient.fromConnectionString(process.env.SUBSCRIBERS_TABLE_CONNECTION || process.env.AzureWebJobsStorage, 'subscribers')

const validMonth = m => /^20\d\d-(0[1-9]|1[0-2])$/.test(String(m || ''))
// Must match the subject the newsletter admin page builds.
const subjectFor = month => `ODIPA Privacy Monthly Digest, ${new Date(`${month}-15T00:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`
// Article slugs never contain an underscore, so this cannot collide with an article picture.
const cardKey = month => `digest_${month}`

async function isSent(month) {
  const subject = subjectFor(month)
  try {
    for await (const issue of table().listEntities({ queryOptions: { filter: "PartitionKey eq 'issue'" } })) {
      if (issue.kind !== 'article' && issue.subject === subject) return true
    }
  } catch (e) { if (!e || e.statusCode !== 404) throw e }
  return false
}

async function getRecord(month) {
  try { return await table().getEntity(PARTITION, month) } catch (e) {
    if (e && e.statusCode === 404) return null
    throw e
  }
}

/** Mark a platform as being posted to. Fails if the record changed since it was read. */
async function claim(month, platform, saved) {
  const k = socialKeys(platform)
  const entity = { partitionKey: PARTITION, rowKey: month, [k.at]: new Date().toISOString(), [k.unsure]: true }
  if (!saved) await table().createEntity(entity)
  else await table().updateEntity(entity, 'Merge', { etag: saved.etag })
}

const write = (month, patch) => table().updateEntity(Object.assign({ partitionKey: PARTITION, rowKey: month }, patch), 'Merge')

module.exports = { validMonth, subjectFor, cardKey, isSent, getRecord, claim, write }
