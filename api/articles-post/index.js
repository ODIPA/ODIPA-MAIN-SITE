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
    const platform = String(body.platform || '')
    if (!S.PLATFORMS.includes(platform)) return respond(context, 400, { error: 'Unknown platform.' })
    const name = S.NAMES[platform]
    if (!S.configured(platform)) return respond(context, 400, { error: `${name} is not set up yet.` })
    const ent = await A.getArticle(String(body.slug || ''))
    if (!ent) return respond(context, 404, { error: 'Article not found' })
    if (ent.status !== 'published') return respond(context, 400, { error: 'Publish the article first, then post it.' })
    const text = String(body.text || '').trim()
    const problem = S.textProblem(platform, text)
    if (problem) return respond(context, 400, { error: problem })
    let picture = null
    if (platform === 'instagram') {
      picture = card.decodeJpeg(body.image)
      if (!picture) return respond(context, 400, { error: 'Instagram needs a JPEG picture under 250 KB.' })
    }

    const key = A.socialKeys(platform)
    if (ent[key.at] && body.again !== true) {
      return respond(context, 409, { error: `This article was already posted to ${name}, or a post may be under way. Check the account before posting again.` })
    }
    // Claim before posting, using the row's version tag, so a double click or a
    // second tab cannot post twice.
    try { await A.claimPosting(ent.rowKey, platform, ent.etag) } catch (e) {
      if (e && e.statusCode === 412) return respond(context, 409, { error: 'The article changed while posting started. Refresh and try again.' })
      throw e
    }

    const article = { url: `https://www.odipa.org/articles?a=${encodeURIComponent(ent.rowKey)}`, title: ent.title, summary: ent.summary }
    let id
    try {
      let imageUrl
      if (picture) imageUrl = `https://www.odipa.org/api/articles-card?slug=${encodeURIComponent(ent.rowKey)}&v=${await card.saveCard(ent.rowKey, picture)}`
      id = await S.post(platform, { text, article, imageUrl })
    } catch (e) {
      const unsure = e instanceof S.PostError && e.unsure
      context.log.error('articles-post failed:', platform, e.message)
      // If it certainly did not go out, put the record back so a plain retry works.
      if (!unsure) await A.recordPosting(ent.rowKey, { [key.at]: ent[key.at] || '', [key.unsure]: !!ent[key.unsure] }).catch(() => {})
      const reason = e instanceof S.PostError ? e.message : `Posting to ${name} failed.`
      return respond(context, 502, { error: unsure ? `${reason} It may still have posted. Check the account before trying again.` : reason })
    }
    try { await A.recordPosting(ent.rowKey, { [key.at]: new Date().toISOString(), [key.unsure]: false, [key.id]: String(id).slice(0, 200) }) } catch (e) {
      context.log.error('articles-post record not saved:', platform, e.message)
    }
    return respond(context, 200, { posted: platform })
  } catch (err) {
    context.log.error('articles-post error:', err.message)
    return respond(context, 500, { error: 'Posting failed' })
  }
}
