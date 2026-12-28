import { NextResponse } from 'next/server'
import { getClientIP, rateLimit } from '@/lib/rate-limit'

// Text to speech for the chat's spoken answers: one calm man's voice (Groq Orpheus) on every
// device, instead of whatever voice the browser happens to have. The chat sends one short
// piece of the answer at a time and falls back to the browser's voice if this fails.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_CHARS = 200 // Orpheus' limit for one request
const MODEL = process.env.GROQ_TTS_MODEL?.trim() || 'canopylabs/orpheus-v1-english'
const VOICE = process.env.GROQ_TTS_VOICE?.trim() || 'troy' // Groq's man voices: troy, austin, daniel

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  // Only the site's own chat may use this.
  const origin = request.headers.get('origin')
  const host = request.headers.get('host')
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) return json({ error: 'forbidden' }, 403)
    } catch {
      return json({ error: 'forbidden' }, 403)
    }
  }

  // Each visitor can hear plenty of answers, but nobody can run up the speech bill.
  const ip = getClientIP(request)
  if (!rateLimit(`speak:${ip}`, 80, 10 * 60 * 1000).allowed) return json({ error: 'rate_limited' }, 429)
  if (!rateLimit(`speak-hour:${ip}`, 240, 60 * 60 * 1000).allowed) return json({ error: 'rate_limited' }, 429)

  let text = ''
  try {
    const body = await request.json()
    text = typeof body?.text === 'string' ? body.text : ''
  } catch {
    return json({ error: 'bad_request' }, 400)
  }
  // eslint-disable-next-line no-control-regex
  text = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!text) return json({ error: 'empty' }, 400)
  if (text.length > MAX_CHARS) return json({ error: 'too_long' }, 413)

  const apiKey = process.env.GROQ_API_KEY?.trim()
  if (!apiKey) return json({ error: 'not_configured' }, 503)

  try {
    const response = await fetch('https://api.groq.com/openai/v1/audio/speech', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, voice: VOICE, input: text, response_format: 'wav' }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) {
      console.error('speak: provider error', response.status, (await response.text()).slice(0, 300))
      // Groq's usage limit for the voice: the chat uses the browser's voice meanwhile.
      if (response.status === 429) return json({ error: 'voice_limit_reached' }, 429)
      return json({ error: 'provider_error' }, 502)
    }
    const audio = await response.arrayBuffer()
    return new NextResponse(audio, {
      status: 200,
      headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('speak: request failed', error instanceof Error ? error.message : error)
    return json({ error: 'provider_error' }, 502)
  }
}
