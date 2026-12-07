/**
 * The steps for posting one text to one platform, shared by the article and
 * newsletter post endpoints. The caller has already checked the admin key.
 *
 * load() returns { refuse: [status, message] }, or the thing being posted:
 *   saved           the stored record, for the "already posted" check
 *   link            { url, title, summary }
 *   claim(platform) marks the post as under way, throwing 409 or 412 if someone else did
 *   write(patch)    stores the result
 *   saveImage(jpeg) keeps the Instagram picture and returns its public address
 */
const { respond } = require('./mailer')
const { socialKeys } = require('./articles')
const S = require('./social')
const card = require('./socialCard')

module.exports = async function publishPost(context, body, { noun, tag, load }) {
  const platform = String(body.platform || '')
  if (!S.PLATFORMS.includes(platform)) return respond(context, 400, { error: 'Unknown platform.' })
  const name = S.NAMES[platform]
  if (!S.configured(platform)) return respond(context, 400, { error: `${name} is not set up yet.` })
  const item = await load()
  if (item.refuse) return respond(context, item.refuse[0], { error: item.refuse[1] })
  const text = String(body.text || '').trim()
  const problem = S.textProblem(platform, text)
  if (problem) return respond(context, 400, { error: problem })
  let picture = null
  if (platform === 'instagram') {
    picture = card.decodeJpeg(body.image)
    if (!picture) return respond(context, 400, { error: 'Instagram needs a JPEG picture under 250 KB.' })
  }

  const saved = item.saved || {}
  const key = socialKeys(platform)
  if (saved[key.at] && body.again !== true) {
    return respond(context, 409, { error: `This ${noun} was already posted to ${name}, or a post may be under way. Check the account before posting again.` })
  }
  // Claim before posting, using the row's version tag, so a double click or a
  // second tab cannot post twice.
  try { await item.claim(platform) } catch (e) {
    if (e && (e.statusCode === 412 || e.statusCode === 409)) return respond(context, 409, { error: `The ${noun} changed while posting started. Refresh and try again.` })
    throw e
  }

  let id
  try {
    const imageUrl = picture ? await item.saveImage(picture) : undefined
    id = await S.post(platform, { text, article: item.link, imageUrl })
  } catch (e) {
    const unsure = e instanceof S.PostError && e.unsure
    context.log.error(`${tag} failed:`, platform, e.message)
    // If it certainly did not go out, put the record back so a plain retry works.
    if (!unsure) await item.write({ [key.at]: saved[key.at] || '', [key.unsure]: !!saved[key.unsure] }).catch(() => {})
    const reason = e instanceof S.PostError ? e.message : `Posting to ${name} failed.`
    return respond(context, 502, { error: unsure ? `${reason} It may still have posted. Check the account before trying again.` : reason })
  }
  try { await item.write({ [key.at]: new Date().toISOString(), [key.unsure]: false, [key.id]: String(id).slice(0, 200) }) } catch (e) {
    context.log.error(`${tag} record not saved:`, platform, e.message)
  }
  return respond(context, 200, { posted: platform })
}
