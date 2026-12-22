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
 *   POST { action: 'resubmit', slug, ...same fields }   only while Submitted or Changes requested, or In review with a change request not yet resolved
 *   POST { action: 'submit', ... , allowDuplicate: true }   files it even though the writer already sent the same title
 *   POST { action: 'answer', slug, answers: [{ id, text, done }] }   answers to questions, and changes marked done
 *   POST { action: 'message', slug, text }   a free message to the team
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
const { notifyTeam } = require('../_shared/submissionNotify')
const { analyze } = require('../_shared/suggestion')

/**
 * After a writer responds: re-read the response against what was asked, save the suggestion
 * for the editor, and tell the team. If the check cannot run now, the card is marked and the
 * hourly job tries again. The writer is never shown the suggestion.
 */
async function afterResponse(context, slug, trigger, headline, detail) {
  // The writer's response is already saved, so a failure here must not turn their send into an error.
  let sug = null
  try {
    const fresh = await store.get(slug)
    if (fresh) sug = await analyze(fresh, trigger, 18000)
    await store.patch(slug, sug ? { suggestion: JSON.stringify(sug), analysisPending: '' } : { analysisPending: new Date().toISOString() })
  } catch (e) {
    context.log.warn(`Recommendation step failed for ${slug}: ${e.message}`)
  }
  const next = sug ? `Suggested next step: ${sug.action === 'approve' ? 'approve it' : sug.action === 'move-on' ? 'read what they sent and move on' : 'follow up with the writer'}.\n${sug.summary}\n\n` : 'A recommendation is not ready yet. It will be added to the card.\n\n'
  await notifyTeam(context, slug, headline, `${detail}\n\n${next}Open https://www.odipa.org/admin/submissions/`)
}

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
        const mine = (await S.listSubmissions()).filter(e => e.submittedBy === me)
        // The same title from the same writer is almost always a second copy, so ask before filing it.
        // Letters and numbers in any script count, so titles in other alphabets are not all treated as the same.
        const norm = t => String(t || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
        const key = norm(v.value.title)
        const twin = key ? mine.find(e => norm(e.title) === key) : undefined
        if (twin && b.allowDuplicate !== true) {
          return reply(context, 409, { error: `You already sent a writeup called "${twin.title}".`, duplicate: { slug: twin.rowKey, title: twin.title, review: twin.review, reviewLabel: S.LABELS[twin.review] || twin.review, canEdit: S.toVolunteer(twin).canEdit } })
        }
        const open = mine.filter(e => e.review !== 'handed-off' && e.review !== 'approved')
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
      // The writer's note on what changed goes in the conversation, so the team sees it beside the questions.
      const thread = S.threadList(ent)
      thread.push({ id: S.newId(), at: now, by: 'author', kind: 'version', audience: 'all', text: `Sent version ${version}${S.trim(b.note, 600) ? `: ${S.trim(b.note, 600)}` : ''}` })
      const fields = Object.assign({}, v.value, { version, reviewAttempts: 0, reviewerDecision: '', reviewerNote: '', revisedBody: '', revisedSources: '', revisedChanges: '', revisedEdits: '[]', revisedSharedAt: '', thread: S.packThread(thread) },
        S.statusPatch(Object.assign({}, ent, v.value), 'submitted', { by: me }))
      await store.save(ent.rowKey, fields)
      return reply(context, 200, { ok: true, slug: ent.rowKey, review: 'submitted' })
    }

    if (action === 'answer') {
      const ent = await store.get(String(b.slug || ''))
      if (!ent || ent.submittedBy !== me) return reply(context, 404, { error: 'Writeup not found' })
      if (ent.review === 'handed-off') return reply(context, 409, { error: 'This one is finished, so it cannot take more answers.' })
      const qa = S.qaList(ent)
      const thread = S.threadList(ent)
      const now = new Date().toISOString()
      const given = (Array.isArray(b.answers) ? b.answers : []).slice(0, 40)
      const taken = []
      let unchanged = false
      for (const a of given) {
        const q = qa.find(x => x.id === String(a && a.id))
        // A change request is answered by marking it done, with an optional note.
        const text = q && q.type === 'change' ? (a && a.done === true ? (S.trim(a.text, S.MAX_ANSWER) || 'Done') : '') : S.trim(a && a.text, S.MAX_ANSWER)
        if (!q || !q.askedAt || q.resolvedAt || !text) continue
        if (q.answer === text) { unchanged = true; continue }
        q.answer = text; q.answeredAt = now
        thread.push({ id: S.newId(), at: now, by: 'author', kind: 'answer', audience: 'all', ref: q.id, text: q.type === 'change' ? `Change made: ${q.text}${text === 'Done' ? '' : `\n${text}`}` : `${q.text}\n${text}` })
        taken.push({ q: q.text, a: text })
      }
      if (!taken.length) return reply(context, 400, { error: unchanged ? 'Your answers are already saved. Change one if you want to send an update.' : 'Type an answer to at least one open question, or tick a change you made.' })
      await store.patch(ent.rowKey, { qa: S.packQa(qa), thread: S.packThread(thread), reminderDraftedAt: '' })
      await afterResponse(context, ent.rowKey, 'answer', `Writer answered: ${ent.title}`, [`${ent.author} responded on "${ent.title}".`, '', ...taken.map((t, n) => `${n + 1}. ${t.q}\n   ${t.a}`)].join('\n'))
      return reply(context, 200, { ok: true, answered: taken.length })
    }

    if (action === 'message') {
      const ent = await store.get(String(b.slug || ''))
      if (!ent || ent.submittedBy !== me) return reply(context, 404, { error: 'Writeup not found' })
      if (ent.review === 'handed-off') return reply(context, 409, { error: 'This one is finished. Email us if you need anything.' })
      const text = S.trim(b.text, S.MAX_ANSWER)
      if (!text) return reply(context, 400, { error: 'Type your message first.' })
      const thread = S.threadList(ent)
      // One message every 30 seconds per writeup, so the team inbox cannot be flooded.
      const lastMine = thread.filter(t => t.kind === 'message' && t.by === 'author').pop()
      if (lastMine && Date.now() - Date.parse(lastMine.at) < 30000) return reply(context, 429, { error: 'Please wait a moment before sending another message.' })
      thread.push({ id: S.newId(), at: new Date().toISOString(), by: 'author', kind: 'message', audience: 'all', text })
      await store.patch(ent.rowKey, { thread: S.packThread(thread) })
      await afterResponse(context, ent.rowKey, 'message', `Message from the writer: ${ent.title}`, `${ent.author} sent a message about "${ent.title}".\n\n${text}`)
      return reply(context, 200, { ok: true })
    }

    if (action === 'second-review') {
      const ent = await store.get(String(b.slug || ''))
      if (!ent || ent.reviewer !== me || ent.submittedBy === me) return reply(context, 404, { error: 'Article not found' })
      if (!S.toReviewer(ent).canDecide) return reply(context, 409, { error: 'This article has moved on, so a review can no longer be recorded.' })
      const decision = b.decision === 'approve' ? 'approved' : b.decision === 'changes' ? 'changes' : ''
      if (!decision) return reply(context, 400, { error: 'Choose approve or request changes.' })
      const note = String(b.note || '').slice(0, 3000)
      if (decision === 'changes' && !note.trim()) return reply(context, 400, { error: 'Say what should change.' })
      const when = new Date().toISOString()
      const thread = S.threadList(ent)
      thread.push({ id: S.newId(), at: when, by: 'reviewer', kind: 'note', audience: 'team', text: `Second reviewer ${decision === 'approved' ? 'approved it' : 'asked for changes'}${note.trim() ? `: ${note.trim().slice(0, 600)}` : ''}` })
      await store.patch(ent.rowKey, { reviewerDecision: decision, reviewerNote: note, reviewerAt: when, thread: S.packThread(thread) })
      await notifyTeam(context, ent.rowKey, `Second review: ${ent.title}`, `${decision === 'approved' ? 'The second reviewer approved' : 'The second reviewer asked for changes on'} "${ent.title}".${note.trim() ? `\n\n${note.trim()}` : ''}\n\nOpen https://www.odipa.org/admin/submissions/`)
      return reply(context, 200, { ok: true })
    }

    return reply(context, 400, { error: 'Unknown action' })
  } catch (err) {
    context.log.error('submissions error:', err.message)
    return reply(context, 500, { error: 'Submissions are unavailable right now. Please try again later.' })
  }
}
