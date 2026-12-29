import { put, list, del } from '@vercel/blob'
import { databaseReady, deleteDocument, listDocuments, readDocument, updateDocument } from '@/lib/document-store'
import { redactPersonal, type VisitorQuestion } from '@/lib/question-report'

// Questions visitors ask the AI assistant, one document per day, kept for KEEP_DAYS days
// for the owner's weekly Telegram report. No names, IPs, emails or phone numbers are kept.
// Uses the database when it is set up, otherwise private Vercel Blob (like the analytics).

const PREFIX = 'data/ai-questions/'
const KEEP_DAYS = 35
const MAX_PER_DAY = 500

function dayKey(date: Date) {
  return date.toISOString().slice(0, 10)
}
function dayPath(day: string) {
  return `${PREFIX}${day}.json`
}
function blobToken() {
  const token = process.env.PRIVATE_BLOB_READ_WRITE_TOKEN?.trim()
  if (!token) throw new Error('Private storage is not configured.')
  return token
}

async function readDay(day: string): Promise<VisitorQuestion[]> {
  if (databaseReady()) {
    const stored = (await readDocument<VisitorQuestion[]>(dayPath(day)))?.data
    return Array.isArray(stored) ? stored : []
  }
  const { blobs } = await list({ prefix: dayPath(day), token: blobToken() })
  if (!blobs.length) return []
  const response = await fetch(blobs[0].url, { headers: { Authorization: `Bearer ${blobToken()}` }, cache: 'no-store' })
  if (!response.ok) return []
  const data = await response.json()
  return Array.isArray(data) ? data : []
}

/** Saves one question. Never throws: a failed save must not affect the visitor's answer. */
export async function recordVisitorQuestion(text: string, options: { voice?: boolean; country?: string | null } = {}) {
  try {
    const clean = redactPersonal(text)
    if (clean.length < 2) return
    const entry: VisitorQuestion = { at: new Date().toISOString(), text: clean }
    if (options.voice) entry.voice = true
    if (options.country && /^[A-Z]{2}$/.test(options.country)) entry.country = options.country
    const day = dayKey(new Date())
    if (databaseReady()) {
      await updateDocument<VisitorQuestion[]>(dayPath(day), [], current =>
        (Array.isArray(current) ? current : []).concat(entry).slice(-MAX_PER_DAY)
      )
    } else {
      const current = await readDay(day)
      await put(dayPath(day), JSON.stringify(current.concat(entry).slice(-MAX_PER_DAY)), {
        access: 'private',
        token: blobToken(),
        addRandomSuffix: false,
        allowOverwrite: true,
      })
    }
  } catch (error) {
    console.warn('Could not save the visitor question for the weekly report:', error instanceof Error ? error.message : error)
  }
}

/** Every saved question from the last `days` days (today included). */
export async function readRecentQuestions(days = 7, now = new Date()): Promise<VisitorQuestion[]> {
  const keys = Array.from({ length: days + 1 }, (_, i) => dayKey(new Date(now.getTime() - i * 86_400_000)))
  const perDay = await Promise.all(keys.map(day => readDay(day).catch(() => [] as VisitorQuestion[])))
  return perDay.flat()
}

/** Removes days older than KEEP_DAYS. */
export async function deleteOldQuestions(now = new Date()) {
  const cutoff = dayKey(new Date(now.getTime() - KEEP_DAYS * 86_400_000))
  const isOld = (path: string) => {
    const day = path.slice(PREFIX.length, PREFIX.length + 10)
    return /^\d{4}-\d{2}-\d{2}$/.test(day) && day < cutoff
  }
  if (databaseReady()) {
    const docs = await listDocuments(PREFIX)
    await Promise.all(docs.filter(doc => isOld(doc.path)).map(doc => deleteDocument(doc.path)))
    return
  }
  const { blobs } = await list({ prefix: PREFIX, token: blobToken() })
  const old = blobs.filter(blob => isOld(blob.pathname)).map(blob => blob.url)
  if (old.length) await del(old, { token: blobToken() })
}

const LAST_REPORT_PATH = `${PREFIX}last-report.json`

export async function lastReportTime(): Promise<number> {
  try {
    if (databaseReady()) {
      const stored = (await readDocument<{ at?: string }>(LAST_REPORT_PATH))?.data
      return stored?.at ? new Date(stored.at).getTime() : 0
    }
    const { blobs } = await list({ prefix: LAST_REPORT_PATH, token: blobToken() })
    if (!blobs.length) return 0
    const response = await fetch(blobs[0].url, { headers: { Authorization: `Bearer ${blobToken()}` }, cache: 'no-store' })
    const stored = response.ok ? await response.json() : null
    return stored?.at ? new Date(stored.at).getTime() : 0
  } catch {
    return 0
  }
}

export async function markReportSent(now = new Date()) {
  const data = { at: now.toISOString() }
  if (databaseReady()) {
    await updateDocument(LAST_REPORT_PATH, data, () => data)
    return
  }
  await put(LAST_REPORT_PATH, JSON.stringify(data), { access: 'private', token: blobToken(), addRandomSuffix: false, allowOverwrite: true })
}
