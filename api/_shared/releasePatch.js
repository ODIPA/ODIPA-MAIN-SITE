/**
 * Builds the patch that adds an approved research publication to
 * data/research-releases.ts. It reads the current file from the public repo and
 * returns a unified diff for `git apply`. Nothing is pushed or published here:
 * the patch goes to the odipapatches folder and becomes a pull request.
 */
const A = require('./articles')
const S = require('./submissions')

const PATH = 'data/research-releases.ts'
const RAW = `https://raw.githubusercontent.com/ODIPA/ODIPA-MAIN-SITE/main/${PATH}`
const START = 'export const releases: ResearchRelease[] = ['
const EM_DASH = String.fromCharCode(0x2014)

const oneLine = s => String(s).replace(/\s+/g, ' ').trim()

/** Plain text for the page, with any [label](url) moved to the section's links. */
function plain(text, links) {
  return oneLine(String(text).replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (m, label, href) => {
    if (!links.some(l => l.href === href)) links.push({ label, href })
    return label
  }))
}

/** ## headings start sections, blank lines split paragraphs, each list item is its own paragraph. */
function toSections(body) {
  const sections = []
  let cur = { heading: 'Overview', paragraphs: [], links: [] }, buf = []
  const flush = () => { if (buf.length) { cur.paragraphs.push(plain(buf.join(' '), cur.links)); buf = [] } }
  const close = () => { flush(); if (cur.paragraphs.length) sections.push(cur.links.length ? cur : { heading: cur.heading, paragraphs: cur.paragraphs }) }
  for (const line of String(body).replace(/\r/g, '').split('\n')) {
    const h = /^\s*#{2,}\s+(.*)$/.exec(line)
    if (h) { close(); cur = { heading: oneLine(h[1]), paragraphs: [], links: [] }; continue }
    if (!line.trim()) { flush(); continue }
    const item = /^\s*(?:[-*]|\d+[.)])\s+(.*)$/.exec(line)
    if (item) { flush(); cur.paragraphs.push(plain(item[1], cur.links)); continue }
    buf.push(line.trim())
  }
  close()
  return sections
}

function slugFor(e, type, date, current) {
  const words = A.slugify(e.title).split('-').filter(w => w && !['the', 'a', 'an', 'of', 'and', 'to', 'in', 'on', 'for'].includes(w))
  const base = type === 'Privacy Digest' ? `privacy-digest-${date.slice(0, 7)}` : (words.slice(0, 6).join('-') || 'research-release')
  const taken = s => current.includes(`"slug": "${s}"`) || current.includes(`slug: '${s}'`)
  let slug = base
  for (let n = 2; taken(slug); n++) slug = `${base}-${n}`
  return slug
}

/** Returns { filename, text } or { error }. */
async function releasePatch(e, today) {
  const res = await fetch(RAW, { signal: AbortSignal.timeout(10000) })
  if (!res.ok) return { error: 'The current research releases file could not be read. Try again shortly.' }
  const current = await res.text()
  const lines = current.split('\n')
  const at = lines.indexOf(START)
  if (at < 0 || lines.length < at + 3) return { error: 'The research releases file has changed shape, so no patch was made. Add the entry by hand.' }
  const type = S.kindOf(e.kind).label
  const date = today || new Date().toISOString().slice(0, 10)
  const sources = A.parseSources(e.sources).filter(x => !/^suggested source/i.test(x.label)).map(x => ({ label: x.label, href: x.href }))
  const entry = { slug: slugFor(e, type, date, current), title: oneLine(e.title), type, date, author: oneLine(e.author), summary: oneLine(e.summary), sections: toSections(e.body), sources }
  const json = JSON.stringify(entry, null, 2)
  if (json.includes(EM_DASH)) return { error: 'The text still has em dashes. Ask the author to remove them, then approve again.' }
  if (!entry.sections.length) return { error: 'No text was found to publish.' }
  const added = `${json},`.split('\n').map(l => `+  ${l}`)
  // Two lines of context before the insert and one after it.
  const hunk = [`@@ -${at + 1},3 +${at + 1},${added.length + 3} @@`, ` ${lines[at]}`, ` ${lines[at + 1]}`, ...added, ` ${lines[at + 2]}`]
  const text = [`diff --git a/${PATH} b/${PATH}`, `--- a/${PATH}`, `+++ b/${PATH}`, ...hunk].join('\n') + '\n'
  return { filename: `add-research-release-${entry.slug}.patch`, text }
}

module.exports = { releasePatch, toSections }
