import { NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth-helpers'
import { sendOwnerTelegram, telegramAlertConfigured } from '@/lib/notifications'
import { buildWeeklyReport } from '@/lib/question-report'
import { deleteOldQuestions, lastReportTime, markReportSent, readRecentQuestions } from '@/lib/visitor-questions'

// Sends the owner a Telegram summary of the week's questions to the AI assistant.
// Vercel's scheduler calls this every Monday (vercel.json). The logged-in owner can also open
// /api/cron/weekly-ai-report in the browser to get the report straight away.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MIN_GAP_MS = 6 * 86_400_000 // at most one scheduled report every 6 days

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  const fromScheduler = secret
    ? request.headers.get('authorization') === `Bearer ${secret}`
    : /^vercel-cron\//.test(request.headers.get('user-agent') || '')
  const owner = !fromScheduler && (await isAuthenticated())
  if (!fromScheduler && !owner) return json({ error: 'Unauthorized' }, 401)
  if (!telegramAlertConfigured()) return json({ sent: false, reason: 'Telegram alerts are not set up (CALLMEBOT_TELEGRAM_USER).' })

  const now = new Date()
  // Without CRON_SECRET the scheduler is recognised by its user agent, which anyone can copy;
  // the 6-day gap means a copied call can never send more than the normal weekly report.
  if (fromScheduler && now.getTime() - (await lastReportTime()) < MIN_GAP_MS) {
    return json({ sent: false, reason: 'A report was already sent this week.' })
  }

  const questions = await readRecentQuestions(7, now)
  const report = buildWeeklyReport(questions, now)
  if (!report) {
    if (fromScheduler) await markReportSent(now).catch(() => {})
    return json({ sent: false, reason: 'Nobody asked the AI anything in the last 7 days.' })
  }

  const sent = await sendOwnerTelegram(report)
  if (sent && fromScheduler) await markReportSent(now).catch(() => {})
  await deleteOldQuestions(now).catch(error => console.warn('Old AI questions not removed:', error instanceof Error ? error.message : error))
  return json({ sent, questions: questions.length, ...(owner ? { preview: report } : {}) })
}
