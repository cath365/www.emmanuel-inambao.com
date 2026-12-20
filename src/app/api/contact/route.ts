import { NextRequest, NextResponse } from 'next/server'
import { rateLimit, getClientIP } from '@/lib/rate-limit'

import { updatePrivateJson } from '@/lib/blob-json'
import { submissionResponse } from '@/lib/notifications'
import { normalizeWhatsAppNumber } from '@/lib/whatsapp'
import { checkSubmission, collaborationLabel, senderVerdict, type SenderVerdict } from '@/lib/contact-guard'

export const runtime = 'nodejs'

const LEADS_BLOB_PATH = 'data/leads.json'

interface StoredLead {
  id: string
  name: string
  email: string
  phone?: string
  service: string
  details: string
  submittedAt: string
  status: 'new' | 'contacted' | 'closed'
}

class SenderRefused extends Error {
  constructor(public verdict: Exclude<SenderVerdict, 'ok'>) {
    super(verdict)
  }
}

// The sender check runs inside the storage update, against the stored leads,
// so it holds across serverless instances (unlike the in-memory limiter).
async function saveLead(lead: StoredLead) {
  await updatePrivateJson<StoredLead[]>(LEADS_BLOB_PATH, [], existing => {
    const verdict = senderVerdict(existing, lead)
    if (verdict !== 'ok') throw new SenderRefused(verdict)
    return [lead, ...existing]
  })
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIP(request)
    const rl = rateLimit(`contact:${ip}`, 5, 15 * 60 * 1000)

    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many messages. Please try again later.' },
        { status: 429, headers: { 'Retry-After': String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } }
      )
    }

    let body
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
    }

    const { name, email, phone, subject, organisation, message, _honeypot, _startedAt } = body

    // Phone browsers (Samsung Internet, in-app browsers, password managers)
    // auto-fill the hidden trap field, so a filled trap must never discard a
    // real visitor's message. The timing and sender checks below still stop
    // scripted spam; a filled trap only tags the saved message for review.
    const trapFilled = typeof _honeypot === 'string' ? _honeypot.trim() !== '' : Boolean(_honeypot)

    if (
      typeof name !== 'string' || !name.trim() || name.length > 200 ||
      typeof message !== 'string' || !message.trim() || message.length > 20000 ||
      (email != null && typeof email !== 'string') ||
      (phone != null && typeof phone !== 'string') ||
      (organisation != null && (typeof organisation !== 'string' || organisation.length > 200))
    ) {
      return NextResponse.json({ error: 'Name and message are required.' }, { status: 400 })
    }

    const collaboration = collaborationLabel(subject)
    if (!collaboration) {
      return NextResponse.json({ error: 'Please choose what you would like to discuss.' }, { status: 400 })
    }

    const refusal = checkSubmission({ startedAt: _startedAt, text: String(message) })
    if (refusal) {
      return NextResponse.json({ error: refusal }, { status: 400 })
    }

    const cleanEmail = String(email || '').trim().toLowerCase()
    const cleanPhone = String(phone || '').trim()
    const normalizedNumber = cleanPhone ? normalizeWhatsAppNumber(cleanPhone) : null
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

    if (cleanEmail.length > 254 || (cleanEmail && !emailRegex.test(cleanEmail))) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 })
    }
    if (cleanPhone && !normalizedNumber) {
      return NextResponse.json({ error: 'Please enter a valid WhatsApp number including its country code (e.g. +260...).' }, { status: 400 })
    }
    if (!cleanEmail && !normalizedNumber) {
      return NextResponse.json({ error: 'Provide an email address, a WhatsApp number, or both.' }, { status: 400 })
    }

    const submittedAt = new Date().toISOString()
    const lead: StoredLead = {
      id: `contact-${crypto.randomUUID()}`,
      name: String(name).trim(),
      email: cleanEmail,
      phone: normalizedNumber ? '+' + normalizedNumber : '',
      service: `Contact Form: ${collaboration}`,
      details: [
        trapFilled && '⚠️ Possible spam: the hidden anti-bot field was filled (often just phone auto-fill). Check before replying.',
        String(organisation || '').trim() && `Organisation: ${String(organisation).trim()}`,
        String(message).trim(),
      ].filter(Boolean).join('\n\n'),
      submittedAt,
      status: 'new',
    }

    let saved = false
    try {
      await saveLead(lead)
      saved = true
    } catch (storageError) {
      if (storageError instanceof SenderRefused) {
        // A repeat of a message already stored is acknowledged without a
        // second notification; it is not an error from the visitor's side.
        return storageError.verdict === 'duplicate'
          ? NextResponse.json({
              success: true, saved: true, duplicate: true, emailSent: false,
              message: 'This message was already received. There is no need to send it again.',
            })
          : NextResponse.json(
              { error: 'You have sent several messages in the last hour. Please wait before sending another, or reach out on WhatsApp.' },
              { status: 429 }
            )
      }
      console.error('Contact message storage failed:', storageError)
    }

    return submissionResponse(saved, {
      name: lead.name, email: lead.email,
      subject: lead.service,
      message: `Name: ${lead.name}\nEmail: ${lead.email || 'Not provided'}\nWhatsApp: ${lead.phone || 'Not provided'}\n\n${lead.details}`,
    }, 'Thank you. Your message has been received.')
  } catch (error) {
    console.error('Contact form error:', error)
    return NextResponse.json(
      { error: 'Unable to process your message right now. Please try again.' },
      { status: 500 }
    )
  }
}
