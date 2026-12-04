'use client'

export type PortfolioSaveState = 'saving' | 'saved' | 'error'

export interface PortfolioSaveEventDetail {
  key: string
  state: PortfolioSaveState
  message?: string
}

// Last known ETag per section. Undefined means "no previous version", which
// lets the first save of a new section succeed without a conflict.
const etags = new Map<string, string>()

/**
 * The ETag to send with a save, or undefined when there is no stored version.
 *
 * A failure here must not block the save: if the ETag cannot be read, the write
 * proceeds unguarded exactly as it did before conflict detection existed.
 */
async function currentEtag(key: string): Promise<string | undefined> {
  if (etags.has(key)) return etags.get(key)
  try {
    const response = await fetch(`/api/portfolio-data?key=${encodeURIComponent(key)}&etag=1`, {
      cache: 'no-store',
      credentials: 'include',
    })
    const etag = response.headers.get('X-Blob-Etag')
    if (etag) etags.set(key, etag)
    return etag || undefined
  } catch {
    return undefined
  }
}

function emit(detail: PortfolioSaveEventDetail) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<PortfolioSaveEventDetail>('portfolio-save-state', { detail })
  )
}

export async function persistPortfolioData(key: string, data: unknown) {
  emit({ key, state: 'saving' })

  try {
    // Send the ETag of the version this edit was based on, so the server can
    // reject a save that would overwrite a change made in another tab. A 409
    // means "reload and reapply", not "try again".
    const expectedEtag = await currentEtag(key)

    const response = await fetch('/api/portfolio-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      cache: 'no-store',
      body: JSON.stringify({ key, data, expectedEtag }),
    })

    const payload = await response.json().catch(() => null)

    // Remember the version we just wrote so a second save in this tab does not
    // report a conflict against our own change.
    if (payload?.etag) etags.set(key, String(payload.etag))

    if (!response.ok || payload?.success !== true) {
      const message = payload?.error || `Unable to save ${key}.`
      throw new Error(message)
    }

    emit({ key, state: 'saved' })

    // Lets other open portfolio tabs refresh after a successful admin change.
    try {
      localStorage.setItem(
        'portfolio_last_published_change',
        JSON.stringify({ key, at: Date.now() })
      )
    } catch {
      // localStorage can be unavailable in privacy-restricted browsers.
    }

    return payload
  } catch (error) {
    const message = error instanceof Error ? error.message : `Unable to save ${key}.`
    emit({ key, state: 'error', message })
    throw error
  }
}
