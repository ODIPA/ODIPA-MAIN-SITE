/**
 * ODIPA Newsletter Post, /api/newsletter-post
 * Admin-only (x-admin-key).
 *   GET   ?month=YYYY-MM  which platforms are set up, whether that digest was
 *                         sent, and where it was already posted
 *   POST  { month, platform, text, image?, again? }  posts one text to one platform
 * Only a sent digest can be posted. Nothing calls this on a schedule: a person
 * reads the text and presses a button.
 */
const { isAdminRequest } = require('../_shared/adminAuth')
const { respond } = require('../_shared/mailer')
const { socialKeys } = require('../_shared/articles')
const S = require('../_shared/social')
const publishPost = require('../_shared/publishPost')
const digest = require('../_shared/digest')
const card = require('../_shared/socialCard')

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  try {
    if (!isAdminRequest(req)) return respond(context, 401, { error: 'Unauthorized' })
    if (req.method === 'GET') {
      const month = String((req.query && req.query.month) || '')
      const configured = Object.fromEntries(S.PLATFORMS.map(p => [p, S.configured(p)]))
      if (!digest.validMonth(month)) return respond(context, 200, { configured, published: false, social: {} })
      const saved = (await digest.getRecord(month)) || {}
      const social = Object.fromEntries(S.PLATFORMS.map(p => {
        const k = socialKeys(p)
        return [p, { at: saved[k.at] || '', unsure: !!saved[k.unsure] }]
      }))
      return respond(context, 200, { configured, published: await digest.isSent(month), social })
    }
    if (req.method !== 'POST') return respond(context, 405, { error: 'Method not allowed' })

    const body = req.body || {}
    const month = String(body.month || '')
    return await publishPost(context, body, {
      noun: 'digest',
      tag: 'newsletter-post',
      load: async () => {
        if (!digest.validMonth(month)) return { refuse: [400, 'Choose the issue month.'] }
        if (!(await digest.isSent(month))) return { refuse: [400, 'Send the digest first, then post it.'] }
        const saved = await digest.getRecord(month)
        return {
          saved,
          link: { url: 'https://www.odipa.org/newsletter', title: digest.subjectFor(month), summary: 'The monthly privacy newsletter from ODIPA.' },
          claim: platform => digest.claim(month, platform, saved),
          write: patch => digest.write(month, patch),
          saveImage: async jpeg => `https://www.odipa.org/api/newsletter-card?month=${month}&v=${await card.saveCard(digest.cardKey(month), jpeg)}`,
        }
      },
    })
  } catch (err) {
    context.log.error('newsletter-post error:', err.message)
    return respond(context, 500, { error: 'Posting failed' })
  }
}
