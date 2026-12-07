/**
 * ODIPA Articles Post, /api/articles-post
 * Admin-only (x-admin-key).
 *   GET   which platforms are set up
 *   POST  { slug, platform, text, image?, again? }  posts one text to one platform
 * Only published articles can be posted, so the link always works. Nothing
 * calls this on a schedule: a person reads the text and presses a button.
 * A platform already posted to is refused unless again is true.
 */
const { isAdminRequest } = require('../_shared/adminAuth')
const { respond } = require('../_shared/mailer')
const A = require('../_shared/articles')
const S = require('../_shared/social')
const publishPost = require('../_shared/publishPost')
const card = require('../_shared/socialCard')

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  try {
    if (!isAdminRequest(req)) return respond(context, 401, { error: 'Unauthorized' })
    if (req.method === 'GET') {
      return respond(context, 200, { configured: Object.fromEntries(S.PLATFORMS.map(p => [p, S.configured(p)])) })
    }
    if (req.method !== 'POST') return respond(context, 405, { error: 'Method not allowed' })

    const body = req.body || {}
    return await publishPost(context, body, {
      noun: 'article',
      tag: 'articles-post',
      load: async () => {
        const ent = await A.getArticle(String(body.slug || ''))
        if (!ent) return { refuse: [404, 'Article not found'] }
        if (ent.status !== 'published') return { refuse: [400, 'Publish the article first, then post it.'] }
        const slug = encodeURIComponent(ent.rowKey)
        return {
          saved: ent,
          link: { url: `https://www.odipa.org/articles?a=${slug}`, title: ent.title, summary: ent.summary },
          claim: platform => A.claimPosting(ent.rowKey, platform, ent.etag),
          write: patch => A.recordPosting(ent.rowKey, patch),
          saveImage: async jpeg => `https://www.odipa.org/api/articles-card?slug=${slug}&v=${await card.saveCard(ent.rowKey, jpeg)}`,
        }
      },
    })
  } catch (err) {
    context.log.error('articles-post error:', err.message)
    return respond(context, 500, { error: 'Posting failed' })
  }
}
