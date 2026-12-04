import 'server-only'
import { BlobNotFoundError, head } from '@vercel/blob'
import { publicBlobToken, storageToken } from '@/lib/blob-json'

// Replaces the old storageError() guesswork. The previous message asserted that
// a token was missing or belonged to the wrong store, which is only one of
// several ways Blob can fail. Each check below reports what actually happened,
// and the message never claims a cause it has not verified.

export type StorageDiagnosis = {
  ok: boolean
  access: 'public' | 'private'
  /** Machine-readable failure kind, for the admin UI and logs. */
  reason:
    | 'ok'
    | 'missing-token'
    | 'invalid-token'
    | 'store-not-found'
    | 'suspended'
    | 'network'
    | 'unknown'
  message: string
  tokenHint?: string
}

/**
 * The single explanation used everywhere a suspension is reported.
 *
 * Wording matters here: on a Hobby plan the store rejects writes while
 * list()/head() keep succeeding, which is exactly how the admin used to end up
 * telling people their change "is safe to retry" when retrying could never work.
 */
export function suspendedMessage(access: 'public' | 'private'): string {
  return (
    `The ${access} Blob store is suspended, so nothing can be written to it. On the Hobby plan this ` +
    `happens when a usage limit is exceeded (most often the 2,000 advanced operations per 30 days). ` +
    `Access resumes automatically when that window rolls off, or immediately on the Pro plan. ` +
    `Your existing data is preserved. Reads and metadata checks can still succeed while writes are ` +
    `blocked, so retrying the save will not help — saving works again once the suspension lifts.`
  )
}

function hintFor(access: 'public' | 'private'): string {
  return access === 'public'
    ? 'public Blob store (Project → Settings → Storage)'
    : 'private Blob store (Project → Settings → Storage)'
}

/** Extracts the Blob error code across SDK versions. */
function blobErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return ''
  const candidate = error as { name?: string; code?: string; message?: string }
  return `${candidate.name ?? ''} ${candidate.code ?? ''} ${candidate.message ?? ''}`.toLowerCase()
}

/**
 * Verifies a Blob store by performing a real authenticated call.
 *
 * Presence of an env var proves nothing: Vercel injects store tokens under
 * generated names (e.g. BLOD_READ_WRITE_TOKEN) and a stale hand-pasted token
 * can sit alongside them. Only an actual request tells us whether storage
 * works.
 */
export async function diagnoseStorage(access: 'public' | 'private'): Promise<StorageDiagnosis> {
  let token: string
  try {
    token = storageToken(access)
  } catch {
    const key =
      access === 'public' ? 'PUBLIC_BLOB_READ_WRITE_TOKEN' : 'PRIVATE_BLOB_READ_WRITE_TOKEN'
    return {
      ok: false,
      access,
      reason: 'missing-token',
      tokenHint: key,
      message:
        `No ${access} Blob token is set for this deployment. Connect the ${hintFor(access)} ` +
        `and redeploy. Vercel names the token automatically (BLOD_READ_WRITE_TOKEN or ` +
        `PUBLIC_BLOB_READ_WRITE_TOKEN for the public store).`,
    }
  }

  try {
    // Probe with head() on a path that is never written. head() is a *simple*
    // operation, while list() is an advanced one on every plan - and diagnosing
    // a failure should not consume the very quota that caused it.
    //
    // A 404 (BlobNotFoundError) still proves the store answered, which is what
    // this check is for.
    try {
      await head('data/.storage-probe', { token })
    } catch (probeError) {
      const name = (probeError as { name?: string } | null)?.name ?? ''
      const text = blobErrorCode(probeError)
      // A missing *blob* proves the store answered, which is all this check
      // needs. A missing *store* does not, and its error name
      // ("BlobStoreNotFoundError") also contains "notfound", so the store-level
      // failures have to be excluded explicitly before trusting the match.
      const storeBroken =
        /store[\s_-]*not[\s_-]*found|storenotfound|suspended|forbidden|unauthorized|access denied/.test(
          text
        )
      const blobMissing =
        probeError instanceof BlobNotFoundError ||
        name === 'BlobNotFoundError' ||
        /blobnotfounderror|(^|[^a-z])not_found/.test(text)
      if (!blobMissing || storeBroken) throw probeError
    }
    return { ok: true, access, reason: 'ok', message: `The ${access} Blob store is reachable.` }
  } catch (error) {
    const code = blobErrorCode(error)
    const detail = error instanceof Error ? error.message : String(error)

    // Note: match camelCase error names too ("BlobStoreNotFoundError"), and
    // check this before the network branch because "storenotfound" contains
    // the substring "enotfound".
    if (
      code.includes('store not found') ||
      code.includes('store_not_found') ||
      code.includes('storenotfound')
    ) {
      return {
        ok: false,
        access,
        reason: 'store-not-found',
        message:
          `The ${access} Blob store this token points at no longer exists. It was most likely ` +
          `deleted, or the token belongs to a different store. Reconnect the ${hintFor(access)} ` +
          `and redeploy.`,
      }
    }
    if (code.includes('suspended')) {
      return { ok: false, access, reason: 'suspended', message: suspendedMessage(access) }
    }
    if (
      code.includes('forbidden') ||
      code.includes('unauthorized') ||
      code.includes('access denied')
    ) {
      return {
        ok: false,
        access,
        reason: 'invalid-token',
        message:
          `The ${access} Blob token was rejected. It may be revoked, expired, or belong to the ` +
          `${access === 'public' ? 'private' : 'public'} store instead. Reconnect the ${hintFor(access)} ` +
          `and redeploy.`,
      }
    }
    if (
      code.includes('fetch failed') ||
      code.includes('enotfound') || // DNS name lookup failure, e.g. getaddrinfo ENOTFOUND
      code.includes('econnrefused') ||
      code.includes('etimedout') ||
      code.includes('timeout')
    ) {
      return {
        ok: false,
        access,
        reason: 'network',
        message: `The ${access} Blob store could not be reached from this deployment. This is usually transient; retry shortly.`,
      }
    }
    return {
      ok: false,
      access,
      reason: 'unknown',
      message: `The ${access} Blob store failed for an unrecognised reason: ${detail}`,
    }
  }
}

/** Runs both store checks at once; never throws. */
export async function diagnoseAllStorage() {
  const [publicStore, privateStore] = await Promise.all([
    diagnoseStorage('public'),
    diagnoseStorage('private'),
  ])
  return { publicStore, privateStore }
}

/** True when a public Blob token exists at all (cheap pre-flight check). */
export function hasPublicBlobToken(): boolean {
  try {
    return Boolean(publicBlobToken())
  } catch {
    return false
  }
}
