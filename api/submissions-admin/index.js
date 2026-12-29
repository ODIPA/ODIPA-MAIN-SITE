/**
 * Submissions Pipeline, /api/submissions-admin
 * Admin-only (x-admin-key), used by the Submissions Pipeline admin page.
 *
 *   GET                                       every submission, newest first
 *   { action: 'set-status', slug, status, subject?, body? }
 *       status is in-review, changes-requested or approved. Adds an unsent
 *       author email for the new status (subject and body if given, else the
 *       standard text). Published is set by publishing in the Articles tool.
 *   { action: 'assign-reviewer', slug, email }   '' removes the second reviewer
 *   { action: 'send-email', slug, id, subject, body }
 *       sends one waiting author email, with the admin's edits. This is the
 *       only place a submission email is sent, and only on this explicit call.
 *   { action: 'discard-email', slug, id }
 *   { action: 'draft-email', slug, template?, subject?, body? }
 *       adds an unsent clarification email to the author, or with template
 *       'published' the "it is live" email once handed off. With no text it is
 *       built from the review's questions for the author. Nothing is sent.
 *   { action: 'share-revised', slug }
 *       shows the revised draft to the author on their page and adds an unsent
 *       email that points them to it. No file is ever attached to an email.
 *   { action: 'move-to-page', slug, id }
 *       turns the numbered list in an email already sent into questions and changes on the writer's page,
 *       with a notice email drafted for you to send.
 *   { action: 'message', slug, text }
 *       a free message to the writer. It shows on their page only when its notice email is sent.
 *   { action: 'hand-to-writer', slug, text, approve? }
 *       posts a message on the writer's page, moves it to changes requested (or to
 *       approved when approve is true) and sends the writer one short notice.
 *       No author email is drafted.
 *   { action: 'delete-submission', slug, confirm: true }
 *       removes a submission for good (duplicates, tests). A draft article made by hand-off stays.
 *   { action: 'export', slug }
 *       returns the writeup as a markdown file for the research intake task.
 *   { action: 'hand-off', slug }
 *       approved only. An Article becomes a draft in the Articles Dashboard.
 *       Any other type is marked handed off to the research release process.
 */
const { isAdminRequest } = require('../_shared/adminAuth')
const { respond, sendHtmlEmail } = require('../_shared/mailer')
const { allowedDomain } = require('../_shared/volunteerAuth')
const A = require('../_shared/articles')
const S = require('../_shared/submissions')
const store = require('../_shared/submissionStore')
const { releasePatch } = require('../_shared/releasePatch')
const { notifyWriter } = require('../_shared/submissionNotify')
const { analyze } = require('../_shared/suggestion')

// An editor's message can carry every change from a review, so it may be longer than a writer's answer.
const MAX_NOTE = 6000

const FROM = {
  'in-review': ['submitted', 'changes-requested', 'approved'],
  'changes-requested': ['submitted', 'in-review', 'approved'],
  approved: ['submitted', 'in-review', 'changes-requested'],
}

module.exports = async function handler(context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  if (req.method !== 'POST' && req.method !== 'GET') return respond(context, 405, { error: 'Method not allowed' })
  if (!isAdminRequest(req)) return respond(context, 401, { error: 'Unauthorized' })
  if (req.method === 'GET') {
    try {
      const all = await S.listSubmissions()
      return respond(context, 200, { submissions: all.map(S.adminFields), kinds: S.KINDS.map(k => ({ value: k.value, label: k.label })) })
    } catch (err) {
      context.log.error('submissions-admin list error:', err.message)
      return respond(context, 500, { error: 'Could not load submissions' })
    }
  }

  try {
    const b = req.body || {}
    const action = String(b.action || '')
    const ent = await store.get(String(b.slug || ''))
    if (!ent || !S.isSubmission(ent)) return respond(context, 404, { error: 'Submission not found' })

    if (action === 'set-status') {
      const status = String(b.status || '')
      if (!FROM[status]) return respond(context, 400, { error: 'That status cannot be set here.' })
      if (ent.review === 'handed-off') return respond(context, 409, { error: 'This one is already handed off.' })
      if (!FROM[status].includes(ent.review)) return respond(context, 409, { error: `It cannot move from ${S.LABELS[ent.review] || ent.review} to ${S.LABELS[status]}.` })
      if (status === 'approved' && ent.reviewer && ent.reviewerDecision !== 'approved') {
        return respond(context, 409, { error: `The second reviewer (${ent.reviewer}) has not approved it yet. Wait for them, or remove them as reviewer.` })
      }
      const opts = { by: 'admin' }
      if (b.subject && b.body) { opts.subject = String(b.subject); opts.body = String(b.body) }
      // The feedback drafted by the review already says this, so do not add a second email.
      const drafted = S.parseList(ent.emails).some(m => m.status === 'feedback' && !m.sentAt && !m.discardedAt)
      if (drafted && !opts.body && ((status === 'approved' && ent.recommendation === 'approve') || (status === 'changes-requested' && ent.recommendation === 'request-changes'))) opts.noEmail = true
      await store.patch(ent.rowKey, S.statusPatch(ent, status, opts))
      return respond(context, 200, { ok: true, review: status })
    }

    if (action === 'assign-reviewer') {
      const email = String(b.email || '').trim().toLowerCase()
      if (email) {
        const domain = allowedDomain()
        if (!/^[^\s@]+@[^\s@]+$/.test(email) || !email.endsWith('@' + domain)) return respond(context, 400, { error: `Use the reviewer's ${domain} address.` })
        if (email === ent.submittedBy) return respond(context, 400, { error: 'The author cannot be the second reviewer.' })
      }
      await store.patch(ent.rowKey, { reviewer: email, reviewerDecision: '', reviewerNote: '', reviewerAt: '' })
      return respond(context, 200, { ok: true, reviewer: email })
    }

    if (action === 'send-email' || action === 'discard-email') {
      const emails = S.parseList(ent.emails)
      const m = emails.find(x => x.id === String(b.id || ''))
      if (!m) return respond(context, 404, { error: 'Email not found' })
      if (m.sentAt) return respond(context, 409, { error: 'Already sent' })
      if (action === 'discard-email') {
        m.discardedAt = new Date().toISOString()
        // A message that was never sent is dropped with its notice.
        if (Array.isArray(m.msgIds) && m.msgIds.length) await store.patch(ent.rowKey, { thread: S.packThread(S.threadList(ent).filter(t => !m.msgIds.includes(t.id))) })
      } else {
        if (m.status === 'feedback' && ent.recommendation === 'approve' && ent.review !== 'approved' && ent.review !== 'handed-off') {
          return respond(context, 409, { error: 'This draft tells the writer it is approved. Move it to Approved first, or discard the draft.' })
        }
        const subject = String(b.subject || m.subject).replace(/\s+/g, ' ').trim().slice(0, 200)
        // Every email tells the writer to use their page. Add the line when an admin's own wording left it out.
        const body = S.withPageNotice(String(b.body || m.body).slice(0, 4000))
        if (!subject || !body.trim()) return respond(context, 400, { error: 'The email needs a subject and a message.' })
        if (body.includes('[add the link]')) return respond(context, 400, { error: 'Add the link to the live page before you send this email.' })
        const team = (process.env.SUBMISSIONS_REPLY_TO || 'info@odipa.org').trim()
        const copyTo = (process.env.EMAIL_COPY_TO || team).trim()
        await sendHtmlEmail({
          to: ent.submittedBy,
          bcc: copyTo.toLowerCase() === 'off' ? undefined : copyTo,
          replyTo: team,
          subject,
          html: S.emailHtml(body, team),
          plainText: `${body}\n\nReplies reach our team at ${team}.`,
        })
        Object.assign(m, { subject, body, sentAt: new Date().toISOString(), discardedAt: '' })
        // Sending the notice is what puts a message on the writer's page.
        if (Array.isArray(m.msgIds) && m.msgIds.length) {
          await store.patch(ent.rowKey, { thread: S.packThread(S.threadList(ent).map(t => (m.msgIds.includes(t.id) ? Object.assign(t, { unsent: false, at: m.sentAt }) : t))) })
        }
        // Sending the questions email is what puts the questions on the writer's page.
        if (Array.isArray(m.qids) && m.qids.length) {
          const qa = S.qaList(ent)
          for (const q of qa) if (m.qids.includes(q.id) && !q.askedAt) q.askedAt = m.sentAt
          const patch = { qa: S.packQa(qa) }
          // Asking for a change puts the piece in the writer's hands.
          if (qa.some(q => m.qids.includes(q.id) && q.type === 'change') && (ent.review === 'in-review' || ent.review === 'submitted')) Object.assign(patch, S.statusPatch(ent, 'changes-requested', { by: 'admin', noEmail: true }))
          await store.patch(ent.rowKey, patch)
        }
      }
      await store.patch(ent.rowKey, { emails: S.packEmails(emails) })
      return respond(context, 200, { ok: true })
    }

    if (action === 'draft-email') {
      // Questions can be asked until it is handed off. The "it is live" email can be drafted only after.
      const which = b.template === 'published' ? 'published' : 'clarification'
      if (which === 'clarification' && ent.review === 'handed-off') return respond(context, 409, { error: 'This one is already handed off.' })
      if (which === 'published' && ent.review !== 'handed-off') return respond(context, 409, { error: 'Hand it off first.' })
      // Questions to ask: everything not yet put to the writer, from the review or added by hand.
      const qa = S.qaList(ent)
      let qids = []
      if (which === 'clarification') {
        const have = new Set(qa.map(q => q.text))
        for (const t of S.parseList(ent.authorQuestions)) if (!have.has(t)) qa.push({ id: S.newId(), type: 'question', text: t, source: 'review', askedAt: '', answer: '', answeredAt: '', resolvedAt: '' })
        for (const t of S.parseList(ent.authorChanges)) if (!have.has(t)) qa.push({ id: S.newId(), type: 'change', text: t, source: 'review', askedAt: '', answer: '', answeredAt: '', resolvedAt: '' })
        qids = qa.filter(q => !q.askedAt).map(q => q.id)
      }
      const picked = qa.filter(q => qids.includes(q.id))
      const tpl = S.emailTemplate(which, Object.assign({}, ent, { questions: picked.filter(q => q.type === 'question').map(q => q.text), changes: picked.filter(q => q.type === 'change').map(q => q.text) }))
      const subject = String(b.subject || tpl.subject).replace(/\s+/g, ' ').trim().slice(0, 200)
      const body = String(b.body || tpl.body).slice(0, 4000)
      const emails = S.parseList(ent.emails)
      emails.push({ id: S.newId(), status: which, subject, body, createdAt: new Date().toISOString(), sentAt: '', discardedAt: '', qids })
      await store.patch(ent.rowKey, { emails: S.packEmails(emails), qa: S.packQa(qa) })
      return respond(context, 200, { ok: true })
    }

    if (action === 'move-to-page') {
      // For a request email sent before requests were kept on the page: turn its numbered list into items.
      if (ent.review === 'handed-off') return respond(context, 409, { error: 'This one is already handed off.' })
      const mail = S.parseList(ent.emails).find(x => x.id === String(b.id || ''))
      if (!mail || !mail.sentAt) return respond(context, 404, { error: 'Sent email not found' })
      const found = S.itemsFromEmail(mail.body)
      if (!found.length) return respond(context, 409, { error: 'No numbered list was found in that email.' })
      const qa = S.qaList(ent)
      const added = []
      for (const it of found) {
        if (qa.some(q => q.text === it.text)) continue
        const id = S.newId()
        qa.push({ id, type: it.type, text: it.text, source: 'email', askedAt: '', answer: '', answeredAt: '', resolvedAt: '' })
        added.push({ id, ...it })
      }
      if (!added.length) return respond(context, 409, { error: 'Those are already on the page.' })
      const tpl = S.emailTemplate('clarification', Object.assign({}, ent, { questions: added.filter(x => x.type === 'question').map(x => x.text), changes: added.filter(x => x.type === 'change').map(x => x.text) }))
      const emails = S.parseList(ent.emails)
      emails.push({ id: S.newId(), status: 'clarification', subject: tpl.subject, body: tpl.body, createdAt: new Date().toISOString(), sentAt: '', discardedAt: '', qids: added.map(x => x.id) })
      await store.patch(ent.rowKey, { qa: S.packQa(qa), emails: S.packEmails(emails) })
      return respond(context, 200, { ok: true, moved: added.length })
    }

    if (action === 'message') {
      // Posting is sending: it shows on the writer's page at once, and they get a short notice by email.
      if (ent.review === 'handed-off') return respond(context, 409, { error: 'This one is already handed off.' })
      const text = S.trim(b.text, MAX_NOTE)
      if (!text) return respond(context, 400, { error: 'Type the message first.' })
      const thread = S.threadList(ent)
      thread.push({ id: S.newId(), at: new Date().toISOString(), by: 'admin', kind: 'message', audience: 'all', text })
      await store.patch(ent.rowKey, { thread: S.packThread(thread) })
      const notified = await notifyWriter(context, ent)
      return respond(context, 200, { ok: true, notified })
    }

    if (action === 'hand-to-writer') {
      // One press: the message shows on the writer's page, the piece becomes their turn, and they get one short notice.
      const to = b.approve === true ? 'approved' : 'changes-requested'
      if (!FROM[to].includes(ent.review)) return respond(context, 409, { error: `It cannot move from ${S.LABELS[ent.review] || ent.review} to ${S.LABELS[to]}.` })
      if (to === 'approved' && ent.reviewer && ent.reviewerDecision !== 'approved') {
        return respond(context, 409, { error: `The second reviewer (${ent.reviewer}) has not approved it yet. Wait for them, or remove them as reviewer.` })
      }
      const text = S.trim(b.text, MAX_NOTE)
      if (!text) return respond(context, 400, { error: 'Type the message first.' })
      const thread = S.threadList(ent)
      thread.push({ id: S.newId(), at: new Date().toISOString(), by: 'admin', kind: 'message', audience: 'all', text })
      const patch = Object.assign({ thread: S.packThread(thread) }, S.statusPatch(ent, to, { by: 'admin', noEmail: true }))
      // The message replaces a waiting recommendation. Drafted emails are left for the editor.
      const sug = S.parseObject(ent.suggestion)
      if (sug && sug.status === 'pending') patch.suggestion = JSON.stringify(Object.assign(sug, { status: 'done', appliedAt: new Date().toISOString() }))
      await store.patch(ent.rowKey, patch)
      const notified = await notifyWriter(context, ent)
      return respond(context, 200, { ok: true, review: to, notified })
    }

    if (action === 'apply-suggestion' || action === 'dismiss-suggestion') {
      const sug = S.parseObject(ent.suggestion)
      if (!sug || sug.status !== 'pending') return respond(context, 409, { error: 'There is no recommendation waiting.' })
      if (action === 'dismiss-suggestion') {
        await store.patch(ent.rowKey, { suggestion: JSON.stringify(Object.assign(sug, { status: 'dismissed' })) })
        return respond(context, 200, { ok: true })
      }
      if (ent.review === 'handed-off') return respond(context, 409, { error: 'This one is already handed off.' })
      const now = new Date().toISOString()
      const replyText = S.trim(b.reply !== undefined ? b.reply : sug.reply, S.MAX_ANSWER)
      const qa = S.qaList(ent)
      const thread = S.threadList(ent)
      // Requests the response settles are closed, and anything new is put to the writer.
      for (const it of sug.items || []) {
        const q = qa.find(x => x.id === it.id)
        if (q && it.status === 'addressed' && q.answer && !q.resolvedAt) q.resolvedAt = now
      }
      const added = []
      for (const it of sug.newItems || []) {
        if (qa.some(q => q.text === it.text && !q.resolvedAt)) continue
        qa.push({ id: S.newId(), type: it.type === 'change' ? 'change' : 'question', text: it.text, source: 'suggestion', askedAt: now, answer: '', answeredAt: '', resolvedAt: '' })
        added.push(it)
      }
      if (replyText) thread.push({ id: S.newId(), at: now, by: 'admin', kind: 'message', audience: 'all', text: replyText })
      // Then the piece moves the way the recommendation says.
      let patch = { qa: S.packQa(qa), thread: S.packThread(thread), suggestion: JSON.stringify(Object.assign(sug, { status: 'done', appliedAt: now })) }
      const to = sug.action === 'approve' ? 'approved' : sug.action === 'move-on' ? 'in-review' : (added.some(x => x.type === 'change') ? 'changes-requested' : '')
      if (to && to !== ent.review && FROM[to] && FROM[to].includes(ent.review)) {
        if (to === 'approved' && ent.reviewer && ent.reviewerDecision !== 'approved') {
          return respond(context, 409, { error: `The second reviewer (${ent.reviewer}) has not approved it yet. Wait for them, or remove them as reviewer.` })
        }
        patch = Object.assign(patch, S.statusPatch(ent, to, { by: 'admin', noEmail: true }))
      }
      await store.patch(ent.rowKey, patch)
      const notified = replyText || added.length ? await notifyWriter(context, ent) : false
      return respond(context, 200, { ok: true, review: patch.review || ent.review, added: added.length, notified })
    }

    if (action === 'analyze') {
      const fresh = await analyze(ent, 'message', 20000)
      if (!fresh) return respond(context, 503, { error: 'The recommendation could not be made just now. Try again in a moment.' })
      await store.patch(ent.rowKey, { suggestion: JSON.stringify(fresh), analysisPending: '' })
      return respond(context, 200, { ok: true })
    }

    if (action === 'delete-submission') {
      if (b.confirm !== true) return respond(context, 400, { error: 'Confirm the delete.' })
      await store.del(ent.rowKey)
      return respond(context, 200, { ok: true })
    }

    if (action === 'add-question' || action === 'remove-question' || action === 'resolve-question') {
      const qa = S.qaList(ent)
      const now = new Date().toISOString()
      if (action === 'add-question') {
        const text = S.trim(b.text, 500)
        if (!text) return respond(context, 400, { error: 'Type the question.' })
        qa.push({ id: S.newId(), type: b.type === 'change' ? 'change' : 'question', text, source: 'admin', askedAt: '', answer: '', answeredAt: '', resolvedAt: '' })
        await store.patch(ent.rowKey, { qa: S.packQa(qa) })
        return respond(context, 200, { ok: true })
      }
      const q = qa.find(x => x.id === String(b.id || ''))
      if (!q) return respond(context, 404, { error: 'Question not found' })
      if (action === 'remove-question') {
        if (q.askedAt) return respond(context, 409, { error: 'The writer has already been asked this one. Mark it resolved instead.' })
        await store.patch(ent.rowKey, { qa: S.packQa(qa.filter(x => x !== q)) })
        return respond(context, 200, { ok: true })
      }
      q.resolvedAt = now
      const thread = S.threadList(ent)
      thread.push({ id: S.newId(), at: now, by: 'admin', kind: 'resolved', audience: 'all', text: `Resolved: ${q.text}` })
      await store.patch(ent.rowKey, { qa: S.packQa(qa), thread: S.packThread(thread) })
      return respond(context, 200, { ok: true })
    }

    if (action === 'share-revised') {
      if (!ent.revisedBody) return respond(context, 409, { error: 'There is no revised draft. The automatic review makes one only when it fixes something.' })
      if (ent.review === 'handed-off' || ent.review === 'approved') return respond(context, 409, { error: 'It is past the stage where the author revises it.' })
      const now = new Date().toISOString()
      const tpl = S.emailTemplate('revised-draft', ent)
      const emails = S.parseList(ent.emails)
      emails.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, status: 'revised-draft', subject: tpl.subject, body: tpl.body, createdAt: now, sentAt: '', discardedAt: '' })
      // Moves to Changes requested so the author can load it and send a new version. The email waits for Send.
      const patch = ent.review === 'changes-requested' ? {} : S.statusPatch(ent, 'changes-requested', { by: 'admin', noEmail: true })
      await store.patch(ent.rowKey, Object.assign(patch, { revisedSharedAt: now, emails: S.packEmails(emails) }))
      return respond(context, 200, { ok: true })
    }

    if (action === 'release-patch') {
      if (!S.isResearch(ent)) return respond(context, 409, { error: 'Only research publications get a release patch. An Article becomes a draft in the Articles Dashboard.' })
      if (ent.review !== 'approved' && ent.review !== 'handed-off') return respond(context, 409, { error: 'Approve it first.' })
      const out = await releasePatch(ent)
      if (out.error) return respond(context, 409, { error: out.error })
      return respond(context, 200, { ok: true, filename: out.filename, text: out.text })
    }

    if (action === 'export') {
      if (ent.review !== 'in-review' && ent.review !== 'approved') return respond(context, 409, { error: 'Export it once the automatic review is done (In review or Approved).' })
      const file = S.exportMarkdown(ent)
      await store.patch(ent.rowKey, { exportedAt: new Date().toISOString() })
      return respond(context, 200, { ok: true, filename: file.filename, text: file.text })
    }

    if (action === 'hand-off') {
      if (ent.review !== 'approved') return respond(context, 409, { error: 'Only an approved writeup can be handed off.' })
      if (ent.reviewer && ent.reviewerDecision !== 'approved') return respond(context, 409, { error: `The second reviewer (${ent.reviewer}) has not approved it yet.` })
      const now = new Date().toISOString()
      const patch = { handedOffAt: now }
      let draftSlug = ''
      if (S.kindOf(ent.kind).value === 'article') {
        const problems = A.publishProblems(ent)
        if (problems.length) return respond(context, 400, { error: 'The article is not ready to be an Articles Dashboard draft.', problems })
        const base = A.slugify(ent.title) || 'article'
        const stem = base.slice(0, 55).replace(/-+$/, '') || 'article'
        draftSlug = base
        for (let n = 2; await A.getArticle(draftSlug); n++) draftSlug = `${stem}-${n}`
        await A.saveArticle(draftSlug, { title: ent.title, summary: ent.summary, author: ent.author, body: ent.body, sources: ent.sources })
        patch.handedOffSlug = draftSlug
      }
      Object.assign(patch, S.statusPatch(ent, 'handed-off', { by: 'admin', noEmail: true }))
      await store.patch(ent.rowKey, patch)
      return respond(context, 200, { ok: true, draftSlug })
    }

    return respond(context, 400, { error: 'Unknown action' })
  } catch (err) {
    context.log.error('submissions-admin error:', err.message)
    return respond(context, 500, { error: err.code === 'EMAIL_NOT_SENT' ? 'The email was not sent. Try again later.' : 'Action failed' })
  }
}
