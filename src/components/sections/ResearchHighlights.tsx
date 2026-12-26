import Link from 'next/link'
import { ArrowRight, Clock } from 'lucide-react'
import { getPublishedResearch } from '@/lib/research-store'
import { RESEARCH_KINDS, readingMinutes } from '@/lib/research'

// Home-page teaser for /research: the three newest published reports.
// Renders nothing until at least one report is published.
export default async function ResearchHighlights() {
  const items = (await getPublishedResearch()).slice(0, 3)
  if (!items.length) return null

  return (
    <section id="research" className="bg-[#F7F5EF] py-20 dark:bg-dark-950 lg:py-28" aria-labelledby="research-heading">
      <div className="section-container">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-3xl">
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-[#526E8A] dark:text-primary-400">Research &amp; technical reports</p>
            <h2 id="research-heading" className="section-heading mt-2">How the systems were designed, and what has been tested.</h2>
            <p className="section-subheading mt-4">
              Full write-ups with diagrams, requirements, test plans and an honest status of what is verified and what is not.
            </p>
          </div>
          <Link href="/research" className="inline-flex items-center gap-2 text-sm font-semibold text-[#10243E] underline-offset-4 hover:underline dark:text-primary-300">
            See all research <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <ul className="grid gap-5 md:grid-cols-3">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={`/research/${item.slug}`}
                className="group flex h-full flex-col overflow-hidden rounded-sm border border-[#DDD7CC] bg-white/70 transition hover:border-[#526E8A] dark:border-dark-800 dark:bg-dark-900/55 dark:hover:border-primary-500"
              >
                {item.coverImage ? (
                  // eslint-disable-next-line @next/next/no-img-element -- covers may be SVG diagrams or remote photos
                  <img
                    src={item.coverImage}
                    alt=""
                    loading="lazy"
                    className={`aspect-[16/8] w-full border-b border-[#E3DED4] dark:border-dark-800 ${/\.svg($|\?)/i.test(item.coverImage) ? 'bg-white object-contain p-3' : 'object-cover'}`}
                  />
                ) : (
                  <div className="aspect-[16/8] w-full border-b border-[#E3DED4] bg-gradient-to-br from-[#E9EEF3] to-[#F7F5EF] dark:border-dark-800 dark:from-dark-900 dark:to-dark-950" />
                )}
                <div className="flex flex-1 flex-col p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#7A8491] dark:text-dark-500">
                    {RESEARCH_KINDS[item.kind]}{item.reportNumber ? ` · ${item.reportNumber}` : ''}
                  </p>
                  <h3 className="mt-2 text-lg font-semibold leading-snug text-[#10243E] group-hover:underline group-hover:underline-offset-4 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 line-clamp-3 text-sm leading-6 text-[#667384] dark:text-dark-400">
                    {item.keyPoints[0] || item.abstract}
                  </p>
                  <p className="mt-auto flex items-center gap-1.5 pt-4 text-xs text-[#7A8491] dark:text-dark-500">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {readingMinutes(item)} min read
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
