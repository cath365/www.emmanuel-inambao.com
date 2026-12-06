'use client'

import type { CaseStudy } from '@/lib/case-studies'
import type { Project } from '@/lib/project-catalog'

async function caseStudyRequest(body: unknown): Promise<CaseStudy[]> {
  const response = await fetch('/api/case-studies', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    cache: 'no-store',
    body: JSON.stringify(body),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || payload?.success !== true) throw new Error(payload?.error || 'The case study could not be saved.')
  return payload.studies
}

/** Every admin-saved study, published and draft. */
export async function loadSavedCaseStudies(): Promise<CaseStudy[]> {
  const response = await fetch('/api/case-studies', { cache: 'no-store', credentials: 'include' })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error || 'Unable to load saved case studies.')
  return payload.studies
}

// Saves one study. draft: true keeps it in private storage (and takes down any
// published copy); otherwise it is published. Returns all saved studies.
export async function publishCaseStudy(study: CaseStudy): Promise<CaseStudy[]> {
  return caseStudyRequest({ action: 'save', study, draft: study.draft === true })
}

/** Removes the saved copy; a built-in study reverts to its version in code. */
export async function removeSavedCaseStudy(slug: string): Promise<CaseStudy[]> {
  return caseStudyRequest({ action: 'delete', slug })
}

export async function generateCaseStudy(project: Project): Promise<{ caseStudy: CaseStudy; source: 'groq' | 'local'; warning?: string }> {
  const response = await fetch('/api/ai/case-study', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    cache: 'no-store',
    body: JSON.stringify({ projectId: project.id, project }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload?.caseStudy) throw new Error(payload?.error || 'Could not generate the case study.')
  return { caseStudy: payload.caseStudy, source: payload.source === 'groq' ? 'groq' : 'local', warning: payload.warning }
}

// Runs when a new project is created: writes a case study and saves it as a DRAFT.
// AI output is never published without review, because it can state things the
// project record does not support. Approve it in admin → Case Studies.
export async function autoDraftCaseStudy(project: Project) {
  const { caseStudy, source } = await generateCaseStudy(project)
  await publishCaseStudy({ ...caseStudy, draft: true })
  return { slug: caseStudy.slug, source }
}
