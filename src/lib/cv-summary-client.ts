import type { Project } from '@/lib/project-catalog'

// Admin helper: asks the server to write a project's CV description.
export async function requestCvSummary(project: Project): Promise<{ summary: string; source: 'ai' | 'local' }> {
  const response = await fetch('/api/ai/cv-summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    cache: 'no-store',
    body: JSON.stringify({ project }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || typeof payload?.summary !== 'string' || !payload.summary.trim()) {
    throw new Error(payload?.error || 'Could not write the CV description.')
  }
  return { summary: payload.summary.trim(), source: payload.source === 'ai' ? 'ai' : 'local' }
}
