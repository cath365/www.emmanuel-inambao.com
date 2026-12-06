import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth-helpers'

import { revalidateTag } from 'next/cache'
import { storageError } from '@/lib/blob-json'
import {
  readPortfolioSection as readSection,
  writePortfolioSection as writeSection,
  WriteVerificationError,
} from '@/lib/portfolio-sections'
import { diagnoseStorage } from '@/lib/blob-diagnostics'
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

// Case-study drafts are kept in private storage (see /api/case-studies). Any
// entry marked draft is stripped here, so this public file can never hold one.
function withoutDrafts(key: string, data: unknown) {
  if (key !== 'caseStudies' || !Array.isArray(data)) return data
  return data.filter((item) => !(item && typeof item === 'object' && (item as { draft?: unknown }).draft === true))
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
  return NextResponse.json(withoutDrafts(key, data), {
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
    await writeSection(key, withoutDrafts(key, data))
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
