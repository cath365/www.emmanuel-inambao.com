import 'server-only'
import { unstable_cache } from 'next/cache'
import { readPrivateJson, updatePrivateJson } from '@/lib/blob-json'
import { sortResearch, validateResearchItem, type ResearchItem } from '@/lib/research'

// Research entries live in the PRIVATE Blob store (like contact leads), not in
// the public data/portfolio/*.json files: anything in the public store can be
// fetched by anyone who knows its URL, which would expose unpublished drafts.
// Public pages read through getPublishedResearch(), which drops drafts.
export const RESEARCH_PATH = 'data/research.json'
export const RESEARCH_CACHE_TAG = 'research'

// Stored entries are re-validated on read so old or hand-edited data is safe to
// render. A published entry that no longer passes (for example after a rule
// change) is demoted to a draft rather than shown or silently dropped.
function clean(items: unknown): ResearchItem[] {
  if (!Array.isArray(items)) return []
  return items.flatMap((entry) => {
    const stored = (entry && typeof entry === 'object' ? entry : {}) as Partial<ResearchItem>
    const result = validateResearchItem(stored)
    const usable = result.ok ? result : validateResearchItem({ ...stored, draft: true })
    if (!usable.ok) return []
    return [{ ...usable.item, updatedAt: stored.updatedAt || usable.item.updatedAt }]
  })
}

/** Every entry, drafts included. Admin use only. Throws when storage is unavailable. */
export async function readAllResearch(): Promise<ResearchItem[]> {
  return sortResearch(clean(await readPrivateJson<unknown>(RESEARCH_PATH, [])))
}

export async function updateResearch(change: (items: ResearchItem[]) => ResearchItem[]) {
  return updatePrivateJson<ResearchItem[]>(RESEARCH_PATH, [], (stored) => change(clean(stored)))
}

const readPublished = unstable_cache(
  async () => (await readAllResearch()).filter((item) => !item.draft),
  ['published-research'],
  { tags: [RESEARCH_CACHE_TAG], revalidate: 3600 }
)

/**
 * Published entries for public pages. Returns [] (and logs) when storage is not
 * configured or unreachable, so /research shows its empty state instead of failing.
 */
export async function getPublishedResearch(): Promise<ResearchItem[]> {
  if (!process.env.PRIVATE_BLOB_READ_WRITE_TOKEN?.trim()) return []
  try {
    return await readPublished()
  } catch (error) {
    console.error('Research read failed:', error instanceof Error ? error.message : error)
    return []
  }
}

/** One entry by slug. Drafts only when includeDrafts (a logged-in admin previewing). */
export async function getResearchBySlug(slug: string, { includeDrafts = false } = {}) {
  if (includeDrafts) {
    try {
      return (await readAllResearch()).find((item) => item.slug === slug) ?? null
    } catch (error) {
      console.error('Research read failed:', error instanceof Error ? error.message : error)
      return null
    }
  }
  return (await getPublishedResearch()).find((item) => item.slug === slug) ?? null
}
