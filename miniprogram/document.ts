// Convert untrusted document fragments to native text runs, images and table
// cells. Never expose source HTML, event handlers or CSS to the renderer.
type Run = { text: string; style: string; link: number }
type Cell = { runs: Run[]; span: number; header: boolean; align: string }
export type DocumentBlock =
  | { kind: 'text'; runs: Run[]; align: string; heading: boolean; icon?: string; iconLink?: number }
  | { kind: 'image'; image: number; alt: string; width: number; link: number }
  | { kind: 'table'; rows: Cell[][]; width: number }
type Link = { url: string; label: string; open: boolean; inline: boolean }
const entities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  middot: '·',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  copy: '©',
}
function decode(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (s, key: string) => {
    if (key[0] !== '#') return entities[key.toLowerCase()] || s
    const hex = key[1].toLowerCase() === 'x'
    const n = parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10)
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
  })
}
function attr(tag: string, name: string) {
  const match = new RegExp(
    '\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))',
    'i',
  ).exec(tag)
  return match ? decode(match[1] || match[2] || match[3] || '').trim() : ''
}
function absolute(raw: string, base: string) {
  if (!raw || raw[0] === '#' || /[\x00-\x1f\\<>"']/.test(raw)) return ''
  if (raw.startsWith('//')) raw = 'https:' + raw
  if (/^[a-z][\w+.-]*:/i.test(raw))
    return /^https?:\/\/[\w.-]+(?::\d+)?(?:[/?#]|$)/i.test(raw) ? raw : ''
  const origin = base.match(/^https?:\/\/[\w.-]+/i)
  if (!origin) return ''
  const root = origin[0]
  const parts = raw.startsWith('/')
    ? []
    : base.slice(root.length).split(/[?#]/)[0].split('/').slice(1, -1)
  for (const part of raw.split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '.' && part) parts.push(part)
  }
  return root + '/' + parts.join('/')
}
const media =
  /^https:\/\/(?:jwc\.gdufe\.edu\.cn|grad\.gdufe\.edu\.cn|o\.bysjy\.com\.cn|[\w.-]+\.aliyuncs\.com)\//i
const office = /^https:\/\/jwc\.gdufe\.edu\.cn\/[^?#]*\.(pdf|docx?|xlsx?|pptx?)(?:[?#]|$)/i
type Frame = { tag: string; style: string; align: string; link: number; number?: number }
export function documentContent(html: string, base: string, title = '') {
  const blocks: DocumentBlock[] = [],
    pictures: string[] = [],
    attachments: Link[] = []
  const source = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|iframe|svg|object|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
  function link(raw: string, label = '') {
    const url = absolute(raw, base)
    if (!url) return -1
    const i = attachments.findIndex((a) => a.url === url)
    if (i >= 0) return i
    attachments.push({ url, label, open: office.test(url), inline: false })
    return attachments.length - 1
  }
  let runs: Run[] = [],
    align = '',
    heading = false
  let rows: Cell[][] = [],
    row: Cell[] = [],
    cell: Cell | undefined
  const stack: Frame[] = [{ tag: '', style: '', align: '', link: -1 }]
  const top = () => stack[stack.length - 1]
  let icon = ''
  let iconLink = -1
  function flush() {
    const marker = icon
    const target = iconLink
    icon = ''
    iconLink = -1
    if (target >= 0 && !runs.some((r) => r.link === target && r.text.trim())) {
      const a = attachments[target]
      a.inline = true
      runs.push({
        text: a.label || a.url.split(/[?#]/)[0].split('/').pop() || '附件',
        style: '',
        link: target,
      })
    }
    if (!runs.length) return
    const text = runs
      .map((r) => r.text)
      .join('')
      .replace(/\s/g, '')
    if (text && (blocks.length || text !== title.replace(/\s/g, ''))) {
      const block: DocumentBlock = { kind: 'text', runs, align, heading }
      if (marker) {
        block.icon = marker
        const first = runs.find((r) => r.link >= 0)
        block.iconLink = target >= 0 ? target : first ? first.link : -1
      }
      blocks.push(block)
    }
    runs = []
  }
  function finishRow() {
    cell = undefined
    if (row.length) rows.push(row)
    row = []
  }
  function finishTable() {
    finishRow()
    if (!rows.length) return
    const columns = rows.reduce(
      (n, r) =>
        Math.max(
          n,
          r.reduce((sum, c) => sum + c.span, 0),
        ),
      1,
    )
    blocks.push({ kind: 'table', rows, width: Math.min(3200, columns * 110) })
    rows = []
  }
  function append(text: string) {
    const frame = top()
    const target = cell ? cell.runs : runs
    if (!target.length && !text.trim()) return
    if (!cell && !target.length) {
      align = frame.align
      heading = stack.some((f) => /^h[1-6]$/.test(f.tag))
    }
    if (frame.link >= 0 && text.trim()) {
      const a = attachments[frame.link]
      a.label += text.trim()
      a.inline = true
    }
    const prev = target[target.length - 1]
    if (prev && prev.style === frame.style && prev.link === frame.link) prev.text += text
    else target.push({ text, style: frame.style, link: frame.link })
  }
  let count = 0
  for (const token of source.match(/<[^>]*>|[^<]+|</g) || []) {
    if (++count > 14000) {
      blocks.length = 0
      rows = []
      runs = []
      row = []
      break
    }
    const match = /^<(\/?)([a-z][\w-]*)/i.exec(token)
    if (!match) {
      append(decode(token).replace(/[\s\u3000]+/g, ' '))
      continue
    }
    const tag = match[2].toLowerCase()
    if (/^(p|div|section|article|blockquote|li|h[1-6]|table|tr)$/.test(tag)) flush()
    if (match[1]) {
      if (tag === 'td' || tag === 'th') cell = undefined
      if (tag === 'tr') finishRow()
      if (tag === 'table') finishTable()
      for (let i = stack.length - 1; i > 0; i--)
        if (stack[i].tag === tag) {
          stack.length = i
          break
        }
      continue
    }
    const pdf = attr(token, 'pdfsrc')
    if (pdf) link(pdf, 'PDF 附件')
    if (tag === 'br') {
      append('\n')
      continue
    }
    if (tag === 'img') {
      const url = absolute(attr(token, 'data-src') || attr(token, 'src'), base)
      if (!media.test(url)) continue
      const css = attr(token, 'style')
      const size = (name: string) => {
        const rule = new RegExp('(?:^|;)\\s*' + name + '\\s*:\\s*([0-9]+)px(?:\\s*;|$)', 'i').exec(
          css,
        )
        const raw = rule ? rule[1] : attr(token, name)
        return /^\d+(px)?$/i.test(raw) ? Math.min(4096, parseInt(raw, 10)) : 0
      }
      const width = size('width')
      const height = size('height')
      const target = top().link
      if (
        /\bsudy-attachment-icon\b/i.test(attr(token, 'class')) ||
        /\/(?:fileicons?|filetype)\/|\/(?:icon[_-]?)?(?:attach(?:ment)?|pdf|word|excel|docx?|xlsx?|pptx?|zip|rar)\.(gif|png|svg)(?:[?#]|$)/i.test(
          url,
        ) ||
        (target >= 0 && width && width <= 32 && height <= 32)
      ) {
        if (!cell) {
          if (icon) flush()
          icon = url
          iconLink = target
        }
        continue
      }
      if (target >= 0) attachments[target].inline = true
      flush()
      if (!pictures.includes(url)) pictures.push(url)
      blocks.push({
        kind: 'image',
        image: pictures.indexOf(url),
        alt: attr(token, 'alt'),
        width,
        link: target,
      })
      continue
    }
    if (
      !/^(a|p|span|div|section|article|blockquote|ul|ol|li|h[1-6]|b|strong|u|i|em|mark|font|table|tr|td|th|center)$/.test(
        tag,
      ) ||
      stack.length >= 36
    )
      continue
    const css = attr(token, 'style').toLowerCase()
    const parent = top()
    const alignment =
      attr(token, 'align').toLowerCase() ||
      (css.match(/text-align\s*:\s*(right|center|left|justify)/) || [])[1]
    const f: Frame = {
      tag,
      style: parent.style,
      align:
        tag === 'center'
          ? 'center'
          : /^(right|center|left|justify)$/.test(alignment)
            ? alignment
            : parent.align,
      link: tag === 'a' ? link(attr(token, 'href')) : parent.link,
    }
    if (/^(strong|b|th|h[1-6])$/.test(tag) || /font-weight\s*:\s*(bold|[6-9]00)/.test(css))
      f.style += ' docBold'
    if (tag === 'i' || tag === 'em' || /font-style\s*:\s*italic/.test(css)) f.style += ' docItalic'
    if (tag === 'u' || css.includes('underline')) f.style += ' docUnderline'
    if (tag === 'mark' || /background(-color)?\s*:\s*(yellow|#ffff00)/.test(css))
      f.style += ' docHighlight'
    if (
      /(^|;)\s*color\s*:\s*(red|#ff0000|rgb\(255,\s*0,\s*0\))/.test(css) ||
      /^(red|#ff0000)$/i.test(attr(token, 'color'))
    )
      f.style += ' docRed'
    if (tag === 'ol') f.number = 0
    if (tag === 'li') append(parent.number == null ? '• ' : ++parent.number + '. ')
    if (tag === 'tr') finishRow()
    if (tag === 'td' || tag === 'th') {
      cell = {
        runs: [],
        header: tag === 'th',
        align: f.align,
        span: Math.min(32, Math.max(1, parseInt(attr(token, 'colspan'), 10) || 1)),
      }
      row.push(cell)
    }
    if (!token.endsWith('/>')) stack.push(f)
  }
  flush()
  finishTable()
  return { blocks, pictures, attachments }
}
