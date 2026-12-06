import { NextResponse } from 'next/server'
import { put, list, head } from '@vercel/blob'
import { isAuthenticated } from '@/lib/auth-helpers'
import { storageToken } from '@/lib/blob-json'
import { diagnoseStorage } from '@/lib/blob-diagnostics'
import { databaseReady, deleteDocument, readDocument, writeDocument } from '@/lib/document-store'
import { isDeepStrictEqual } from 'util'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Performs the real write the admin performs, against a throwaway path, and
 * reports exactly what happened at each step.
 *
 * /api/upload/status proves a token can *list* a store. That is not the same as
 * being able to *write*, which is where profile saves actually fail. When a save
 * fails while the store looks healthy, this separates "the write was rejected"
 * from "the write succeeded but could not be read back".
 */
export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 })
  }

  const steps: Array<{ step: string; ok: boolean; detail: string }> = []
  const path = `data/selftest/${Date.now()}.json`
  const payload = JSON.stringify({ at: new Date().toISOString(), probe: 'selftest' })

  // Saves go to Postgres when it is configured, so test the path the admin actually uses.
  if (databaseReady()) {
    const probe = JSON.parse(payload)
    try {
      await writeDocument(path, probe)
      steps.push({ step: 'database-write', ok: true, detail: 'Wrote a test document.' })
      const stored = await readDocument(path)
      const same = Boolean(stored && isDeepStrictEqual(stored.data, probe))
      steps.push({ step: 'database-read', ok: same, detail: same ? 'Read back the same content.' : 'Read back different content.' })
      await deleteDocument(path)
      steps.push({ step: 'database-cleanup', ok: true, detail: 'Removed the test document.' })
      return NextResponse.json({ ok: same, storage: 'database', steps }, { status: same ? 200 : 500 })
    } catch (error) {
      steps.push({ step: 'database', ok: false, detail: error instanceof Error ? error.message : String(error) })
      return NextResponse.json({ ok: false, storage: 'database', steps }, { status: 503 })
    }
  }

  let token: string
  try {
    token = storageToken('public')
    steps.push({ step: 'resolve-token', ok: true, detail: 'A public store token was found.' })
  } catch (error) {
    return NextResponse.json(
      { ok: false, steps: [...steps, { step: 'resolve-token', ok: false, detail: String(error) }] },
      { status: 503 }
    )
  }

  // Step 1: can we write at all?
  let written: { url: string; pathname: string } | null = null
  try {
    const blob = await put(path, payload, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
      token,
    })
    written = { url: blob.url, pathname: blob.pathname }
    steps.push({ step: 'put', ok: true, detail: `Wrote ${blob.pathname}` })
  } catch (error) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
    steps.push({ step: 'put', ok: false, detail })
    return NextResponse.json(
      { ok: false, failedAt: 'put', steps, storage: await diagnoseStorage('public') },
      { status: 500 }
    )
  }

  // Step 2: can the SDK see it? (This is authoritative; it does not go through the CDN.)
  try {
    const { blobs } = await list({ prefix: path, token })
    const found = blobs.find((item) => item.pathname === path)
    steps.push({
      step: 'list-after-write',
      ok: Boolean(found),
      detail: found
        ? 'The new blob is listed.'
        : 'The write reported success but the blob is not listed.',
    })
  } catch (error) {
    steps.push({
      step: 'list-after-write',
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    })
  }

  // Step 3: metadata through the authenticated API.
  try {
    const info = await head(written.url, { token })
    steps.push({ step: 'head', ok: true, detail: `size ${info.size} bytes` })
  } catch (error) {
    steps.push({
      step: 'head',
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    })
  }

  // Step 4: the exact check the save performs - a public read of the new URL.
  const verifyUrl = new URL(written.url)
  verifyUrl.searchParams.set('v', String(Date.now()))
  try {
    const response = await fetch(verifyUrl, { cache: 'no-store' })
    const text = await response.text()
    steps.push({
      step: 'public-read',
      ok: response.ok && text === payload,
      detail: response.ok
        ? text === payload
          ? 'Read back identical content.'
          : `Read back different content (${text.length} vs ${payload.length} bytes).`
        : `Read failed with HTTP ${response.status}.`,
    })
  } catch (error) {
    steps.push({
      step: 'public-read',
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    })
  }

  const ok = steps.every((step) => step.ok)
  return NextResponse.json({ ok, steps })
}
