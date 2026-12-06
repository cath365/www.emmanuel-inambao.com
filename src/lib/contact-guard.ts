// Spam and abuse checks for the contact form that work on serverless hosting.
//
// The in-memory limiter in rate-limit.ts only sees requests that reach the same
// warm instance, so on Vercel it is a soft first line. These checks do not
// depend on instance memory: the timing and link checks look at the request
// itself, and the per-sender limit counts messages already in lead storage.

export const COLLABORATION_TYPES = {
  employment: 'Employment / Engineering Role',
  'engineering-contract': 'Engineering Contract',
  'prototype-development': 'Prototype / Product Development',
  'iot-project': 'IoT / Robotics System',
  'software-development': 'Software / Platform Development',
  'research-collaboration': 'Research / R&D Collaboration',
  'stem-program': 'STEM / Education Programme',
  partnership: 'Professional Partnership',
  'speaking-media': 'Speaking, Media or Interview',
  other: 'Other',
} as const

export type CollaborationType = keyof typeof COLLABORATION_TYPES

export function collaborationLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null
  return Object.prototype.hasOwnProperty.call(COLLABORATION_TYPES, value)
    ? COLLABORATION_TYPES[value as CollaborationType]
    : null
}

/** A person cannot read and complete the form faster than this. */
export const MIN_FILL_MS = 3000
const MAX_LINKS = 3
export const SENDER_LIMIT = 3
export const SENDER_WINDOW_MS = 60 * 60 * 1000
const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000

/**
 * Checks the request itself. Returns a message for the visitor when the
 * submission should be refused, otherwise null.
 */
export function checkSubmission(input: { startedAt: unknown; text: string; now?: number }) {
  const now = input.now ?? Date.now()
  const startedAt = Number(input.startedAt)
  // A missing or future timestamp means the form was not used (direct POST).
  if (!Number.isFinite(startedAt) || startedAt > now + 60_000 || now - startedAt < MIN_FILL_MS) {
    return 'The form was submitted too quickly. Please wait a moment and send it again.'
  }
  const links = input.text.match(/https?:\/\/|www\./gi)?.length ?? 0
  if (links > MAX_LINKS) {
    return `Please include no more than ${MAX_LINKS} links. You can share further links once we are in touch.`
  }
  return null
}

interface LeadLike {
  email?: string
  phone?: string
  details?: string
  submittedAt?: string
  service?: string
}

export type SenderVerdict = 'ok' | 'duplicate' | 'limited'

/**
 * Compares a new contact message with stored ones from the same sender
 * (same email or same WhatsApp number).
 */
export function senderVerdict(
  existing: LeadLike[],
  lead: { email: string; phone?: string; details: string },
  now = Date.now()
): SenderVerdict {
  const sameSender = (item: LeadLike) =>
    String(item.service || '').startsWith('Contact Form') &&
    ((lead.email && item.email === lead.email) || (lead.phone && item.phone === lead.phone))
  const age = (item: LeadLike) => now - Date.parse(String(item.submittedAt || ''))

  const mine = existing.filter(sameSender)
  if (mine.some((item) => age(item) < DUPLICATE_WINDOW_MS && item.details === lead.details)) {
    return 'duplicate'
  }
  if (mine.filter((item) => age(item) < SENDER_WINDOW_MS).length >= SENDER_LIMIT) {
    return 'limited'
  }
  return 'ok'
}
