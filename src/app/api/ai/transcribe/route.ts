import { NextResponse } from 'next/server'
import { isAutomatedRequest } from '@/lib/bot-guard'
import { getClientIP, rateLimit } from '@/lib/rate-limit'
import { looksLikeNoise } from '@/lib/voice-activity'

// Speech to text for the chat's voice conversation on phones, where the browser's own
// speech recognition often returns nothing. The audio goes to Groq's Whisper model and is
// not stored.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_BYTES = 2_000_000 // about a minute of 16 kHz mono WAV; a sentence is far less
const MODEL = process.env.GROQ_TRANSCRIBE_MODEL?.trim() || 'whisper-large-v3' // more accurate than the turbo model, slightly slower
const PROMPT =
  "A visitor talks to Emmanuel Inambao's portfolio assistant about his projects, ESP32, IoT, robotics, websites, mobile apps, prices or hiring him."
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

  const limit = rateLimit(`transcribe:${getClientIP(request)}`, 40, 10 * 60 * 1000)
  if (!limit.allowed) return json({ error: 'rate_limited' }, 429)
  // Automated scripts are turned away before any speech-to-text work (Vercel BotID).
  if (await isAutomatedRequest()) return json({ error: 'automated' }, 403)

  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (!/^audio\/(wav|x-wav|wave|webm|ogg|mp4|mpeg|m4a)$/.test(type)) return json({ error: 'unsupported_type' }, 415)

  const declared = Number(request.headers.get('content-length') || 0)
  if (declared > MAX_BYTES) return json({ error: 'too_large' }, 413)
  const audio = await request.arrayBuffer()
  if (!audio.byteLength) return json({ error: 'empty' }, 400)
  if (audio.byteLength > MAX_BYTES) return json({ error: 'too_large' }, 413)

  const apiKey = process.env.GROQ_API_KEY?.trim()
  if (!apiKey) return json({ error: 'not_configured' }, 503)

  const extension = type.includes('wav') || type.includes('wave') ? 'wav' : type.split('/')[1]
  const form = new FormData()
  form.append('file', new Blob([audio], { type }), `speech.${extension}`)
  form.append('model', MODEL)
  form.append('response_format', 'json')
  form.append('temperature', '0')
  form.append('prompt', PROMPT)
  const lang = request.headers.get('x-voice-lang') || new URL(request.url).searchParams.get('lang')
  if (lang && /^[a-z]{2}$/.test(lang)) form.append('language', lang)

  try {
    const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) {
      console.error('transcribe: provider error', response.status, (await response.text()).slice(0, 300))
      return json({ error: 'provider_error' }, 502)
    }
    const payload = await response.json()
    const text = typeof payload?.text === 'string' ? payload.text.trim() : ''
    return json({ text: looksLikeNoise(text) ? '' : text.slice(0, 500) })
  } catch (error) {
    console.error('transcribe: request failed', error instanceof Error ? error.message : error)
    return json({ error: 'provider_error' }, 502)
  }
}
