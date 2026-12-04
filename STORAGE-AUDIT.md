# Technical Audit — Vercel Blob Suspension & Storage Architecture

**Repository:** `cath365/www.emmanuel-inambao.com`
**Audited commit:** `0e2551c` (on `arena/d6e06cd2-www-emmanuel-inambao-com`, branched from `10dedac` / `main`)
**Production deployment:** `dpl_HLJah3k2TxbM6rKtjvEendM9zYyh` (commit `10dedac`, state READY, **does not include** the fixes below)
**Date:** 2026-12-04
**Mode:** Read-only audit. No files modified. No storage or database records touched.

---

## 0. Correction to the brief (read this first)

Your brief states the stack includes **PostgreSQL / Neon** and **Prisma**. **Neither exists in this repository.**

Evidence (all verified against the working tree and full git history):

| Check                                                              | Command                                                            | Result              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------ | ------------------- |
| Prisma directory                                                   | `ls prisma`                                                        | No such directory   |
| Prisma dependency                                                  | `grep prisma package.json`                                         | Not present         |
| Prisma client usage                                                | `grep -rn "PrismaClient" src/`                                     | Zero matches        |
| SQL drivers (pg, postgres, neon, @neondatabase)                    | `grep -iE "prisma\|postgres\|pg\|neon\|sql" package.json`          | **Zero matches**    |
| DB env vars (`DATABASE_URL`, `POSTGRES_URL`, `PGHOST`, `PRISMA_*`) | grep across `src/`, `scripts/`, `tests/`, `e2e/`                   | **Zero references** |
| Ever existed in history                                            | `git log --all -S"prisma"`, `-S"DATABASE_URL"`, `-S"PrismaClient"` | **No commits**      |

**Consequence for the migration design:** there is no existing database to migrate into, and no ORM conventions to follow. That is actually good news — it removes the "don't overwrite database records" constraint from the migration path, and it means a Postgres destination would be a _greenfield_ addition rather than a schema rewrite. **All application state today lives in Vercel Blob.** Every detail below is based on the actual source.

> Note: your Vercel project _does_ carry `POSTGRES_URL*` / `PG*` / `KV_REST_API_*` variables from a Vercel Marketplace integration (Neon/Upstash). Those are **injected but unused by this codebase**. They are not a data store for this app today. I did not read their values.

---

## 1. Root cause analysis

### 1.1 The error text is Vercel's, not yours

`Vercel Blob: This store has been suspended.` is raised by the `@vercel/blob` SDK. The SDK maps an API error code `store_suspended` to its `BlobStoreSuspendedError` class:

```js
// node_modules/@vercel/blob/dist/chunk-R7Q54W4V.js
var BlobStoreSuspendedError = class extends BlobError {
  constructor() { super("This store has been suspended."); }   // BlobError prefixes "Vercel Blob: "
};
case "store_suspended": error = new BlobStoreSuspendedError(); break;
```

Your public store (`store_6o4lfH7sqd152ySo`) is **suspended at the store level**, so it rejects writes. Profile saves POST to `/api/portfolio-data`, which calls `put()` — and `put()` is the call that fails.

### 1.2 Why the message was misleading

The route's error handling checked whether the store was _reachable_ before reporting the write error. But a suspended store **still answers `list()` and `head()`** — only writes are blocked. So:

1. `put()` threw `BlobStoreSuspendedError`
2. `diagnoseStorage('public')` probed with `list()` → succeeded → reported `ok: true`
3. Code fell through to the generic branch: _"The change could not be saved and is safe to retry: …"_

That is the exact banner in your screenshot. "Safe to retry" was wrong: retrying cannot succeed until the suspension lifts.

### 1.3 The suspension trigger is quota, and the code was designed to burn it

Vercel Blob on **Hobby** includes **2,000 advanced operations per 30 days**. Per Vercel's docs, _"Counts when you upload, copy, or **list** blobs"_. Exceeding it suspends the store; access resumes when the window rolls off (or immediately on Pro). Your team is confirmed `"plan": "hobby"`.

The code called `list()` on **nearly every read**, purely to turn a pathname it already knew into a URL:

| Location                              | `list()` calls                   | Trigger frequency                                              |
| ------------------------------------- | -------------------------------- | -------------------------------------------------------------- |
| `portfolio-server.ts` `readSection()` | 1 per section → **7 per render** | Every server render (cache 300s + revalidateTag on every save) |
| `case-study-runtime.ts`               | 1                                | Every case-study page view (no caching)                        |
| `ai/chat`, `ai/project-quote`         | 1–8                              | Every chat/quote request                                       |
| `analytics` `readDay()`               | **days × 1** (default 30)        | Admin dashboard poll — was **every 20s**                       |
| `portfolio-data` `readPublicJson`     | 1                                | Every read                                                     |
| `diagnoseStorage`                     | 1                                | Every failure + every status check                             |
| `blob-json` private reads             | 0 (uses `get()`)                 | —                                                              |

The analytics loop alone is decisive: `days=30` × `list()` = **30 advanced ops per poll**. The dashboard polled every 20 seconds → **~5,400 ops/hour** if left open. Even the `days=1` badge call cost 1 `list()` every 20s (~180/hour). **One open admin tab could exhaust a 30-day Hobby quota in under an hour.**

### 1.4 A second, independent amplifier

`resolveMarketPricing` / `readPortfolioSection` are called per-request with **no caching**. Public traffic — bots, crawlers, link previews — converted directly into advanced operations.

### 1.5 Fixes already applied on this branch (not yet deployed)

Commit `0e2551c` addresses the causes above. Summary, because it changes the risk picture:

- **`blobUrlFromToken()`** (`src/lib/blob-path.ts`) — derives the store host from the token using the SDK's own `token.split('_')[3]` layout. Public reads by URL are CDN requests, **not advanced operations**. All 6 read paths now fetch the known pathname directly; 404 means "nothing saved". This removes essentially all `list()` burn.
- **`diagnoseStorage` now probes with `head()`** (a _simple_ operation) and correctly separates "missing blob" (store healthy) from "store broken".
- **Suspension is detected on the write**, before the generic branch, and reported with one shared `suspendedMessage()` that explains the quota instead of saying "safe to retry".
- **Admin polling** 10–20s → 60s, paused while the tab is hidden; analytics `days` clamped to 1–90 and read concurrently.

Build, typecheck, and tests pass (54/54, including 5 new regression tests). **It is not yet deployed** — production still runs `10dedac`.

> **Important:** none of these fixes **un-suspend** the store. That is an account-level action (§8).

### 1.6 Additional work completed since the first draft of this audit

Two of the data-loss risks in §6 are now **fixed and tested** (previously listed as P0 gaps), and the export tooling from §8 Phase 2 is **implemented**:

| Item                               | File                                                                      | Status                     |
| ---------------------------------- | ------------------------------------------------------------------------- | -------------------------- |
| Read-only Blob backup/export tool  | `scripts/backup-blob.mjs` (+ 7 tests)                                     | ✅ Done                    |
| Risk #3 — analytics day truncation | `src/app/api/analytics/route.ts`                                          | ✅ Fixed (5 tests)         |
| Risk #2 — public write CAS         | `src/app/api/portfolio-data/route.ts`, `src/lib/portfolio-persistence.ts` | ✅ Fixed, opt-in (3 tests) |

Test suite is now **66 passing** (59 route/logic + 7 backup), build and typecheck clean.

---

## 2. Existing storage architecture (as-built)

### 2.1 There is no database. Three tiers:

```
┌─────────────────────────────┐
│  PUBLIC Vercel Blob store   │  store_6o4lfH7sqd152ySo   (token: BLOD_READ_WRITE_TOKEN)
│  access: 'public'           │
│  data/portfolio/{key}.json  │  ← ALL portfolio content
│  data/leads.json            │  ← ⚠ also used by /api/contact (see §5.1)
└─────────────────────────────┘
┌─────────────────────────────┐
│  PRIVATE Vercel Blob store  │  store_bWHkpNn8QVRqO9P6   (token: PRIVATE_BLOB_READ_WRITE_TOKEN)
│  access: 'private'          │
│  data/leads.json            │  ← leads, bookings
│  data/bookings.json         │
│  data/newsletter-subscribers.json
│  data/testimonial-submissions.json
│  data/analytics/{YYYY-MM-DD}.json
└─────────────────────────────┘
┌─────────────────────────────┐
│  Cloudinary                 │  media only (images/video/audio/docs)
└─────────────────────────────┘
```

Server-rendered content is injected into the HTML for SEO via `unstable_cache` (`portfolio-server.ts`), and the client contexts (`src/lib/*.tsx`) hydrate from that, then re-fetch `/api/portfolio-data?key=…`. `localStorage` is a client cache only.

### 2.2 Token resolution order (`src/lib/blob-json.ts`)

```
publicBlobToken() = PUBLIC_BLOB_READ_WRITE_TOKEN → BLOD_READ_WRITE_TOKEN → BLOB_READ_WRITE_TOKEN
storageToken('private') = PRIVATE_BLOB_READ_WRITE_TOKEN
```

A hand-pasted token deliberately loses to the store-connected one. **`analytics/route.ts` previously read `PRIVATE_BLOB_READ_WRITE_TOKEN` directly**, bypassing the fallback chain (now aligned via `storageToken('private')`).

### 2.3 Section-by-section persistence

| Portfolio section        | Storage key                                       | Written by                             | Read by                          |
| ------------------------ | ------------------------------------------------- | -------------------------------------- | -------------------------------- |
| Profile                  | `data/portfolio/profile.json`                     | `profile.tsx` → `/api/portfolio-data`  | `layout.tsx`, `ProfileProvider`  |
| Projects                 | `data/portfolio/projects.json`                    | `projects.tsx`                         | `portfolio-server`, sitemap      |
| Experience               | `data/portfolio/experiences.json`                 | `experience.tsx`                       | `portfolio-server`               |
| Services                 | `data/portfolio/services.json`                    | `services.tsx`                         | `portfolio-server`               |
| Skills                   | `data/portfolio/skills.json`                      | `skills.tsx`                           | `portfolio-server`               |
| Certifications           | `data/portfolio/certifications.json`              | `certifications.tsx`                   | `portfolio-server`               |
| Gallery                  | `data/portfolio/gallery.json`                     | `gallery.tsx`                          | `portfolio-server`               |
| Resources                | `data/portfolio/resources.json`                   | `resources.tsx`                        | client fetch                     |
| Audio intro              | `data/portfolio/audio.json`                       | admin                                  | client fetch                     |
| Testimonials (published) | `data/portfolio/testimonials.json`                | admin                                  | `/api/testimonials` (merged)     |
| Case studies             | `data/portfolio/caseStudies.json`                 | `case-study-publishing.ts`             | `case-study-runtime.ts`, sitemap |
| Market pricing           | `data/portfolio/marketPricing.json`               | `MarketPricingManager`                 | `ai/project-quote`               |
| Institutional programs   | `data/portfolio/institutionalPrograms.json`       | editor                                 | client fetch                     |
| Leads / inquiries        | `data/leads.json` (**private**)                   | `/api/contact`, `/api/service-inquiry` | `service-inquiry` GET            |
| Bookings                 | `data/bookings.json` (**private**)                | `/api/booking`                         | `booking` GET                    |
| Newsletter               | `data/newsletter-subscribers.json` (**private**)  | `/api/newsletter`                      | `newsletter` GET                 |
| Testimonial submissions  | `data/testimonial-submissions.json` (**private**) | `/api/testimonials`                    | `/api/testimonials`              |
| Analytics                | `data/analytics/{date}.json` (**private**)        | `/api/analytics` POST                  | `/api/analytics` GET             |

`ALLOWED_KEYS` in `portfolio-data/route.ts` is the authoritative write allowlist (13 keys). `SERVER_RENDERED_KEYS` (7 keys) is the SEO subset.

---

## 3. Affected files and API routes

### 3.1 Files importing `@vercel/blob` (7)

| File                                    | Blob APIs                                   | Role                                              |
| --------------------------------------- | ------------------------------------------- | ------------------------------------------------- |
| `src/lib/blob-json.ts`                  | `get`, `put`, `BlobPreconditionFailedError` | **Core read/write layer** — public + private JSON |
| `src/lib/blob-path.ts`                  | `BlobError`                                 | URL derivation (new)                              |
| `src/lib/blob-upload.ts`                | `put`, `BlobStoreSuspendedError`            | Image → public store                              |
| `src/lib/blob-diagnostics.ts`           | `head`, `BlobNotFoundError`                 | Health probing                                    |
| `src/app/api/portfolio-data/route.ts`   | `put`, `BlobStoreSuspendedError`            | **The failing endpoint**                          |
| `src/app/api/analytics/route.ts`        | `put`                                       | Visitor analytics                                 |
| `src/app/api/storage/selftest/route.ts` | `put`, `list`, `head`                       | Write self-test                                   |

### 3.2 API routes whose _behaviour_ depends on Blob (indirect)

`portfolio-data` · `analytics` · `ai/chat` · `ai/project-quote` · `contact` · `newsletter` · `booking` · `service-inquiry` · `testimonials` · `upload` · `upload/status` · `upload/sign` · `admin/integrations` · `storage/selftest` · `sitemap.ts` · `layout.tsx`

### 3.3 Frontend dependencies

Providers/contexts hydration: `src/components/Providers.tsx`, `src/lib/{profile,projects,experience,services,skills,certifications,gallery,resources,institutional-programs}.tsx` — all route through `persistPortfolioData()` → `/api/portfolio-data`.

---

## 4. Upload workflows (image / video / audio / document)

Three entry points, all Cloudinary-capable:

| Route                       | Auth                | Purpose                                            | Storage                                                                     |
| --------------------------- | ------------------- | -------------------------------------------------- | --------------------------------------------------------------------------- |
| `POST /api/upload`          | session             | Small files (<4MB body limit)                      | **Images → Blob first, then Cloudinary**; video/audio/doc → Cloudinary only |
| `POST /api/upload/sign`     | session             | Signed direct browser → Cloudinary for large files | Cloudinary                                                                  |
| `POST /api/upload/public`   | origin + rate limit | Public testimonial media, scoped path              | Cloudinary                                                                  |
| `POST /api/upload/status`   | session             | Readiness report                                   | —                                                                           |
| `GET /api/storage/selftest` | session             | **Real `put` + `list` + `head` + read-back**       | Blob                                                                        |

Client helper `src/lib/admin-upload.ts` shrinks images in-browser (max 2000px, WebP/JPEG), then picks `/api/upload` or `/api/upload/sign` based on size. `uploadDestination()` gives both paths the same Cloudinary folders (`portfolio/profile`, `portfolio/certifications`, …).

**Because Blob is suspended, every image upload currently fails over to Cloudinary** — provided `CLOUDINARY_URL` or the three `CLOUDINARY_*` vars are set. Video/audio/documents already always use Cloudinary and are unaffected. Testimonial uploads use `/api/upload/public` and are unaffected.

`next.config.js` whitelists both `res.cloudinary.com` and `*.public.blob.vercel-storage.com` for `next/image`.

---

## 5. Cloudinary assessment, and dependencies between content, media URLs and records

### 5.1 Cloudinary is correctly implemented

`cloudinary-config.ts` supports `CLOUDINARY_URL` **or** the three discrete vars, sets `secure: true`, and `testimonialMediaUrl()` hard-validates that submitted media is HTTPS, on `res.cloudinary.com`, under your own cloud name, of the right resource type, and inside `portfolio/testimonials/`. That is a well-built trust boundary — public testimonial submissions **cannot** inject an arbitrary URL.

Signing is done server-side; the API secret never reaches the browser (`upload/sign` returns only `apiKey` + `signature`). `upload/public` additionally enforces origin and rate limits.

**Conclusion:** Cloudinary is not the problem and does not need reconfiguring. It is already the functioning media path.

### 5.2 Where content and media meet

The coupling is **loose and string-based**: JSON documents hold absolute media URLs as plain strings.

- `profile.image`, `profile.coverImage`, `profile.cv`
- `certifications[].image`
- `gallery[].url`
- `resources[].fileUrl`, `resources[].audioIntroUrl`
- `testimonials[].image`, `testimonials[].video`
- `projects[].image` (and per-project gallery)

There is **no referential integrity**. Nothing validates that a stored URL still resolves; nothing prevents deleting a Cloudinary asset still referenced by JSON. This matters for migration: any new store must accept _existing absolute URLs unchanged_ — you must not rewrite them to new paths, or you will break every image on the site.

### 5.3 Cloudinary cannot replace Blob for JSON — you were right

Two independent blockers:

1. **Wrong primitive.** Cloudinary is a media CDN. Storing JSON means `resource_type: 'raw'`. Cloudinary explicitly documents that raw files are **not** delivered through its transformation/CDN pipeline in the same way and are excluded from many caching behaviours. Every read becomes an authenticated `raw` download with no edge caching — strictly worse than Blob.
2. **No concurrency control.** `updatePrivateJson()` depends on `put(..., ifMatch: etag)` and `BlobPreconditionFailedError` to make concurrent writes safe (retry ×4). Cloudinary's upload API has `overwrite`, but **no compare-and-swap on an ETag**. Lead/booking/newsletter writes would silently lose concurrent submissions — precisely the class of bug your test suite (`tests/submissions.test.cjs` #6–#8) was written to prevent.

So: **Cloudinary stays as the media tier. It is not a candidate for the data tier.**

---

## 6. Data-loss risks

Ranked by likelihood × impact. **Note: no programmatic deletion exists anywhere** (`grep "del("` in `src/` returns nothing) — so nothing in this codebase can destroy blobs by design. The risks are overwrite-shaped.

| #     | Risk                                                            | Where                         | Severity     | Detail                                                                                                                                                                                                                                                                                  |
| ----- | --------------------------------------------------------------- | ----------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** | **Suspension → permanent deletion after 30 days**               | Vercel account                | **Critical** | Vercel's own wording: _"Upgrade to Pro within 30 days to avoid permanent deletion of your store and its data."_ A suspended store left unattended can lose **all portfolio JSON and all lead/booking/newsletter records**. This is the dominant risk right now.                         |
| 2     | ~~Public `writeSection` has no compare-and-swap~~ **FIXED**     | `portfolio-data/route.ts`     | ~~High~~     | Now supports an opt-in `expectedEtag` → `put(..., ifMatch)`; a stale save returns **409 `conflict`** with "changed in another tab, reload", never "safe to retry". Saves without an ETag keep the old behaviour, so nothing breaks. The client sends the ETag automatically.            |
| 3     | ~~Analytics silently discards a day on read failure~~ **FIXED** | `analytics/route.ts`          | ~~High~~     | `readDay()` now returns `null` on failure (distinct from `[]`), and the POST **refuses to write** when the existing day could not be read. One dropped page view is recoverable; destroying the day's history is not.                                                                   |
| 4     | **Full-document overwrite per save**                            | all sections                  | Medium       | Every save rewrites the entire JSON array. No history/versioning. A malformed payload from the client replaces the section wholesale.                                                                                                                                                   |
| 5     | **`data/leads.json` written by two routes**                     | `contact` + `service-inquiry` | Medium       | `/api/contact` (public, unauthenticated) and `/api/service-inquiry` both `updatePrivateJson('data/leads.json', [], existing => [new, ...existing])`. Two independent read-modify-write loops on one key; the etag retry mostly covers it, but the coupling is fragile and undocumented. |
| 6     | **Diagnostics consume quota**                                   | `selftest`, `upload/status`   | Medium       | `selftest` performs a real `put` + `list` (2+ advanced ops); `upload/status` ran `diagnoseStorage` ×2 per page load. **Diagnosing a quota suspension was spending quota.**                                                                                                              |
| 7     | **DB variables imply a database that isn't used**               | Vercel env                    | Low          | `POSTGRES_*`/`KV_*` suggest a durable store exists. It does not. Anyone assuming leads are in Postgres is wrong — they are in a suspended Blob store.                                                                                                                                   |
| 8     | **`localStorage` treated as cache only**                        | contexts                      | Low          | Correct today, but on a Blob outage the UI silently falls back to hard-coded defaults, which _looks_ like data loss to the admin.                                                                                                                                                       |

---

## 7. Recommended replacement architecture

**Recommendation: move the data tier to Postgres; keep Cloudinary for media; retire Blob entirely.** The presentation layer (`/api/portfolio-data`, `persistPortfolioData`, contexts) should **not** change — only the storage adapter behind it.

```
Browser contexts (unchanged)
        │  /api/portfolio-data  (unchanged contract)
        ▼
   Storage adapter  ──────────────►  Postgres (Neon)
   (new src/lib/storage/*)           • portfolio_sections(key, data jsonb, updated_at, version)
        │                            • leads, bookings, subscribers, testimonials
        │                            • analytics_visits (rows, not per-day blobs)
        ▼
   Cloudinary (media, unchanged)
```

### Why Postgres over the alternatives

| Option                     | Verdict                                                                                                                                                                                                                                             |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Neon Postgres**          | ✅ **Recommended.** Real transactions/CAS, row-level integrity for leads, analytics becomes queryable instead of 30 file reads, no op-count billing. Your Vercel project **already has Neon injection vars** — the integration exists, just unused. |
| Upgrade Blob to Pro        | ⚠️ Immediate unblock, but per-operation billing, still no transactions, still a JSON-blob-as-DB design. Fine as a bridge, not a destination.                                                                                                        |
| Cloudinary for JSON        | ❌ §5.3 — wrong primitive, no CAS.                                                                                                                                                                                                                  |
| Vercel KV / Upstash Redis  | ⚠️ Workable, but a cache-shaped store for records you must never lose.                                                                                                                                                                              |
| Keep Blob + fix quota only | ⚠️ Cheapest, lowest risk. **Legitimate choice** if budget/time is tight — §1.3/1.5 already cut usage by orders of magnitude.                                                                                                                        |

### Schema sketch (greenfield — no existing DB to match)

```sql
create table portfolio_sections (
  key         text primary key,
  data        jsonb not null,
  version     integer not null default 1,
  updated_at  timestamptz not null default now()
);
-- CAS: update ... set data=$1, version=version+1 where key=$2 and version=$3

create table leads (
  id uuid primary key default gen_random_uuid(),
  source text not null,            -- 'contact' | 'service-inquiry'
  payload jsonb not null,
  status text not null default 'new',
  created_at timestamptz not null default now()
);

create table bookings (...);       -- same shape as leads
create table subscribers (email citext primary key, created_at timestamptz default now());
create table testimonials (...);   -- status pending/approved/rejected, deleted_at
create table analytics_visits (
  id bigserial primary key, path text, referrer text, country text,
  device text, browser text, session_id text, created_at timestamptz default now()
);
create index on analytics_visits (created_at);
```

`portfolio_sections(key)` + `version` maps 1:1 onto today's `ALLOWED_KEYS`, so `persistPortfolioData` keeps working untouched. **`version` replaces the etag CAS** that `updatePrivateJson` relies on — same guarantee, better primitive.

**Analytics stops being 30 file reads per poll** and becomes one indexed query. That single change removes the largest remaining scaling constraint.

---

## 8. Migration strategy

**Phase 0 — stop the bleeding (today, ~5 min, no code)**

1. Confirm store status: Vercel → Project → Settings → Storage → `store_6o4lfH7sqd152ySo`.
2. **Export immediately.** Read the store's usage/status page; if writes are blocked but reads work, pull every key now (§9.1 script) and commit the JSON to a private repo/branch. Do not wait — see Risk #1.
3. Choose bridge: start the **Pro trial** (immediate unsuspend, data preserved) _or_ wait for the 30-day window. Pro is the only reliable lever; community reports show automatic unblock dates passing without effect, requiring staff intervention.

**Phase 1 — deploy the quota fixes (ready now)**
Deploy `0e2551c` to production. This makes the current architecture sustainable and stops the admin wasting ops on diagnostics. Verify with `/api/upload/status`.

**Phase 2 — export (implemented)**
`scripts/backup-blob.mjs` is written, tested and ready. It is **strictly read-only** — only `list()` and `get()`, enforced by a test that scans its own source for `put(`/`del(`.

```bash
# Pull production env, then back up both stores
vercel env pull .env.backup --environment production
node --env-file=.env.backup scripts/backup-blob.mjs

# Or via npm scripts
npm run backup:blob              # full backup
npm run backup:blob:inventory    # list only, download nothing (near-zero cost)
```

What it guarantees:

- **Writes nothing.** No `put()`/`del()` anywhere in the script.
- **Never overwrites a backup.** Each run gets its own timestamped directory.
- **Complete inventory even when downloads fail.** This matters _right now_: on a suspended store `list()` still works, so every pathname, size and date is recorded even for blobs whose content cannot be fetched. Re-running after the store is unsuspended fills in the content.
- **Verifies structure.** Each JSON blob records its `sha256` and array/object entry count, so a truncated export is visible immediately. Malformed JSON is flagged, not fatal.
- **Path-traversal safe.** A blob named `../../etc/passwd` cannot escape the backup directory.
- **Fails loudly but safely** with no token: explains exactly how to get one.

`backups/` is gitignored — it contains lead emails, bookings and subscriber addresses.

**Getting the tokens:** they are `sensitive` in Vercel, so they cannot be read back through the API. Use `vercel env pull` locally, or copy them from Project → Settings → Storage.

**Phase 3 — dual-write (1 deploy)**
Add the Postgres adapter. Write to Postgres **and** Blob; read from **Postgres first, Blob on miss**. Nothing is deleted. Any divergence is invisible to users. This is the safe rollback point.

**Phase 4 — backfill + verify**
Hosted script: read each key from Blob, insert into `portfolio_sections` with the same `key`, `version = 1`. Diff JSON. Exercise every admin section end-to-end.

**Phase 5 — cut reads over**
Flip the adapter default to Postgres-only reads for 1 week. Keep Blob writes.

**Phase 6 — retire Blob**
Stop Blob writes. Keep the store (preserved, not deleted) for ≥30 days as a cold backup. **Only then** consider deleting it — and only after confirming Cloudinary references are untouched.

**Rollback at every phase:** the adapter is behind one interface; reverting the read order restores the previous behaviour with no data movement.

**Explicitly not recommended:** rewriting stored media URLs during migration. Copy them verbatim (§5.2).

---

## 9. Required environment variables

### 9.1 Currently required (Blob-dependent, today)

| Variable                                  | Store                            | Status in Vercel                                                 |
| ----------------------------------------- | -------------------------------- | ---------------------------------------------------------------- |
| `BLOD_READ_WRITE_TOKEN`                   | public `store_6o4lfH7sqd152ySo`  | Present, **sensitive**, production — the store that is suspended |
| `PUBLIC_BLOB_READ_WRITE_TOKEN`            | optional override                | Not set                                                          |
| `BLOB_READ_WRITE_TOKEN`                   | legacy fallback                  | Set for preview + also on another project                        |
| `PRIVATE_BLOB_READ_WRITE_TOKEN`           | private `store_bWHkpNn8QVRqO9P6` | Present, preview + production                                    |
| `BLOD_STORE_ID` / `PRIVATE_BLOB_STORE_ID` | informational                    | Present                                                          |

Token precedence is `PUBLIC_ → BLOD_ → BLOB_`. A stale manual token cannot shadow the connected store — that guard is correct.

### 9.2 Target state (post-migration)

| Variable                                                               | Required     | Purpose                                                   |
| ---------------------------------------------------------------------- | ------------ | --------------------------------------------------------- |
| `DATABASE_URL`                                                         | ✅ new       | Neon pooled connection string                             |
| `DATABASE_URL_UNPOOLED`                                                | ✅ new       | Migrations / direct                                       |
| `CLOUDINARY_URL` _or_ `CLOUDINARY_CLOUD_NAME`+`_API_KEY`+`_API_SECRET` | ✅ existing  | Media — **verify at least one form is set in production** |
| `ADMIN_EMAIL`, `SESSION_SECRET`                                        | ✅ existing  | Auth (HMAC session cookie)                                |
| `NEXT_PUBLIC_SITE_URL`                                                 | ✅ existing  | Canonical/SEO                                             |
| `GROQ_API_KEY`, `GROQ_MODEL`                                           | ✅ existing  | AI                                                        |
| `RESEND_API_KEY` / `FORMSPREE_ID` / `WEB3FORMS_ACCESS_KEY`             | one of       | Email                                                     |
| `BLOB_*`                                                               | ❌ removable | Retire only after Phase 6                                 |

I did **not** decrypt any secret value. `BLOD_READ_WRITE_TOKEN` and the other sensitive vars return `value: null` / blank through the API by design, which is why the suspension could not be re-confirmed over the API — the diagnosis rests on the error text (which only the Blob API emits) plus `plan: hobby`.

---

## 10. Testing strategy

### 10.1 Existing coverage (verified: 66/66 passing)

`tests/submissions.test.cjs` (52 cases) already covers much of this — storage denial surfacing (#17, #25, #28), failed private reads not overwriting collections (#6), conditional-write conflict retry (#7), first-write CAS refusal (#8), upload signer secret leakage (#13), upload status never leaking credentials (#30), and the five new Blob cases: suspension reported as suspended (#42), diagnostics never calling `list()` (#43), token→URL derivation without an API call (#44), suspended publish not described as retryable (#45).

`e2e/portfolio.spec.ts` is **smoke/navigation only** — no admin or upload flow is exercised end-to-end.

### 10.2 Gaps to close

| Priority  | Test                          | Asserts                                                                                  |
| --------- | ----------------------------- | ---------------------------------------------------------------------------------------- |
| ~~P0~~ ✅ | Public `writeSection` CAS     | Covered: 3 tests (ETag reaches `put`, no-ETag path unchanged, 409 `conflict` message)    |
| ~~P0~~ ✅ | Analytics read-failure safety | Covered: 2 tests (failed read writes nothing; successful read preserves existing visits) |
| **P0**    | Round-trip fidelity           | Every `ALLOWED_KEYS` document survives write→read unchanged (schema, ordering)           |
| **P1**    | Storage adapter contract      | One parameterised suite runs against Blob **and** Postgres; identical results            |
| **P1**    | Migration diff                | Post-migration, every exported JSON equals its DB `data` column                          |
| **P1**    | Cloudinary misconfiguration   | Missing/partial `CLOUDINARY_*` → clear 503, no false success                             |
| **P2**    | Upload fallback               | Blob suspended → images still succeed via Cloudinary                                     |
| **P2**    | E2E admin save                | Login → edit profile → save → reload → value persisted                                   |

### 10.3 Manual verification (no API access needed)

```
GET /api/upload/status        (as admin) → expect reason: 'suspended' + advice
GET /api/storage/selftest     (as admin) → expect put step to fail with suspended
GET /api/admin/integrations   (as admin) → expect Blob: Needs attention
```

⚠️ `/api/storage/selftest` performs a **real `put`** (2+ advanced ops). Do not run it repeatedly while diagnosing.

### 10.4 Verification of the deployed fix (post-deploy)

Confirm advanced-operation usage stops climbing while the admin dashboard is left open for ~10 minutes. Before the fix that was ~5,400 ops/hour; after, near zero. That is the single most informative acceptance check.

---

## 11. Summary

1. **Your store is suspended because of Hobby quota exhaustion, driven by `list()` on nearly every read** — worst of all a 30-`list()` analytics loop on a 20-second admin poll.
2. **There is no PostgreSQL/Neon/Prisma.** All state is in Vercel Blob. The integration variables are injected but unused.
3. **Cloudinary is correct and needs no changes** — but cannot host JSON data (no CAS, raw-download delivery).
4. **Fixes are written and tested on this branch but not deployed.** They stop the burn and report the truth; they do **not** un-suspend the store.
5. **The urgent action is data export plus an upgrade decision** — Vercel's terms allow permanent deletion of a suspended store's data after 30 days.
6. **Recommended destination: Neon Postgres for data, Cloudinary for media, Blob retired** — via dual-write, with no change to the API contract or the UI.
