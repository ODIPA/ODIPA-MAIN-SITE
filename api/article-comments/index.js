/**
 * ODIPA article comments, /api/article-comments
 *
 * Public:
 *   GET  ?slug=x                              approved comments on a published article
 *   POST { slug, name?, text, challenge }     send a comment for review
 * Admin (header x-admin-key, same check as every admin endpoint):
 *   GET  ?all=1                               every comment, waiting and approved
 *   POST { action: 'approve' | 'delete', id }
 *
 * No account, no email address and no cookie. Nothing a visitor types is logged.
 */
const { isAdminRequest } = require('../_shared/adminAuth')
const { respond } = require('../_shared/mailer')
const A = require('../_shared/articles')
const C = require('../_shared/comments')
const { screenComment } = require('../_shared/commentScreen')
const { verifySolution } = require('../_shared/abuse')
const { checkRateLimit, getClientIp } = require('../_shared/rateLimiter')

const LINK = /(https?:\/\/|www\.|<a\s|\[url)/i
const RULES = 'This comment does not follow our comment rules. Please keep it respectful and leave out insults and political attacks.'

function reply(context, status, body) {
  context.res = { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) }
}

const publishedArticle = async slug => {
  const a = await A.getArticle(slug)
  return a && a.status === 'published' ? a : null
}

async function submit(context, req, b) {
  const held = { ok: true, message: 'Thank you. Your comment will appear after our team reviews it.' }
  // The hidden trap field was filled, so this is a bot. Say thanks and keep nothing.
  if (b.odipa_ref_note) return reply(context, 200, held)

  const mine = checkRateLimit(getClientIp(req), 'article-comment', { max: 3, windowMs: 600000 })
  const everyone = mine.limited ? mine : checkRateLimit('all', 'article-comment-all', { max: 60, windowMs: 600000 })
  if (mine.limited || everyone.limited) return reply(context, 429, { error: 'Too many comments for now. Please try again later.' })

  const slug = String(b.slug || '')
  const article = await publishedArticle(slug)
  if (!article) return reply(context, 404, { error: 'Not found' })

  const name = String(b.name || '').replace(/\s+/g, ' ').trim()
  const text = String(b.text || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()
  if (text.length < 2) return reply(context, 400, { error: 'Please write a comment.' })
  if (text.length > C.LIMITS.text || name.length > C.LIMITS.name) return reply(context, 400, { error: `Please keep your comment under ${C.LIMITS.text} characters and your name under ${C.LIMITS.name}.` })
  if (LINK.test(text) || LINK.test(name)) return reply(context, 400, { error: 'Comments cannot include links. Please remove the link and try again.' })
  if (!verifySolution(b.challenge).ok) return reply(context, 400, { error: 'Your browser did not complete our security check. Please try again.' })
  if (await C.countPending() >= C.LIMITS.pending) return reply(context, 503, { error: 'Comments are paused for now. Please try again later.' })

  const verdict = await screenComment({ title: article.title, name, text }, context.log)
  if (verdict === 'reject') return reply(context, 422, { error: RULES })
  await C.addPending({ slug, name, text, screened: verdict === 'pass' })
  return reply(context, 200, held)
}

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  try {
    if (req.method === 'GET') {
      const q = req.query || {}
      if (q.all) {
        if (!isAdminRequest(req)) return reply(context, 401, { error: 'Unauthorized' })
        const all = await C.listAll()
        return reply(context, 200, { comments: all.map(c => ({ id: c.rowKey, slug: c.slug, name: c.name, text: c.text, status: c.status, screened: !!c.screened, createdAt: c.createdAt })) })
      }
      const slug = String(q.slug || '')
      if (!await publishedArticle(slug)) return reply(context, 404, { error: 'Not found' })
      const approved = await C.listApproved(slug)
      return reply(context, 200, { comments: approved.map(c => ({ id: c.rowKey, name: c.name, text: c.text, createdAt: c.createdAt })) })
    }
    if (req.method !== 'POST') return reply(context, 405, { error: 'Method not allowed' })

    const b = req.body || {}
    if (!b.action) return await submit(context, req, b)
    if (!isAdminRequest(req)) return reply(context, 401, { error: 'Unauthorized' })
    if (b.action !== 'approve' && b.action !== 'delete') return reply(context, 400, { error: 'Unknown action' })
    const found = await (b.action === 'approve' ? C.approve(b.id) : C.remove(b.id))
    return found ? reply(context, 200, { ok: true }) : reply(context, 404, { error: 'That comment no longer exists.' })
  } catch (err) {
    context.log.error('article-comments error:', err.statusCode || err.name)
    return reply(context, 500, { error: 'Comments are not available right now.' })
  }
}
