import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, ArrowUpRight, Clock, FileText } from 'lucide-react'
import { getPublishedResearch } from '@/lib/research-store'
import { RESEARCH_GROUPS, formatPublicationDate, readingMinutes, researchGroup } from '@/lib/research'
import { pageMetadata } from '@/lib/seo'
import ResearchBadges from './ResearchBadges'

// Rebuilt when an entry is saved in admin (cache tag) and at least hourly.
export const revalidate = 3600

export const metadata: Metadata = pageMetadata({
  title: 'Engineering Research & Publications',
  description:
    'Technical reports, engineering investigations, project documentation and publications by Emmanuel Inambao, each labelled with its type, publication status and whether it was peer-reviewed.',
  path: '/research',
})

export default async function ResearchPage() {
  const items = await getPublishedResearch()
  const groups = RESEARCH_GROUPS.map((group) => ({
    ...group,
    items: items.filter((item) => researchGroup(item) === group.id),
  })).filter((group) => group.items.length > 0)

  return (
    <main className="min-h-screen bg-[#F7F5EF] pb-20 pt-24 text-[#293442] dark:bg-dark-950 dark:text-dark-100">
      <div className="section-container">
        <Link
          href="/"
          className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-[#667384] hover:text-[#10243E] dark:text-dark-400 dark:hover:text-primary-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to portfolio
        </Link>

        <header className="mb-12 max-w-4xl">
          <p className="text-sm font-semibold uppercase tracking-[0.22em] text-[#526E8A] dark:text-accent-400">
            Research &amp; publications
          </p>
          <h1 className="mt-3 font-display text-4xl font-medium text-[#10243E] dark:text-white sm:text-5xl">
            Engineering research and technical writing.
          </h1>
          <p className="mt-5 max-w-3xl text-lg leading-relaxed text-[#667384] dark:text-dark-400">
            Reports, investigations and publications from my engineering work. Each entry states what
            kind of document it is, its publication status, and whether it has been peer-reviewed.
          </p>
          {items.length > 0 && (
            <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4 border-t border-[#E3DED4] pt-6 dark:border-dark-800">
              {[
                [String(items.length), items.length === 1 ? 'Publication' : 'Publications'],
                [String(groups.length), groups.length === 1 ? 'Category' : 'Categories'],
                [String(new Set(items.flatMap((i) => i.researchAreas)).size), 'Research areas'],
              ].map(([n, label]) => (
                <div key={label}>
                  <dt className="text-xs font-semibold uppercase tracking-[0.18em] text-[#7C8792] dark:text-dark-400">{label}</dt>
                  <dd className="mt-1 font-display text-3xl text-[#10243E] dark:text-white">{n}</dd>
                </div>
              ))}
            </dl>
          )}
        </header>

        {groups.length === 0 ? (
          <div className="max-w-3xl rounded-xl border border-dashed border-[#D4CEC4] p-8 dark:border-dark-700">
            <p className="font-medium text-[#10243E] dark:text-white">No research entries are published yet.</p>
            <p className="mt-2 text-[#667384] dark:text-dark-400">
              In the meantime, the{' '}
              <Link href="/case-studies" className="font-medium underline underline-offset-4">
                engineering case studies
              </Link>{' '}
              document how specific systems were designed, built and tested.
            </p>
          </div>
        ) : (
          <div className="space-y-14">
            {groups.map((group) => (
              <section key={group.id} aria-labelledby={`group-${group.id}`}>
                <h2 id={`group-${group.id}`} className="text-2xl font-semibold text-[#10243E] dark:text-white">
                  {group.title}
                </h2>
                <p className="mt-1 text-sm text-[#667384] dark:text-dark-400">{group.description}</p>
                <ul className="mt-6 grid gap-5 lg:grid-cols-2">
                  {group.items.map((item) => (
                    <li key={item.id}>
                      <article className="card flex h-full flex-col overflow-hidden p-0">
                        <Link href={`/research/${item.slug}`} tabIndex={-1} aria-hidden="true" className="block">
                          {item.coverImage ? (
                            // eslint-disable-next-line @next/next/no-img-element -- cover may be a site path or remote photo
                            <img src={item.coverImage} alt="" loading="lazy" className={`aspect-[16/7] w-full border-b border-[#E3DED4] dark:border-dark-800 ${/\.svg($|\?)/i.test(item.coverImage) ? 'bg-white object-contain p-3' : 'object-cover'}`} />
                          ) : (
                            <div className="flex aspect-[16/7] w-full items-center justify-center border-b border-[#E3DED4] bg-gradient-to-br from-[#EEF1F3] to-[#E3DED4] dark:border-dark-800 dark:from-dark-900 dark:to-dark-800">
                              <FileText className="h-10 w-10 text-[#7C8792]" aria-hidden="true" />
                            </div>
                          )}
                        </Link>
                        <div className="flex flex-1 flex-col p-6">
                        <div className="flex flex-wrap items-center gap-3">
                          <ResearchBadges item={item} />
                          {item.reportNumber && <span className="font-mono text-[11px] tracking-wider text-[#7C8792] dark:text-dark-400">{item.reportNumber}</span>}
                        </div>
                        <h3 className="mt-3 text-xl font-semibold text-[#10243E] dark:text-white">
                          <Link href={`/research/${item.slug}`} className="hover:underline">
                            {item.title}
                          </Link>
                        </h3>
                        <p className="mt-1 text-sm text-[#566273] dark:text-dark-300">
                          {item.authors.join(', ')}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-[#7C8792] dark:text-dark-400">
                          {[item.venue, formatPublicationDate(item.publicationDate)].filter(Boolean).join(' · ')}
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden="true" /> {readingMinutes(item)} min read</span>
                        </p>
                        {item.keyPoints.length > 0 ? (
                          <ul className="mt-4 space-y-2 text-sm leading-6 text-[#566273] dark:text-dark-300">
                            {item.keyPoints.slice(0, 3).map((point) => (
                              <li key={point} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-[#3E5871] dark:bg-primary-400" aria-hidden="true" />{point}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-3 line-clamp-3 text-sm leading-6 text-[#566273] dark:text-dark-300">{item.abstract}</p>
                        )}
                        {item.researchAreas.length > 0 && (
                          <div className="mt-4 flex flex-wrap gap-2">
                            {item.researchAreas.map((area) => (
                              <span key={area} className="tech-badge text-xs">
                                {area}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="mt-auto flex flex-wrap gap-4 pt-5 text-sm font-semibold">
                          <Link
                            href={`/research/${item.slug}`}
                            className="inline-flex items-center gap-1.5 text-[#3E5871] hover:underline dark:text-primary-300"
                          >
                            Read the report <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                          </Link>
                          {item.documentUrl && (
                            <a
                              href={item.documentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-[#3E5871] hover:underline dark:text-primary-300"
                            >
                              <FileText className="h-4 w-4" aria-hidden="true" /> PDF
                            </a>
                          )}
                        </div>
                        </div>
                      </article>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
