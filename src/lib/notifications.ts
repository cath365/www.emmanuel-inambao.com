import 'server-only'
import { NextResponse } from 'next/server'

type Notice = { name?: string; email?: string; subject: string; message: string }

export function emailConfiguration() {
  return {
    resend: Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim()),
    formspree: Boolean(process.env.FORMSPREE_ID?.trim()),
    web3forms: Boolean(process.env.WEB3FORMS_ACCESS_KEY?.trim()),
  }
}

export async function notifyOwner(notice: Notice) {
  const config = emailConfiguration()
  const failures: string[] = []
  if (config.resend) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM!.trim(),
          to: [process.env.NOTIFICATION_EMAIL?.trim() || 'denuelinambao@gmail.com'],
          subject: notice.subject, text: notice.message,
          ...(notice.email ? { reply_to: notice.email } : {}),
        }),
      })
      const result = await response.json().catch(() => null)
      if (response.ok && result?.id) return { emailSent: true, emailProvider: 'resend', emailProviderConfigured: true }
      failures.push(`Resend HTTP ${response.status}`)
    } catch { failures.push('Resend unavailable') }
  }
  if (config.formspree) {
    try {
      const response = await fetch(`https://formspree.io/f/${process.env.FORMSPREE_ID!.trim()}`, {
        method: 'POST', signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...notice, _subject: notice.subject }),
      })
      const result = await response.json().catch(() => null)
      if (response.ok && result?.ok === true) return { emailSent: true, emailProvider: 'formspree', emailProviderConfigured: true }
      failures.push(`Formspree HTTP ${response.status}`)
    } catch { failures.push('Formspree unavailable') }
  }
  if (failures.length) console.error('Owner notification failed:', failures.join('; '))
  // Web3Forms explicitly requires browser requests. Its form access key is
  // designed to be public; never include Blob, Resend or Cloudinary secrets here.
  return {
    emailSent: false, emailProvider: null,
    emailProviderConfigured: Object.values(config).some(Boolean),
    ...(config.web3forms ? { browserNotification: {
      access_key: process.env.WEB3FORMS_ACCESS_KEY!.trim(),
      ...notice, from_name: 'Emmanuel Inambao Portfolio',
      ...(notice.email ? { replyto: notice.email } : {}),
    } } : {}),
  }
}

// Optional WhatsApp alert to the owner's own phone through CallMeBot's free
// personal API. Stays off until both variables are set in Vercel. It never
// affects the visitor's result: failures are logged and ignored.
export function whatsappAlertConfigured() {
  return Boolean(process.env.CALLMEBOT_WHATSAPP_PHONE?.trim() && process.env.CALLMEBOT_API_KEY?.trim())
}

// CallMeBot's firewall answers 403 and drops the whole message when a line
// starts with an HTTP header name and a colon ("Location: Lusaka",
// "Content-Type: ..."), because it looks like header injection. Visitors can
// type such lines, so every alert is rewritten to "Location - Lusaka".
const HEADER_LIKE_LINE = /^(\s*)(location|set-cookie|cookie|content-[a-z-]+|transfer-encoding|refresh|host|connection|cache-control|access-control-[a-z-]+|x-[a-z-]+|user-agent|referer|authorization|upgrade|link|vary|expires|pragma|server|via|etag|accept[a-z-]*)\s*:/gim
export function safeAlertText(text: string) {
  return text.replace(HEADER_LIKE_LINE, (_m, indent: string, name: string) => `${indent}${name} -`)
}

export function whatsappAlertText(notice: Notice) {
  const body = notice.message.replace(/\s+\n/g, '\n').trim()
  const clipped = body.length > 700 ? `${body.slice(0, 700)}…` : body
  return `📩 *${notice.subject}*\n\n${clipped}\n\nOpen admin → Leads / Bookings to reply.`
}

export async function notifyOwnerWhatsApp(notice: Notice) {
  return sendWhatsAppText(whatsappAlertText(notice))
}

async function sendWhatsAppText(text: string) {
  if (!whatsappAlertConfigured()) return false
  try {
    const url = new URL('https://api.callmebot.com/whatsapp.php')
    url.searchParams.set('phone', process.env.CALLMEBOT_WHATSAPP_PHONE!.trim())
    url.searchParams.set('text', safeAlertText(text))
    url.searchParams.set('apikey', process.env.CALLMEBOT_API_KEY!.trim())
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!response.ok) console.error('WhatsApp alert failed: HTTP', response.status)
    return response.ok
  } catch (error) {
    console.error('WhatsApp alert unavailable:', error instanceof Error ? error.message : error)
    return false
  }
}

// Optional Telegram alert through CallMeBot's free text API. The owner first
// authorizes the bot once (send /start to @CallMeBot_txtbot), then sets
// CALLMEBOT_TELEGRAM_USER to their Telegram @username in Vercel.
export function telegramAlertConfigured() {
  return Boolean(process.env.CALLMEBOT_TELEGRAM_USER?.trim())
}

export async function notifyOwnerTelegram(notice: Notice) {
  return sendTelegramText(whatsappAlertText(notice).replace(/\*/g, ''))
}

/**
 * A free-form alert to the owner's phone (Telegram and WhatsApp when set up),
 * used for security events such as admin logins. Never throws.
 */
export async function sendOwnerAlert(text: string) {
  const [telegram, whatsapp] = await Promise.all([sendTelegramText(text), sendWhatsAppText(text)])
  return telegram || whatsapp
}

/** A message to the owner's Telegram only (the weekly AI report). Never throws. */
export async function sendOwnerTelegram(text: string) {
  return sendTelegramText(text)
}

async function sendTelegramText(text: string) {
  if (!telegramAlertConfigured()) return false
  const raw = process.env.CALLMEBOT_TELEGRAM_USER!.trim()
  const user = raw.startsWith('@') ? raw : `@${raw}`
  try {
    const url = new URL('https://api.callmebot.com/text.php')
    url.searchParams.set('user', user)
    url.searchParams.set('text', safeAlertText(text))
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!response.ok) console.error('Telegram alert failed: HTTP', response.status)
    return response.ok
  } catch (error) {
    console.error('Telegram alert unavailable:', error instanceof Error ? error.message : error)
    return false
  }
}

export async function submissionResponse(saved: boolean, notice: Notice, message: string) {
  const [notification] = await Promise.all([notifyOwner(notice), notifyOwnerWhatsApp(notice), notifyOwnerTelegram(notice)])
  const success = saved || notification.emailSent
  return NextResponse.json({
    ...notification, saved, success, message,
    ...(!success ? { error: 'Your request could not be saved or delivered. Please try again or use the direct email option.' } : {}),
  }, { status: success ? 200 : ('browserNotification' in notification && notification.browserNotification) ? 202 : 503 })
}
