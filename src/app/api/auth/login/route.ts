import { NextRequest, NextResponse } from 'next/server'
import { isAutomatedRequest } from '@/lib/bot-guard'
import { validateCredentials, AUTH_CONFIG, signSession } from '@/lib/auth-config'
import { cookies } from 'next/headers'
import {
  checkLoginCode, lockedUntil, lockoutAlertText, loginAlertText, readSecurity, recordFailure,
  recordSuccess, requestContext, twoFactorRequired, type SecurityDoc,
} from '@/lib/admin-security'
import { sendOwnerAlert } from '@/lib/notifications'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Tells the login page whether to show the authenticator-code box. Saying
// that 2FA is on reveals nothing that helps an attacker.
export async function GET() {
  try {
    return NextResponse.json({ twoFactorRequired: twoFactorRequired(await readSecurity()) })
  } catch {
    return NextResponse.json({ twoFactorRequired: false })
  }
}

// Simple rate limiting (in production, use Redis or similar)
const loginAttempts = new Map<string, { count: number; lastAttempt: number }>()
const MAX_ATTEMPTS = 5
const LOCKOUT_DURATION = 15 * 60 * 1000 // 15 minutes

function getClientIP(request: NextRequest): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0] || 
         request.headers.get('x-real-ip') || 
         'unknown'
}

function isRateLimited(ip: string): boolean {
  const attempts = loginAttempts.get(ip)
  if (!attempts) return false
  
  // Reset if lockout period has passed
  if (Date.now() - attempts.lastAttempt > LOCKOUT_DURATION) {
    loginAttempts.delete(ip)
    return false
  }
  
  return attempts.count >= MAX_ATTEMPTS
}

function recordAttempt(ip: string, success: boolean): void {
  if (success) {
    loginAttempts.delete(ip)
    return
  }
  
  const attempts = loginAttempts.get(ip) || { count: 0, lastAttempt: 0 }
  loginAttempts.set(ip, {
    count: attempts.count + 1,
    lastAttempt: Date.now(),
  })
}

export async function POST(request: NextRequest) {
  // Automated scripts are turned away before any AI or login work (Vercel BotID).
  if (await isAutomatedRequest()) {
    return NextResponse.json({ error: 'Automated requests are not allowed.' }, { status: 403 })
  }
  try {
    if (!AUTH_CONFIG.adminEmail || !AUTH_CONFIG.adminPassword || !AUTH_CONFIG.sessionSecret) {
      // Variable names are not secret; naming them tells the owner exactly what to add in Vercel.
      const missing = [
        !AUTH_CONFIG.adminEmail && 'ADMIN_EMAIL',
        !AUTH_CONFIG.adminPassword && 'ADMIN_PASSWORD',
        !AUTH_CONFIG.sessionSecret && 'SESSION_SECRET',
      ].filter(Boolean).join(', ')
      console.error(`Admin authentication is not fully configured. Missing: ${missing}`)
      return NextResponse.json(
        { error: `Admin login is not configured on this deployment. In Vercel → Settings → Environment Variables, add ${missing} for this environment, then redeploy.` },
        { status: 503 }
      )
    }

    const ip = getClientIP(request)
    
    // Check rate limiting
    if (isRateLimited(ip)) {
      return NextResponse.json(
        { error: 'Too many login attempts. Please try again later.' },
        { status: 429 }
      )
    }

    const { email, password, code } = await request.json()

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      )
    }

    // The stored security settings decide whether a code is needed and hold
    // lockouts that every serverless instance sees. If they cannot be read,
    // refuse rather than skip the checks.
    const ctx = requestContext(request)
    let security: SecurityDoc
    try {
      security = await readSecurity()
    } catch (error) {
      console.error('Admin security settings unavailable:', error)
      return NextResponse.json({ error: 'Login is temporarily unavailable. Please try again in a minute.' }, { status: 503 })
    }

    const until = lockedUntil(security, ctx.ip)
    if (until) {
      const minutes = Math.max(1, Math.ceil((until - Date.now()) / 60000))
      return NextResponse.json(
        { error: `Too many wrong attempts. Login is locked for about ${minutes} more minute${minutes === 1 ? '' : 's'}.` },
        { status: 429 }
      )
    }

    // Validate credentials on server; the code is only checked after a
    // correct password so wrong guesses never use up a valid code.
    const needsCode = twoFactorRequired(security)
    const passwordOk = validateCredentials(email, password)
    const usedCounter = passwordOk && needsCode ? checkLoginCode(security, code) : null
    const isValid = passwordOk && (!needsCode || usedCounter !== null)

    // Record the attempt
    recordAttempt(ip, isValid)

    if (!isValid) {
      const lockedNow = await recordFailure(ctx.ip).catch((error) => {
        console.error('Could not record failed login:', error)
        return false
      })
      if (lockedNow) await sendOwnerAlert(lockoutAlertText(ctx))
      return NextResponse.json(
        { error: needsCode ? 'Incorrect email, password or authenticator code.' : 'Invalid credentials' },
        { status: 401 }
      )
    }

    await recordSuccess(ctx.ip, usedCounter).catch((error) => console.error('Could not record login:', error))
    await sendOwnerAlert(loginAlertText(ctx, needsCode))

    const sessionToken = signSession({ email })

    // Set HTTP-only cookie
    const cookieStore = await cookies()
    cookieStore.set(AUTH_CONFIG.cookieName, sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: AUTH_CONFIG.sessionDuration / 1000, // in seconds
      path: '/',
    })

    return NextResponse.json({
      success: true,
      user: { email },
    })
  } catch (error) {
    console.error('Login error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
