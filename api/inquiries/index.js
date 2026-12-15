/**
 * GET /api/inquiries, admin list for the review inbox.
 * Requires header x-admin-key matching NEWSLETTER_ADMIN_KEY.
 * ?status=drafted,needs-attention,acked (comma list, default all active)
 * Board applications also carry their review (see _shared/boardReview.js).
 */
const { isAdminRequest } = require('../_shared/adminAuth')
const { respond } = require('../_shared/mailer')
const { listInquiries } = require('../_shared/inquiries')
const { parseReview, applicationGaps, readyProblem } = require('../_shared/boardReview')

module.exports = async function (context, req) {
  if (req.method === 'OPTIONS') return respond(context, 200, {})
  if (!isAdminRequest(req))
    return respond(context, 401, { error: 'Unauthorized' })

  try {
    const raw = (req.query.status || 'acked,drafted,needs-attention,sent,ready-call,meeting').split(',').map(s => s.trim()).filter(Boolean)
    const rows = await listInquiries(raw)
    rows.sort((a, b) => (a.rowKey < b.rowKey ? -1 : 1)) // inverted-ts ids: newest first
    respond(context, 200, {
      inquiries: rows.map(r => {
        const board = r.topic === 'board' ? parseReview(r.boardReview) : null
        return {
          id: r.rowKey, topic: r.topic, name: r.name, email: r.email,
          organization: r.organization, message: r.message, routedTo: r.routedTo,
          status: r.status, receivedAt: Number(r.receivedAt) || 0,
          draftSubject: r.draftSubject || '', draftBody: r.draftBody || '',
          draftReason: r.draftReason || '', draftedAt: Number(r.draftedAt) || 0,
          prepSheetAt: Number(r.prepSheetAt) || 0,
          resume: r.resumeBlob ? { name: r.resumeName || 'resume' } : null, // the stored name is never sent
          sentAt: Number(r.sentAt) || 0, handledAt: Number(r.handledAt) || 0,
          boardReview: board ? {
            ...board,
            savedAt: Number(r.boardReviewAt) || 0,
            gaps: applicationGaps(r.message, board),
            problem: readyProblem(board),
          } : null,
        }
      }),
    })
  } catch (err) {
    context.log.error('Inquiries list error:', err.message)
    respond(context, 500, { error: 'Failed to list inquiries' })
  }
}
