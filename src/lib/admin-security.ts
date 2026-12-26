// Admin login protection that holds across Vercel's serverless instances:
// two-factor (authenticator app) settings and failed-login lockouts live in
// private storage, never in instance memory. Server-side only.
import 'server-only'
import type { NextRequest } from 'next/server'
import { readPrivateJson, updatePrivateJson } from '@/lib/blob-json'
import { generateTotpSecret, matchTotp } from '@/lib/totp'

// Not listed in /api/portfolio-data's allowed keys, so it is never public.
export const SECURITY_PATH = 'data/admin-security.json'

export const MAX_FAILURES = 5
export const FAILURE_WINDOW_MS = 15 * 60 * 1000
export const LOCKOUT_MS = 15 * 60 * 1000
const SETUP_EXPIRES_MS = 15 * 60 * 1000

interface FailureRecord { count: number; first: number; lockedUntil?: number }

export interface SecurityDoc {
  totp?: { secret: string; enabledAt: string; lastCounter: number }
  pending?: { secret: string; createdAt: number }
  failures?: Record<string, FailureRecord>
}

/** Emergency switch: ADMIN_2FA_RESET=true in Vercel turns the code check off. */
export function twoFactorResetActive() {
  return /^(1|true|yes)$/i.test(process.env.ADMIN_2FA_RESET?.trim() || '')
}

export async function readSecurity(): Promise<SecurityDoc> {
  return readPrivateJson<SecurityDoc>(SECURITY_PATH, {})
}

export function twoFactorRequired(doc: SecurityDoc) {
  return Boolean(doc.totp?.secret) && !twoFactorResetActive()
}

export function lockedUntil(doc: SecurityDoc, ip: string, now = Date.now()) {
  const until = doc.failures?.[ip]?.lockedUntil
  return until && until > now ? until : null
}

function pruneFailures(failures: Record<string, FailureRecord>, now: number) {
  const kept: Record<string, FailureRecord> = {}
  for (const [ip, record] of Object.entries(failures)) {
    if ((record.lockedUntil && record.lockedUntil > now) || now - record.first < FAILURE_WINDOW_MS) kept[ip] = record
  }
  return kept
}

/** Counts a failed attempt. Returns true when this attempt triggered a lockout. */
export async function recordFailure(ip: string, now = Date.now()) {
  let lockedNow = false
  await updatePrivateJson<SecurityDoc>(SECURITY_PATH, {}, (doc) => {
    const failures = pruneFailures(doc.failures || {}, now)
    const prev = failures[ip]
    const record: FailureRecord = prev && now - prev.first < FAILURE_WINDOW_MS ? { ...prev, count: prev.count + 1 } : { count: 1, first: now }
    if (record.count >= MAX_FAILURES && !(record.lockedUntil && record.lockedUntil > now)) {
      record.lockedUntil = now + LOCKOUT_MS
      lockedNow = true
    }
    failures[ip] = record
    return { ...doc, failures }
  })
  return lockedNow
}

/**
 * Successful login: clears the address's failures and, when a code was used,
 * records its time step so the same code cannot be replayed.
 */
export async function recordSuccess(ip: string, usedCounter: number | null, now = Date.now()) {
  await updatePrivateJson<SecurityDoc>(SECURITY_PATH, {}, (doc) => {
    const failures = pruneFailures(doc.failures || {}, now)
    delete failures[ip]
    const totp = doc.totp && usedCounter !== null ? { ...doc.totp, lastCounter: usedCounter } : doc.totp
    return { ...doc, failures, ...(totp ? { totp } : {}) }
  })
}

/** Checks a login code; a code from an already-used time step is refused. */
export function checkLoginCode(doc: SecurityDoc, code: unknown, now = Date.now()): number | null {
  if (!doc.totp?.secret) return null
  const counter = matchTotp(doc.totp.secret, String(code ?? ''), now)
  if (counter === null || counter <= (doc.totp.lastCounter ?? -1)) return null
  return counter
}

export async function startTwoFactorSetup(now = Date.now()) {
  const secret = generateTotpSecret()
  await updatePrivateJson<SecurityDoc>(SECURITY_PATH, {}, (doc) => ({ ...doc, pending: { secret, createdAt: now } }))
  return secret
}

/** Turns 2FA on once the owner proves the app shows the right code. */
export async function confirmTwoFactorSetup(code: unknown, now = Date.now()) {
  let ok = false
  await updatePrivateJson<SecurityDoc>(SECURITY_PATH, {}, (doc) => {
    const pending = doc.pending
    if (!pending || now - pending.createdAt > SETUP_EXPIRES_MS) return doc
    const counter = matchTotp(pending.secret, String(code ?? ''), now)
    if (counter === null) return doc
    ok = true
    const { pending: _done, ...rest } = doc
    return { ...rest, totp: { secret: pending.secret, enabledAt: new Date(now).toISOString(), lastCounter: counter } }
  })
  return ok
}

/** Turning 2FA off needs a current code, so a hijacked session alone cannot do it. */
export async function disableTwoFactor(code: unknown, now = Date.now()) {
  let ok = false
  await updatePrivateJson<SecurityDoc>(SECURITY_PATH, {}, (doc) => {
    const resetting = twoFactorResetActive()
    if (!doc.totp) return doc
    if (!resetting && checkLoginCode(doc, code, now) === null) return doc
    ok = true
    const { totp: _off, pending: _p, ...rest } = doc
    return rest
  })
  return ok
}

export function clientIp(request: NextRequest) {
  return request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown'
}

function describeDevice(ua: string) {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Unknown browser'
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'unknown system'
  return `${browser} on ${os}`
}

export function requestContext(request: NextRequest, now = Date.now()) {
  const city = decodeURIComponent(request.headers.get('x-vercel-ip-city') || '')
  const country = request.headers.get('x-vercel-ip-country') || ''
  const time = new Date(now).toLocaleString('en-GB', { timeZone: 'Africa/Lusaka', dateStyle: 'medium', timeStyle: 'short' })
  return {
    ip: clientIp(request),
    place: [city, country].filter(Boolean).join(', ') || 'unknown location',
    device: describeDevice(request.headers.get('user-agent') || ''),
    time: `${time} (Lusaka time)`,
  }
}

export function loginAlertText(ctx: ReturnType<typeof requestContext>, twoFactor: boolean) {
  return [
    '🔐 Admin login to your portfolio',
    '',
    `Time: ${ctx.time}`,
    `Device: ${ctx.device}`,
    `Location: ${ctx.place} (approximate)`,
    `IP: ${ctx.ip}`,
    `2FA code used: ${twoFactor ? 'yes' : 'no'}`,
    '',
    'Not you? Change ADMIN_PASSWORD and SESSION_SECRET in Vercel and redeploy straight away.',
  ].join('\n')
}

export function lockoutAlertText(ctx: ReturnType<typeof requestContext>) {
  return [
    '🚨 Admin login blocked',
    '',
    `${MAX_FAILURES} wrong login attempts in a row. That address is locked out for ${LOCKOUT_MS / 60000} minutes.`,
    '',
    `Time: ${ctx.time}`,
    `Device: ${ctx.device}`,
    `Location: ${ctx.place} (approximate)`,
    `IP: ${ctx.ip}`,
    '',
    'If this was not you, someone is guessing your admin password.',
  ].join('\n')
}
