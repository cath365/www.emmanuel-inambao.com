import 'server-only'
import { list } from '@vercel/blob'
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
    await list({ token, limit: 1, ...(access === 'private' ? { access: 'private' as const } : {}) })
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
      return {
        ok: false,
        access,
        reason: 'suspended',
        message: `The ${access} Blob store is suspended. Check its status in the Vercel dashboard and reconnect it.`,
      }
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
