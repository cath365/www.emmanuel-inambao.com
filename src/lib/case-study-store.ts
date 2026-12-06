import 'server-only'
import { readPrivateJson, updatePrivateJson } from '@/lib/blob-json'
import { readPortfolioSection, writePortfolioSection } from '@/lib/portfolio-sections'
import type { CaseStudy } from '@/lib/case-studies'

// Case studies saved in admin live in one of two places, never both:
// - published: data/portfolio/caseStudies.json in the PUBLIC store (served to the site);
// - drafts:    data/case-study-drafts.json in the PRIVATE store (admin only).
// Anything in the public store can be fetched by anyone, so drafts must not go there.
export const DRAFTS_PATH = 'data/case-study-drafts.json'

const hasSlug = (item: unknown): item is CaseStudy =>
  Boolean(item && typeof item === 'object' && typeof (item as CaseStudy).slug === 'string')

async function readPublished(): Promise<CaseStudy[]> {
  const data = await readPortfolioSection('caseStudies')
  return Array.isArray(data) ? data.filter(hasSlug) : []
}

export async function readDrafts(): Promise<CaseStudy[]> {
  const data = await readPrivateJson<unknown>(DRAFTS_PATH, [])
  return Array.isArray(data) ? data.filter(hasSlug).map((study) => ({ ...study, draft: true })) : []
}

async function writePublished(studies: CaseStudy[]) {
  await writePortfolioSection(
    'caseStudies',
    studies.map(({ draft: _draft, ...study }) => study)
  )
}

async function updateDrafts(change: (drafts: CaseStudy[]) => CaseStudy[]) {
  await updatePrivateJson<CaseStudy[]>(DRAFTS_PATH, [], (current) =>
    change((Array.isArray(current) ? current : []).filter(hasSlug)).map((study) => ({ ...study, draft: true }))
  )
}

/**
 * Moves any draft still sitting in the public file (saved before drafts became
 * private) into private storage. Private copy is written first, so a failure
 * part-way can leave a duplicate but never loses a study.
 * Returns how many were moved.
 */
export async function migratePublicDrafts(): Promise<number> {
  const published = await readPublished()
  const stray = published.filter((study) => study.draft === true)
  if (!stray.length) return 0
  const straySlugs = new Set(stray.map((study) => study.slug))
  await updateDrafts((drafts) => [...drafts.filter((d) => !straySlugs.has(d.slug)), ...stray])
  await writePublished(published.filter((study) => !straySlugs.has(study.slug)))
  return stray.length
}

/** Every admin-saved study, published and draft, each slug once (draft wins if both exist). */
export async function readAllSaved(): Promise<CaseStudy[]> {
  const [published, drafts] = await Promise.all([readPublished(), readDrafts()])
  const draftSlugs = new Set(drafts.map((study) => study.slug))
  return [
    ...published.filter((study) => !draftSlugs.has(study.slug)).map((study) => ({ ...study, draft: false })),
    ...drafts,
  ]
}

export class PartialSaveError extends Error {}

/**
 * Saves a study as a draft (private) or published (public) and removes it from
 * the other store, so a slug lives in exactly one place.
 */
export async function saveStudy(study: CaseStudy, asDraft: boolean) {
  const clean: CaseStudy = { ...study, draft: asDraft }
  if (asDraft) {
    await updateDrafts((drafts) => [...drafts.filter((d) => d.slug !== clean.slug), clean])
    const published = await readPublished()
    if (published.some((item) => item.slug === clean.slug)) {
      try {
        await writePublished(published.filter((item) => item.slug !== clean.slug))
      } catch (error) {
        throw new PartialSaveError(
          `The draft was saved, but the published version could not be taken down, so it is still public. Try saving as draft again. (${error instanceof Error ? error.message : error})`
        )
      }
    }
  } else {
    const published = await readPublished()
    await writePublished([...published.filter((item) => item.slug !== clean.slug), clean])
    try {
      await updateDrafts((drafts) => drafts.filter((d) => d.slug !== clean.slug))
    } catch {
      // The study is published; a leftover private draft only affects the admin
      // view, where the draft copy is shown until it is removed or republished.
      throw new PartialSaveError(
        'Published, but the old private draft could not be removed. Publish again to clear it.'
      )
    }
  }
}

/** Removes the admin-saved copy from both stores (a built-in study reverts to its code version). */
export async function removeStudy(slug: string) {
  const drafts = await readDrafts()
  if (drafts.some((d) => d.slug === slug)) await updateDrafts((items) => items.filter((d) => d.slug !== slug))
  const published = await readPublished()
  if (published.some((item) => item.slug === slug)) {
    await writePublished(published.filter((item) => item.slug !== slug))
  }
}
