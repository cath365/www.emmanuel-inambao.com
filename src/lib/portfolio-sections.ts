import 'server-only'
import { put } from '@vercel/blob'
import { readPublicJson, storageToken } from '@/lib/blob-json'

// Public portfolio sections live at data/portfolio/<key>.json in the PUBLIC Blob
// store: anyone can read them. Never write unpublished content here.

export function portfolioBlobPath(key: string) {
  return `data/portfolio/${key}.json`
}

export async function readPortfolioSection(key: string) {
  return readPublicJson<unknown>(portfolioBlobPath(key))
}

export class WriteVerificationError extends Error {}

export async function writePortfolioSection(key: string, data: unknown) {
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
