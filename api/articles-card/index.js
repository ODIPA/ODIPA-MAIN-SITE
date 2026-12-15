/**
 * ODIPA Articles Card, GET /api/articles-card?slug=x
 * Public, because Instagram fetches the picture from here. It serves only the
 * title card of a published article, which holds nothing private.
 */
const A = require('../_shared/articles')
const card = require('../_shared/socialCard')

module.exports = async function handler(context, req) {
  const none = () => { context.res = { status: 404, headers: { 'Cache-Control': 'no-store' }, body: 'Not found' } }
  try {
    const ent = await A.getArticle(String((req.query && req.query.slug) || ''))
    if (!ent || ent.status !== 'published') return none()
    const bytes = await card.readCard(ent.rowKey)
    if (!bytes) return none()
    context.res = { status: 200, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300' }, body: bytes, isRaw: true }
  } catch (err) {
    context.log.error('articles-card error:', err.message)
    return none()
  }
}
