/**
 * Volunteer article submissions, /api/submissions
 *
 * Only for people signed in with an ODIPA Microsoft account (see
 * _shared/volunteerAuth.js). Each person sees and changes only their own
 * pieces, plus pieces an admin assigned to them as second reviewer.
 *
 *   GET                                     my submissions and my review assignments
 *   POST { action: 'convert', file }        a Word (.docx) file as base64, returned as
 *                                           article text for the form. Nothing is stored.
 *   POST { action: 'submit', title, summary, author, body, sources, topic, kind }
 *   POST { action: 'resubmit', slug, ...same fields }   only while Submitted or Changes requested
 *   POST { action: 'second-review', slug, decision: 'approve' | 'changes', note }
 *
 * kind is article, research-brief, privacy-digest, special-investigation,
 * annual-report or other. A submission is saved in the Submissions Pipeline. Nothing
 * here publishes or emails anyone. Author emails wait for an admin to press Send.
 */
const { respond } = require('../_shared/mailer')
const { volunteerFromRequest } = require('../_shared/volunteerAuth')
const { docxToArticle } = require('../_shared/docxText')
const A = require('../_shared/articles')
const S = require('../_shared/submissions')
const store = require('../_shared/submissionStore')

function reply(context, status, body) {
  respond(context, status, body)
  context.res.headers['Cache-Control'] = 'no-store'
}

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  const who = volunteerFromRequest(req)
  if (who.error) return reply(context, who.status, { error: who.error })
  const me = who.email

  try {
    if (req.method === 'GET') {
      const all = await S.listSubmissions()
      return reply(context, 200, {
        me: { email: me, name: who.name },
        topics: S.TOPICS,
        kinds: S.KINDS.map(k => ({ value: k.value, label: k.label })),
        submissions: all.filter(e => e.submittedBy === me).map(S.toVolunteer),
        assigned: all.filter(e => e.reviewer === me && e.submittedBy !== me && e.review !== 'handed-off').map(S.toReviewer),
      })
    }
    if (req.method !== 'POST') return reply(context, 405, { error: 'Method not allowed' })

    const b = req.body || {}
    const action = String(b.action || '')

    if (action === 'convert') {
      const out = docxToArticle(b.file)
      if (out.error) return reply(context, 400, { error: out.error })
      return reply(context, 200, out)
    }

    if (action === 'submit' || action === 'resubmit') {
      const v = S.validateSubmission(b)
      if (v.error) return reply(context, 400, { error: v.error })
      const now = new Date().toISOString()

      if (action === 'submit') {
        const open = (await S.listSubmissions()).filter(e => e.submittedBy === me && e.review !== 'handed-off' && e.review !== 'approved')
        if (open.length >= S.MAX_OPEN_PER_PERSON) return reply(context, 429, { error: `You have ${open.length} writeups waiting already. Please wait for some to be reviewed first.` })
        const base = A.slugify(v.value.title) || 'article'
        const stem = base.slice(0, 55).replace(/-+$/, '') || 'article'
        // Insert-only, so a second writer with the same title gets the next free slug instead of merging into the first row.
        let slug = base
        for (let n = 2; n < 50; n++) {
          const row = Object.assign({}, v.value, { rowKey: slug, submittedBy: me, submittedAt: now, version: 1, reviewedVersion: 0, reviewAttempts: 0, reviewer: '', reviewerDecision: '' })
          const fields = Object.assign({}, v.value, { submittedBy: me, submittedAt: now, version: 1, reviewedVersion: 0, reviewAttempts: 0, reviewer: '', reviewerDecision: '', reviewerNote: '' },
            S.statusPatch(row, 'submitted', { by: me }))
          if (await store.create(slug, fields)) return reply(context, 200, { ok: true, slug, review: 'submitted' })
          slug = `${stem}-${n}`
        }
        return reply(context, 409, { error: 'Please give your writeup a more specific title.' })
      }

      const ent = await store.get(String(b.slug || ''))
      if (!ent || ent.submittedBy !== me) return reply(context, 404, { error: 'Article not found' })
      if (!S.toVolunteer(ent).canEdit) return reply(context, 409, { error: 'This article is with the editors now, so it cannot be changed here. Reply to their email if something needs fixing.' })
      const version = Number(ent.version || 1) + 1
      const fields = Object.assign({}, v.value, { version, reviewAttempts: 0, reviewerDecision: '', reviewerNote: '', revisedBody: '', revisedSources: '', revisedChanges: '', revisedEdits: '[]', revisedSharedAt: '' },
        S.statusPatch(Object.assign({}, ent, v.value), 'submitted', { by: me }))
      await store.save(ent.rowKey, fields)
      return reply(context, 200, { ok: true, slug: ent.rowKey, review: 'submitted' })
    }

    if (action === 'second-review') {
      const ent = await store.get(String(b.slug || ''))
      if (!ent || ent.reviewer !== me || ent.submittedBy === me) return reply(context, 404, { error: 'Article not found' })
      if (!S.toReviewer(ent).canDecide) return reply(context, 409, { error: 'This article has moved on, so a review can no longer be recorded.' })
      const decision = b.decision === 'approve' ? 'approved' : b.decision === 'changes' ? 'changes' : ''
      if (!decision) return reply(context, 400, { error: 'Choose approve or request changes.' })
      const note = String(b.note || '').slice(0, 3000)
      if (decision === 'changes' && !note.trim()) return reply(context, 400, { error: 'Say what should change.' })
      await store.patch(ent.rowKey, { reviewerDecision: decision, reviewerNote: note, reviewerAt: new Date().toISOString() })
      return reply(context, 200, { ok: true })
    }

    return reply(context, 400, { error: 'Unknown action' })
  } catch (err) {
    context.log.error('submissions error:', err.message)
    return reply(context, 500, { error: 'Submissions are unavailable right now. Please try again later.' })
  }
}
