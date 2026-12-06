import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getCaseStudyBySlug } from '@/lib/case-study-runtime'
import { isAuthenticated } from '@/lib/auth-helpers'
import { jsonLd, pageMetadata } from '@/lib/seo'
import { generateCaseStudySchema } from '@/lib/schema'
import CaseStudyContent from './CaseStudyContent'

export const dynamic = 'force-dynamic'

// Drafts are visible only to a logged-in admin (for preview) and are never indexed.
async function loadStudy(slug: string) {
  return getCaseStudyBySlug(slug, { includeDrafts: await isAuthenticated() })
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const study = await loadStudy(params.slug)

  if (!study) return { title: 'Case Study Not Found' }

  return pageMetadata({
    title: study.title + ' — Engineering Case Study',
    description: study.subtitle ? `${study.subtitle}. ${study.overview}` : study.overview,
    path: '/case-studies/' + study.slug,
    type: 'article',
    tags: study.technologies,
    noIndex: study.draft === true,
  })
}

export default async function CaseStudyPage({ params }: { params: { slug: string } }) {
  const study = await loadStudy(params.slug)
  if (!study) notFound()
  return (
    <>
      {!study.draft && (
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(generateCaseStudySchema(study))} />
      )}
      <CaseStudyContent study={study} />
    </>
  )
}
