import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowUpRight, Clock, Download, ExternalLink, FileText, ListChecks, Quote } from 'lucide-react'
import { isAuthenticated } from '@/lib/auth-helpers'
import { getResearchBySlug } from '@/lib/research-store'
import {
  PUBLICATION_STATUSES, RESEARCH_KINDS, citationText, formatPublicationDate, isPeerReviewed, readingMinutes,
  type ResearchItem,
} from '@/lib/research'
import { parseReport } from '@/lib/report-format'
import { defaultProjects, mergeWithCurrentCatalog } from '@/lib/project-catalog'
import { getInitialPortfolio } from '@/lib/portfolio-server'
import { absoluteUrl, jsonLd, pageMetadata } from '@/lib/seo'
import { generateResearchSchema } from '@/lib/schema'
import ReportBody from '@/components/research/ReportBody'
import ResearchBadges from '../ResearchBadges'

export const dynamic = 'force-dynamic'

// Drafts are visible only to a logged-in admin (for preview) and are never indexed.
async function loadItem(slug: string) {
  return getResearchBySlug(slug, { includeDrafts: await isAuthenticated() })
}

async function relatedProject(id: string) {
  if (!id) return null
  try {
    const { projects: saved } = await getInitialPortfolio()
    const projects = Array.isArray(saved) && saved.length > 0 ? mergeWithCurrentCatalog(saved) : defaultProjects
    return projects.find((p) => p.id === id) ?? null
  } catch {
    return null
  }
}

// Highwire-style citation tags, read by Google Scholar and reference managers.
// Only fields the admin entered are emitted.
function citationTags(item: ResearchItem): Record<string, string | string[]> {
  const tags: Record<string, string | string[]> = {
    citation_title: item.title,
    citation_author: item.authors,
  }
  if (item.publicationDate) tags.citation_publication_date = item.publicationDate.replace(/-/g, '/')
  if (item.doi) tags.citation_doi = item.doi
  if (item.documentUrl && /\.pdf($|\?)/i.test(item.documentUrl)) tags.citation_pdf_url = item.documentUrl
  if (item.reportNumber) tags.citation_technical_report_number = item.reportNumber
  if (item.venue) {
    if (item.kind === 'journal-article') tags.citation_journal_title = item.venue
    else if (item.kind === 'conference-paper') tags.citation_conference_title = item.venue
    else if (item.kind === 'technical-report') tags.citation_technical_report_institution = item.venue
    else tags.citation_publisher = item.venue
  }
  return tags
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const item = await loadItem(params.slug)
  if (!item) return { title: 'Research Not Found', robots: { index: false } }

  return {
    ...pageMetadata({
      title: `${item.title} — ${RESEARCH_KINDS[item.kind]}`,
      description: item.abstract,
      path: '/research/' + item.slug,
      type: 'article',
      publishedTime: item.publicationDate || undefined,
      tags: item.researchAreas,
      noIndex: item.draft,
    }),
    ...(item.draft ? {} : { other: citationTags(item) }),
  }
}

const muted = 'text-[#566273] dark:text-dark-300'
const strong = 'text-[#10243E] dark:text-white'

export default async function ResearchItemPage({ params }: { params: { slug: string } }) {
  const item = await loadItem(params.slug)
  if (!item) notFound()

  const date = formatPublicationDate(item.publicationDate)
  const report = item.body ? parseReport(item.body) : null
  const project = await relatedProject(item.relatedProjectId)
  const minutes = readingMinutes(item)
  const citation = citationText(item, absoluteUrl('/research/' + item.slug))

  const facts: [string, string][] = [
    ['Type', RESEARCH_KINDS[item.kind]],
    ...(item.reportNumber ? [['Report no.', item.reportNumber] as [string, string]] : []),
    ['Status', PUBLICATION_STATUSES[item.status]],
    ['Peer review', isPeerReviewed(item) ? 'Peer-reviewed' : 'Not peer-reviewed'],
    ...(date ? [['Date', date] as [string, string]] : []),
    ...(item.venue ? [['Published by', item.venue] as [string, string]] : []),
    ...(report ? [['Contents', `${report.toc.length} sections · ${report.figures} figures · ${report.tables} tables`] as [string, string]] : []),
  ]

  return (
    <main className="min-h-screen bg-[#F7F5EF] pb-24 pt-24 text-[#293442] dark:bg-dark-950 dark:text-dark-100">
      {!item.draft && (
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(generateResearchSchema(item))} />
      )}

      <div className="section-container max-w-6xl">
        <Link href="/research" className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-[#667384] hover:text-[#10243E] dark:text-dark-400 dark:hover:text-primary-300">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All research
        </Link>

        {item.draft && (
          <p role="note" className="mb-6 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200">
            Draft preview. Only you can see this page because you are signed in to admin. It is not listed,
            indexed or included in the sitemap.
          </p>
        )}

        {/* Title block */}
        <header className="max-w-4xl">
          <div className="flex flex-wrap items-center gap-3">
            <ResearchBadges item={item} />
            {item.reportNumber && <span className="font-mono text-xs tracking-wider text-[#7C8792] dark:text-dark-400">{item.reportNumber}</span>}
          </div>
          <h1 className={`mt-4 font-display text-3xl font-medium leading-tight sm:text-[2.6rem] sm:leading-[1.15] ${strong}`}>{item.title}</h1>
          <p className={`mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] ${muted}`}>
            <span className={`font-medium ${strong}`}>{item.authors.join(', ')}</span>
            {date && <><span aria-hidden="true">·</span><time dateTime={item.publicationDate}>{date}</time></>}
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" aria-hidden="true" /> {minutes} min read</span>
          </p>
        </header>

        {item.coverImage && (
          // eslint-disable-next-line @next/next/no-img-element -- cover may be a site path or a remote photo
          <img src={item.coverImage} alt="" className={`mt-10 aspect-[21/9] w-full rounded-2xl border border-[#E3DED4] dark:border-dark-800 ${/\.svg($|\?)/i.test(item.coverImage) ? 'bg-white object-contain p-4 sm:p-6' : 'object-cover'}`} />
        )}

        <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* Report */}
          <article className="min-w-0">
            <section aria-labelledby="abstract-heading" className="rounded-2xl border border-[#E3DED4] bg-white/70 p-6 sm:p-8 dark:border-dark-800 dark:bg-dark-900/60">
              <h2 id="abstract-heading" className={`text-sm font-semibold uppercase tracking-[0.18em] ${strong}`}>Abstract</h2>
              <div className="mt-4 space-y-4 text-[16.5px] leading-8 text-[#3F4B59] dark:text-dark-200">
                {item.abstract.split(/\n{2,}/).map((paragraph, index) => <p key={index} className="whitespace-pre-line">{paragraph}</p>)}
              </div>
            </section>

            {item.keyPoints.length > 0 && (
              <section aria-labelledby="keypoints-heading" className="mt-8">
                <h2 id="keypoints-heading" className={`flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.18em] ${strong}`}>
                  <ListChecks className="h-4 w-4" aria-hidden="true" /> Key points
                </h2>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {item.keyPoints.map((point) => (
                    <li key={point} className="rounded-xl border border-[#E3DED4] bg-white/60 p-4 text-[15px] leading-7 dark:border-dark-800 dark:bg-dark-900/40">{point}</li>
                  ))}
                </ul>
              </section>
            )}

            {report && report.toc.length > 0 && (
              <nav aria-labelledby="toc-heading" className="mt-8 rounded-2xl border border-[#E3DED4] p-6 lg:hidden dark:border-dark-800">
                <h2 id="toc-heading" className={`text-sm font-semibold uppercase tracking-[0.18em] ${strong}`}>Contents</h2>
                <ol className="mt-3 space-y-1.5 text-[15px]">
                  {report.toc.map((t) => <li key={t.id}><a href={`#${t.id}`} className="text-[#3E5871] hover:underline dark:text-primary-300">{t.text}</a></li>)}
                </ol>
              </nav>
            )}

            {report ? (
              <div className="mt-10"><ReportBody report={report} /></div>
            ) : (
              item.documentUrl && (
                <p className={`mt-10 ${muted}`}>The full text is available in the document linked on this page.</p>
              )
            )}

            {/* Cite */}
            <section aria-labelledby="cite-heading" className="mt-14 rounded-2xl border border-[#E3DED4] p-6 dark:border-dark-800">
              <h2 id="cite-heading" className={`flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.18em] ${strong}`}>
                <Quote className="h-4 w-4" aria-hidden="true" /> Cite this {RESEARCH_KINDS[item.kind].toLowerCase()}
              </h2>
              <p className="mt-3 select-all break-words font-mono text-[13px] leading-6 text-[#3F4B59] dark:text-dark-200">{citation}</p>
            </section>
          </article>

          {/* Sidebar */}
          <aside className="space-y-6 lg:self-start">
            {(item.documentUrl || item.links.length > 0) && (
              <div className="space-y-3">
                {item.documentUrl && (
                  <a href={item.documentUrl} target="_blank" rel="noopener noreferrer" className="btn-primary w-full justify-center rounded-lg text-sm">
                    <Download className="h-4 w-4" aria-hidden="true" /> Download PDF
                  </a>
                )}
                {item.links.map((link) => (
                  <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="btn-secondary w-full justify-center rounded-lg text-sm">
                    <ExternalLink className="h-4 w-4" aria-hidden="true" /> {link.label}
                  </a>
                ))}
              </div>
            )}

            <div className="rounded-2xl border border-[#E3DED4] bg-white/70 p-6 dark:border-dark-800 dark:bg-dark-900/60">
              <h2 className={`text-sm font-semibold uppercase tracking-[0.18em] ${strong}`}>Report details</h2>
              <dl className="mt-4 space-y-3 text-sm">
                {facts.map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[96px_1fr] gap-3">
                    <dt className="text-[#7C8792] dark:text-dark-400">{k}</dt>
                    <dd className={strong}>{v}</dd>
                  </div>
                ))}
                <div className="grid grid-cols-[96px_1fr] gap-3">
                  <dt className="text-[#7C8792] dark:text-dark-400">Author{item.authors.length > 1 ? 's' : ''}</dt>
                  <dd className={strong}>{item.authors.join(', ')}</dd>
                </div>
              </dl>
              {item.researchAreas.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {item.researchAreas.map((area) => <span key={area} className="tech-badge text-xs">{area}</span>)}
                </div>
              )}
            </div>

            {report && report.toc.length > 0 && (
              <nav aria-label="Contents" className="hidden rounded-2xl border border-[#E3DED4] p-6 lg:block dark:border-dark-800">
                <h2 className={`text-sm font-semibold uppercase tracking-[0.18em] ${strong}`}>Contents</h2>
                <ol className="mt-3 space-y-2 text-sm">
                  {report.toc.map((t) => <li key={t.id}><a href={`#${t.id}`} className="text-[#3E5871] hover:underline dark:text-primary-300">{t.text}</a></li>)}
                </ol>
              </nav>
            )}

            {item.relatedProjectId && (
              <Link href={`/projects/${item.relatedProjectId}`} className="group block rounded-2xl border border-[#E3DED4] p-6 transition hover:border-[#3E5871] dark:border-dark-800 dark:hover:border-primary-500/50">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#7C8792] dark:text-dark-400">Related project</p>
                <p className={`mt-2 flex items-start justify-between gap-2 font-semibold ${strong}`}>
                  {project?.title || 'View the project page'}
                  <ArrowUpRight className="mt-0.5 h-4 w-4 flex-none transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                </p>
                {project?.status && <p className={`mt-1 text-sm ${muted}`}>{project.status}</p>}
              </Link>
            )}

            <p className="flex gap-2 text-xs leading-5 text-[#7C8792] dark:text-dark-400">
              <FileText className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
              {isPeerReviewed(item)
                ? 'This work was reviewed by independent experts before publication.'
                : 'Self-published work. It has not been independently peer-reviewed; results are reported only where they were recorded.'}
            </p>
          </aside>
        </div>
      </div>
    </main>
  )
}
