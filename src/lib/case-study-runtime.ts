import 'server-only'

import { list } from '@vercel/blob'
import { publicBlobToken } from '@/lib/blob-json'
import { caseStudies as staticCaseStudies, type CaseStudy } from '@/lib/case-studies'

const DYNAMIC_CASE_STUDIES_PATH = 'data/portfolio/caseStudies.json'

async function readDynamicCaseStudies(): Promise<CaseStudy[]> {
  try {
    const token = publicBlobToken()
    if (!token) return []

    const { blobs } = await list({
      prefix: DYNAMIC_CASE_STUDIES_PATH,
      token,
    })

    if (blobs.length === 0) return []

    const url = new URL(blobs[0].url)
    url.searchParams.set('v', String(Date.now()))

    const response = await fetch(url, {
      cache: 'no-store',
    })

    if (!response.ok) {
      console.error('Unable to read published case studies:', response.status)
      return []
    }

    const payload = await response.json()
    return Array.isArray(payload) ? payload : []
  } catch (error) {
    console.error('Unable to load dynamic case studies:', error)
    return []
  }
}

interface ReadOptions {
  /** Include studies marked draft. Only pass true for an authenticated admin. */
  includeDrafts?: boolean
}

export async function getAllCaseStudies({ includeDrafts = false }: ReadOptions = {}): Promise<CaseStudy[]> {
  const dynamicStudies = await readDynamicCaseStudies()
  const merged = new Map<string, CaseStudy>()

  for (const study of staticCaseStudies) merged.set(study.slug, study)
  for (const study of dynamicStudies) {
    if (!study?.slug) continue
    const staticStudy = merged.get(study.slug)
    merged.set(study.slug, staticStudy ? { ...staticStudy, ...study } : study)
  }

  const all = Array.from(merged.values())
  // Studies saved before the draft flag existed have no `draft` field and stay public.
  return includeDrafts ? all : all.filter(study => study.draft !== true)
}

export async function getCaseStudyBySlug(slug: string, options: ReadOptions = {}): Promise<CaseStudy | null> {
  const studies = await getAllCaseStudies(options)
  return studies.find(study => study.slug === slug) || null
}
