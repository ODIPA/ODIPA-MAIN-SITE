/** A small in-memory stand-in for Azure Table Storage, with etags, for tests. */
const path = require('path')
const tables = require(path.join(__dirname, '..', 'node_modules/@azure/data-tables'))

const rows = new Map()
let version = 0
const key = (p, r) => `${p}\u0000${r}`
const fail = statusCode => { const e = new Error(`status ${statusCode}`); e.statusCode = statusCode; return e }
const store = e => rows.set(key(e.partitionKey, e.rowKey), Object.assign({}, e, { etag: String(++version) }))

const client = {
  createTable: async () => {},
  getEntity: async (p, r) => { const e = rows.get(key(p, r)); if (!e) throw fail(404); return Object.assign({}, e) },
  createEntity: async e => { if (rows.has(key(e.partitionKey, e.rowKey))) throw fail(409); store(e) },
  updateEntity: async (e, mode, opts) => {
    const old = rows.get(key(e.partitionKey, e.rowKey))
    if (!old) throw fail(404)
    if (opts && opts.etag && opts.etag !== old.etag) throw fail(412)
    store(mode === 'Merge' ? Object.assign({}, old, e) : e)
  },
  upsertEntity: async (e, mode) => store(mode === 'Merge' ? Object.assign({}, rows.get(key(e.partitionKey, e.rowKey)), e) : e),
  deleteEntity: async (p, r) => { if (!rows.delete(key(p, r))) throw fail(404) },
  listEntities: async function* (opts) {
    const filter = (opts && opts.queryOptions && opts.queryOptions.filter) || ''
    const wanted = [...filter.matchAll(/(\w+) eq '([^']*)'/g)].map(m => [m[1] === 'PartitionKey' ? 'partitionKey' : m[1], m[2]])
    for (const e of [...rows.values()]) if (wanted.every(([k, v]) => e[k] === v)) yield Object.assign({}, e)
  },
}

tables.TableClient.fromConnectionString = () => client
module.exports = { rows, client, store }
