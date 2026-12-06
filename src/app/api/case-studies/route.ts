import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { isAuthenticated } from '@/lib/auth-helpers'
import { storageError } from '@/lib/blob-json'
import { PORTFOLIO_CACHE_TAG } from '@/lib/portfolio-server'
import {
  PartialSaveError,
  migratePublicDrafts,
  readAllSaved,
  removeStudy,
  saveStudy,
} from '@/lib/case-study-store'
import type { CaseStudy } from '@/lib/case-studies'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'no-store' }

function failure(error: unknown) {
  if (error instanceof PartialSaveError) {
    return NextResponse.json({ error: error.message }, { status: 409, headers: noStore })
  }
  console.error('Case study storage failed:', error)
  const message = error instanceof Error ? error.message : String(error)
  return NextResponse.json(
    { error: `The change was not saved: ${message}. ${storageError('private')}` },
    { status: 503, headers: noStore }
  )
}

// Admin-only. Returns every saved study (published and draft), first moving any
// draft left in the public file by older versions into private storage.
export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const moved = await migratePublicDrafts()
    if (moved) revalidateTag(PORTFOLIO_CACHE_TAG)
    return NextResponse.json({ studies: await readAllSaved(), movedDrafts: moved }, { headers: noStore })
  } catch (error) {
    return failure(error)
  }
}

export async function POST(request: NextRequest) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const body = await request.json().catch(() => null)
  try {
    if (body?.action === 'save') {
      const study = body.study as CaseStudy | undefined
      if (!study || typeof study.slug !== 'string' || !study.slug.trim() || typeof study.title !== 'string') {
        return NextResponse.json({ error: 'A case study needs a slug and a title.' }, { status: 400, headers: noStore })
      }
      await saveStudy(study, body.draft === true)
    } else if (body?.action === 'delete') {
      if (typeof body.slug !== 'string' || !body.slug) {
        return NextResponse.json({ error: 'Missing slug.' }, { status: 400, headers: noStore })
      }
      await removeStudy(body.slug)
    } else {
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400, headers: noStore })
    }
    revalidateTag(PORTFOLIO_CACHE_TAG)
    return NextResponse.json({ success: true, studies: await readAllSaved() }, { headers: noStore })
  } catch (error) {
    return failure(error)
  }
}
