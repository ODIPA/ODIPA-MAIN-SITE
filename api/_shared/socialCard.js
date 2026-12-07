/**
 * The picture for an Instagram post. The admin page draws it, and it is kept in
 * ODIPA's own table so Instagram can fetch it from odipa.org.
 */
const crypto = require('crypto')
const { TableClient } = require('@azure/data-tables')

const MAX_BYTES = 250 * 1024
const CHUNK = 30000 // a table text property holds about 32,000 characters

const table = () => TableClient.fromConnectionString(process.env.SUBSCRIBERS_TABLE_CONNECTION || process.env.AzureWebJobsStorage, 'subscribers')

/** A JPEG data URL (or plain base64) to bytes, or null if it is not a small JPEG. */
function decodeJpeg(input) {
  const b64 = String(input || '').replace(/^data:image\/jpeg;base64,/, '')
  if (!b64 || b64.length > Math.ceil(MAX_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return null
  const bytes = Buffer.from(b64, 'base64')
  return bytes.length <= MAX_BYTES && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : null
}

async function saveCard(slug, bytes) {
  const b64 = bytes.toString('base64')
  const entity = { partitionKey: 'articlecard', rowKey: slug, parts: Math.ceil(b64.length / CHUNK) }
  for (let i = 0; i < entity.parts; i++) entity[`p${i}`] = b64.slice(i * CHUNK, (i + 1) * CHUNK)
  await table().upsertEntity(entity, 'Replace')
  return crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12)
}

async function readCard(slug) {
  try {
    const e = await table().getEntity('articlecard', slug)
    let b64 = ''
    for (let i = 0; i < e.parts; i++) b64 += e[`p${i}`]
    return Buffer.from(b64, 'base64')
  } catch (e) { return null }
}

module.exports = { MAX_BYTES, decodeJpeg, saveCard, readCard }
