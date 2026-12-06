import { NextRequest } from 'next/server'
import { getClientIP, rateLimit } from '@/lib/rate-limit'

export const runtime = 'nodejs'

const MAX_BYTES = 16 * 1024

// Receives Content-Security-Policy-Report-Only violations and writes a short
// summary to the server log (Vercel → Logs). Nothing is stored. Use the logs to
// decide when the report-only policy is safe to enforce.
export async function POST(request: NextRequest) {
  const empty = new Response(null, { status: 204 })
  if (!rateLimit(`csp:${getClientIP(request)}`, 30, 60 * 1000).allowed) return empty

  const text = await request.text().catch(() => '')
  if (!text || text.length > MAX_BYTES) return empty

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return empty
  }

  // Legacy report-uri sends { "csp-report": {...} }; the Reporting API sends [{ body: {...} }].
  const reports = Array.isArray(body)
    ? body.map((entry) => (entry as { body?: Record<string, unknown> })?.body)
    : [(body as { 'csp-report'?: Record<string, unknown> })?.['csp-report']]

  for (const report of reports.slice(0, 10)) {
    if (!report || typeof report !== 'object') continue
    const field = (...names: string[]) =>
      String(names.map((name) => report[name]).find((value) => value != null) ?? '').slice(0, 300)
    console.warn(
      'CSP violation (report-only):',
      JSON.stringify({
        directive: field('effective-directive', 'effectiveDirective', 'violated-directive'),
        blocked: field('blocked-uri', 'blockedURL'),
        page: field('document-uri', 'documentURL'),
        source: field('source-file', 'sourceFile'),
      })
    )
  }
  return empty
}
