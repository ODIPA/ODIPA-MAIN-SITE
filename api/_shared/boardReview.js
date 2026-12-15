/**
 * Board application review, done by hand before any call is booked.
 *
 * A board application lands on the inquiry board flagged for a personal reply.
 * Before a call can be booked, the admin fills in this review on the card:
 * a fixed checklist, free notes, and a decision. Only a finished review with
 * the decision "Ready for a call" moves the card to the Ready for call column,
 * and only a card in that state can be moved to Meeting scheduled.
 *
 * Nothing here calls a model or sends an email. The review is stored as JSON
 * on the inquiry entity (boardReview), with the time it was last saved.
 */

/** The checklist. Every item needs an answer before the review is finished. */
const CHECKS = [
  { id: 'identity',    label: 'Identity checked',        hint: 'Name, email and LinkedIn match the same real person.' },
  { id: 'cv',          label: 'CV or resume received',   hint: 'The form does not collect one, so ask for it by email.' },
  { id: 'seat',        label: 'Fit for the seat',        hint: 'Their background matches the seat they applied for.' },
  { id: 'experience',  label: 'Experience confirmed',    hint: 'The experience they describe is backed by the CV or LinkedIn.' },
  { id: 'commitment',  label: 'Time commitment fits',    hint: 'They can give the time an unpaid board seat needs.' },
  { id: 'conflicts',   label: 'Conflicts reviewed',      hint: 'No conflict of interest, or one that can be managed and is written down.' },
  { id: 'references',  label: 'References checked',      hint: 'References given, and contacted if needed.' },
]

/** Answers for each checklist item. */
const ANSWERS = [
  { value: 'ok',      label: 'Checked, fine' },
  { value: 'concern', label: 'Concern' },
  { value: 'missing', label: 'Missing, asked for it' },
  { value: 'na',      label: 'Not needed' },
]

/** Overall decisions. Only 'ready' lets a call be booked. */
const DECISIONS = [
  { value: '',        label: 'Not decided' },
  { value: 'ready',   label: 'Ready for a call' },
  { value: 'hold',    label: 'On hold' },
  { value: 'decline', label: 'Decline' },
]

const CHECK_IDS = new Set(CHECKS.map(c => c.id))
const ANSWER_VALUES = new Set(ANSWERS.map(a => a.value))
const DECISION_VALUES = new Set(DECISIONS.map(d => d.value))

const text = (v, max) => String(v == null ? '' : v).replace(/\u0000/g, '').trim().slice(0, max)

/**
 * Cleans a review sent by the dashboard. Unknown items, answers and decisions
 * are dropped, so only the fixed checklist is ever stored.
 */
function normalizeReview(input) {
  const src = input && typeof input === 'object' ? input : {}
  const checks = {}
  const notes = {}
  const srcChecks = src.checks && typeof src.checks === 'object' ? src.checks : {}
  const srcNotes = src.checkNotes && typeof src.checkNotes === 'object' ? src.checkNotes : {}
  for (const id of CHECK_IDS) {
    const a = String(srcChecks[id] || '')
    if (ANSWER_VALUES.has(a)) checks[id] = a
    const n = text(srcNotes[id], 500)
    if (n) notes[id] = n
  }
  const decision = DECISION_VALUES.has(String(src.decision || '')) ? String(src.decision || '') : ''
  return { checks, checkNotes: notes, notes: text(src.notes, 4000), decision }
}

/** Reads the stored review, or an empty one. Never throws. */
function parseReview(stored) {
  if (!stored) return normalizeReview({})
  try { return normalizeReview(JSON.parse(stored)) } catch { return normalizeReview({}) }
}

/** Checklist items that still have no answer. */
function unanswered(review) {
  return CHECKS.filter(c => !review.checks[c.id]).map(c => c.id)
}

/** Items marked as a concern or missing. */
function openIssues(review) {
  return CHECKS.filter(c => review.checks[c.id] === 'concern' || review.checks[c.id] === 'missing').map(c => c.id)
}

/**
 * Why the review is not finished yet, or '' when it is. A review is finished
 * only when every item is answered, nothing is still marked missing, any
 * concern has a note, and the decision is Ready for a call.
 */
function readyProblem(review) {
  const left = unanswered(review)
  if (left.length) return `Answer every checklist item first (${left.length} left).`
  const missing = CHECKS.filter(c => review.checks[c.id] === 'missing')
  if (missing.length) return `Still missing: ${missing.map(c => c.label.toLowerCase()).join(', ')}.`
  const silent = CHECKS.filter(c => review.checks[c.id] === 'concern' && !review.checkNotes[c.id])
  if (silent.length) return `Add a note for each concern: ${silent.map(c => c.label.toLowerCase()).join(', ')}.`
  if (review.decision !== 'ready') return 'Set the decision to Ready for a call.'
  return ''
}

const isReady = review => readyProblem(review) === ''

/**
 * Pulls the board form's answers back out of the stored message (the form
 * saves them as "Label: value" lines) and lists what the applicant left out.
 * The form never collects a CV, so that is always listed until the review
 * marks it received.
 */
function applicationGaps(message, review) {
  const have = new Set()
  for (const line of String(message || '').split('\n')) {
    const m = /^([^:]{1,40}):\s*\S/.exec(line)
    if (m) have.add(m[1].trim().toLowerCase())
  }
  const wanted = [
    ['linkedin', 'LinkedIn profile'],
    ['current role', 'Current role'],
    ['relevant experience', 'Relevant experience'],
    ['time commitment', 'Time commitment'],
    ['conflicts', 'Conflicts of interest answer'],
    ['references', 'References'],
  ]
  const gaps = wanted.filter(([k]) => !have.has(k)).map(([, label]) => label)
  const cv = review && review.checks ? review.checks.cv : ''
  if (cv !== 'ok' && cv !== 'na') gaps.unshift('CV or resume (the form does not ask for one)')
  return gaps
}

module.exports = {
  CHECKS, ANSWERS, DECISIONS,
  normalizeReview, parseReview, unanswered, openIssues, readyProblem, isReady, applicationGaps,
}
