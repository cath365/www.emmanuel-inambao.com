import 'server-only'

import { list } from '@vercel/blob'
import { publicBlobToken } from '@/lib/blob-json'
import { databaseReady, readDocument } from '@/lib/document-store'
import { caseStudies as staticCaseStudies, type CaseStudy } from '@/lib/case-studies'
import { readDrafts } from '@/lib/case-study-store'

const DYNAMIC_CASE_STUDIES_PATH = 'data/portfolio/caseStudies.json'

async function readDynamicCaseStudies(): Promise<CaseStudy[]> {
  try {
    if (databaseReady()) {
      const stored = (await readDocument<unknown>(DYNAMIC_CASE_STUDIES_PATH))?.data
      return Array.isArray(stored) ? (stored as CaseStudy[]) : []
    }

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

// Private drafts, for an authenticated admin's preview only.
async function readDraftsSafely(): Promise<CaseStudy[]> {
  if (!process.env.PRIVATE_BLOB_READ_WRITE_TOKEN?.trim()) return []
  try {
    return await readDrafts()
  } catch (error) {
    console.error('Unable to load case-study drafts:', error)
    return []
  }
}

export async function getAllCaseStudies({ includeDrafts = false }: ReadOptions = {}): Promise<CaseStudy[]> {
  const dynamicStudies = [
    ...(await readDynamicCaseStudies()),
    ...(includeDrafts ? await readDraftsSafely() : []),
  ]
  const merged = new Map<string, CaseStudy>()

  for (const study of staticCaseStudies) merged.set(study.slug, study)
  for (const study of dynamicStudies) {
    if (!study?.slug) continue
    const staticStudy = merged.get(study.slug)
    merged.set(study.slug, staticStudy ? { ...staticStudy, ...study } : study)
  }

  const all = Array.from(merged.values())
  // The public file never holds drafts any more, but older saves might until an
  // admin opens Case Studies (which moves them), so keep filtering here too.
  return includeDrafts ? all : all.filter(study => study.draft !== true)
}

export async function getCaseStudyBySlug(slug: string, options: ReadOptions = {}): Promise<CaseStudy | null> {
  const studies = await getAllCaseStudies(options)
  return studies.find(study => study.slug === slug) || null
}
