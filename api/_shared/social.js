/**
 * Posting to ODIPA's own social accounts: Bluesky, LinkedIn, X and Instagram.
 * Called only from /api/articles-post, after an editor presses a button.
 * Settings are listed in SOCIAL-POSTING.md. Tokens are never logged.
 *
 * A PostError with unsure: true means the post may or may not have gone out
 * (timeout or server error on the publishing call), so it must not be retried
 * without a person checking the account first.
 */
const crypto = require('crypto')
const { TableClient } = require('@azure/data-tables')

const TIMEOUT_MS = 8000
// API requests are cut off at 45 seconds, so Instagram does not start publishing after this long.
const PUBLISH_BY_MS = 25000

class PostError extends Error {
  constructor(message, unsure) { super(message); this.unsure = !!unsure }
}

const NEEDS = {
  bluesky: ['BLUESKY_HANDLE', 'BLUESKY_APP_PASSWORD'],
  linkedin: ['LINKEDIN_ORG_ID'],
  x: ['X_CLIENT_ID', 'X_CLIENT_SECRET', 'X_REFRESH_TOKEN'],
  instagram: ['INSTAGRAM_USER_ID', 'INSTAGRAM_ACCESS_TOKEN'],
}
const NAMES = { bluesky: 'Bluesky', linkedin: 'LinkedIn', x: 'X', instagram: 'Instagram' }
const allSet = keys => keys.every(k => !!process.env[k])
// LinkedIn also needs a way to sign in: settings that renew the token, or a token pasted in by hand.
const LINKEDIN_RENEWAL = ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET', 'LINKEDIN_REFRESH_TOKEN']
const configured = p => !!NEEDS[p] && allSet(NEEDS[p]) &&
  (p !== 'linkedin' || allSet(LINKEDIN_RENEWAL) || !!process.env.LINKEDIN_ACCESS_TOKEN)

/** X counts every link as 23 characters, and most emoji and CJK characters as 2. */
function xLength(text) {
  let n = 0
  const rest = String(text).replace(/https?:\/\/\S+/g, () => { n += 23; return '' })
  for (const ch of rest) {
    const c = ch.codePointAt(0)
    n += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2
  }
  return n
}
const graphemes = text => Array.from(new Intl.Segmenter().segment(String(text))).length

/** Why this text cannot be posted to this platform, or '' when it can. */
function textProblem(platform, text) {
  if (!String(text).trim()) return 'The post is empty.'
  if (/\u2014/.test(text)) return 'Replace the em dashes with commas or full stops.'
  if (platform === 'bluesky' && graphemes(text) > 300) return 'Too long for Bluesky (300 characters).'
  if (platform === 'x' && xLength(text) > 280) return 'Too long for X (280 characters).'
  if (platform === 'linkedin' && linkedinEscape(text).length > 3000) return 'Too long for LinkedIn (3000 characters).'
  if (platform === 'instagram' && text.length > 2200) return 'Too long for Instagram (2200 characters).'
  if (platform === 'instagram' && (text.match(/#[\p{L}\p{N}_]+/gu) || []).length > 30) return 'Instagram allows at most 30 hashtags.'
  return ''
}

/**
 * One request. `publishing` marks the call that makes the post public: only
 * there can a lost or failed answer leave us unsure whether it went out.
 */
async function request(platform, url, init, publishing) {
  let res
  try { res = await fetch(url, Object.assign({ signal: AbortSignal.timeout(TIMEOUT_MS) }, init)) } catch (e) {
    throw new PostError(`${NAMES[platform]} did not answer.`, publishing)
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new PostError(`${NAMES[platform]} refused the request (${res.status}).`, publishing && res.status >= 500)
  return { data, headers: res.headers }
}
const json = (body, headers) => ({ method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify(body) })
const bearer = token => ({ Authorization: `Bearer ${token}` })

/* Renewed tokens. X replaces its refresh token on every use, and LinkedIn may
 * send a new one, so the newest is kept in ODIPA's own table, encrypted.
 * Changing the app setting starts again from the new value. */
function tokenTable() {
  return TableClient.fromConnectionString(process.env.SUBSCRIBERS_TABLE_CONNECTION || process.env.AzureWebJobsStorage, 'subscribers')
}
const sha = s => crypto.createHash('sha256').update(String(s)).digest()
// The key is hashed with a different label from seedHash, so the hash stored
// next to the sealed token can never double as the key.
const sealKey = secret => sha(`odipa-social-token-key:${secret}`)

function seal(value, secret) {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', sealKey(secret), iv)
  const body = Buffer.concat([c.update(value, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}
function unseal(sealed, secret) {
  const b = Buffer.from(sealed, 'base64')
  const d = crypto.createDecipheriv('aes-256-gcm', sealKey(secret), b.subarray(0, 12))
  d.setAuthTag(b.subarray(12, 28))
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
}
async function readToken(name, seed, secret) {
  try {
    const e = await tokenTable().getEntity('socialtoken', name)
    if (e.seedHash === sha(seed).toString('hex')) return unseal(e.token, secret)
  } catch (e) { /* nothing saved yet, or it can no longer be read */ }
  return seed
}
async function writeToken(name, seed, secret, token) {
  await tokenTable().upsertEntity({
    partitionKey: 'socialtoken', rowKey: name,
    token: seal(token, secret), seedHash: sha(seed).toString('hex'), savedAt: new Date().toISOString(),
  }, 'Replace')
}

/** Links and hashtags have to be marked by byte position or Bluesky shows them as plain text. */
function blueskyFacets(text) {
  const facets = []
  const add = (start, value, feature) => {
    const byteStart = Buffer.byteLength(text.slice(0, start))
    facets.push({ index: { byteStart, byteEnd: byteStart + Buffer.byteLength(value) }, features: [feature] })
  }
  for (const m of text.matchAll(/https:\/\/\S+/g)) {
    const uri = m[0].replace(/[.,;:!?)\]]+$/, '')
    add(m.index, uri, { $type: 'app.bsky.richtext.facet#link', uri })
  }
  for (const m of text.matchAll(/(^|\s)#([\p{L}\p{N}_]+)/gu)) {
    add(m.index + m[1].length, `#${m[2]}`, { $type: 'app.bsky.richtext.facet#tag', tag: m[2] })
  }
  return facets
}

/** LinkedIn treats these characters as markup. A # that starts a hashtag is left alone. */
const linkedinEscape = text => String(text).replace(/[\\|{}@[\]()<>*_~]/g, '\\$&').replace(/#(?![\p{L}\p{N}])/gu, '\\#')

/**
 * A LinkedIn access token lasts 60 days, so a fresh one is made for each post
 * when the renewal settings are there. The refresh token itself still ends a
 * year after it was first made. A token pasted in by hand is the fallback.
 */
async function linkedinToken() {
  const manual = process.env.LINKEDIN_ACCESS_TOKEN
  if (!allSet(LINKEDIN_RENEWAL)) return manual
  const { LINKEDIN_CLIENT_ID: id, LINKEDIN_CLIENT_SECRET: secret, LINKEDIN_REFRESH_TOKEN: seed } = process.env
  const saved = await readToken('linkedin', seed, secret)
  let auth
  try {
    ({ data: auth } = await request('linkedin', 'https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: saved, client_id: id, client_secret: secret }).toString(),
    }))
    if (!auth.access_token) throw new PostError('LinkedIn sent no access token.')
  } catch (e) {
    if (manual) return manual
    throw new PostError(`LinkedIn would not renew the sign-in (${e.message}) Nothing was posted. Try again, and if it keeps failing make a new refresh token (see SOCIAL-POSTING.md).`)
  }
  if (auth.refresh_token && auth.refresh_token !== saved) {
    // The new access token still works if this save fails, so the post goes ahead.
    try { await writeToken('linkedin', seed, secret, auth.refresh_token) } catch (e) { /* use the saved one next time */ }
  }
  return auth.access_token
}

const posters = {
  async bluesky({ text, article }) {
    const host = 'https://bsky.social/xrpc'
    const { data: session } = await request('bluesky', `${host}/com.atproto.server.createSession`,
      json({ identifier: process.env.BLUESKY_HANDLE, password: process.env.BLUESKY_APP_PASSWORD }))
    const record = {
      $type: 'app.bsky.feed.post', text, createdAt: new Date().toISOString(), langs: ['en'], facets: blueskyFacets(text),
      embed: { $type: 'app.bsky.embed.external', external: { uri: article.url, title: article.title, description: article.summary } },
    }
    const { data } = await request('bluesky', `${host}/com.atproto.repo.createRecord`,
      json({ repo: session.did, collection: 'app.bsky.feed.post', record }, bearer(session.accessJwt)), true)
    return data.uri || ''
  },

  async linkedin({ text, article }) {
    const token = await linkedinToken()
    const { headers } = await request('linkedin', 'https://api.linkedin.com/rest/posts', json({
      author: `urn:li:organization:${process.env.LINKEDIN_ORG_ID}`,
      commentary: linkedinEscape(text),
      visibility: 'PUBLIC',
      distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
      content: { article: { source: article.url, title: article.title, description: article.summary } },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    }, Object.assign(bearer(token), {
      'X-Restli-Protocol-Version': '2.0.0',
      'Linkedin-Version': process.env.LINKEDIN_API_VERSION || '202611',
    })), true)
    return headers.get('x-restli-id') || ''
  },

  async x({ text }) {
    const { X_CLIENT_ID: id, X_CLIENT_SECRET: secret, X_REFRESH_TOKEN: seed } = process.env
    const saved = await readToken('x', seed, secret)
    const { data: auth } = await request('x', 'https://api.x.com/2/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}` },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: saved, client_id: id }).toString(),
    })
    // Save the replacement before posting. Losing it would lock the account out.
    if (auth.refresh_token) await writeToken('x', seed, secret, auth.refresh_token)
    const { data } = await request('x', 'https://api.x.com/2/tweets', json({ text }, bearer(auth.access_token)), true)
    return (data.data && data.data.id) || ''
  },

  async instagram({ text, imageUrl, wait = ms => new Promise(r => setTimeout(r, ms)) }) {
    const started = Date.now()
    const slow = 'Instagram took too long to prepare the picture. Nothing was posted. Try again.'
    // A system user token from Meta's Unified Login. It does not expire, so there is nothing to renew.
    const { INSTAGRAM_USER_ID: user, INSTAGRAM_ACCESS_TOKEN: token } = process.env
    const base = 'https://graph.facebook.com/v27.0'
    const { data: container } = await request('instagram', `${base}/${user}/media`, json({ image_url: imageUrl, caption: text }, bearer(token)))
    for (let i = 0; i < 4; i++) {
      if (Date.now() - started > PUBLISH_BY_MS) throw new PostError(slow)
      const { data } = await request('instagram', `${base}/${container.id}?fields=status_code`, { headers: bearer(token) })
      if (data.status_code === 'FINISHED') break
      if (data.status_code !== 'IN_PROGRESS' || i === 3) throw new PostError('Instagram could not prepare the picture. Nothing was posted. Try again.')
      await wait(2000)
    }
    if (Date.now() - started > PUBLISH_BY_MS) throw new PostError(slow)
    const { data } = await request('instagram', `${base}/${user}/media_publish`, json({ creation_id: container.id }, bearer(token)), true)
    return data.id || ''
  },
}

const post = (platform, input) => posters[platform](input)

module.exports = { PLATFORMS: Object.keys(NEEDS), NAMES, PostError, configured, textProblem, xLength, blueskyFacets, linkedinEscape, post }
