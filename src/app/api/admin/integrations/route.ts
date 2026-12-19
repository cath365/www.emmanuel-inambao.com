import { NextResponse } from 'next/server'
import { list } from '@vercel/blob'
import { isAuthenticated } from '@/lib/auth-helpers'
import { storageToken, storageError } from '@/lib/blob-json'
import { emailConfiguration, whatsappAlertConfigured, telegramAlertConfigured } from '@/lib/notifications'
import { cloudinaryConfig } from '@/lib/cloudinary-config'
import { checkDatabase, databaseReady } from '@/lib/document-store'

export const dynamic = 'force-dynamic'
export async function GET() {
  if (!(await isAuthenticated())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const checks: Array<{ name: string; ok: boolean; detail: string }> = []
  if (databaseReady()) {
    const db = await checkDatabase()
    checks.push(db.ok
      ? { name: 'Saved data (database)', ok: true, detail: `Postgres reachable. ${db.documents} saved document${db.documents === 1 ? '' : 's'}.` }
      : { name: 'Saved data (database)', ok: false, detail: `Postgres error: ${db.error}` })
  } else {
    checks.push({ name: 'Saved data (database)', ok: false, detail: 'DATABASE_URL is not set, so saves use Vercel Blob.' })
  }
  // Blob is only needed for saves when there is no database, and for the one-off import.
  const blobRole = databaseReady() ? 'Old Blob store (only used to import earlier data)' : 'Blob store'
  checks.push(...await Promise.all((['public', 'private'] as const).map(async access => {
    try {
      await list({ token: storageToken(access), limit: 1 })
      return { name: `${blobRole}: ${access}`, ok: true, detail: 'Reachable.' }
    } catch (error) {
      const message = error instanceof Error ? error.message : ''
      return { name: `${blobRole}: ${access}`, ok: false, detail: /suspend/i.test(message) ? 'Suspended by Vercel (usage limit).' : storageError(access) }
    }
  })))
  const email = emailConfiguration()
  checks.push({ name: 'Owner email notifications', ok: Object.values(email).some(Boolean),
    detail: [email.resend && 'Resend configured', email.formspree && 'Formspree configured', email.web3forms && 'Web3Forms browser fallback configured'].filter(Boolean).join('; ') || 'Configure WEB3FORMS_ACCESS_KEY, FORMSPREE_ID, or RESEND_API_KEY with EMAIL_FROM.' })
  checks.push({ name: 'WhatsApp alerts (CallMeBot)', ok: whatsappAlertConfigured(),
    detail: whatsappAlertConfigured() ? 'Configured. Send a test inquiry to confirm it arrives on WhatsApp.' : 'Optional. Set CALLMEBOT_WHATSAPP_PHONE and CALLMEBOT_API_KEY to get new inquiries on WhatsApp.' })
  checks.push({ name: 'Telegram alerts (CallMeBot)', ok: telegramAlertConfigured(),
    detail: telegramAlertConfigured() ? 'Configured. Send a test inquiry to confirm it arrives on Telegram.' : 'Optional. Send /start to @CallMeBot_txtbot, then set CALLMEBOT_TELEGRAM_USER to your Telegram @username.' })
  checks.push({ name: 'Video and photo uploads', ok: Boolean(cloudinaryConfig()), detail: cloudinaryConfig() ? 'Cloudinary credentials present. Confirm with an upload.' : 'Configure CLOUDINARY_URL or all three CLOUDINARY_CLOUD_NAME / API_KEY / API_SECRET variables.' })
  return NextResponse.json({ checks, note: 'No test emails were sent. Configuration does not confirm inbox delivery.' }, { headers: { 'Cache-Control': 'no-store' } })
}
