import 'server-only'
import { get, list } from '@vercel/blob'
import { storageToken } from '@/lib/blob-json'
import { insertDocumentIfMissing } from '@/lib/document-store'

// One-way copy of saved JSON from the old Vercel Blob stores into Postgres.
// Safe to run repeatedly: a document already in the database is never
// overwritten, so newer edits made after the switch always win.

export interface ImportResult {
  store: 'public' | 'private'
  found: number
  imported: string[]
  skipped: number
  failed: Array<{ path: string; error: string }>
  error?: string
}

const SKIP_PREFIXES = ['data/selftest/']

async function readBlobJson(access: 'public' | 'private', token: string, pathname: string, url: string) {
  if (access === 'private') {
    const result = await get(pathname, { access: 'private', token, useCache: false })
    if (!result || result.statusCode !== 200) throw new Error('not readable')
    return new Response(result.stream).json()
  }
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

async function importStore(access: 'public' | 'private'): Promise<ImportResult> {
  const result: ImportResult = { store: access, found: 0, imported: [], skipped: 0, failed: [] }
  let token: string
  try {
    token = storageToken(access)
  } catch (error) {
    return { ...result, error: error instanceof Error ? error.message : String(error) }
  }

  try {
    let cursor: string | undefined
    do {
      const page = await list({ prefix: 'data/', token, cursor, limit: 1000 })
      for (const blob of page.blobs) {
        if (!blob.pathname.endsWith('.json') || SKIP_PREFIXES.some(p => blob.pathname.startsWith(p))) continue
        result.found += 1
        try {
          const data = await readBlobJson(access, token, blob.pathname, blob.url)
          if (await insertDocumentIfMissing(blob.pathname, data)) result.imported.push(blob.pathname)
          else result.skipped += 1
        } catch (error) {
          result.failed.push({ path: blob.pathname, error: error instanceof Error ? error.message : String(error) })
        }
      }
      cursor = page.hasMore ? page.cursor : undefined
    } while (cursor)
  } catch (error) {
    // Typically "store has been suspended" until the Blob quota resets.
    result.error = error instanceof Error ? error.message : String(error)
  }
  return result
}

export async function importFromBlob(): Promise<ImportResult[]> {
  // Public first: portfolio sections. Private second: leads, drafts, analytics.
  return [await importStore('public'), await importStore('private')]
}
