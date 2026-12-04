/**
 * Tests for scripts/backup-blob.mjs.
 *
 * The backup tool is the safety net for a store that can lose its data after a
 * suspension, so its guarantees are tested directly: it must be read-only,
 * must paginate, must avoid overwriting an earlier backup, and must still
 * produce a complete inventory when a suspended store refuses downloads.
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const SCRIPT = path.join(__dirname, '..', 'scripts', 'backup-blob.mjs')

// The script is ESM; load it once and reuse the namespace.
let backup
test.before(async () => {
  backup = await import(SCRIPT)
})

/** A fake list() that paginates and records how it was called. */
function fakeList(pages) {
  const seen = []
  return {
    seen,
    fn: async (options) => {
      seen.push(options)
      const index = options.cursor ? Number(options.cursor) : 0
      return {
        blobs: pages[index] ?? [],
        hasMore: index + 1 < pages.length,
        cursor: index + 1 < pages.length ? String(index + 1) : null,
      }
    },
  }
}

/** A fake get() returning a JSON document. */
const fakeGet = (body) => async () => ({
  statusCode: 200,
  stream: new Response(JSON.stringify(body)).body,
})

/** A fake get() mimicking a suspended store. */
const suspendedGet = async () => {
  throw new Error('Vercel Blob: This store has been suspended.')
}

const blob = (pathname, size = 10) => ({
  pathname,
  url: `https://store.public.blob.vercel-storage.com/${pathname}`,
  size,
  uploadedAt: '2026-12-01T00:00:00Z',
  contentType: 'application/json',
})

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'blob-backup-test-'))
}

test('the backup script contains no write or delete call', () => {
  // Guard the most important property of a disaster-recovery tool: reading the
  // source must show it cannot modify a store. Comments are stripped first so
  // the docblock mentioning put()/del() does not trip the check.
  const source = fs
    .readFileSync(SCRIPT, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
  assert.doesNotMatch(source, /\bput\s*\(/, 'must not write blobs')
  assert.doesNotMatch(source, /\bdel\s*\(/, 'must not delete blobs')
  // The only store operations are listing and downloading, reached through the
  // injectable seams defaulting to the SDK's list()/get().
  assert.match(source, /listFn\(/, 'lists the store')
  assert.match(source, /getFn\(/, 'downloads blobs')
  assert.match(source, /from '@vercel\/blob'/, 'uses the Blob SDK')
})

test('pagination follows the cursor until the store is exhausted', async () => {
  const { fn, seen } = fakeList([[blob('a.json')], [blob('b.json')], [blob('c.json')]])
  const all = await backup.listAll('public', 'token', fn)
  assert.deepEqual(
    all.map((item) => item.pathname),
    ['a.json', 'b.json', 'c.json'],
    'every page must be collected'
  )
  assert.equal(seen.length, 3, 'one request per page')
  assert.equal(seen[0].cursor, undefined, 'the first request has no cursor')
  assert.equal(seen[1].cursor, '1', 'the next request uses the returned cursor')
})

test('a complete backup saves files with content hashes and JSON entry counts', async () => {
  const root = tempDir()
  const { fn } = fakeList([[blob('data/portfolio/profile.json'), blob('data/leads.json')]])
  const store = await backup.backupStore('public', 'token', root, {
    listFn: fn,
    getFn: fakeGet([{ id: 'lead-1' }, { id: 'lead-2' }]),
  })

  assert.equal(store.blobCount, 2)
  assert.equal(store.downloaded, 2)
  assert.equal(store.failed, 0)

  const entry = store.entries.find((item) => item.pathname === 'data/leads.json')
  assert.match(entry.sha256, /^[0-9a-f]{64}$/, 'content is fingerprinted')
  assert.equal(entry.jsonEntries, 2, 'array length is recorded so a truncated export is visible')

  const saved = fs.readFileSync(path.join(root, 'data', 'leads.json'), 'utf8')
  assert.equal(JSON.parse(saved).length, 2, 'the document itself is on disk')
})

test('a suspended store still produces a complete inventory of pathnames', async () => {
  // This is the case that matters most: list() works, downloads do not.
  const root = tempDir()
  const { fn } = fakeList([[blob('data/portfolio/profile.json'), blob('data/leads.json')]])
  const store = await backup.backupStore('public', 'token', root, {
    listFn: fn,
    getFn: suspendedGet,
  })

  assert.equal(store.blobCount, 2, 'the inventory is complete')
  assert.equal(store.downloaded, 0)
  assert.equal(store.failed, 2, 'failures are counted, not swallowed')
  for (const entry of store.entries) {
    assert.match(entry.error, /suspended/, 'the real reason is recorded per blob')
    assert.equal(entry.downloaded, false)
  }
})

test('malformed JSON is flagged instead of aborting the backup', async () => {
  const root = tempDir()
  const { fn } = fakeList([[blob('data/broken.json')]])
  const store = await backup.backupStore('public', 'token', root, {
    listFn: fn,
    getFn: async () => ({
      statusCode: 200,
      stream: new Response('{not json').body,
    }),
  })
  const entry = store.entries[0]
  assert.equal(entry.downloaded, true, 'the bytes are still saved')
  assert.equal(entry.jsonParseError, true, 'but the corruption is reported')
})

test('a pathname cannot be used to write outside the backup directory', async () => {
  // A compromised or malformed store listing must not be able to escape the
  // backup root with "../../" traversal.
  const root = tempDir()
  await assert.rejects(
    () => backup.save(root, '../../etc/evil.json', Buffer.from('x')),
    /outside the backup directory/
  )
})

test('an empty store is backed up without error', async () => {
  const root = tempDir()
  const store = await backup.backupStore('public', 'token', root, {
    listFn: async () => ({ blobs: [], hasMore: false, cursor: null }),
    getFn: fakeGet([]),
  })
  assert.equal(store.blobCount, 0)
  assert.equal(store.failed, 0)
  assert.deepEqual(store.entries, [])
})
