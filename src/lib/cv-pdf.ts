// Builds the downloadable CV (A4 PDF) from live portfolio data, so a project,
// skill or job added in admin appears in the CV without regenerating a file.
// No dependencies: a small PDF writer using the standard Helvetica fonts with
// WinAnsi encoding, real selectable text and clickable links, so applicant
// tracking systems can read it.

import type { Project } from './project-catalog'
import type { Experience } from './experience-data'
import type { EducationEntry } from './education'

export interface CvSkillGroup { label: string; items: string }
export interface CvJob { role: string; org: string; dates: string; bullets: string[] }
export interface CvProject { title: string; meta: string; url?: string; summary: string; stack: string }
export interface CvItem { title: string; detail: string }

export interface CvData {
  name: string
  headline: string
  location: string
  email: string
  phone: string
  website: string
  linkedin: string
  github: string
  availability: string
  summary: string
  skills: CvSkillGroup[]
  experience: CvJob[]
  projects: CvProject[]
  projectsNote: string
  education: CvItem[]
  recognition: CvItem[]
  languages: string
}

// ---------------------------------------------------------------------------
// Data: turn the stored portfolio sections into CV content.

interface CvSources {
  profile?: Record<string, unknown> | null
  experiences: Experience[]
  projects: Project[]
  skills?: unknown
  certifications?: unknown
  education: EducationEntry[]
  siteUrl: string
}

const MAX_PROJECTS = 6
const MAX_BULLETS = 5

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

function period(job: Experience) {
  const start = str(job.startDate)
  const end = job.current ? 'Present' : str(job.endDate)
  if (!start) return job.current ? 'Ongoing' : end
  return end ? `${start} – ${end}` : start
}

function shortUrl(url: string) {
  try {
    const parsed = new URL(url)
    if (parsed.hostname === 'github.com') return 'GitHub'
    return (parsed.hostname + parsed.pathname).replace(/^www\./, '').replace(/\/$/, '')
  } catch {
    return url
  }
}

function safeHttps(url: unknown) {
  const value = str(url)
  return /^https:\/\/[^\s]+$/.test(value) ? value : ''
}

export function buildCvData(sources: CvSources): CvData {
  const profile = sources.profile && typeof sources.profile === 'object' ? sources.profile : {}
  const social = (profile.socialLinks && typeof profile.socialLinks === 'object' ? profile.socialLinks : {}) as Record<string, unknown>

  const skills: CvSkillGroup[] = (Array.isArray(sources.skills) ? sources.skills : [])
    .map(category => {
      const c = (category || {}) as { title?: unknown; skills?: unknown }
      const items = (Array.isArray(c.skills) ? c.skills : [])
        .map(skill => str((skill as { name?: unknown })?.name))
        .filter(Boolean)
      return { label: str(c.title), items: items.join(', ') }
    })
    .filter(group => group.label && group.items)

  // Newest first: current jobs, then by end year, then by start year (stable for ties).
  const year = (value: unknown) => Number(str(value).match(/(19|20)\d{2}/)?.[0] ?? 0)
  const recency = (job: Experience) => [job.current ? 9999 : year(job.endDate), year(job.startDate)]
  const experience: CvJob[] = sources.experiences
    .filter(job => str(job.position) || str(job.company))
    .map((job, index) => ({ job, index }))
    .sort((a, b) => {
      const [ae, as] = recency(a.job)
      const [be, bs] = recency(b.job)
      return be - ae || bs - as || a.index - b.index
    })
    .map(({ job }) => {
      const bullets = (job.achievements || []).map(str).filter(Boolean).slice(0, MAX_BULLETS)
      return {
        role: str(job.position),
        org: [str(job.company), str(job.location).replace(/, Zambia$/, '')].filter(Boolean).join(', '),
        dates: period(job),
        bullets: bullets.length ? bullets : [str(job.description)].filter(Boolean),
      }
    })

  const projects: CvProject[] = sources.projects
    .filter(project => project.cvInclude && str(project.title))
    .slice(0, MAX_PROJECTS)
    .map(project => {
      const url = safeHttps(project.liveUrl) || safeHttps(project.websiteUrl) || safeHttps(project.githubUrl)
      return {
        title: str(project.title),
        meta: url ? shortUrl(url) : str(project.status).split('/')[0].trim(),
        url: url || undefined,
        summary: str(project.cvSummary) || str(project.purpose),
        stack: (project.techStack || []).map(str).filter(Boolean).slice(0, 9).join(', '),
      }
    })

  const educationTitles = new Set(sources.education.map(entry => entry.title.toLowerCase()))
  const recognition: CvItem[] = (Array.isArray(sources.certifications) ? sources.certifications : [])
    .map(cert => {
      const c = (cert || {}) as { name?: unknown; issuer?: unknown }
      return { title: str(c.name), detail: str(c.issuer) }
    })
    .filter(item => item.title && !educationTitles.has(item.title.toLowerCase()))

  const location = str(profile.location) || 'Lusaka, Zambia'

  return {
    name: str(profile.name) || 'Emmanuel Inambao',
    headline: 'Embedded Systems & IoT Engineer | Full-Stack Developer',
    location: `${location} (UTC+2)`,
    email: str(profile.email) || 'denuelinambao@gmail.com',
    phone: str(profile.phone),
    website: sources.siteUrl,
    linkedin: safeHttps(social.linkedin),
    github: safeHttps(social.github),
    availability: 'Open to full-time remote roles, relocation, and freelance contracts.',
    summary:
      'Engineer who builds complete connected products: the ESP32 firmware and electronics, the backend and database, and the web or mobile app people use. I have built working prototypes for automated dispensing, industrial sorting and assistive navigation, and shipped live web platforms including a subscription school-management system. I document systems in formal technical reports covering architecture, design decisions, testing and limitations, and I deliver from requirements through to deployment.',
    skills,
    experience,
    projects,
    projectsNote: `Technical reports for selected projects: ${shortUrl(sources.siteUrl)}/research`,
    education: sources.education.map(entry => ({
      title: entry.title,
      detail: [entry.institution, entry.period, entry.status].filter(Boolean).join(' · '),
    })),
    recognition,
    languages: 'English, Nyanja, Bemba, Lozi, Ila',
  }
}

// ---------------------------------------------------------------------------
// Text encoding and measurement (Helvetica AFM widths, per 1000 units).

// ASCII 32..126
const HELVETICA = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584]
const HELVETICA_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]
// WinAnsi codes above 126 that the CV uses.
const WINANSI: Record<string, number> = { '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '·': 0xb7, '×': 0xd7, '©': 0xa9 }
const EXTRA_WIDTH: Record<number, [number, number]> = { 0x85: [1000, 1000], 0x91: [222, 278], 0x92: [222, 278], 0x93: [333, 500], 0x94: [333, 500], 0x95: [350, 350], 0x96: [556, 556], 0x97: [1000, 1000], 0xb7: [278, 278], 0xd7: [584, 584], 0xa9: [737, 737] }

/** String -> WinAnsi byte codes. Accented letters fall back to their base letter; emoji and other symbols are dropped. */
export function toWinAnsi(text: string): number[] {
  const codes: number[] = []
  for (const ch of text.replace(/[\r\n\t]+/g, ' ')) {
    const code = ch.codePointAt(0) ?? 32
    if (code >= 32 && code <= 126) codes.push(code)
    else if (WINANSI[ch]) codes.push(WINANSI[ch])
    else {
      const base = ch.normalize('NFKD').replace(/[^\x20-\x7e]/g, '')
      for (const b of base) codes.push(b.charCodeAt(0))
    }
  }
  return codes
}

export function textWidth(text: string, size: number, bold = false) {
  const table = bold ? HELVETICA_BOLD : HELVETICA
  let units = 0
  for (const code of toWinAnsi(text)) {
    units += code <= 126 ? table[code - 32] : (EXTRA_WIDTH[code]?.[bold ? 1 : 0] ?? 556)
  }
  return (units * size) / 1000
}

function pdfString(text: string) {
  return toWinAnsi(text)
    .map(code => {
      if (code === 40 || code === 41 || code === 92) return '\\' + String.fromCharCode(code)
      if (code > 126) return '\\' + code.toString(8).padStart(3, '0')
      return String.fromCharCode(code)
    })
    .join('')
}

export function wrapText(text: string, size: number, maxWidth: number, bold = false): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (line && textWidth(candidate, size, bold) > maxWidth) {
      lines.push(line)
      line = word
    } else {
      line = candidate
    }
  }
  if (line) lines.push(line)
  return lines
}

// ---------------------------------------------------------------------------
// Layout

type RGB = [number, number, number]
const NAVY: RGB = [0.063, 0.141, 0.243]
const BLUE: RGB = [0.122, 0.306, 0.475]
const TEXT: RGB = [0.114, 0.149, 0.2]
const GREY: RGB = [0.337, 0.38, 0.431]
const RULE: RGB = [0.788, 0.824, 0.863]
const GREEN: RGB = [0.169, 0.365, 0.204]

const PAGE_W = 595.28
const PAGE_H = 841.89
const LEFT = 44
const RIGHT = PAGE_W - 44
const TOP = PAGE_H - 46
const BOTTOM = 52
const WIDTH = RIGHT - LEFT
const BODY = 9.4
const LEAD = 12.4

interface Link { x1: number; y1: number; x2: number; y2: number; uri: string }
interface Page { ops: string[]; links: Link[] }

const color = (c: RGB) => c.map(v => v.toFixed(3)).join(' ')

export function renderCvPdf(data: CvData): Buffer {
  const pages: Page[] = []
  let page: Page = { ops: [], links: [] }
  let y = TOP
  pages.push(page)

  const newPage = () => {
    page = { ops: [], links: [] }
    pages.push(page)
    y = TOP
  }
  const ensure = (height: number) => {
    if (y - height < BOTTOM) newPage()
  }
  const text = (value: string, x: number, baseline: number, size: number, bold = false, fill: RGB = TEXT, spacing = 0) => {
    page.ops.push(`BT ${color(fill)} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${spacing ? `${spacing} Tc ` : ''}1 0 0 1 ${x.toFixed(2)} ${baseline.toFixed(2)} Tm (${pdfString(value)}) Tj${spacing ? ' 0 Tc' : ''} ET`)
  }
  const rule = (atY: number, fill: RGB, width: number) => {
    page.ops.push(`q ${color(fill)} RG ${width} w ${LEFT} ${atY.toFixed(2)} m ${RIGHT} ${atY.toFixed(2)} l S Q`)
  }
  const link = (x: number, baseline: number, w: number, size: number, uri: string) => {
    if (uri) page.links.push({ x1: x, y1: baseline - size * 0.25, x2: x + w, y2: baseline + size * 0.85, uri })
  }
  const paragraph = (value: string, size = BODY, fill: RGB = TEXT, indent = 0, lead = LEAD) => {
    for (const line of wrapText(value, size, WIDTH - indent)) {
      ensure(lead)
      y -= lead
      text(line, LEFT + indent, y, size, false, fill)
    }
  }
  const bullet = (value: string) => {
    const lines = wrapText(value, BODY, WIDTH - 11)
    lines.forEach((line, index) => {
      ensure(LEAD)
      y -= LEAD
      if (index === 0) text('•', LEFT + 1, y, BODY, false, BLUE)
      text(line, LEFT + 11, y, BODY)
    })
  }
  const heading = (title: string) => {
    ensure(46)
    y -= 19
    text(title.toUpperCase(), LEFT, y, 9.8, true, BLUE, 1)
    rule(y - 4, RULE, 0.8)
    y -= 5
  }
  // Bold title (and optional regular suffix) on the left, small text on the right.
  const titleRow = (title: string, suffix: string, right: string, rightUri?: string) => {
    ensure(LEAD + 2)
    y -= LEAD + 2
    const size = 10
    const rightW = right ? textWidth(right, 8.8) : 0
    const room = WIDTH - rightW - 12
    let shown = title
    while (textWidth(shown, size, true) > room && shown.length > 8) shown = shown.slice(0, -2).trimEnd() + '…'
    text(shown, LEFT, y, size, true, NAVY)
    const titleW = textWidth(shown, size, true)
    const suffixText = suffix ? ` · ${suffix}` : ''
    const suffixFits = suffixText && titleW + textWidth(suffixText, size) <= room
    if (suffixFits) text(suffixText, LEFT + titleW, y, size, false, GREY)
    if (right) {
      text(right, RIGHT - rightW, y, 8.8, false, rightUri ? BLUE : GREY)
      if (rightUri) link(RIGHT - rightW, y, rightW, 8.8, rightUri)
    }
    if (suffixText && !suffixFits) {
      ensure(LEAD)
      y -= LEAD
      text(suffix, LEFT, y, 9.4, false, GREY)
    }
  }

  // Header
  y -= 20
  text(data.name.toUpperCase(), LEFT, y, 21, true, NAVY, 0.6)
  y -= 17
  text(data.headline, LEFT, y, 11.5, true, BLUE)

  const contactLine = (parts: Array<{ label: string; uri?: string }>) => {
    const sep = '   |   '
    const size = 8.9
    y -= 13
    let x = LEFT
    parts.filter(p => p.label).forEach((part, index) => {
      if (index) {
        text(sep, x, y, size, false, RULE)
        x += textWidth(sep, size)
      }
      const w = textWidth(part.label, size)
      text(part.label, x, y, size, false, part.uri ? BLUE : GREY)
      if (part.uri) link(x, y, w, size, part.uri)
      x += w
    })
  }
  contactLine([
    { label: data.location },
    { label: data.email, uri: data.email ? `mailto:${data.email}` : undefined },
    { label: data.phone },
  ])
  contactLine([
    { label: `Portfolio: ${shortUrl(data.website)}`, uri: data.website },
    { label: data.linkedin ? shortUrl(data.linkedin) : '', uri: data.linkedin },
    { label: data.github ? shortUrl(data.github).replace(/^GitHub$/, 'github.com') + (data.github.match(/github\.com(\/[^/?#]+)/)?.[1] ?? '') : '', uri: data.github },
  ])
  y -= 13
  text(data.availability, LEFT, y, 9.2, true, GREEN)
  y -= 8
  rule(y, BLUE, 1.6)

  heading('Profile')
  paragraph(data.summary)

  if (data.skills.length) {
    heading('Technical Skills')
    const labelW = 128
    for (const group of data.skills) {
      const labelLines = wrapText(group.label, BODY, labelW - 8, true)
      const itemLines = wrapText(group.items, BODY, WIDTH - labelW)
      const rows = Math.max(labelLines.length, itemLines.length)
      ensure(rows * LEAD + 2)
      for (let i = 0; i < rows; i++) {
        y -= LEAD
        if (labelLines[i]) text(labelLines[i], LEFT, y, BODY, true, NAVY)
        if (itemLines[i]) text(itemLines[i], LEFT + labelW, y, BODY)
      }
      y -= 2
    }
  }

  if (data.experience.length) {
    heading('Experience')
    data.experience.forEach((job, index) => {
      if (index) y -= 4
      ensure(LEAD * 3)
      titleRow(job.role, job.org, job.dates)
      job.bullets.forEach(bullet)
    })
  }

  if (data.projects.length) {
    heading('Selected Projects')
    paragraph(data.projectsNote, 8.8, GREY)
    data.projects.forEach(project => {
      y -= 4
      ensure(LEAD * 3)
      titleRow(project.title, '', project.meta, project.url)
      paragraph(project.summary)
      if (project.stack) paragraph(project.stack, 8.6, GREY, 0, 11.4)
    })
  }

  const itemSection = (title: string, items: CvItem[]) => {
    if (!items.length) return
    heading(title)
    for (const item of items) {
      ensure(LEAD * 2 + 2)
      y -= LEAD + 1
      text(item.title, LEFT, y, BODY + 0.2, true, NAVY)
      if (item.detail) paragraph(item.detail, BODY, GREY)
    }
  }
  itemSection('Education & Training', data.education)
  itemSection('Recognition', data.recognition)

  if (data.languages) {
    heading('Languages')
    paragraph(data.languages)
  }

  // Footer with page numbers, added once the page count is known.
  pages.forEach((p, index) => {
    const label = `${data.name} – CV · page ${index + 1} of ${pages.length}`
    const w = textWidth(label, 7.8)
    p.ops.push(`BT ${color(GREY)} rg /F1 7.8 Tf 1 0 0 1 ${(RIGHT - w).toFixed(2)} 30 Tm (${pdfString(label)}) Tj ET`)
  })

  return writePdf(pages, data.name)
}

// ---------------------------------------------------------------------------
// PDF file structure

function writePdf(pages: Page[], author: string): Buffer {
  const objects: string[] = []
  const add = (body: string) => {
    objects.push(body)
    return objects.length
  }
  const catalog = add('') // filled below
  const pagesObj = add('')
  const fontRegular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  const fontBold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
  const info = add(`<< /Title (${pdfString(`${author} - CV`)}) /Author (${pdfString(author)}) /Creator (Portfolio CV generator) >>`)

  const pageRefs: number[] = []
  for (const page of pages) {
    const content = page.ops.join('\n')
    const contentObj = add(`<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`)
    const annots = page.links.map(l =>
      add(`<< /Type /Annot /Subtype /Link /Rect [${[l.x1, l.y1, l.x2, l.y2].map(v => v.toFixed(2)).join(' ')}] /Border [0 0 0] /A << /S /URI /URI (${pdfString(l.uri)}) >> >>`)
    )
    const pageObj = add(
      `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${contentObj} 0 R${annots.length ? ` /Annots [${annots.map(n => `${n} 0 R`).join(' ')}]` : ''} >>`
    )
    pageRefs.push(pageObj)
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`
  objects[pagesObj - 1] = `<< /Type /Pages /Count ${pageRefs.length} /Kids [${pageRefs.map(n => `${n} 0 R`).join(' ')}] >>`

  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'))
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}
