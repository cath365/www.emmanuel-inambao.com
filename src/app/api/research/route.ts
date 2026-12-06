import { NextRequest, NextResponse } from 'next/server'
import { revalidateTag } from 'next/cache'
import { isAuthenticated } from '@/lib/auth-helpers'
import { storageError } from '@/lib/blob-json'
import { readAllResearch, updateResearch, RESEARCH_CACHE_TAG } from '@/lib/research-store'
import { uniqueSlug, validateResearchItem, type ResearchItem } from '@/lib/research'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const noStore = { 'Cache-Control': 'no-store' }

// Admin-only. Public pages read published entries on the server, so there is
// no public GET that could leak drafts.
export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    return NextResponse.json({ items: await readAllResearch() }, { headers: noStore })
  } catch (error) {
    console.error('Research read failed:', error)
    return NextResponse.json({ error: storageError('private') }, { status: 503, headers: noStore })
  }
}

class NotFound extends Error {}

export async function POST(request: NextRequest) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const body = await request.json().catch(() => null)
  const action = body?.action

  try {
    if (action === 'delete') {
      const id = String(body?.id || '')
      const items = await updateResearch((current) => {
        if (!current.some((item) => item.id === id)) throw new NotFound()
        return current.filter((item) => item.id !== id)
      })
      revalidateTag(RESEARCH_CACHE_TAG)
      return NextResponse.json({ success: true, items }, { headers: noStore })
    }

    if (action === 'save') {
      const result = validateResearchItem(body?.item)
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400, headers: noStore })
      }
      let saved: ResearchItem = result.item
      const items = await updateResearch((current) => {
        saved = { ...result.item, slug: uniqueSlug(current, result.item) }
        const exists = current.some((item) => item.id === saved.id)
        return exists
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...current]
      })
      revalidateTag(RESEARCH_CACHE_TAG)
      return NextResponse.json({ success: true, item: saved, items }, { headers: noStore })
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400, headers: noStore })
  } catch (error) {
    if (error instanceof NotFound) {
      return NextResponse.json({ error: 'That entry no longer exists.' }, { status: 404, headers: noStore })
    }
    console.error('Research save failed:', error)
    return NextResponse.json(
      { error: `The change was not saved. ${storageError('private')}` },
      { status: 503, headers: noStore }
    )
  }
}
