// A small, safe report format for research entries, written in the admin and
// rendered on /research/[slug] and in the PDF build. No raw HTML is accepted.
//
//   ## 1. Heading              section heading (listed in the contents)
//   ### 1.1 Sub-heading
//   plain lines                 paragraph (blank line ends it)
//   - item / 1. item            bullet / numbered list
//   Table: caption              caption for the table that follows
//   | a | b |  then |---|---|  table (first row is the header)
//   ![Caption](/images/x.webp)  figure, numbered automatically
//   > **Note:** text            callout box
//   $$ V = A / P $$             displayed formula
//   **bold**, *italic*, `code`, [text](https://...)

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'b'; v: Inline[] }
  | { t: 'i'; v: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'sub'; v: string }
  | { t: 'link'; href: string; v: Inline[] }

export type Block =
  | { type: 'h2'; id: string; text: string }
  | { type: 'h3'; id: string; text: string }
  | { type: 'p'; content: Inline[] }
  | { type: 'ul' | 'ol'; items: Inline[][] }
  | { type: 'table'; number: number; caption: string; head: Inline[][]; rows: Inline[][][] }
  | { type: 'figure'; number: number; src: string; caption: string }
  | { type: 'callout'; content: Inline[] }
  | { type: 'formula'; text: string }

export interface ParsedReport {
  blocks: Block[]
  toc: { id: string; text: string }[]
  figures: number
  tables: number
}

const slug = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'section'

/** Same rule as research.safeImage: https URLs or same-site paths only. */
function safeSrc(src: string) {
  const s = src.trim()
  if (/^\/(?!\/)[\w\-./%]+$/.test(s)) return s
  return /^https:\/\/[^\s"'<>]+$/.test(s) ? s : ''
}
function safeHref(href: string) {
  const h = href.trim()
  if (/^\/(?!\/)[^\s"'<>]*$/.test(h) || /^#[\w-]+$/.test(h)) return h
  return /^https?:\/\/[^\s"'<>]+$/.test(h) ? h : ''
}

export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  const pattern = /(\*\*([^*]+)\*\*)|(\*([^*]+)\*)|(`([^`]+)`)|(\[([^\]]+)\]\(([^)\s]+)\))|(_\{([^}]+)\})/g
  let last = 0
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    if (m.index > last) out.push({ t: 'text', v: text.slice(last, m.index) })
    if (m[1]) out.push({ t: 'b', v: parseInline(m[2]) })
    else if (m[3]) out.push({ t: 'i', v: parseInline(m[4]) })
    else if (m[5]) out.push({ t: 'code', v: m[6] })
    else if (m[7]) {
      const href = safeHref(m[9])
      out.push(href ? { t: 'link', href, v: parseInline(m[8]) } : { t: 'text', v: m[8] })
    } else if (m[10]) out.push({ t: 'sub', v: m[11] })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ t: 'text', v: text.slice(last) })
  return out
}

const cells = (line: string) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => parseInline(c.trim()))

export function parseReport(source: string): ParsedReport {
  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  const toc: ParsedReport['toc'] = []
  const ids = new Set<string>()
  let figures = 0, tables = 0, pendingCaption = ''
  const uniqueId = (text: string) => {
    let id = slug(text), n = 2
    while (ids.has(id)) id = `${slug(text)}-${n++}`
    ids.add(id)
    return id
  }

  for (let i = 0; i < lines.length; ) {
    const line = lines[i]
    const trimmed = line.trim()
    if (!trimmed) { i++; continue }

    let m: RegExpMatchArray | null
    if ((m = trimmed.match(/^(#{2,3})\s+(.+)$/))) {
      const text = m[2].trim(), id = uniqueId(text)
      if (m[1] === '##') { blocks.push({ type: 'h2', id, text }); toc.push({ id, text }) }
      else blocks.push({ type: 'h3', id, text })
      i++; continue
    }
    if ((m = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/))) {
      const src = safeSrc(m[2])
      if (src) blocks.push({ type: 'figure', number: ++figures, src, caption: m[1].trim() })
      i++; continue
    }
    if ((m = trimmed.match(/^Table:\s*(.+)$/i))) { pendingCaption = m[1].trim(); i++; continue }
    if ((m = trimmed.match(/^\$\$(.+)\$\$$/))) { blocks.push({ type: 'formula', text: m[1].trim() }); i++; continue }
    if (trimmed.startsWith('|')) {
      const rows: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(lines[i++])
      const body = rows.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r))
      if (body.length) {
        blocks.push({ type: 'table', number: ++tables, caption: pendingCaption, head: cells(body[0]), rows: body.slice(1).map(cells) })
      }
      pendingCaption = ''
      continue
    }
    if (trimmed.startsWith('>')) {
      const parts: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) parts.push(lines[i++].trim().replace(/^>\s?/, ''))
      blocks.push({ type: 'callout', content: parseInline(parts.join(' ')) })
      continue
    }
    if (/^[-*]\s+/.test(trimmed) || /^\d+[.)]\s+/.test(trimmed)) {
      const ordered = /^\d+[.)]\s+/.test(trimmed)
      const items: Inline[][] = []
      while (i < lines.length) {
        const t = lines[i].trim()
        const item = ordered ? t.match(/^\d+[.)]\s+(.*)$/) : t.match(/^[-*]\s+(.*)$/)
        if (item) { items.push(parseInline(item[1])); i++ }
        else if (t && !/^[-*]\s+|^\d+[.)]\s+|^#{2,3}\s|^\||^>|^!\[/.test(t) && items.length && /^\s{2,}/.test(lines[i])) {
          items[items.length - 1].push({ t: 'text', v: ' ' + t }); i++
        } else break
      }
      blocks.push({ type: ordered ? 'ol' : 'ul', items })
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^(#{2,3}\s|!\[|\||>|[-*]\s|\d+[.)]\s|\$\$|Table:)/i.test(lines[i].trim())) para.push(lines[i++].trim())
    if (para.length) blocks.push({ type: 'p', content: parseInline(para.join(' ')) })
    else i++
  }
  return { blocks, toc, figures, tables }
}
