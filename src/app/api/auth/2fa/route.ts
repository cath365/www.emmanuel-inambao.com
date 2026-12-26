import { NextRequest, NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth-helpers'
import {
  confirmTwoFactorSetup, disableTwoFactor, readSecurity, requestContext, startTwoFactorSetup,
  twoFactorResetActive,
} from '@/lib/admin-security'
import { sendOwnerAlert } from '@/lib/notifications'
import { totpUri } from '@/lib/totp'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

// Status for the admin Security panel. The secret itself is never returned
// after setup is confirmed.
export async function GET() {
  if (!(await getCurrentUser())) return unauthorized()
  try {
    const doc = await readSecurity()
    return NextResponse.json({
      enabled: Boolean(doc.totp),
      enabledAt: doc.totp?.enabledAt ?? null,
      resetActive: twoFactorResetActive(),
    })
  } catch {
    return NextResponse.json({ error: 'Security settings are unavailable right now.' }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return unauthorized()

  let body: { action?: string; code?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  }
  const ctx = requestContext(request)

  try {
    if (body.action === 'start') {
      const doc = await readSecurity()
      if (doc.totp) return NextResponse.json({ error: 'Two-factor login is already on. Turn it off first to set up a new phone.' }, { status: 409 })
      // Shown once, only to the signed-in owner, so it can be added to the app.
      const secret = await startTwoFactorSetup()
      return NextResponse.json({ secret, uri: totpUri(secret, user.email) })
    }

    if (body.action === 'confirm') {
      if (!(await confirmTwoFactorSetup(body.code))) {
        return NextResponse.json({ error: 'That code did not match. Check the phone clock is automatic and try the newest code, or start setup again.' }, { status: 400 })
      }
      await sendOwnerAlert(`✅ Two-factor login turned ON for your portfolio admin.\n\nTime: ${ctx.time}\nDevice: ${ctx.device}\nLocation: ${ctx.place} (approximate)\n\nFrom now on every admin login needs the 6-digit code from your authenticator app.`)
      return NextResponse.json({ enabled: true })
    }

    if (body.action === 'disable') {
      if (!(await disableTwoFactor(body.code))) {
        return NextResponse.json({ error: 'Enter a current code from your authenticator app to turn two-factor login off.' }, { status: 400 })
      }
      await sendOwnerAlert(`⚠️ Two-factor login turned OFF for your portfolio admin.\n\nTime: ${ctx.time}\nDevice: ${ctx.device}\nLocation: ${ctx.place} (approximate)\nIP: ${ctx.ip}\n\nIf this was not you, change ADMIN_PASSWORD and SESSION_SECRET in Vercel now.`)
      return NextResponse.json({ enabled: false })
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  } catch (error) {
    console.error('Two-factor settings error:', error)
    return NextResponse.json({ error: 'Security settings are unavailable right now. Please try again.' }, { status: 503 })
  }
}
