import { NextRequest, NextResponse } from 'next/server'
import { put } from '@vercel/blob'
import { isAuthenticated } from '@/lib/auth-helpers'
import { blobUrlFromToken } from '@/lib/blob-path'
import { storageToken } from '@/lib/blob-json'

function getPrivateBlobToken() {
  // Reuse the shared resolver so the store override names
  // (PRIVATE_BLOB_READ_WRITE_TOKEN and the Vercel-injected equivalents) all work.
  return storageToken('private')
}

export interface Visit {
  id: string
  timestamp: string
  page: string
  referrer: string
  country: string
  city: string
  device: 'mobile' | 'desktop' | 'tablet'
  browser: string
  sessionId: string
}

function dayKey(date: Date) {
  return date.toISOString().split('T')[0]
}

function blobPath(day: string) {
  return `data/analytics/${day}.json`
}

/**
 * Reads one day of visits.
 *
 * Returns `null` when the day could not be read, and `[]` only when it genuinely
 * has no data. The distinction decides whether appending a visit may overwrite
 * the day: returning `[]` for a failed read made the next write truncate that
 * day's history down to a single visit.
 */
async function readDay(day: string): Promise<Visit[] | null> {
  try {
    const token = getPrivateBlobToken()
    // No list(): the day file has a fixed name, and list() is an advanced
    // operation. This used to run once per day per read, and the admin polls
    // this endpoint every 20 seconds, which alone could exhaust the Hobby quota.
    const res = await fetch(blobUrlFromToken(blobPath(day), token, 'private'), {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    if (res.status === 404) return []
    if (!res.ok) {
      console.error(`Analytics read failed for ${day}: HTTP ${res.status}`)
      return null
    }
    const parsed = await res.json()
    if (!Array.isArray(parsed)) {
      console.error(`Analytics read for ${day} was not an array; refusing to treat it as empty.`)
      return null
    }
    return parsed
  } catch (error) {
    console.error(`Analytics read failed for ${day}:`, error)
    return null
  }
}

async function writeDay(day: string, visits: Visit[]) {
  await put(blobPath(day), JSON.stringify(visits), {
    access: 'private',
    token: getPrivateBlobToken(),
    addRandomSuffix: false,
    allowOverwrite: true,
  })
}

function parseDevice(ua: string, screenWidth?: number): Visit['device'] {
  if (screenWidth !== undefined) {
    if (screenWidth < 768) return 'mobile'
    if (screenWidth < 1024) return 'tablet'
    return 'desktop'
  }
  if (/tablet|ipad|playbook|silk/i.test(ua)) return 'tablet'
  if (/mobile|iphone|ipod|android|blackberry|mini|windows ce|palm/i.test(ua)) return 'mobile'
  return 'desktop'
}

function parseBrowser(ua: string): string {
  if (/Edg\//i.test(ua)) return 'Edge'
  if (/OPR\/|Opera/i.test(ua)) return 'Opera'
  if (/Chrome\//i.test(ua)) return 'Chrome'
  if (/Firefox\//i.test(ua)) return 'Firefox'
  if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) return 'Safari'
  return 'Other'
}

function parseReferrer(ref: string): string {
  if (!ref || ref === 'direct') return 'Direct'
  try {
    const url = new URL(ref)
    const host = url.hostname.replace('www.', '')
    if (host.includes('google')) return 'Google'
    if (host.includes('linkedin')) return 'LinkedIn'
    if (host.includes('github')) return 'GitHub'
    if (host.includes('twitter') || host.includes('x.com')) return 'Twitter/X'
    if (host.includes('facebook')) return 'Facebook'
    if (host.includes('instagram')) return 'Instagram'
    if (host.includes('whatsapp')) return 'WhatsApp'
    return host
  } catch {
    return 'Unknown'
  }
}

async function sendVisitorAlert(visit: Visit) {
  const WEB3FORMS_KEY = process.env.WEB3FORMS_ACCESS_KEY
  const VISITOR_ALERT_EMAIL = process.env.VISITOR_ALERT_EMAIL || process.env.ADMIN_EMAIL
  if (!WEB3FORMS_KEY || !VISITOR_ALERT_EMAIL) return

  const message = [
    'New portfolio visitor session detected.',
    '',
    `Page: ${visit.page}`,
    `Referrer: ${visit.referrer}`,
    `Country: ${visit.country}`,
    `City: ${visit.city}`,
    `Device: ${visit.device}`,
    `Browser: ${visit.browser}`,
    `Time: ${new Date(visit.timestamp).toLocaleString()}`,
    `Session ID: ${visit.sessionId}`,
  ].join('\n')

  try {
    await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_key: WEB3FORMS_KEY,
        subject: `👀 New Visitor: ${visit.page}`,
        from_name: 'Portfolio Analytics',
        name: 'Portfolio Tracker',
        email: VISITOR_ALERT_EMAIL,
        message,
      }),
    })
  } catch (e) {
    console.error('Visitor alert email failed:', e)
  }
}

// POST — track a visit (public, no auth)
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { page, referrer, sessionId, screenWidth } = body

    // Skip bots
    const ua = request.headers.get('user-agent') || ''
    if (/bot|crawl|spider|slurp|wget|curl/i.test(ua)) {
      return NextResponse.json({ ok: true })
    }

    const country = decodeURIComponent(
      request.headers.get('x-vercel-ip-country') || request.headers.get('cf-ipcountry') || 'Unknown'
    )
    const city = decodeURIComponent(request.headers.get('x-vercel-ip-city') || 'Unknown')

    const visit: Visit = {
      id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      page: page || '/',
      referrer: parseReferrer(referrer),
      country,
      city,
      device: parseDevice(ua, screenWidth),
      browser: parseBrowser(ua),
      sessionId: sessionId || 'unknown',
    }

    const day = dayKey(new Date())
    const existing = await readDay(day)

    // Never append to a day that could not be read: `existing` would be empty
    // and the write below would replace the whole day with this one visit.
    // Dropping one page view is recoverable; destroying the day's history is not.
    if (existing === null) return NextResponse.json({ ok: false, reason: 'read-failed' })

    // Deduplicate: same session + same page within 5 minutes
    const recent = existing.find(
      (v) =>
        v.sessionId === visit.sessionId &&
        v.page === visit.page &&
        Date.now() - new Date(v.timestamp).getTime() < 5 * 60 * 1000
    )
    if (recent) return NextResponse.json({ ok: true })

    await writeDay(day, [visit, ...existing])

    // Notify only on the first tracked hit for a session in this day (avoids spam).
    const sessionSeenToday = existing.some((v) => v.sessionId === visit.sessionId)
    if (!sessionSeenToday) {
      void sendVisitorAlert(visit)
    }

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ ok: false })
  }
}

// GET — read analytics for admin (requires auth)
export async function GET(request: NextRequest) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const requested = parseInt(request.nextUrl.searchParams.get('days') || '30')
  // The admin badge asks for "days=1"; clamp so a crafted value cannot fan out
  // into thousands of store reads in a single request.
  const days = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 90) : 30
  const allVisits: Visit[] = []

  // Read the days concurrently: sequential awaits made a 30-day admin view wait
  // on 30 round trips before rendering anything.
  const dayKeys = Array.from({ length: days }, (_, i) => {
    const date = new Date()
    date.setDate(date.getDate() - i)
    return dayKey(date)
  })
  const dayResults = await Promise.all(dayKeys.map((key) => readDay(key)))
  // A day that could not be read is skipped rather than reported as no traffic.
  for (const visits of dayResults) if (visits) allVisits.push(...visits)

  return NextResponse.json({ visits: allVisits, days })
}
