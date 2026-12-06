import { NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth-helpers'
import { databaseReady } from '@/lib/document-store'
import { importFromBlob } from '@/lib/storage-migration'
import { revalidateTag } from 'next/cache'
import { PORTFOLIO_CACHE_TAG } from '@/lib/portfolio-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Admin only: copy saved JSON from the old Blob stores into the database.
// Never overwrites documents that already exist in the database.
export async function POST() {
  if (!(await isAuthenticated())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!databaseReady()) {
    return NextResponse.json({ error: 'The database is not configured, so there is nowhere to import into.' }, { status: 503 })
  }
  const results = await importFromBlob()
  if (results.some(result => result.imported.length > 0)) revalidateTag(PORTFOLIO_CACHE_TAG)
  return NextResponse.json({ results }, { headers: { 'Cache-Control': 'no-store' } })
}
