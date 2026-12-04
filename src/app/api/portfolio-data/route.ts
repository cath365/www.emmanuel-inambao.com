import { NextRequest, NextResponse } from 'next/server'
import { BlobStoreSuspendedError, put } from '@vercel/blob'
import { isAuthenticated } from '@/lib/auth-helpers'

import { revalidateTag } from 'next/cache'
import { readPublicJson, storageError, storageToken } from '@/lib/blob-json'
import { diagnoseStorage, suspendedMessage } from '@/lib/blob-diagnostics'
import { PORTFOLIO_CACHE_TAG } from '@/lib/portfolio-server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const ALLOWED_KEYS = [
  'profile',
  'projects',
  'testimonials',
  'certifications',
  'experiences',
  'services',
  'gallery',
  'resources',
  'audio',
  'skills',
  'caseStudies',
  'marketPricing',
  'institutionalPrograms',
]

function blobPath(key: string) {
  return `data/portfolio/${key}.json`
}

async function readSection(key: string) {
  return readPublicJson<unknown>(blobPath(key))
}

async function writeSection(key: string, data: unknown) {
  const token = storageToken('public')

  const payload = JSON.stringify(data)
  const blob = await put(blobPath(key), payload, {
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

class WriteVerificationError extends Error {}

/**
 * Detects a suspended store from a write failure.
 *
 * Matches the SDK error class and the raw message, because the failing call may
 * be wrapped by the caller and the class can be lost across that boundary.
 */
function isStoreSuspended(error: unknown): boolean {
  if (error instanceof BlobStoreSuspendedError) return true
  const text =
    error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '')
  return /suspended/i.test(text)
}

export async function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get('key')
  if (!key || !ALLOWED_KEYS.includes(key)) {
    return NextResponse.json(null)
  }
  let data
  try {
    data = await readSection(key)
  } catch (error) {
    console.error('Portfolio data read failed:', error)
    if (await isAuthenticated())
      return NextResponse.json({ error: storageError('public') }, { status: 503 })
    data = null
  }
  return NextResponse.json(data, {
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    },
  })
}

export async function POST(request: NextRequest) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const { key, data } = await request.json()
    if (!key || !ALLOWED_KEYS.includes(key)) {
      return NextResponse.json({ error: 'Invalid key' }, { status: 400 })
    }
    await writeSection(key, data)
    revalidateTag(PORTFOLIO_CACHE_TAG)
    return NextResponse.json(
      { success: true, key, publishedAt: new Date().toISOString() },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        },
      }
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error('Portfolio data save failed:', message)

    // Only claim a token problem after checking the store. The old code replied
    // with "check that PUBLIC_BLOB_READ_WRITE_TOKEN belongs to the public store"
    // for every failure, including validation and transient errors, which sent
    // people hunting through Vercel env vars for a problem that was not there.
    // A suspended store rejects writes while list()/head() keep succeeding, so
    // the write error itself is the most direct evidence. Check it first: the
    // generic "safe to retry" branch below is actively misleading here, because
    // retrying cannot succeed until the suspension lifts.
    if (isStoreSuspended(error)) {
      return NextResponse.json(
        { error: suspendedMessage('public'), reason: 'suspended' },
        { status: 503 }
      )
    }

    const diagnosis = await diagnoseStorage('public')
    if (!diagnosis.ok) {
      return NextResponse.json(
        { error: diagnosis.message, reason: diagnosis.reason, tokenHint: diagnosis.tokenHint },
        { status: 503 }
      )
    }

    // The store is fine, so the write itself failed (bad payload, a rejected
    // value, or a transient error). Report that honestly and let the client
    // retry instead of blaming configuration.
    if (error instanceof WriteVerificationError) {
      return NextResponse.json(
        {
          error: `${message} The change was written and will appear after the cache refreshes; if it does not, save again in a moment.`,
          reason: 'verify-failed',
        },
        { status: 409 }
      )
    }

    const rejected = /invalid|too large|payload|JSON/i.test(message)
    return NextResponse.json(
      {
        error: rejected
          ? `The portfolio data was rejected by storage: ${message}`
          : `The change could not be saved and is safe to retry: ${message}`,
        reason: rejected ? 'rejected' : 'write-failed',
      },
      { status: rejected ? 400 : 500 }
    )
  }
}
