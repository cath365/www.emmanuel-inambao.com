import 'server-only'

import { blobUrlFromToken } from '@/lib/blob-path'
import { publicBlobToken } from '@/lib/blob-json'
import { caseStudies as staticCaseStudies, type CaseStudy } from '@/lib/case-studies'

const DYNAMIC_CASE_STUDIES_PATH = 'data/portfolio/caseStudies.json'

async function readDynamicCaseStudies(): Promise<CaseStudy[]> {
  try {
    const token = publicBlobToken()
    if (!token) return []

    // Public reads by URL are not advanced operations; list() is, and it ran on
    // every case-study view purely to resolve a pathname that never varies.
    const url = new URL(blobUrlFromToken(DYNAMIC_CASE_STUDIES_PATH, token, 'public'))
    url.searchParams.set('v', String(Date.now()))

    const response = await fetch(url, {
      cache: 'no-store',
    })

    if (response.status === 404) return []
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

export async function getAllCaseStudies(): Promise<CaseStudy[]> {
  const dynamicStudies = await readDynamicCaseStudies()
  const merged = new Map<string, CaseStudy>()

  for (const study of staticCaseStudies) merged.set(study.slug, study)
  for (const study of dynamicStudies) {
    if (!study?.slug) continue
    const staticStudy = merged.get(study.slug)
    merged.set(study.slug, staticStudy ? { ...staticStudy, ...study } : study)
  }

  return Array.from(merged.values())
}

export async function getCaseStudyBySlug(slug: string): Promise<CaseStudy | null> {
  const studies = await getAllCaseStudies()
  return studies.find(study => study.slug === slug) || null
}
