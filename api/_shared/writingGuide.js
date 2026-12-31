/**
 * The writing guide writers see on the submit page, used again by the first
 * review so both ask for the same things. The text is in writing-guide.json.
 */
const GUIDE = require('./writing-guide.json')

const wordCount = body => String(body || '')
  .replace(/\]\([^)]*\)/g, ']')
  .replace(/https?:\/\/\S+/g, ' ')
  .split(/\s+/).filter(w => /[A-Za-z0-9]/.test(w)).length

const forKind = kind => {
  const k = String(kind || 'article')
  return Object.prototype.hasOwnProperty.call(GUIDE.kinds, k) ? GUIDE.kinds[k] : null
}

/** A note when the piece is well outside the length for its type, else an empty string. */
function lengthNote(fields) {
  const g = forKind(fields.kind)
  if (!g || !g.max) return ''
  const n = wordCount(fields.body)
  const range = `The guide asks for ${g.min} to ${g.max} words.`
  if (n > g.max * 1.1) return `This is about ${n} words and too long. ${range}`
  if (n < g.min * 0.75) return `This is about ${n} words and very short. ${range}`
  return ''
}

/** The guide as one instruction for the model. */
function guideInstruction(fields) {
  const g = forKind(fields.kind)
  const rules = [...GUIDE.all, ...(g ? g.rules : [])].join(' ')
  const length = g && g.max ? ` Length for this type is ${g.min} to ${g.max} words, and this one is about ${wordCount(fields.body)} words.` : ''
  return `Writing guide the author was given. ${rules}${length} If the piece is too long or repeats itself, add one change that names what to cut or merge. If an incident or example has no source, add a change to source it or remove it.`
}

module.exports = { wordCount, lengthNote, guideInstruction }
