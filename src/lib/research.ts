// Engineering research and publications: shared types, labels and validation.
// Used by the admin editor (client), the /api/research route and the public
// /research pages, so every path applies the same rules.
//
// Honesty rules enforced here, not left to the editor:
// - Nothing is filled in automatically: authors, DOI, venue and dates are only
//   what the admin typed. Empty stays empty.
// - "Peer-reviewed" is shown only when the admin ticks it AND the status is
//   accepted or published. A report cannot be labelled peer-reviewed by kind alone.
// - Links must be http(s); a DOI must look like a DOI.

export const RESEARCH_KINDS = {
  'technical-report': 'Technical Report',
  'engineering-investigation': 'Engineering Investigation',
  'project-documentation': 'Project Documentation',
  'research-article': 'Research Article',
  'conference-paper': 'Conference Paper',
  'journal-article': 'Journal Article',
  thesis: 'Thesis / Dissertation',
  other: 'Other Publication',
} as const
export type ResearchKind = keyof typeof RESEARCH_KINDS

export const PUBLICATION_STATUSES = {
  'self-published': 'Self-published',
  preprint: 'Preprint',
  submitted: 'Submitted',
  'under-review': 'Under review',
  accepted: 'Accepted',
  published: 'Published',
} as const
export type PublicationStatus = keyof typeof PUBLICATION_STATUSES

/** Groups on /research, in display order. Keeps reports, documentation and peer-reviewed work apart. */
export const RESEARCH_GROUPS = [
  {
    id: 'peer-reviewed',
    title: 'Peer-reviewed publications',
    description: 'Work accepted or published after independent peer review.',
  },
  {
    id: 'articles',
    title: 'Research articles and papers',
    description: 'Articles, papers and preprints that have not completed peer review.',
  },
  {
    id: 'reports',
    title: 'Technical reports and engineering investigations',
    description: 'Self-published reports on testing, analysis and engineering findings. Not peer-reviewed.',
  },
  {
    id: 'documentation',
    title: 'Project documentation',
    description: 'Design and implementation documentation for specific engineering projects. Not peer-reviewed.',
  },
] as const
export type ResearchGroupId = (typeof RESEARCH_GROUPS)[number]['id']

export interface ResearchLink {
  label: string
  url: string
}

export interface ResearchItem {
  id: string
  slug: string
  title: string
  abstract: string
  kind: ResearchKind
  status: PublicationStatus
  /** Set by the admin only. Shown only for accepted or published work. */
  peerReviewed: boolean
  authors: string[]
  researchAreas: string[]
  /** YYYY, YYYY-MM or YYYY-MM-DD. Empty when not yet dated. */
  publicationDate: string
  /** Journal, conference, publisher or repository. */
  venue: string
  /** Bare DOI such as 10.1234/abcd. Empty unless the work has one. */
  doi: string
  /** Main document: an uploaded PDF or an external copy. */
  documentUrl: string
  /** ResearchGate, ORCID, IEEE Xplore, arXiv, Zenodo, etc. */
  links: ResearchLink[]
  /** Optional id of a project on /projects that this work belongs to. */
  relatedProjectId: string
  /** Optional report number such as EI-TR-2026-01. */
  reportNumber: string
  /** Optional cover photo: an https URL or a site path such as /images/x.webp. */
  coverImage: string
  /** Up to 8 short key points shown above the report. */
  keyPoints: string[]
  /** Optional full report text in the simple report format (see report-format.ts). */
  body: string
  /** Drafts are never shown publicly, listed in the sitemap or indexed. */
  draft: boolean
  updatedAt: string
}

export function isPeerReviewed(item: Pick<ResearchItem, 'peerReviewed' | 'status'>) {
  return item.peerReviewed && (item.status === 'accepted' || item.status === 'published')
}

export function researchGroup(item: ResearchItem): ResearchGroupId {
  if (isPeerReviewed(item)) return 'peer-reviewed'
  if (item.kind === 'project-documentation') return 'documentation'
  if (item.kind === 'technical-report' || item.kind === 'engineering-investigation') return 'reports'
  return 'articles'
}

const DOI_PATTERN = /^10\.\d{4,9}\/\S+$/
const DATE_PATTERN = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/

export function safeUrl(value: unknown): string {
  const text = String(value ?? '').trim()
  if (!text) return ''
  try {
    const url = new URL(text)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : ''
  } catch {
    return ''
  }
}

/** An https URL or a same-site path (/images/...). Anything else becomes ''. */
export function safeImage(value: unknown): string {
  const text = String(value ?? '').trim()
  if (/^\/(?!\/)[\w\-./%]+$/.test(text)) return text
  const url = safeUrl(text)
  return url.startsWith('https://') ? url : ''
}

/** Accepts "10.x/y", "doi:10.x/y" or a doi.org URL; returns the bare DOI or ''. */
export function normalizeDoi(value: unknown): string {
  const text = String(value ?? '')
    .trim()
    .replace(/^doi:\s*/i, '')
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
  return DOI_PATTERN.test(text) ? text : ''
}

export function slugify(text: string) {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'research'
  )
}

function cleanText(value: unknown, max: number) {
  return String(value ?? '').trim().slice(0, max)
}

function cleanList(value: unknown, maxItems: number, maxLength: number) {
  const items = Array.isArray(value) ? value : String(value ?? '').split('\n')
  return items
    .map((item) => cleanText(item, maxLength))
    .filter(Boolean)
    .slice(0, maxItems)
}

function oneOf<T extends string>(value: unknown, options: Record<T, string>, fallback: T): T {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(options, value)
    ? (value as T)
    : fallback
}

export type ResearchValidation =
  | { ok: true; item: ResearchItem }
  | { ok: false; error: string }

/**
 * Cleans an item from the editor or storage. Drafts may be incomplete; an item
 * with draft: false must have what a public entry needs.
 */
export function validateResearchItem(input: unknown, now = new Date()): ResearchValidation {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const title = cleanText(raw.title, 300)
  if (!title) return { ok: false, error: 'A title is required.' }

  const rawDoi = cleanText(raw.doi, 200)
  const doi = normalizeDoi(rawDoi)
  if (rawDoi && !doi) {
    return { ok: false, error: 'The DOI does not look valid. It should start with "10.", e.g. 10.1109/ABC.2026.123456.' }
  }
  const publicationDate = cleanText(raw.publicationDate, 10)
  if (publicationDate && !DATE_PATTERN.test(publicationDate)) {
    return { ok: false, error: 'Use YYYY, YYYY-MM or YYYY-MM-DD for the publication date.' }
  }
  const rawDocument = cleanText(raw.documentUrl, 2000)
  const documentUrl = safeUrl(rawDocument)
  if (rawDocument && !documentUrl) {
    return { ok: false, error: 'The document link must start with https://.' }
  }

  const links: ResearchLink[] = []
  for (const link of Array.isArray(raw.links) ? raw.links.slice(0, 12) : []) {
    const entry = (link && typeof link === 'object' ? link : {}) as Record<string, unknown>
    const url = safeUrl(entry.url)
    const label = cleanText(entry.label, 80)
    if (!url && !label) continue
    if (!url) return { ok: false, error: `The link "${label}" needs a valid https:// address.` }
    links.push({ label: label || new URL(url).hostname, url })
  }

  const item: ResearchItem = {
    id: cleanText(raw.id, 100) || `research-${now.getTime().toString(36)}`,
    slug: slugify(cleanText(raw.slug, 100) || title),
    title,
    abstract: cleanText(raw.abstract, 6000),
    kind: oneOf(raw.kind, RESEARCH_KINDS, 'technical-report'),
    status: oneOf(raw.status, PUBLICATION_STATUSES, 'self-published'),
    peerReviewed: raw.peerReviewed === true,
    authors: cleanList(raw.authors, 50, 120),
    researchAreas: cleanList(raw.researchAreas, 12, 80),
    publicationDate,
    venue: cleanText(raw.venue, 300),
    doi,
    documentUrl,
    links,
    relatedProjectId: cleanText(raw.relatedProjectId, 100),
    reportNumber: cleanText(raw.reportNumber, 40),
    coverImage: safeImage(raw.coverImage),
    keyPoints: cleanList(raw.keyPoints, 8, 300),
    body: cleanText(raw.body, 120000),
    draft: raw.draft !== false,
    updatedAt: now.toISOString(),
  }

  if (!item.draft) {
    if (!item.abstract) return { ok: false, error: 'Add an abstract before publishing.' }
    if (!item.authors.length) return { ok: false, error: 'Add at least one author before publishing.' }
    if (!item.documentUrl && !item.links.length && !item.doi) {
      return { ok: false, error: 'Add a document, a DOI or an external link before publishing, so readers can access the work.' }
    }
    if (item.peerReviewed && !isPeerReviewed(item)) {
      return { ok: false, error: 'Only accepted or published work can be marked peer-reviewed.' }
    }
  }
  return { ok: true, item }
}

/** Ensures slugs are unique within the collection, keeping the item's own slug when free. */
export function uniqueSlug(items: ResearchItem[], item: ResearchItem) {
  const taken = new Set(items.filter((other) => other.id !== item.id).map((other) => other.slug))
  let slug = item.slug
  for (let n = 2; taken.has(slug); n++) slug = `${item.slug}-${n}`
  return slug
}

/** Newest first; undated work after dated work, then by title. */
export function sortResearch(items: ResearchItem[]) {
  return [...items].sort(
    (a, b) =>
      (b.publicationDate || '').localeCompare(a.publicationDate || '') ||
      a.title.localeCompare(b.title)
  )
}

export function formatPublicationDate(value: string) {
  if (!value) return ''
  const [year, month, day] = value.split('-').map(Number)
  if (!month) return String(year)
  const date = new Date(Date.UTC(year, month - 1, day || 1))
  return date.toLocaleDateString('en-GB', {
    year: 'numeric',
    month: 'long',
    ...(day ? { day: 'numeric' } : {}),
    timeZone: 'UTC',
  })
}

/** Approximate reading time of the abstract and report text, in minutes. */
export function readingMinutes(item: Pick<ResearchItem, 'abstract' | 'body'>) {
  const words = `${item.abstract} ${item.body}`.split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 220))
}

/** A plain citation for a self-published or published work. */
export function citationText(item: ResearchItem, url: string) {
  const year = item.publicationDate.slice(0, 4)
  const authors = item.authors.join(', ')
  const parts = [
    `${authors}${year ? ` (${year})` : ''}.`,
    `${item.title}.`,
    [RESEARCH_KINDS[item.kind], item.reportNumber].filter(Boolean).join(' ') + '.',
    item.venue ? `${item.venue}.` : '',
    item.doi ? `https://doi.org/${item.doi}` : url,
  ]
  return parts.filter(Boolean).join(' ')
}
