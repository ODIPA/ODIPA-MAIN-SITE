/**
 * Turn a Word file (.docx) into the plain article format the Articles tool
 * uses (## headings, blank lines between paragraphs, "1." and "-" lists,
 * [text](https://link) links). Nothing is installed for this: a .docx is a ZIP
 * file, and Node can read ZIP entries with its own zlib.
 *
 * The file is read in memory and thrown away. It is never stored or opened by
 * anything else. Sizes are capped before and after unzipping, so a small file
 * that unzips to something huge is refused.
 *
 * Returns { title, body, sources } or { error }.
 */
const zlib = require('zlib')

const MAX_FILE = 5 * 1024 * 1024
const MAX_PART = 8 * 1024 * 1024

/** Read the named entries out of a ZIP buffer. Returns { name: Buffer }. */
function unzip(buf, wanted) {
  const out = {}
  // The end of central directory record sits in the last 64 KB.
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('not a zip')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip')
    const method = buf.readUInt16LE(p + 10)
    const csize = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8')
    p += 46 + nameLen + extraLen + commentLen
    // Only the first copy of each wanted entry is read, so repeated entries cannot multiply the unzip work.
    if (!wanted.includes(name) || out[name]) continue
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new Error('bad zip')
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const data = buf.slice(start, start + csize)
    if (method === 0) out[name] = data.slice(0, MAX_PART)
    else if (method === 8) out[name] = zlib.inflateRawSync(data, { maxOutputLength: MAX_PART })
    else throw new Error('unsupported zip method')
  }
  return out
}

const decode = s => String(s)
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (m, h) => { const c = parseInt(h, 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : '' })
  .replace(/&#(\d+);/g, (m, d) => { const c = Number(d); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : '' })
  .replace(/&amp;/g, '&')

const attr = (xml, name) => { const m = new RegExp(`${name}="([^"]*)"`).exec(xml); return m ? decode(m[1]) : '' }

/** Text of the runs in a piece of paragraph XML. */
function runsText(xml) {
  let text = ''
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>/g
  let m
  while ((m = re.exec(xml))) text += m[1] !== undefined ? decode(m[1]) : ' '
  return text
}

/** External https links by relationship id. */
function readLinks(relsXml) {
  const links = {}
  const re = /<Relationship\b([^>]*)\/?>/g
  let m
  while ((m = re.exec(relsXml || ''))) {
    const id = attr(m[1], 'Id'), target = attr(m[1], 'Target')
    if (id && /^https:\/\/[^\s<>"']+$/i.test(target)) links[id] = target
  }
  return links
}

/** numId -> true when its first level is a numbered (not bullet) list. */
function readNumbering(xml) {
  const abstractFmt = {}
  const absRe = /<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g
  let m
  while ((m = absRe.exec(xml || ''))) {
    const lvl0 = /<w:lvl\b[^>]*w:ilvl="0"[^>]*>([\s\S]*?)<\/w:lvl>/.exec(m[2])
    const fmt = lvl0 ? (/<w:numFmt\b[^>]*w:val="([^"]*)"/.exec(lvl0[1]) || [])[1] : ''
    abstractFmt[m[1]] = fmt || 'bullet'
  }
  const numbered = {}
  const numRe = /<w:num\b[^>]*w:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/g
  while ((m = numRe.exec(xml || ''))) {
    const abs = (/<w:abstractNumId\b[^>]*w:val="(\d+)"/.exec(m[2]) || [])[1]
    numbered[m[1]] = !!abs && abstractFmt[abs] !== undefined && abstractFmt[abs] !== 'bullet' && abstractFmt[abs] !== 'none'
  }
  return numbered
}

/** One-line text: no line breaks, single spaces. */
const flat = s => String(s).replace(/\s+/g, ' ').trim()

function docToLines(docXml, links, numbering) {
  const lines = [] // { kind: 'title'|'h'|'p'|'ol'|'ul', text }
  const body = (/<w:body>([\s\S]*)<\/w:body>/.exec(docXml) || [])[1] || docXml
  const paraRe = /<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>|<w:p(?:\s[^>]*)?\/>/g
  let m
  while ((m = paraRe.exec(body))) {
    const xml = m[1] || ''
    const style = (/<w:pStyle\b[^>]*w:val="([^"]*)"/.exec(xml) || [])[1] || ''
    // Text, with external links turned into [text](link).
    let text = ''
    const partRe = /<w:hyperlink\b([^>]*)>([\s\S]*?)<\/w:hyperlink>/g
    let last = 0, h
    while ((h = partRe.exec(xml))) {
      text += runsText(xml.slice(last, h.index))
      const label = flat(runsText(h[2]))
      const href = links[attr(h[1], 'r:id')]
      text += href && label ? `[${label.replace(/[[\]]/g, '')}](${href})` : label
      last = h.index + h[0].length
    }
    text += runsText(xml.slice(last))
    text = flat(text)
    if (!text) { lines.push({ kind: 'blank' }); continue }
    if (/^title$/i.test(style)) { lines.push({ kind: 'title', text }); continue }
    if (/^(heading|subtitle)/i.test(style)) { lines.push({ kind: 'h', text: text.replace(/^#+\s*/, '') }); continue }
    const numId = (/<w:numId\b[^>]*w:val="(\d+)"/.exec(xml) || [])[1]
    if (numId && numId !== '0') { lines.push({ kind: numbering[numId] ? 'ol' : 'ul', text }); continue }
    lines.push({ kind: 'p', text })
  }
  return lines
}

/** A "Sources" or "References" section at the end becomes the sources field. */
function splitSources(lines) {
  const at = lines.findIndex(l => l.kind === 'h' && /^(sources|references|citations|further reading)\s*:?$/i.test(l.text))
  if (at < 0) return { lines, sources: '' }
  let end = lines.findIndex((l, i) => i > at && l.kind === 'h')
  if (end < 0) end = lines.length
  const sources = []
  for (const l of lines.slice(at + 1, end)) {
    if (!l.text) continue
    const md = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/.exec(l.text)
    const bare = /(https:\/\/[^\s<>"')\]]+)/.exec(l.text)
    const url = md ? md[2] : bare ? bare[1] : ''
    if (!url) continue
    let label = l.text.replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '$1').replace(url, '').replace(/[\s|,.:;-]+$/, '').replace(/^\d+[.)]\s*/, '').trim()
    if (!label) label = url.replace(/^https:\/\//, '').split('/')[0]
    sources.push(`${label.replace(/\|/g, '/')} | ${url}`)
  }
  return { lines: lines.slice(0, at).concat(lines.slice(end)), sources: sources.join('\n') }
}

function linesToBody(lines) {
  const out = []
  let n = 0, prev = ''
  for (const l of lines) {
    if (l.kind === 'blank' || l.kind === 'title') { continue }
    const inList = l.kind === 'ol' || l.kind === 'ul'
    if (inList && prev === l.kind) {
      out.push(l.kind === 'ol' ? `${++n}. ${l.text}` : `- ${l.text}`)
    } else {
      if (out.length) out.push('')
      n = 0
      if (l.kind === 'h') out.push(`## ${l.text}`)
      else if (l.kind === 'ol') out.push(`${++n}. ${l.text}`)
      else if (l.kind === 'ul') out.push(`- ${l.text}`)
      else out.push(l.text)
    }
    prev = l.kind
  }
  return out.join('\n')
}

/**
 * @param {string} b64  the file as base64, with or without a data: prefix
 */
function docxToArticle(b64) {
  const data = typeof b64 === 'string' ? b64.replace(/^data:[^,]*,/, '') : ''
  if (!data) return { error: 'The file was empty.' }
  if (data.length > Math.ceil(MAX_FILE * 4 / 3) + 8) return { error: 'The file is larger than 5 MB. Paste the text instead.' }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data)) return { error: 'The file could not be read.' }
  const buf = Buffer.from(data, 'base64')
  if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50 || !buf.includes('word/document.xml')) {
    return { error: 'That is not a Word (.docx) file. Save it as .docx, or paste the text instead.' }
  }
  let parts
  try {
    parts = unzip(buf, ['word/document.xml', 'word/_rels/document.xml.rels', 'word/numbering.xml'])
  } catch (e) {
    return { error: 'The Word file could not be read. Paste the text instead.' }
  }
  if (!parts['word/document.xml']) return { error: 'The Word file could not be read. Paste the text instead.' }
  const lines = docToLines(parts['word/document.xml'].toString('utf8'),
    readLinks(parts['word/_rels/document.xml.rels'] && parts['word/_rels/document.xml.rels'].toString('utf8')),
    readNumbering(parts['word/numbering.xml'] && parts['word/numbering.xml'].toString('utf8')))
  // The title is the paragraph styled Title, or else a heading that opens the document.
  let titleLine = lines.find(l => l.kind === 'title') || null
  const first = lines.find(l => l.kind !== 'blank')
  if (!titleLine && first && first.kind === 'h') { titleLine = first; first.kind = 'blank' }
  const split = splitSources(lines)
  return { title: titleLine ? titleLine.text.slice(0, 160) : '', body: linesToBody(split.lines).slice(0, 20000), sources: split.sources.slice(0, 3000) }
}

module.exports = { docxToArticle, unzip }
