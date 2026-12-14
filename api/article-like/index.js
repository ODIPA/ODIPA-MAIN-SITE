/**
 * ODIPA article likes, /api/article-like
 *   GET  ?slug=x                 the like count for a published article
 *   POST { slug, unlike? }       add one like, or take one back
 * No account and no cookie. The visitor's browser remembers what it liked, and
 * only a number is stored. The address is used in memory to slow down abuse.
 */
const { respond } = require('../_shared/mailer')
const A = require('../_shared/articles')
const L = require('../_shared/likes')
const { checkRateLimit, getClientIp } = require('../_shared/rateLimiter')

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  if (req.method !== 'GET' && req.method !== 'POST') return respond(context, 405, { error: 'Method not allowed' })
  try {
    const input = req.method === 'GET' ? (req.query || {}) : (req.body || {})
    const slug = String(input.slug || '')
    if (req.method === 'POST') {
      const ip = getClientIp(req)
      const all = checkRateLimit(ip, 'article-like', { max: 20, windowMs: 60000 })
      // A few presses on one article covers like, unlike and like again.
      const one = checkRateLimit(ip, `article-like:${slug.slice(0, 60)}`, { max: 4, windowMs: 3600000 })
      if (all.limited || one.limited) return respond(context, 429, { error: 'Too many likes for now. Please try again later.' })
    }
    const article = await A.getArticle(slug)
    if (!article || article.status !== 'published') return respond(context, 404, { error: 'Not found' })
    const count = req.method === 'GET' ? await L.getLikes(slug) : await L.changeLikes(slug, input.unlike === true ? -1 : 1)
    return respond(context, 200, { count })
  } catch (err) {
    context.log.error('article-like error:', err.statusCode || err.name)
    return respond(context, 500, { error: 'Likes are not available right now.' })
  }
}
