import { NextRequest, NextResponse } from 'next/server'
import { isAuthenticated } from '@/lib/auth-helpers'
import { createGatewayCompletion, gatewayCredential } from '@/lib/ai-gateway'
import { createGroqCompletion, type GroqMessage } from '@/lib/groq'

// Admin-only: writes the one- or two-sentence CV description for a project.
export const runtime = 'nodejs'
export const maxDuration = 30

const FIELDS = ['title', 'purpose', 'problemSolved', 'systemLogic', 'outcome', 'role', 'status', 'projectType', 'organization', 'contribution'] as const
const MAX_SUMMARY = 420

function text(value: unknown, max = 1500) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

function projectRecord(input: unknown) {
  const project = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const record: Record<string, string | string[]> = {}
  for (const key of FIELDS) {
    const value = text(project[key])
    if (value) record[key] = value
  }
  const stack = Array.isArray(project.techStack) ? project.techStack.map(item => text(item, 60)).filter(Boolean).slice(0, 15) : []
  if (stack.length) record.techStack = stack
  const highlights = Array.isArray(project.highlights) ? project.highlights.map(item => text(item, 300)).filter(Boolean).slice(0, 6) : []
  if (highlights.length) record.highlights = highlights
  return record
}

/** Cleans a model answer down to plain CV prose. */
function cleanSummary(raw: string) {
  let value = raw
    .replace(/^\s*(cv description|summary)\s*:\s*/i, '')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“]+|["'”]+$/g, '')
  if (value.length > MAX_SUMMARY) {
    const cut = value.slice(0, MAX_SUMMARY)
    const end = cut.lastIndexOf('. ')
    value = end > 120 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '.'
  }
  return value
}

function localSummary(record: Record<string, string | string[]>) {
  const parts = [record.purpose, record.outcome].filter((part): part is string => typeof part === 'string' && Boolean(part))
  const joined = parts.map(part => part.replace(/[.!?]*$/, '.')).join(' ')
  return cleanSummary(joined.charAt(0).toUpperCase() + joined.slice(1))
}

const SYSTEM = `You write the project description for Emmanuel Inambao's CV, which international recruiters and engineering hiring managers read.

Write ONE or TWO sentences, at most 60 words in total, in plain text with no markdown, quotes, bullet points or heading.
Style: concise CV language, starting with what the system is or does (for example "Working prototype that..." or "Live web platform that..."). No "I", no "This project".
Use ONLY facts in the project record. Never invent metrics, users, clients, dates, results or technologies. Keep the maturity exact: a prototype, concept or R&D design must not be described as production or deployed. Keep the contribution exact: "contributed to" must not become "built" or "led".
Mention the key hardware or software where the record names it.`

export async function POST(request: NextRequest) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 })
  }

  const body = await request.json().catch(() => null)
  const record = projectRecord(body?.project)
  if (!record.title && !record.purpose) {
    return NextResponse.json({ error: 'Add a title and purpose first.' }, { status: 400 })
  }

  const messages: GroqMessage[] = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: JSON.stringify(record) },
  ]

  const gateway = await createGatewayCompletion({
    messages,
    credential: gatewayCredential(request.headers.get('x-vercel-oidc-token')),
    maxTokens: 220,
  })
  if (gateway.ok && cleanSummary(gateway.text)) {
    return NextResponse.json({ summary: cleanSummary(gateway.text), source: 'ai' })
  }

  const groq = await createGroqCompletion({
    model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
    messages,
    maxCompletionTokens: 400,
    temperature: 0.2,
    reasoningEffort: 'low',
    timeoutMs: 20_000,
  })
  if (groq.ok && cleanSummary(groq.text)) {
    return NextResponse.json({ summary: cleanSummary(groq.text), source: 'ai' })
  }

  // No AI available: build it from the project's own purpose and outcome.
  return NextResponse.json({ summary: localSummary(record), source: 'local' })
}
