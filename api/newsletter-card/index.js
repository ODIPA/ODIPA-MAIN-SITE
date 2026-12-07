/**
 * ODIPA Newsletter Card, GET /api/newsletter-card?month=YYYY-MM
 * Public, because Instagram fetches the picture from here. It serves only the
 * title card of a sent digest, which holds nothing private.
 */
const digest = require('../_shared/digest')
const card = require('../_shared/socialCard')

module.exports = async function handler(context, req) {
  const none = () => { context.res = { status: 404, headers: { 'Cache-Control': 'no-store' }, body: 'Not found' } }
  try {
    const month = String((req.query && req.query.month) || '')
    if (!digest.validMonth(month) || !(await digest.isSent(month))) return none()
    const bytes = await card.readCard(digest.cardKey(month))
    if (!bytes) return none()
    context.res = { status: 200, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300' }, body: bytes, isRaw: true }
  } catch (err) {
    context.log.error('newsletter-card error:', err.message)
    return none()
  }
}
