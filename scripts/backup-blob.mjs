#!/usr/bin/env node
/**
 * Read-only backup of the Vercel Blob stores.
 *
 * Why this exists: a suspended Blob store can have its data permanently
 * deleted after 30 days. This script captures everything first, so the
 * architecture decision is never made under time pressure.
 *
 * Guarantees:
 *   - NO writes. It only calls list() and get(). There is no put() or del()
 *     in this file, so it cannot damage a live store.
 *   - Never overwrites an existing backup. Every run gets its own timestamped
 *     directory.
 *   - Captures an inventory even when a download fails: if the store is
 *     suspended, list() still works, so the manifest records every pathname,
 *     size and timestamp even for blobs it could not read.
 *
 * Usage:
 *   node scripts/backup-blob.mjs                 # full backup, both stores
 *   node scripts/backup-blob.mjs --store public   # just the public store
 *   node scripts/backup-blob.mjs --inventory      # list only, download nothing
 *   node scripts/backup-blob.mjs --out ./backups/blob-2026-12-04
 *
 * Tokens are read from the environment, in the same order the app uses
 * (see src/lib/blob-json.ts):
 *   public  PUBLIC_BLOB_READ_WRITE_TOKEN -> BLOD_READ_WRITE_TOKEN -> BLOB_READ_WRITE_TOKEN
 *   private PRIVATE_BLOB_READ_WRITE_TOKEN
 *
 * Get them from Vercel -> Project -> Settings -> Storage, or pull the
 * production env with:  vercel env pull .env.backup --environment production
 * then:                 node --env-file=.env.backup scripts/backup-blob.mjs
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { get, list } from '@vercel/blob'

const args = process.argv.slice(2)
const hasFlag = (name) => args.includes(name)
const flagValue = (name) => {
  const i = args.indexOf(name)
  return i !== -1 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null
}

const INVENTORY_ONLY = hasFlag('--inventory')
const STORE_FILTER = flagValue('--store')
const OUT_ROOT =
  flagValue('--out') ??
  path.join('backups', `blob-${new Date().toISOString().replace(/[:.]/g, '-')}`)

function publicToken() {
  return (
    process.env.PUBLIC_BLOB_READ_WRITE_TOKEN?.trim() ||
    process.env.BLOD_READ_WRITE_TOKEN?.trim() ||
    process.env.BLOB_READ_WRITE_TOKEN?.trim() ||
    null
  )
}

function privateToken() {
  return process.env.PRIVATE_BLOB_READ_WRITE_TOKEN?.trim() || null
}

/** Paginates every blob in a store. This is the one call that still works while suspended. */
export async function listAll(access, token, listFn = list) {
  const blobs = []
  let cursor
  for (let page = 0; page < 1000; page++) {
    const result = await listFn({
      token,
      cursor,
      limit: 1000,
      ...(access === 'private' ? { access: 'private' } : {}),
    })
    blobs.push(...result.blobs)
    if (!result.hasMore || !result.cursor) break
    cursor = result.cursor
  }
  return blobs
}

/** Downloads one blob through the authenticated API (works when the CDN URL is blocked). */
export async function download(pathname, access, token, getFn = get) {
  const result = await getFn(pathname, { access, token, useCache: false })
  if (!result) return { ok: false, reason: 'not-found' }
  if (result.statusCode !== 200) return { ok: false, reason: `http-${result.statusCode}` }
  const buffer = Buffer.from(await new Response(result.stream).arrayBuffer())
  return { ok: true, buffer }
}

/** Writes a file, creating parent directories. Refuses to escape the backup root. */
export async function save(root, pathname, buffer) {
  const target = path.resolve(root, pathname)
  if (!target.startsWith(path.resolve(root) + path.sep)) {
    throw new Error(`Refusing to write outside the backup directory: ${pathname}`)
  }
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, buffer)
}

export async function backupStore(access, token, root, deps = {}) {
  const label = `${access} store`
  console.log(`\n=== ${label} ===`)

  const blobs = await listAll(access, token, deps.listFn)
  console.log(`Listed ${blobs.length} blob(s).`)

  const entries = []
  let downloaded = 0
  let failed = 0

  for (const blob of blobs) {
    const entry = {
      pathname: blob.pathname,
      url: blob.url,
      size: blob.size,
      uploadedAt: blob.uploadedAt,
      downloaded: false,
    }

    if (!INVENTORY_ONLY) {
      try {
        const result = await download(blob.pathname, access, token, deps.getFn)
        if (result.ok) {
          await save(root, blob.pathname, result.buffer)
          entry.downloaded = true
          entry.bytes = result.buffer.length
          entry.sha256 = createHash('sha256').update(result.buffer).digest('hex')
          entry.contentType = blob.contentType
          downloaded++

          // Flag JSON that does not parse: a corrupt document is worth knowing
          // about now, not when the app reads it.
          if (blob.pathname.endsWith('.json')) {
            try {
              entry.json = JSON.parse(result.buffer.toString('utf8'))
              entry.jsonEntries = Array.isArray(entry.json)
                ? entry.json.length
                : entry.json && typeof entry.json === 'object'
                  ? Object.keys(entry.json).length
                  : 0
            } catch {
              entry.jsonParseError = true
            }
            // Keep the manifest light: the document itself is on disk.
            delete entry.json
          }
        } else {
          entry.error = result.reason
          failed++
        }
      } catch (error) {
        entry.error = error instanceof Error ? error.message : String(error)
        failed++
      }
    }

    entries.push(entry)
    const status = INVENTORY_ONLY
      ? 'listed'
      : entry.downloaded
        ? 'saved'
        : `FAILED (${entry.error})`
    console.log(`  ${status.padEnd(22)} ${blob.pathname}`)
  }

  return { access, blobCount: blobs.length, downloaded, failed, entries }
}

async function main() {
  const targets = []
  const pub = publicToken()
  const priv = privateToken()

  if (STORE_FILTER === 'private') {
    if (priv) targets.push(['private', priv])
  } else if (STORE_FILTER === 'public') {
    if (pub) targets.push(['public', pub])
  } else {
    if (pub) targets.push(['public', pub])
    if (priv) targets.push(['private', priv])
  }

  if (targets.length === 0) {
    console.error(
      'No Blob token found.\n\n' +
        'Set PUBLIC_BLOB_READ_WRITE_TOKEN (or BLOD_READ_WRITE_TOKEN / BLOB_READ_WRITE_TOKEN)\n' +
        'and/or PRIVATE_BLOB_READ_WRITE_TOKEN, or run:\n\n' +
        '  vercel env pull .env.backup --environment production\n' +
        '  node --env-file=.env.backup scripts/backup-blob.mjs\n'
    )
    process.exit(1)
  }

  // A backup must never land on top of an earlier one.
  await mkdir(OUT_ROOT, { recursive: true })
  const existing = await readdir(OUT_ROOT)
  if (existing.length > 0) {
    const nested = path.join(OUT_ROOT, `run-${Date.now()}`)
    console.log(`Backup directory is not empty; writing to ${nested} instead.`)
    return runInto(nested, targets)
  }
  return runInto(OUT_ROOT, targets)
}

async function runInto(root, targets) {
  console.log(`Backing up to ${path.resolve(root)}${INVENTORY_ONLY ? ' (inventory only)' : ''}`)

  const report = { startedAt: new Date().toISOString(), inventoryOnly: INVENTORY_ONLY, stores: [] }

  for (const [access, token] of targets) {
    try {
      report.stores.push(await backupStore(access, token, path.join(root, access)))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`Could not back up the ${access} store: ${message}`)
      report.stores.push({ access, fatal: message, entries: [] })
    }
  }

  report.finishedAt = new Date().toISOString()
  const totalFailed = report.stores.reduce((sum, store) => sum + (store.failed ?? 0), 0)
  report.ok = totalFailed === 0

  await writeFile(path.join(root, 'manifest.json'), JSON.stringify(report, null, 2))

  console.log('\n=== Summary ===')
  for (const store of report.stores) {
    if (store.fatal) console.log(`  ${store.access}: FAILED — ${store.fatal}`)
    else
      console.log(
        `  ${store.access}: ${store.blobCount} listed, ${store.downloaded} saved, ${store.failed} failed`
      )
  }
  console.log(`  manifest: ${path.join(root, 'manifest.json')}`)

  if (totalFailed > 0) {
    console.log(
      '\nSome blobs could not be downloaded. Their pathnames, sizes and dates are still\n' +
        'recorded in the manifest, so the inventory is complete even where content is not.\n' +
        'If the store is suspended, retry after it is unsuspended to fill in the content.'
    )
  }
  console.log(
    '\nThis backup contains private lead, booking and subscriber data. Keep it out of\n' +
      'version control; the backups/ directory is already gitignored.'
  )
  process.exitCode = report.ok ? 0 : 2
}

// Run only when executed directly; importing this module (e.g. from tests)
// must not start a backup.
const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href

if (invokedDirectly) {
  main().catch((error) => {
    console.error('Backup failed:', error)
    process.exit(1)
  })
}
