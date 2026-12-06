import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ExternalLink, FileText } from 'lucide-react'
import { isAuthenticated } from '@/lib/auth-helpers'
import { getResearchBySlug } from '@/lib/research-store'
import { RESEARCH_KINDS, formatPublicationDate, type ResearchItem } from '@/lib/research'
import { jsonLd, pageMetadata } from '@/lib/seo'
import { generateResearchSchema } from '@/lib/schema'
import ResearchBadges from '../ResearchBadges'

export const dynamic = 'force-dynamic'

// Drafts are visible only to a logged-in admin (for preview) and are never indexed.
async function loadItem(slug: string) {
  return getResearchBySlug(slug, { includeDrafts: await isAuthenticated() })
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

export default async function ResearchItemPage({ params }: { params: { slug: string } }) {
  const item = await loadItem(params.slug)
  if (!item) notFound()

  const date = formatPublicationDate(item.publicationDate)

  return (
    <main className="min-h-screen bg-[#F7F5EF] pb-20 pt-24 text-[#293442] dark:bg-dark-950 dark:text-dark-100">
      {!item.draft && (
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(generateResearchSchema(item))} />
      )}
      <article className="section-container max-w-4xl">
        <Link
          href="/research"
          className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-[#667384] hover:text-[#10243E] dark:text-dark-400 dark:hover:text-primary-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All research
        </Link>

        {item.draft && (
          <p role="note" className="mb-6 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200">
            Draft preview. Only you can see this page because you are signed in to admin. It is not listed,
            indexed or included in the sitemap.
          </p>
        )}

        <ResearchBadges item={item} />
        <h1 className="mt-4 font-display text-3xl font-medium leading-tight text-[#10243E] dark:text-white sm:text-4xl">
          {item.title}
        </h1>

        <dl className="mt-6 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          {item.authors.length > 0 && (
            <div>
              <dt className="font-semibold text-[#10243E] dark:text-white">Authors</dt>
              <dd className="text-[#566273] dark:text-dark-300">{item.authors.join(', ')}</dd>
            </div>
          )}
          {date && (
            <div>
              <dt className="font-semibold text-[#10243E] dark:text-white">Date</dt>
              <dd className="text-[#566273] dark:text-dark-300">
                <time dateTime={item.publicationDate}>{date}</time>
              </dd>
            </div>
          )}
          {item.venue && (
            <div>
              <dt className="font-semibold text-[#10243E] dark:text-white">Published in / by</dt>
              <dd className="text-[#566273] dark:text-dark-300">{item.venue}</dd>
            </div>
          )}
          {item.doi && (
            <div>
              <dt className="font-semibold text-[#10243E] dark:text-white">DOI</dt>
              <dd>
                <a
                  href={`https://doi.org/${item.doi}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-[#3E5871] underline underline-offset-4 dark:text-primary-300"
                >
                  {item.doi}
                </a>
              </dd>
            </div>
          )}
          {item.researchAreas.length > 0 && (
            <div className="sm:col-span-2">
              <dt className="font-semibold text-[#10243E] dark:text-white">Research areas</dt>
              <dd className="mt-1 flex flex-wrap gap-2">
                {item.researchAreas.map((area) => (
                  <span key={area} className="tech-badge text-xs">
                    {area}
                  </span>
                ))}
              </dd>
            </div>
          )}
        </dl>

        {item.abstract && (
          <section className="mt-10" aria-labelledby="abstract-heading">
            <h2 id="abstract-heading" className="text-xl font-semibold text-[#10243E] dark:text-white">
              Abstract
            </h2>
            <div className="mt-3 space-y-4 leading-7 text-[#3F4B59] dark:text-dark-200">
              {item.abstract.split(/\n{2,}/).map((paragraph, index) => (
                <p key={index} className="whitespace-pre-line">
                  {paragraph}
                </p>
              ))}
            </div>
          </section>
        )}

        {(item.documentUrl || item.links.length > 0) && (
          <section className="mt-10" aria-labelledby="access-heading">
            <h2 id="access-heading" className="text-xl font-semibold text-[#10243E] dark:text-white">
              Read the work
            </h2>
            <ul className="mt-4 flex flex-wrap gap-3">
              {item.documentUrl && (
                <li>
                  <a href={item.documentUrl} target="_blank" rel="noopener noreferrer" className="btn-primary rounded-md text-sm">
                    <FileText className="h-4 w-4" aria-hidden="true" /> Open document
                  </a>
                </li>
              )}
              {item.links.map((link) => (
                <li key={link.url}>
                  <a href={link.url} target="_blank" rel="noopener noreferrer" className="btn-secondary rounded-md text-sm">
                    <ExternalLink className="h-4 w-4" aria-hidden="true" /> {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {item.relatedProjectId && (
          <p className="mt-10 text-sm text-[#566273] dark:text-dark-300">
            Related project:{' '}
            <Link href={`/projects/${item.relatedProjectId}`} className="font-medium underline underline-offset-4">
              view the project page
            </Link>
          </p>
        )}
      </article>
    </main>
  )
}
