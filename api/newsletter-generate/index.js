/**
 * ODIPA Newsletter Generate, POST /api/newsletter-generate
 * Admin-only. Requires header x-admin-key matching NEWSLETTER_ADMIN_KEY.
 * Body: { section: 'breaches' | 'laws' | 'tips', month, extraNotes? }
 * Researches ONE digest section per call using the Anthropic API with web
 * search. Single-section calls stay well under the Static Web Apps
 * 45 second limit. The dashboard fires the three sections in parallel.
 * Nothing is ever sent automatically, a human reviews in the composer.
 */
const { isAdminRequest } = require('../_shared/adminAuth')
const { respond, clean } = require('../_shared/mailer')

const SECTIONS = {
  breaches: {
    ask: '2 to 3 significant data breaches or exposures from roughly the past month. Each item must include the source URL.',
    label: 'Breach Alerts',
  },
  laws: {
    ask: '2 to 3 new or advancing privacy laws or regulations, state, federal, or international. Each item must include the source URL.',
    label: 'New Privacy Laws',
  },
  tips: {
    ask: '2 to 3 practical data protection tips for consumers or small organizations, tied to current events where natural. Tips may omit the url.',
    label: 'Practical Tips',
  },
  toolpicks: {
    ask: 'Pick the 2 or 3 ODIPA tools most relevant to this issue and write why each helps.',
    label: 'Tools That Help',
  },
}

// A reply with no usable JSON. Log why, so a cut off reply can be told apart from a
// badly shaped one. The text is drafted from the public digest, never subscriber data.
function noJson(context, section, data, text) {
  context.log.error(`newsletter-generate: ${section} bad format, stop_reason: ${data.stop_reason}, start: ${text.slice(0, 200)}`)
  const why = data.stop_reason === 'max_tokens'
    ? 'Generation ran out of room. Try again.'
    : `Generation returned an unexpected format (stop reason: ${data.stop_reason || 'unknown'}). Try again.`
  return respond(context, 502, { error: why })
}

// The tools the model may recommend, read from the shared directory data so a tool
// approved today is eligible tonight. Approved tools only, never community projects,
// since ODIPA does not recommend tools it has not reviewed. The model gets name,
// tagline, and link, nothing more, and may only copy them verbatim.
const TOOLS = require('../_shared/tools.json')
const TOOL_CATALOG = TOOLS.approved
  .filter(t => t.status !== 'needs-help')
  .map(t => ({ name: t.name, tagline: t.tagline, url: t.github }))

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  if (req.method !== 'POST') return respond(context, 405, { error: 'Method not allowed' })
  try {
    if (!isAdminRequest(req)) {
      return respond(context, 401, { error: 'Unauthorized' })
    }
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) return respond(context, 400, { error: 'ANTHROPIC_API_KEY is not configured in app settings.' })

    const body = req.body || {}
    const section = SECTIONS[String(body.section || '')]
    if (!section && String(body.section) !== 'social') {
      return respond(context, 400, { error: 'section must be breaches, laws, tips, toolpicks, or social.' })
    }
    const month = clean(body.month, 40) || new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' })
    const extraNotes = clean(body.extraNotes, 1000)
    const isToolPicks = String(body.section) === 'toolpicks'
    const newsContext = clean(body.context, 3000)

    if (String(body.section) === 'social') {
      const system = [
        'You write social media posts announcing an issue of the ODIPA Privacy Monthly Digest, the newsletter of a California 501(c)(3) digital privacy education nonprofit.',
        'Base the posts ONLY on the issue content provided. Never invent items, numbers, or claims.',
        'Voice: plain, direct, founder written, no marketing hype.',
        'Hard rules: never use em dashes anywhere. Do not use colons inside sentences.',
        'Both posts must include the link https://www.odipa.org/newsletter',
        'End your reply with ONLY a JSON object, no markdown fences: {"linkedin":"","short":""}',
        'linkedin: 120 to 200 words. Open with a hook from the strongest item, give 2 or 3 highlights as short lines, close with an invitation to read and subscribe, then 3 to 5 relevant hashtags.',
        'short: a single post under 240 characters including the link, for X, Bluesky, and Mastodon. Structure, pick ONLY the single strongest item, open with it as a hook (a striking number or surprising fact works best), add one line on why it matters to a normal person, then the link written as https://www.odipa.org/newsletter so it works everywhere. End with 1 or 2 topical hashtags such as #privacy or #databreach, chosen to match the item, still within the character limit. Never list multiple items, never write a summary of the whole issue. It should make someone stop scrolling, not inform them of everything.',
      ].join(' ')
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5',
          max_tokens: 2500,
          system,
          messages: [{ role: 'user', content: `Issue content for ${month}.\n${newsContext || 'General privacy digest.'}` }],
        }),
      })
      if (!res.ok) return respond(context, 502, { error: `Generation failed (${res.status}).` })
      const data = await res.json()
      const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n')
      const cleaned = text.replace(/```json|```/g, '').replace(/<\/?cite[^>]*>/g, '')
      const s = cleaned.indexOf('{'); const e = cleaned.lastIndexOf('}')
      if (s < 0 || e <= s) return noJson(context, 'social', data, cleaned)
      let posts
      try { posts = JSON.parse(cleaned.slice(s, e + 1)) } catch (err2) {
        return respond(context, 502, { error: 'Generated JSON could not be parsed. Try again.' })
      }
      return respond(context, 200, {
        section: 'social', month,
        linkedin: String(posts.linkedin || '').slice(0, 3000),
        short: String(posts.short || '').slice(0, 500),
      })
    }

    if (isToolPicks) {
      const catalogText = TOOL_CATALOG.map(t => `${t.name} :: ${t.tagline} :: ${t.url}`).join('\n')
      const system = [
        'You recommend ODIPA open source privacy tools inside the ODIPA Privacy Monthly Digest.',
        'You may ONLY recommend tools from the catalog below, copied exactly, name and url verbatim. Never invent, rename, or modify a tool.',
        'Pick the 2 or 3 tools most relevant to this month\'s news items. For each, write two sentences on why it helps a consumer or small organization given that news.',
        'Hard rules: never use em dashes anywhere. Do not use colons inside sentences.',
        'End your reply with ONLY a JSON array, no markdown fences: [{"title":"tool name from catalog","summary":"","url":"url from catalog"}]',
        'Catalog, one tool per line, name :: tagline :: url',
        catalogText,
      ].join('\n')
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5',
          max_tokens: 2500,
          system,
          messages: [{ role: 'user', content: `This month's news items.\n${newsContext || 'General privacy awareness, no specific items.'}\nPick the most relevant tools.` }],
        }),
      })
      if (!res.ok) return respond(context, 502, { error: `Generation failed (${res.status}).` })
      const data = await res.json()
      const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n')
      const cleaned = text.replace(/```json|```/g, '').replace(/<\/?cite[^>]*>/g, '')
      const s = cleaned.indexOf('['); const e = cleaned.lastIndexOf(']')
      if (s < 0 || e <= s) return noJson(context, 'toolpicks', data, cleaned)
      let items
      try { items = JSON.parse(cleaned.slice(s, e + 1)) } catch (err2) {
        return respond(context, 502, { error: 'Generated JSON could not be parsed. Try again.' })
      }
      // Enforce the catalog server side. Anything not matching a real tool is dropped.
      const byName = new Map(TOOL_CATALOG.map(t => [t.name.toLowerCase(), t]))
      const norm = (Array.isArray(items) ? items : []).map(i => {
        const t = byName.get(String(i.title || '').toLowerCase().trim())
        if (!t) return null
        return { title: t.name, summary: clean(i.summary, 600), url: t.url }
      }).filter(i => i && i.summary)
      return respond(context, 200, { section: 'toolpicks', month, items: norm })
    }

    const system = [
      `You research one section, ${section.label}, of the ODIPA Privacy Monthly Digest, the email newsletter of a California 501(c)(3) digital privacy education nonprofit.`,
      'Use web search, at most 3 searches, to find real, recent, verifiable items. Every item must come from an actual source found in search. Never invent a breach, law, statistic, or date. If search yields fewer solid items than asked, return fewer.',
      'Voice: plain, direct, practical, for consumers and small organizations who are not experts.',
      'Hard rules: never use em dashes anywhere. Do not use colons inside sentences. Two to three sentences per summary.',
      'End your reply with ONLY a JSON array, no markdown fences, in exactly this shape:',
      '[{"title":"","summary":"","url":""}]',
      `Items wanted: ${section.ask}`,
    ].join(' ')

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5',
        max_tokens: 4000,
        system,
        messages: [{ role: 'user', content: `Research the ${section.label} section for the ${month} issue. Prefer items whose events are dated within ${month}. If the month is young or fewer than two qualifying items exist, use the most recent items from the past six weeks instead, and state each item's date plainly in its summary. Never include anything older than six weeks. Return fewer items rather than inventing or padding, but never return an empty list when relevant recent items exist.${extraNotes ? ` Editor notes. ${extraNotes}` : ''}` }],
        tools: [{ type: 'web_search_20250305', name: 'web_search' }],
      }),
    })
    if (!res.ok) {
      const errText = await res.text()
      context.log.error('Anthropic API error:', res.status, errText.slice(0, 300))
      return respond(context, 502, { error: `Generation failed (${res.status}).` })
    }
    const data = await res.json()
    const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n')
    const cleaned = text.replace(/```json|```/g, '').replace(/<\/?cite[^>]*>/g, '')
    const truncated = data.stop_reason === 'max_tokens'
    const start = cleaned.indexOf('[')
    if (start < 0) {
      return respond(context, 502, { error: truncated ? 'Generation ran out of room before the items. Try again.' : 'Generation returned an unexpected format. Try again.' })
    }
    const end = cleaned.lastIndexOf(']')

    let items = null
    if (end > start) {
      try { items = JSON.parse(cleaned.slice(start, end + 1)) } catch (e) { items = null }
    }
    if (!items) {
      // Salvage complete objects from a truncated or malformed array
      const lastObj = cleaned.lastIndexOf('}')
      if (lastObj > start) {
        try { items = JSON.parse(cleaned.slice(start, lastObj + 1) + ']') } catch (e) { items = null }
      }
    }
    if (!items) {
      return respond(context, 502, { error: truncated ? 'Generation ran out of room mid list. Try again.' : 'Generated JSON could not be parsed. Try again.' })
    }
    if (truncated) context.log.warn(`newsletter-generate: ${body.section} hit max_tokens, salvaged ${Array.isArray(items) ? items.length : 0} items`)
    const norm = (Array.isArray(items) ? items : []).map(i => ({
      title: clean(i.title, 200), summary: clean(i.summary, 600), url: clean(i.url, 500),
    })).filter(i => i.title && i.summary)

    return respond(context, 200, { section: String(body.section), month, items: norm })
  } catch (err) {
    context.log.error('newsletter-generate error:', err.message)
    return respond(context, 500, { error: 'Generation failed' })
  }
}
