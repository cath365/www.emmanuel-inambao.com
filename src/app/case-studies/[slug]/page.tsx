import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getCaseStudyBySlug } from '@/lib/case-study-runtime'
import { isAuthenticated } from '@/lib/auth-helpers'
import CaseStudyContent from './CaseStudyContent'

export const dynamic = 'force-dynamic'

// Drafts are visible only to a logged-in admin (for preview) and are never indexed.
async function loadStudy(slug: string) {
  return getCaseStudyBySlug(slug, { includeDrafts: await isAuthenticated() })
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const study = await loadStudy(params.slug)

  if (!study) return { title: 'Case Study Not Found' }

  return {
    title: study.title + ' | Case Study',
    description: study.overview,
    alternates: { canonical: '/case-studies/' + study.slug },
    ...(study.draft ? { robots: { index: false, follow: false } } : {}),
  }
}

export default async function CaseStudyPage({ params }: { params: { slug: string } }) {
  const study = await loadStudy(params.slug)
  if (!study) notFound()
  return <CaseStudyContent study={study} />
}
