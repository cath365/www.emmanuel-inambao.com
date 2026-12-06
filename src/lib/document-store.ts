import 'server-only'
import { neon, type NeonQueryFunction } from '@neondatabase/serverless'

// JSON documents in Postgres, addressed by the same paths the site used in
// Vercel Blob (e.g. "data/portfolio/projects.json"). One row per document.
//
// Why: the Blob free tier counts every list/read/write, and page views plus
// visit tracking exhausted it, suspending the stores. Postgres has no
// per-operation quota.
//
// The table lives in its own schema so it never touches tables another app
// keeps in the same database.

// Overridable only so local end-to-end tests can use a throwaway schema.
const SCHEMA = /^[a-z_][a-z0-9_]{0,40}$/.test(process.env.PORTFOLIO_DB_SCHEMA || '')
  ? (process.env.PORTFOLIO_DB_SCHEMA as string)
  : 'portfolio_store'
const MAX_UPDATE_ATTEMPTS = 25

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export function databaseUrl(): string | undefined {
  const value = process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim()
  return value || undefined
}

export function databaseReady(): boolean {
  return Boolean(databaseUrl())
}

let client: NeonQueryFunction<false, false> | null = null
let clientUrl: string | undefined

function sql() {
  const url = databaseUrl()
  if (!url) throw new Error('Database is not configured. Set DATABASE_URL in Vercel, then redeploy.')
  if (!client || clientUrl !== url) {
    client = neon(url)
    clientUrl = url
  }
  return client
}

let ready: Promise<void> | null = null

function isAlreadyExists(error: unknown) {
  const code = (error as { code?: string } | null)?.code
  // 42P06 schema exists, 42P07 relation exists, 23505 concurrent CREATE ... IF NOT EXISTS race.
  return code === '42P06' || code === '42P07' || code === '23505'
}

async function ensureTable() {
  if (!ready) {
    ready = (async () => {
      const db = sql()
      try {
        await db.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`)
      } catch (error) {
        if (!isAlreadyExists(error)) throw error
      }
      try {
        await db.query(`CREATE TABLE IF NOT EXISTS ${SCHEMA}.documents (
          path text PRIMARY KEY,
          data jsonb NOT NULL,
          version integer NOT NULL DEFAULT 1,
          updated_at timestamptz NOT NULL DEFAULT now()
        )`)
      } catch (error) {
        if (!isAlreadyExists(error)) throw error
      }
    })().catch(error => {
      ready = null // let the next call retry
      throw error
    })
  }
  return ready
}

export interface StoredDocument<T> {
  data: T
  version: number
  updatedAt: string
}

export async function readDocument<T>(path: string): Promise<StoredDocument<T> | null> {
  await ensureTable()
  const rows = (await sql().query(
    `SELECT data, version, updated_at FROM ${SCHEMA}.documents WHERE path = $1`,
    [path]
  )) as Array<{ data: T; version: number; updated_at: string | Date }>
  const row = rows[0]
  if (!row) return null
  return { data: row.data, version: row.version, updatedAt: new Date(row.updated_at).toISOString() }
}

/** Unconditional save. Returns the new version. */
export async function writeDocument(path: string, data: unknown): Promise<number> {
  await ensureTable()
  const rows = (await sql().query(
    `INSERT INTO ${SCHEMA}.documents (path, data) VALUES ($1, $2::jsonb)
     ON CONFLICT (path) DO UPDATE
       SET data = EXCLUDED.data, version = ${SCHEMA}.documents.version + 1, updated_at = now()
     RETURNING version`,
    [path, JSON.stringify(data ?? null)]
  )) as Array<{ version: number }>
  return rows[0].version
}

/** Saves only if the document does not exist yet. Returns true when inserted. */
export async function insertDocumentIfMissing(path: string, data: unknown): Promise<boolean> {
  await ensureTable()
  const rows = (await sql().query(
    `INSERT INTO ${SCHEMA}.documents (path, data) VALUES ($1, $2::jsonb)
     ON CONFLICT (path) DO NOTHING RETURNING path`,
    [path, JSON.stringify(data ?? null)]
  )) as Array<{ path: string }>
  return rows.length > 0
}

/**
 * Read-modify-write that never loses a concurrent update: the write only
 * applies if the version is unchanged since the read, otherwise it retries
 * with fresh data. A failed read throws; it never becomes an empty document.
 */
export async function updateDocument<T>(path: string, fallback: T, update: (data: T) => T): Promise<T> {
  await ensureTable()
  for (let attempt = 0; attempt < MAX_UPDATE_ATTEMPTS; attempt++) {
    // Jittered back-off so simultaneous writers stop colliding on the same version.
    if (attempt > 0) await pause(Math.random() * Math.min(1000, 40 * 2 ** Math.min(attempt, 5)))
    const current = await readDocument<T>(path)
    const next = update(current ? current.data : fallback)
    const payload = JSON.stringify(next ?? null)

    if (current) {
      const rows = (await sql().query(
        `UPDATE ${SCHEMA}.documents SET data = $2::jsonb, version = version + 1, updated_at = now()
         WHERE path = $1 AND version = $3 RETURNING version`,
        [path, payload, current.version]
      )) as unknown[]
      if (rows.length > 0) return next
    } else if (await insertDocumentIfMissing(path, next)) {
      return next
    }
  }
  throw new Error('Storage is busy. Please try again.')
}

export async function deleteDocument(path: string): Promise<void> {
  await ensureTable()
  await sql().query(`DELETE FROM ${SCHEMA}.documents WHERE path = $1`, [path])
}

export async function listDocuments(prefix = ''): Promise<Array<{ path: string; updatedAt: string }>> {
  await ensureTable()
  const rows = (await sql().query(
    `SELECT path, updated_at FROM ${SCHEMA}.documents WHERE starts_with(path, $1) ORDER BY path`,
    [prefix]
  )) as Array<{ path: string; updated_at: string | Date }>
  return rows.map(row => ({ path: row.path, updatedAt: new Date(row.updated_at).toISOString() }))
}

/** Round trip used by the admin health check. */
export async function checkDatabase(): Promise<{ ok: true; documents: number } | { ok: false; error: string }> {
  try {
    await ensureTable()
    const rows = (await sql().query(`SELECT count(*)::int AS n FROM ${SCHEMA}.documents`)) as Array<{ n: number }>
    return { ok: true, documents: rows[0].n }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
