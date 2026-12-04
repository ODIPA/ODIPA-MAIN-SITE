/**
 * ODIPA Articles Daily, POST /api/articles-daily
 * Admin-only (x-admin-key). Called once a day by .github/workflows/articles-daily.yml.
 * Two steps, because Static Web Apps cuts a request off after 45 seconds:
 *   { step: 'research' }          finds one current consumer privacy story with web
 *                                 search and returns a short brief (facts and sources).
 *   { step: 'write', brief }      writes the article from that brief only, with no
 *                                 search, and saves it as a DRAFT in the Articles admin.
 * Nothing is ever published or emailed here. An editor reviews the draft at
 * /admin/articles, fixes it, uses "Draft social posts", and clicks Publish.
 */
const { isAdminRequest } = require('../_shared/adminAuth')
const { respond } = require('../_shared/mailer')
const A = require('../_shared/articles')

const MODEL = () => process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5'
// Never use the em dash in anything ODIPA publishes, whatever the model returns.
// Spaces and tabs only, so a dash at a line end never joins two paragraphs.
const EM_DASH = new RegExp('[ \\t]*' + String.fromCharCode(0x2014) + '[ \\t]*', 'g')
const noDash = s => String(s || '').replace(EM_DASH, ', ')
const oneLine = (s, max) => noDash(String(s || '')).replace(/\s+/g, ' ').trim().slice(0, max)

async function ask(apiKey, body) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(Object.assign({ model: MODEL() }, body)),
  })
  if (!res.ok) { const e = new Error(`model ${res.status}`); e.status = res.status; throw e }
  const data = await res.json()
  // With web search the text arrives in several blocks split around citations.
  // Join them as is: a newline added here could land inside a JSON string.
  return (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('')
    .replace(/```json|```/g, '').replace(/<\/?cite[^>]*>/g, '')
}

function parseObject(text) {
  const s = text.indexOf('{'), e = text.lastIndexOf('}')
  if (s < 0 || e <= s) return null
  try { return JSON.parse(text.slice(s, e + 1)) } catch (err) { return null }
}

/** Keep the brief small and safe: plain strings and https links only. */
function cleanBrief(b) {
  const x = b || {}
  const facts = (Array.isArray(x.facts) ? x.facts : []).map(f => oneLine(f, 400)).filter(Boolean).slice(0, 12)
  const sources = (Array.isArray(x.sources) ? x.sources : [])
    .map(s => ({ label: oneLine(s && s.label, 200), url: A.safeUrl(s && s.url) }))
    .filter(s => s.label && s.url).slice(0, 6)
  return { topic: oneLine(x.topic, 200), angle: oneLine(x.angle, 400), facts, sources }
}

async function research(apiKey) {
  const existing = (await A.listArticles()).map(e => e.title).slice(0, 40)
  const system = [
    'You find the single best topic for one short daily article from ODIPA, a California 501(c)(3) digital privacy education nonprofit that writes for ordinary people, not experts.',
    'Use web search, at most 3 searches, to find ONE real consumer privacy story from the past 3 days. Good topics are a viral privacy rumor worth fact checking, a data breach people can act on, a new phone or app privacy setting, a scam, or a new privacy law that changes what people can do. Prefer stories where a reader can take a concrete step.',
    'Every fact must come from a real page you found. Never invent a fact, number, date, quote or link. If a claim is disputed or unconfirmed, say so in the fact itself.',
    `Do not pick a topic already covered by these ODIPA articles. ${existing.join(' | ') || 'None yet.'}`,
    'Hard rules. Never use em dashes. Do not use colons inside sentences.',
    'End your reply with ONLY a JSON object, no markdown fences, in exactly this shape.',
    '{"topic":"","angle":"one sentence on what ordinary readers need to know","facts":["6 to 10 short, specific, sourced facts"],"sources":[{"label":"Publisher, what it covers","url":"https://..."}]}',
    'Give 2 to 5 sources, preferring the company, government or original reporting over aggregators.',
  ].join(' ')
  const text = await ask(apiKey, {
    max_tokens: 3000, system,
    messages: [{ role: 'user', content: 'Find today\'s topic and return the brief.' }],
    tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
  })
  const brief = cleanBrief(parseObject(text))
  if (!brief.topic || brief.facts.length < 3 || brief.sources.length < 1) return null
  return brief
}

async function write(apiKey, brief) {
  const system = [
    'You write one short article for ODIPA, a California 501(c)(3) digital privacy education nonprofit, for ordinary readers.',
    'Use ONLY the facts in the brief. Never add a fact, number, law, date or claim that is not in it, and never add advice that the facts do not support. If the brief says something is disputed or unconfirmed, say so.',
    'Voice. Plain, direct, calm. Short sentences and everyday words. No jargon, no hype, no scare tactics.',
    'Hard rules. Never use em dashes. Do not use colons inside sentences. Use "##" for headings, a blank line between paragraphs, "1." for numbered steps and "-" for bullets. The only link style is [text](https://url), and only for links in the brief.',
    'Structure. Open with two short paragraphs that say what happened and why a normal person should care. Then 2 to 4 "##" sections. If readers can act, include a short numbered list of steps. Close with a short section on what to remember. Between 450 and 700 words in total.',
    'End your reply with ONLY a JSON object, no markdown fences. {"title":"under 90 characters","summary":"one or two sentences under 300 characters","body":"the article text"}',
  ].join(' ')
  const text = await ask(apiKey, {
    max_tokens: 3500, system,
    messages: [{ role: 'user', content: JSON.stringify({ topic: brief.topic, angle: brief.angle, facts: brief.facts, sources: brief.sources }) }],
  })
  const out = parseObject(text)
  if (!out) return null
  const fields = {
    title: oneLine(out.title, A.LIMITS.title),
    summary: oneLine(out.summary, A.LIMITS.summary),
    body: noDash(out.body).slice(0, A.LIMITS.body),
    author: oneLine(process.env.ARTICLES_DAILY_AUTHOR || 'ODIPA Team', A.LIMITS.author),
    sources: brief.sources.map(s => `${s.label} | ${s.url}`).join('\n').slice(0, A.LIMITS.sources),
  }
  return fields.title && fields.body ? fields : null
}

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  if (req.method !== 'POST') return respond(context, 405, { error: 'Method not allowed' })
  try {
    if (!isAdminRequest(req)) return respond(context, 401, { error: 'Unauthorized' })
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) return respond(context, 400, { error: 'ANTHROPIC_API_KEY is not configured in app settings.' })
    const b = req.body || {}

    if (b.step === 'research') {
      const brief = await research(apiKey)
      if (!brief) return respond(context, 502, { error: 'No usable topic was found. Try again.' })
      return respond(context, 200, { brief })
    }

    if (b.step === 'write') {
      const brief = cleanBrief(b.brief)
      if (!brief.topic || brief.facts.length < 3 || brief.sources.length < 1) return respond(context, 400, { error: 'The brief is missing its topic, facts or sources.' })
      const fields = await write(apiKey, brief)
      if (!fields) return respond(context, 502, { error: 'The article could not be written. Try again.' })
      const v = A.validateFields(fields)
      if (v.error) return respond(context, 502, { error: v.error })
      const base = A.slugify(v.value.title) || 'article'
      const stem = base.slice(0, 55).replace(/-+$/, '') || 'article'
      let slug = base
      for (let n = 2; await A.getArticle(slug); n++) slug = `${stem}-${n}`
      await A.saveArticle(slug, v.value)
      return respond(context, 200, { ok: true, slug, status: 'draft', problems: A.publishProblems(v.value) })
    }

    return respond(context, 400, { error: 'Unknown step' })
  } catch (err) {
    context.log.error('articles-daily error:', err.message)
    return respond(context, 502, { error: 'Generation failed' })
  }
}
