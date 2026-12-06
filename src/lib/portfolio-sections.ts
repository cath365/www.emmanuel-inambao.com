import 'server-only'
import { put } from '@vercel/blob'
import { readPublicJson, storageToken } from '@/lib/blob-json'
import { databaseReady, readDocument, writeDocument } from '@/lib/document-store'
import { isDeepStrictEqual } from 'util'

// Public portfolio sections live at data/portfolio/<key>.json (Postgres when
// DATABASE_URL is set, else the PUBLIC Blob store, where anyone can read them).
// Never write unpublished content here.

export function portfolioBlobPath(key: string) {
  return `data/portfolio/${key}.json`
}

export async function readPortfolioSection(key: string) {
  return readPublicJson<unknown>(portfolioBlobPath(key))
}

export class WriteVerificationError extends Error {}

export async function writePortfolioSection(key: string, data: unknown) {
  if (databaseReady()) {
    // Postgres reads are immediately consistent; the read-back still guards the admin's "saved" message.
    // JSON round-trips through jsonb, so compare content rather than text.
    const expected = JSON.parse(JSON.stringify(data ?? null))
    await writeDocument(portfolioBlobPath(key), expected)
    const stored = await readDocument(portfolioBlobPath(key))
    if (!stored || !isDeepStrictEqual(stored.data, expected)) {
      throw new WriteVerificationError('The section was saved but reading it back returned different content.')
    }
    return
  }

  const token = storageToken('public')

  const payload = JSON.stringify(data)
  const blob = await put(portfolioBlobPath(key), payload, {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
    token,
  })

  // Read back what was just written. If this does not match, the save did not
  // actually take effect and the admin must not be told it succeeded.
  const verifyUrl = new URL(blob.url)
  verifyUrl.searchParams.set('v', String(Date.now()))
  const verification = await fetch(verifyUrl, { cache: 'no-store' })

  if (!verification.ok) {
    throw new WriteVerificationError(
      `The file was written but could not be read back (HTTP ${verification.status}).`
    )
  }

  const persisted = await verification.text()
  if (persisted !== payload) {
    // Almost always the CDN serving the previous version of the same path.
    throw new WriteVerificationError(
      'The file was written but the stored copy still shows the previous version.'
    )
  }
}
