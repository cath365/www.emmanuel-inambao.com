const { test, beforeEach, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
const ts = require('typescript')
const { NextRequest } = require('next/server')

// Compile the production TypeScript modules in isolation, mocking only external
// services. No test sends email, uploads media, or accesses production storage.
function load(relative, mocks = {}) {
  const cache = new Map()
  function visit(file) {
    file = path.resolve(__dirname, '..', file)
    if (!path.extname(file)) file += '.ts'
    if (cache.has(file)) return cache.get(file).exports
    const module = { exports: {} }
    cache.set(file, module)
    const nativeRequire = createRequire(file)
    const localRequire = (id) => {
      if (id === 'server-only') return {}
      if (Object.hasOwn(mocks, id)) return mocks[id]
      if (id.startsWith('@/')) return visit(`src/${id.slice(2)}`)
      return nativeRequire(id)
    }
    const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText
    new Function('require', 'module', 'exports', output)(localRequire, module, module.exports)
    return module.exports
  }
  return visit(relative)
}
const envNames = [
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'NOTIFICATION_EMAIL',
  'FORMSPREE_ID',
  'WEB3FORMS_ACCESS_KEY',
  'PRIVATE_BLOB_READ_WRITE_TOKEN',
  'BLOB_READ_WRITE_TOKEN',
  'PUBLIC_BLOB_READ_WRITE_TOKEN',
  'BLOD_READ_WRITE_TOKEN',
  'CLOUDINARY_URL',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
]
let previousEnv, previousFetch, previousError
beforeEach(() => {
  previousEnv = Object.fromEntries(envNames.map((key) => [key, process.env[key]]))
  envNames.forEach((key) => delete process.env[key])
  previousFetch = global.fetch
  global.fetch = async () => {
    throw new Error('Unexpected external request in test')
  }
  previousError = console.error
  console.error = () => {}
})
afterEach(() => {
  for (const [key, value] of Object.entries(previousEnv))
    value === undefined ? delete process.env[key] : (process.env[key] = value)
  global.fetch = previousFetch
  console.error = previousError
})
const request = (route, data, method = 'POST') =>
  new NextRequest(`https://portfolio.example/api/${route}`, {
    method,
    headers: { 'Content-Type': 'application/json', origin: 'https://portfolio.example' },
    body: JSON.stringify(data),
  })
const noAuth = { isAuthenticated: async () => false }
const allowed = { rateLimit: () => ({ allowed: true }), getClientIP: () => 'test' }
const notice = {
  name: 'Test Client',
  email: 'client@example.com',
  subject: 'Test inquiry',
  message: 'Test only',
}

test('Web3Forms uses a browser fallback, never a server proxy; other secrets stay private', async () => {
  process.env.WEB3FORMS_ACCESS_KEY = ' public-form-key '
  process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = 'private-secret'
  let calls = 0
  global.fetch = async () => {
    calls++
    throw new Error('must not send')
  }
  const api = load('src/lib/notifications.ts')
  const response = await api.submissionResponse(false, notice, 'Received')
  const payload = await response.json()
  assert.equal(response.status, 202)
  assert.equal(payload.success, false)
  assert.equal(payload.browserNotification.access_key, 'public-form-key')
  assert.equal(calls, 0)
  assert.ok(!JSON.stringify(payload).includes('private-secret'))
})
test('Resend acceptance is checked and mail always goes to the owner', async () => {
  process.env.RESEND_API_KEY = 'test-only'
  process.env.EMAIL_FROM = 'Portfolio <portfolio@example.com>'
  process.env.NOTIFICATION_EMAIL = 'owner@example.com'
  global.fetch = async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails')
    const body = JSON.parse(options.body)
    assert.deepEqual(body.to, ['owner@example.com'])
    assert.equal(body.reply_to, notice.email)
    return Response.json({ id: 'accepted-id' })
  }
  const result = await load('src/lib/notifications.ts').notifyOwner(notice)
  assert.equal(result.emailSent, true)
  assert.equal(result.emailProvider, 'resend')
})
test('provider rejection falls back without claiming delivery', async () => {
  process.env.FORMSPREE_ID = 'test'
  process.env.WEB3FORMS_ACCESS_KEY = 'public-form-key'
  global.fetch = async () => Response.json({ ok: false }, { status: 200 })
  const result = await load('src/lib/notifications.ts').notifyOwner(notice)
  assert.equal(result.emailSent, false)
  assert.ok(result.browserNotification)
})
test('client confirms a successful browser notification when storage is unavailable', async () => {
  let calls = 0
  global.fetch = async (url) => {
    calls++
    if (url === '/api/contact')
      return Response.json(
        {
          success: false,
          saved: false,
          error: 'not yet delivered',
          browserNotification: { access_key: 'public' },
        },
        { status: 202 }
      )
    assert.equal(url, 'https://api.web3forms.com/submit')
    return Response.json({ success: true })
  }
  const response = await load('src/lib/submit-form.ts').submitPortfolioForm('/api/contact', {
    method: 'POST',
  })
  const payload = await response.json()
  assert.equal(response.status, 200)
  assert.equal(payload.success, true)
  assert.equal(payload.emailSent, true)
  assert.equal(payload.error, undefined)
  assert.equal(payload.browserNotification, undefined)
  assert.equal(calls, 2)
})
for (const saved of [false, true])
  test(`browser rejection preserves the truthful saved=${saved} result`, async () => {
    global.fetch = async (url) =>
      url === '/api/contact'
        ? Response.json(
            { saved, success: saved, browserNotification: { access_key: 'public' } },
            { status: saved ? 200 : 202 }
          )
        : Response.json({ success: false }, { status: 403 })
    const response = await load('src/lib/submit-form.ts').submitPortfolioForm('/api/contact', {})
    const payload = await response.json()
    assert.equal(response.status, saved ? 200 : 503)
    assert.equal(payload.success, saved)
    assert.notEqual(payload.emailSent, true)
  })
test('validation failures never invoke the browser email provider', async () => {
  let calls = 0
  global.fetch = async () => {
    calls++
    return Response.json({ error: 'invalid' }, { status: 400 })
  }
  const response = await load('src/lib/submit-form.ts').submitPortfolioForm('/api/contact', {})
  assert.equal(response.status, 400)
  assert.equal(calls, 1)
})
test('failed private reads cannot overwrite the existing collection', async () => {
  process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = 'test-only'
  let writes = 0
  const api = load('src/lib/blob-json.ts', {
    '@vercel/blob': {
      get: async () => {
        throw new Error('Access denied')
      },
      put: async () => {
        writes++
      },
    },
  })
  await assert.rejects(
    api.updatePrivateJson('data/leads.json', [], (old) => ['new', ...old]),
    /Access denied/
  )
  assert.equal(writes, 0)
})
test('conditional writes retry conflicts without losing a concurrent submission', async () => {
  process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = 'test-only'
  class Conflict extends Error {}
  let reads = 0,
    writes = 0
  const api = load('src/lib/blob-json.ts', {
    '@vercel/blob': {
      BlobPreconditionFailedError: Conflict,
      get: async (pathname, options) => {
        reads++
        assert.equal(options.access, 'private')
        assert.equal(options.useCache, false)
        return {
          statusCode: 200,
          stream: Response.json(reads === 1 ? ['old'] : ['concurrent', 'old']).body,
          blob: { etag: `v${reads}` },
        }
      },
      put: async (pathname, payload, options) => {
        writes++
        assert.equal(options.ifMatch, `v${writes}`)
        if (writes === 1) throw new Conflict()
        assert.deepEqual(JSON.parse(payload), ['new', 'concurrent', 'old'])
      },
    },
  })
  await api.updatePrivateJson('data/leads.json', [], (old) => ['new', ...old])
  assert.equal(writes, 2)
})
test('first private collection write refuses to overwrite an intervening creation', async () => {
  process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = 'test-only'
  const api = load('src/lib/blob-json.ts', {
    '@vercel/blob': {
      get: async () => null,
      put: async (pathname, payload, options) => {
        assert.equal(options.allowOverwrite, false)
        assert.equal(options.access, 'private')
      },
    },
  })
  await api.updatePrivateJson('data/leads.json', [], (old) => ['new', ...old])
})
test('newsletter storage failure can still queue a browser notification', async () => {
  process.env.WEB3FORMS_ACCESS_KEY = 'public-key'
  const api = load('src/app/api/newsletter/route.ts', {
    '@/lib/rate-limit': allowed,
    '@/lib/blob-json': {
      updatePrivateJson: async () => {
        throw new Error('Unavailable')
      },
    },
  })
  const response = await api.POST(request('newsletter', { email: 'client@example.com' }))
  const result = await response.json()
  assert.equal(response.status, 202)
  assert.equal(result.saved, false)
  assert.ok(result.browserNotification)
})
test('a rejected testimonial save returns an error, not a success message', async () => {
  const api = load('src/app/api/testimonials/route.ts', {
    '@/lib/rate-limit': allowed,
    '@/lib/auth-helpers': noAuth,
    '@/lib/cloudinary-config': { testimonialMediaUrl: () => undefined },
    '@/lib/blob-json': {
      updatePrivateJson: async () => {
        throw new Error('Access denied')
      },
    },
  })
  const response = await api.POST(
    request('testimonials', { ...notice, content: 'Helpful work', rating: 5 })
  )
  assert.equal(response.status, 503)
  assert.notEqual((await response.json()).success, true)
})
test('public testimonial submission is saved as pending regardless of supplied status', async () => {
  let stored
  const api = load('src/app/api/testimonials/route.ts', {
    '@/lib/rate-limit': allowed,
    '@/lib/auth-helpers': noAuth,
    '@/lib/cloudinary-config': { testimonialMediaUrl: () => undefined },
    '@/lib/blob-json': {
      updatePrivateJson: async (path, fallback, update) => {
        stored = update([])
      },
    },
  })
  const response = await api.POST(
    request('testimonials', { ...notice, content: 'Helpful work', rating: 5, status: 'approved' })
  )
  assert.equal(response.status, 200)
  assert.equal(stored[0].status, 'pending')
  assert.equal(stored[0].email, notice.email)
})
test('public testimonials exclude pending, rejected, deleted and email fields', async () => {
  const api = load('src/app/api/testimonials/route.ts', {
    '@/lib/auth-helpers': noAuth,
    '@/lib/rate-limit': allowed,
    '@/lib/cloudinary-config': {},
    '@/lib/blob-json': {
      readPublicJson: async () => [{ id: 'legacy', name: 'Legacy', content: 'Legacy testimonial' }],
      readPrivateJson: async () => [
        { id: 'one', status: 'pending', email: 'private@example.com' },
        { id: 'two', status: 'approved', email: 'private@example.com' },
        { id: 'three', status: 'rejected' },
        { id: 'legacy', status: 'approved', deleted: true },
      ],
    },
  })
  const result = await (await api.GET()).json()
  assert.deepEqual(result, [{ id: 'two', status: 'approved' }])
  assert.equal((await api.PATCH(request('testimonials', {}, 'PATCH'))).status, 401)
})
test('upload signer accepts codec-bearing videos and never returns the signing secret', async () => {
  const api = load('src/app/api/upload/public/route.ts', {
    '@/lib/rate-limit': allowed,
    '@/lib/cloudinary-config': {
      cloudinaryConfig: () => ({
        cloudName: 'test-cloud',
        apiKey: 'test-public-key',
        apiSecret: 'private-signing-secret',
      }),
    },
  })
  const response = await api.POST(
    request('upload/public', { type: 'video/webm;codecs=vp8,opus', size: 8 * 1024 * 1024 })
  )
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.match(result.uploadUrl, /test-cloud\/video\/upload$/)
  assert.match(result.params.public_id, /^portfolio\/testimonials\//)
  assert.equal(result.params.overwrite, false)
  assert.ok(result.signature)
  assert.ok(!JSON.stringify(result).includes('private-signing-secret'))
  assert.equal(
    (await api.POST(request('upload/public', { type: 'video/mp4', size: 51 * 1024 * 1024 })))
      .status,
    400
  )
  assert.equal(
    (await api.POST(request('upload/public', { type: 'text/html', size: 100 }))).status,
    400
  )
})
test('missing storage and email cannot report a successful inquiry', async () => {
  const api = load('src/app/api/contact/route.ts', {
    '@/lib/rate-limit': allowed,
    '@/lib/blob-json': {
      updatePrivateJson: async () => {
        throw new Error('Unavailable')
      },
    },
  })
  const response = await api.POST(request('contact', notice))
  assert.equal(response.status, 503)
  assert.equal((await response.json()).success, false)
})

test('invalid JSON from an API cannot appear successful to response.ok callers', async () => {
  global.fetch = async () => new Response('invalid', { status: 200 })
  const response = await load('src/lib/submit-form.ts').submitPortfolioForm('/api/contact', {})
  assert.equal(response.status, 503)
})
test('case-study provider failure returns a labeled local draft for review', async () => {
  const api = load('src/app/api/ai/case-study/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    '@/lib/groq': {
      createGroqCompletion: async () => ({ ok: false, reason: 'provider_error', status: 429 }),
    },
  })
  const response = await api.POST(
    request('ai/case-study', {
      projectId: 'test-project',
      project: {
        id: 'test-project',
        title: 'Test project',
        purpose: 'A documented test',
        techStack: ['TypeScript'],
        highlights: [],
      },
    })
  )
  const result = await response.json()
  assert.equal(response.status, 200)
  assert.equal(result.source, 'local')
  assert.ok(result.warning)
  assert.equal(result.caseStudy.title, 'Test project')
})
test('case-study storage denial is surfaced and never confirms publishing', async () => {
  const api = load('src/app/api/portfolio-data/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    '@/lib/blob-json': {
      storageError: () => 'Check public storage',
      readPublicJson: async () => {
        throw new Error('Access denied')
      },
    },
  })
  const response = await api.POST(request('portfolio-data', { key: 'caseStudies', data: [] }))
  const body = await response.json()
  assert.equal(response.status, 503)
  // The verified diagnosis replaces the old generic message; with no token in
  // the test environment it must say exactly that.
  assert.equal(body.reason, 'missing-token')
  assert.match(body.error, /No public Blob token is set/)
})

test('WhatsApp links accept Zambia local and international formats', () => {
  const { normalizeWhatsAppNumber } = load('src/lib/whatsapp.ts')
  assert.equal(normalizeWhatsAppNumber('0973914432'), '260973914432')
  assert.equal(normalizeWhatsAppNumber('+260 973 914 432'), '260973914432')
  assert.equal(normalizeWhatsAppNumber('973914432'), '260973914432')
  assert.equal(normalizeWhatsAppNumber('0773914432'), '260773914432')
  assert.equal(normalizeWhatsAppNumber('079'), null)
  assert.equal(normalizeWhatsAppNumber('javascript:alert(1)'), null)
})

// src/lib/site.ts caches its resolution in a module-level const, so each case
// must be evaluated in a fresh module instance with its own environment.
function loadSiteUrl(env) {
  const saved = { ...process.env }
  try {
    delete process.env.NEXT_PUBLIC_SITE_URL
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL
    Object.assign(process.env, env)
    const module = load('src/lib/site.ts')
    return module.SITE_URL
  } finally {
    process.env = saved
  }
}

test('canonical site URL prefers NEXT_PUBLIC_SITE_URL and strips a trailing slash', () => {
  assert.equal(
    loadSiteUrl({
      NEXT_PUBLIC_SITE_URL: 'https://emmanuelinambao.com/',
      VERCEL_PROJECT_PRODUCTION_URL: 'ignored.vercel.app',
    }),
    'https://emmanuelinambao.com'
  )
})

test('canonical site URL falls back to the Vercel host when the custom domain is unset', () => {
  // The safety net: never emit a canonical host that does not resolve. Before
  // the custom domain is connected, VERCEL_PROJECT_PRODUCTION_URL keeps
  // canonical tags, og:url, JSON-LD and the sitemap pointing at a live host.
  assert.equal(
    loadSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'emmanuel-inambao-eight.vercel.app' }),
    'https://emmanuel-inambao-eight.vercel.app'
  )
})

test('canonical site URL normalizes a Vercel host that already has a scheme', () => {
  assert.equal(
    loadSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'https://example.vercel.app/' }),
    'https://example.vercel.app'
  )
})

test('canonical site URL ignores blank values and uses the intended domain', () => {
  assert.equal(
    loadSiteUrl({ NEXT_PUBLIC_SITE_URL: '   ', VERCEL_PROJECT_PRODUCTION_URL: '' }),
    'https://emmanuelinambao.com'
  )
})

// Upload storage: the profile/cover photo path must work on a deployment that
// has a public Blob store but no Cloudinary credentials, because that is the
// store the CMS already publishes portfolio data to.
const uploadRequest = (file, type) => {
  const form = new FormData()
  form.append('file', file)
  form.append('type', type)
  return new NextRequest('https://portfolio.example/api/upload', { method: 'POST', body: form })
}

const pngFile = (name = 'me.png', bytes = 8) =>
  new File([new Uint8Array(bytes)], name, { type: 'image/png' })

test('profile image upload succeeds using Vercel Blob when Cloudinary is not configured', async () => {
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'blob-token'
  let putPath = null
  const api = load('src/app/api/upload/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    // A partial mock would let the real @vercel/blob (via `import 'server-only'`)
    // replace these stubs, so every export must be present.
    '@vercel/blob': {
      put: async (pathname, file, options) => {
        putPath = { pathname, size: file.size, contentType: options.contentType }
        return { url: `https://abc.public.blob.vercel-storage.com/${pathname}`, pathname }
      },
      list: async () => ({ blobs: [], cursor: undefined, hasMore: false }),
      get: async () => null,
      del: async () => {},
      head: async () => null,
      copy: async () => ({ url: '' }),
      BlobPreconditionFailedError: class extends Error {},
      BlobStoreNotFoundError: class extends Error {},
      BlobStoreSuspendedError: class extends Error {},
      BlobUnknownError: class extends Error {},
      createMultipartUpload: async () => ({}),
      createMultipartUploader: () => ({}),
      uploadPart: async () => ({}),
      completeMultipartUpload: async () => ({}),
    },
  })

  const response = await api.POST(uploadRequest(pngFile(), 'profile'))
  const result = await response.json()

  assert.equal(response.status, 200)
  assert.equal(result.success, true)
  assert.equal(result.storage, 'blob')
  assert.match(
    result.url,
    /^https:\/\/abc\.public\.blob\.vercel-storage\.com\/portfolio\/profile\//
  )
  assert.equal(putPath.contentType, 'image/png')
})

test('upload reports a configuration error when neither Blob nor Cloudinary is set', async () => {
  const api = load('src/app/api/upload/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
  })

  const response = await api.POST(uploadRequest(pngFile(), 'profile'))
  const result = await response.json()

  assert.equal(response.status, 503)
  assert.match(result.error, /not configured/i)
})

test('non-image uploads require Cloudinary instead of silently failing', async () => {
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'blob-token'
  const api = load('src/app/api/upload/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
  })
  const pdf = new File([new Uint8Array(8)], 'cv.pdf', { type: 'application/pdf' })

  const response = await api.POST(uploadRequest(pdf, 'cv'))
  const result = await response.json()

  assert.equal(response.status, 503)
  assert.match(result.error, /Cloudinary/i)
})

test('Blob storage refuses non-image formats and unsupported extensions', async () => {
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'blob-token'
  const { storeImageInBlob } = load('src/lib/blob-upload.ts', {
    '@vercel/blob': {
      put: async () => ({ url: 'https://x.example/a.png', pathname: 'a.png' }),
      list: async () => ({ blobs: [] }),
    },
  })
  const svg = new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' })

  await assert.rejects(() => storeImageInBlob(svg, 'profile'), /Unsupported image format/)
})

test('Blob storage is skipped (not failed) when no public token is configured', async () => {
  const { storeImageInBlob } = load('src/lib/blob-upload.ts', {
    '@vercel/blob': {
      put: async () => {
        throw new Error('must not be called')
      },
      list: async () => ({ blobs: [] }),
    },
  })
  assert.equal(await storeImageInBlob(pngFile(), 'profile'), null)
})

test('upload status reports a missing media store as none with actionable advice', async () => {
  const api = load('src/app/api/upload/status/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
  })
  const result = await (await api.GET()).json()
  assert.equal(result.images, 'none')
  assert.equal(result.videoAudioDocuments, 'none')
  assert.equal(result.portfolioPublishing, 'missing-token')
  assert.match(result.advice, /profile changes cannot be saved/i)
  assert.match(result.advice, /No public Blob token is set/i)
  assert.equal(result.storageProblems.length, 2, 'both broken stores must be reported')
})

test('upload status reports Blob for images and Cloudinary for video once configured', async () => {
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'blob-token'
  process.env.CLOUDINARY_CLOUD_NAME = 'demo'
  process.env.CLOUDINARY_API_KEY = 'key'
  process.env.CLOUDINARY_API_SECRET = 'secret'
  const api = load('src/app/api/upload/status/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    // Status now verifies the store with a real call, so the SDK must be mocked
    // here or the route reaches the network.
    ...blobMock(async () => ({ blobs: [] })),
  })
  const result = await (await api.GET()).json()
  assert.equal(result.images, 'vercel-blob')
  assert.equal(result.videoAudioDocuments, 'cloudinary')
  assert.equal(result.portfolioPublishing, 'configured')
})

test('upload status never leaks credentials to the browser', async () => {
  process.env.CLOUDINARY_API_SECRET = 'super-secret-value'
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_secret'
  const api = load('src/app/api/upload/status/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    ...blobMock(async () => ({ blobs: [] })),
  })
  const body = await (await api.GET()).text()
  assert.doesNotMatch(body, /super-secret-value/)
  assert.doesNotMatch(body, /vercel_blob_rw_secret/)
})

test('upload status requires authentication', async () => {
  const api = load('src/app/api/upload/status/route.ts', { '@/lib/auth-helpers': noAuth })
  assert.equal((await api.GET()).status, 401)
})

// GitHub calendar parsing: the portfolio's live activity graph depends on
// reconciling the per-day cells with GitHub's own "in the last year" total.
const sampleCalendar = `
<td data-date="2026-01-04" data-level="0"></td>
<tool-tip>No contributions on January 4th.</tool-tip>
<td data-date="2026-01-05" data-level="2"></td>
<tool-tip>5 contributions on January 5th.</tool-tip>
<td data-date="2026-01-06" data-level="4"></td>
<tool-tip>1 contribution on January 6th.</tool-tip>
<h2>6 contributions in the last year</h2>
`

test('GitHub calendar parser pairs each day with its own tooltip count', () => {
  const { parseContributionCalendar, parseContributionTotal, buildWeeks } = load(
    'src/lib/github-activity.ts'
  )
  const days = parseContributionCalendar(sampleCalendar)
  assert.deepEqual(days, [
    { date: '2026-01-04', count: 0, level: 0 },
    { date: '2026-01-05', count: 5, level: 2 },
    { date: '2026-01-06', count: 1, level: 4 },
  ])
  assert.equal(parseContributionTotal(sampleCalendar), 6)
  const { total } = buildWeeks(days)
  assert.equal(total, 6, 'parsed days must reconcile with the reported total')
})

test('GitHub calendar builds a 7-row week grid and keeps omitted days empty', () => {
  const { parseContributionCalendar, buildWeeks } = load('src/lib/github-activity.ts')
  const { weeks } = buildWeeks(parseContributionCalendar(sampleCalendar))
  assert.ok(weeks.length >= 1)
  weeks.forEach((week) => assert.equal(week.length, 7))
  // 2026-01-05 is a Monday, so day index 1 of its week carries the count.
  // 2026-01-04 is a Sunday and was reported with level 0, so it is a real
  // zero-count day, not an omitted one. Days after 2026-01-06 were omitted
  // entirely by this sample and must come back as null.
  const activeWeek = weeks.find((week) => week.some((day) => day && day.date === '2026-01-05'))
  assert.equal(activeWeek[1].count, 5)
  assert.equal(activeWeek[0].date, '2026-01-04')
  assert.equal(activeWeek[0].count, 0)
  assert.equal(activeWeek[2].date, '2026-01-06')
  for (const index of [3, 4, 5, 6]) assert.equal(activeWeek[index], null)
})

test('GitHub activity fails soft rather than throwing when GitHub is unreachable', async () => {
  const { fetchGitHubActivity } = load('src/lib/github-activity.ts', {
    '@vercel/blob': {},
  })
  global.fetch = async () => {
    throw new Error('network down')
  }
  assert.equal(await fetchGitHubActivity('someone'), null)
})

test('GitHub activity returns null when the calendar response is not ok', async () => {
  const { fetchGitHubActivity } = load('src/lib/github-activity.ts')
  global.fetch = async () => ({ ok: false, status: 404, text: async () => '' })
  assert.equal(await fetchGitHubActivity('someone'), null)
})

test('every blog post has a real publish date and an excerpt', () => {
  const { blogPosts } = load('src/lib/blog-posts.ts')
  const slugs = Object.keys(blogPosts)
  assert.ok(slugs.length > 0)
  for (const slug of slugs) {
    const post = blogPosts[slug]
    // An empty date hides the post's date and makes the sitemap lie about
    // freshness, which is what this guards against.
    assert.match(post.publishedAt, /^\d{4}-\d{2}-\d{2}$/, `${slug} needs an ISO publish date`)
    assert.ok(!Number.isNaN(Date.parse(post.publishedAt)), `${slug} date must parse`)
    assert.ok(post.excerpt && post.excerpt.length > 20, `${slug} needs an excerpt`)
  }
})

test('blog publish dates are unique and ordered newest-last in the source', () => {
  const { blogPosts } = load('src/lib/blog-posts.ts')
  const dates = Object.values(blogPosts).map((post) => post.publishedAt)
  assert.equal(new Set(dates).size, dates.length, 'publish dates must not collide')
  const sorted = [...dates].sort()
  assert.deepEqual(dates, sorted, 'source order should follow publish chronology')
})

test('GitHub repo count comes from the profile, not from the capped list', async () => {
  const { fetchGitHubActivity } = load('src/lib/github-activity.ts')
  const calendar = `
<td data-date="2026-01-05" data-level="2"></td>
<tool-tip>5 contributions on January 5th.</tool-tip>
<h2>5 contributions in the last year</h2>`
  global.fetch = async (input) => {
    const url = String(input)
    if (url.includes('/contributions')) return { ok: true, status: 200, text: async () => calendar }
    if (url.includes('/repos')) {
      return {
        ok: true,
        status: 200,
        json: async () =>
          Array.from({ length: 6 }, (_, i) => ({
            name: `repo-${i}`,
            description: null,
            language: 'TypeScript',
            stargazers_count: 0,
            html_url: `https://github.com/x/repo-${i}`,
            pushed_at: '2026-01-01T00:00:00Z',
          })),
      }
    }
    // profile endpoint
    return { ok: true, status: 200, json: async () => ({ public_repos: 13 }) }
  }

  const activity = await fetchGitHubActivity('cath365')
  assert.equal(activity.repositories.length, 6, 'the recent list stays capped at six')
  assert.equal(activity.repoCount, 13, 'the headline figure must be the real total')
})

// Storage diagnosis replaces the old guesswork: the message must reflect what
// was actually verified, never assume a missing or mismatched token.
const blobMock = (probeImpl) => ({
  '@vercel/blob': {
    // diagnoseStorage() probes with head(), not list(): a list() succeeds even
    // while a store is suspended and refusing writes, and list() is a billable
    // advanced operation.
    head: probeImpl,
    list: async () => ({ blobs: [] }),
    get: async () => null,
    put: async () => ({ url: '', pathname: '' }),
    del: async () => {},
    BlobError: class extends Error {},
    BlobNotFoundError: class extends Error {},
    BlobStoreSuspendedError: class extends Error {
      constructor() { super('Vercel Blob: This store has been suspended.') }
    },
    BlobPreconditionFailedError: class extends Error {},
  },
})

test('missing Blob token is reported as a missing token, not a wrong-store guess', async () => {
  const { diagnoseStorage } = load(
    'src/lib/blob-diagnostics.ts',
    blobMock(async () => ({ blobs: [] }))
  )
  const result = await diagnoseStorage('public')
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'missing-token')
  assert.match(result.message, /No public Blob token is set/)
})

test('a deleted Blob store is reported as store-not-found', async () => {
  const error = Object.assign(new Error('Vercel Blob: The store was not found'), {
    name: 'BlobStoreNotFoundError',
  })
  const { diagnoseStorage } = load(
    'src/lib/blob-diagnostics.ts',
    blobMock(async () => {
      throw error
    })
  )
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'token'
  const result = await diagnoseStorage('public')
  assert.equal(result.reason, 'store-not-found')
  assert.match(result.message, /no longer exists/)
})

test('a rejected token is reported as invalid-token', async () => {
  const error = Object.assign(new Error('Access denied'), { name: 'BlobAccessError' })
  const { diagnoseStorage } = load(
    'src/lib/blob-diagnostics.ts',
    blobMock(async () => {
      throw error
    })
  )
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'token'
  const result = await diagnoseStorage('public')
  assert.equal(result.reason, 'invalid-token')
  assert.match(result.message, /rejected/)
})

test('a suspended store is reported as suspended, with the quota explanation', async () => {
  // A suspended store still answers list()/head() successfully, so a read-only
  // probe used to report it healthy. Only the write fails, which is how the
  // admin ended up saying a rejected save "is safe to retry".
  const error = Object.assign(new Error('Vercel Blob: This store has been suspended.'), {
    name: 'BlobStoreSuspendedError',
  })
  const { diagnoseStorage } = load(
    'src/lib/blob-diagnostics.ts',
    blobMock(async () => {
      throw error
    })
  )
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'token'
  const result = await diagnoseStorage('public')
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'suspended')
  assert.match(result.message, /suspended/)
  assert.match(result.message, /advanced operations/, 'name the limit that causes it')
  assert.doesNotMatch(result.message, /belongs to the public Blob store/, 'do not guess')
})

test('diagnosing a store uses head(), never the billable list()', async () => {
  let listed = 0
  let headed = 0
  const { diagnoseStorage } = load('src/lib/blob-diagnostics.ts', {
    '@vercel/blob': {
      head: async () => {
        headed++
        throw Object.assign(new Error('Vercel Blob: not found'), { name: 'BlobNotFoundError' })
      },
      list: async () => {
        listed++
        return { blobs: [] }
      },
      BlobError: class extends Error {},
      BlobNotFoundError: class extends Error {},
      BlobStoreSuspendedError: class extends Error {},
    },
  })
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'token'
  const result = await diagnoseStorage('public')
  // A missing probe blob still proves the store answered.
  assert.equal(result.ok, true)
  assert.equal(result.reason, 'ok')
  assert.equal(headed, 1)
  assert.equal(listed, 0, 'diagnostics must not spend advanced operations')
})

test('blob URLs are derived from the token without an API call', async () => {
  // Vercel Blob bills list() as an advanced operation (2,000/month on Hobby),
  // and it was only ever used to turn a known pathname into a URL.
  const { blobUrlFromToken } = load('src/lib/blob-path.ts', {
    '@vercel/blob': { BlobError: class extends Error {} },
  })
  const token = 'vercel_blob_rw_store_abc123_secret'
  assert.equal(
    blobUrlFromToken('data/portfolio/profile.json', token, 'public'),
    'https://store.public.blob.vercel-storage.com/data/portfolio/profile.json'
  )
  assert.equal(
    blobUrlFromToken('data/analytics/2026-01-01.json', token, 'private'),
    'https://store.private.blob.vercel-storage.com/data/analytics/2026-01-01.json'
  )
})

test('a publish blocked by a suspended store says so instead of asking for a retry', async () => {
  const api = load('src/app/api/portfolio-data/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    '@/lib/blob-diagnostics': {
      // Reads succeed even while suspended, so this must not be the decider.
      diagnoseStorage: async () => ({ ok: true, access: 'public', reason: 'ok', message: '' }),
      suspendedMessage: () =>
        'The public Blob store is suspended, so nothing can be written to it.',
    },
    '@/lib/blob-json': {
      storageError: () => 'should not be used',
      readPublicJson: async () => null,
      storageToken: () => 'token',
    },
    '@vercel/blob': {
      put: async () => {
        throw new Error('Vercel Blob: This store has been suspended.')
      },
      list: async () => ({ blobs: [] }),
      get: async () => null,
      del: async () => {},
      BlobStoreSuspendedError: class extends Error {},
      BlobPreconditionFailedError: class extends Error {},
    },
  })
  const response = await api.POST(
    request('portfolio-data', { key: 'profile', data: { name: 'x' } })
  )
  const body = await response.json()
  assert.equal(response.status, 503)
  assert.equal(body.reason, 'suspended')
  assert.match(body.error, /suspended/)
  assert.doesNotMatch(body.error, /safe to retry/, 'retrying cannot lift a suspension')
})

test('a healthy store reports ok', async () => {
  const { diagnoseStorage } = load(
    'src/lib/blob-diagnostics.ts',
    blobMock(async () => ({ blobs: [] }))
  )
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'token'
  const result = await diagnoseStorage('public')
  assert.equal(result.ok, true)
  assert.equal(result.reason, 'ok')
})

test('a failing publish does not blame the token when the store is healthy', async () => {
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'token'
  const api = load('src/app/api/portfolio-data/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    '@/lib/blob-diagnostics': {
      diagnoseStorage: async () => ({ ok: true, access: 'public', reason: 'ok', message: '' }),
      suspendedMessage: () => 'The public Blob store is suspended.',
    },
    '@/lib/blob-json': {
      storageError: () => 'should not be used',
      readPublicJson: async () => null,
      storageToken: () => 'token',
    },
    '@vercel/blob': {
      put: async () => {
        throw new Error('socket hang up')
      },
      list: async () => ({ blobs: [] }),
      get: async () => null,
      del: async () => {},
      BlobStoreSuspendedError: class extends Error {
        constructor() { super('Vercel Blob: This store has been suspended.') }
      },
      BlobPreconditionFailedError: class extends Error {},
    },
  })
  const response = await api.POST(
    request('portfolio-data', { key: 'profile', data: { name: 'x' } })
  )
  const body = await response.json()
  assert.equal(response.status, 500, 'a transient failure must be retryable, not a config error')
  assert.doesNotMatch(body.error, /PUBLIC_BLOB_READ_WRITE_TOKEN/)
  assert.match(body.error, /safe to retry/)
})

test('a failing publish reports the verified storage reason when the store is broken', async () => {
  const api = load('src/app/api/portfolio-data/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    '@/lib/blob-diagnostics': {
      diagnoseStorage: async () => ({
        ok: false,
        access: 'public',
        reason: 'store-not-found',
        message: 'The public Blob store this token points at no longer exists.',
      }),
      suspendedMessage: () => 'The public Blob store is suspended.',
    },
    '@/lib/blob-json': {
      storageError: () => 'legacy guess',
      readPublicJson: async () => null,
      storageToken: () => 'token',
    },
    '@vercel/blob': {
      put: async () => {
        throw new Error('store not found')
      },
      list: async () => ({ blobs: [] }),
      get: async () => null,
      del: async () => {},
      BlobStoreSuspendedError: class extends Error {
        constructor() { super('Vercel Blob: This store has been suspended.') }
      },
      BlobPreconditionFailedError: class extends Error {},
    },
  })
  const response = await api.POST(
    request('portfolio-data', { key: 'profile', data: { name: 'x' } })
  )
  const body = await response.json()
  assert.equal(response.status, 503)
  assert.equal(body.reason, 'store-not-found')
  assert.match(body.error, /no longer exists/)
})

test('a failed analytics read cannot overwrite that day with a single visit', async () => {
  // readDay() used to return [] on any failure, and the write appended to it:
  // one transient error silently truncated a whole day of history down to the
  // one visit being recorded.
  let wrote = 0
  const api = load('src/app/api/analytics/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => false },
    '@/lib/blob-path': {
      blobUrlFromToken: () => 'https://store.private.blob.vercel-storage.com/x',
    },
    '@/lib/blob-json': { storageToken: () => 'token' },
    '@vercel/blob': {
      put: async () => {
        wrote++
        return { url: '', pathname: '' }
      },
    },
  })
  process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = 'token'
  global.fetch = async () => new Response('boom', { status: 500 })

  const response = await api.POST(
    new Request('https://x/api/analytics', {
      method: 'POST',
      headers: { 'user-agent': 'Mozilla/5.0', 'content-type': 'application/json' },
      body: JSON.stringify({ page: '/', sessionId: 's1' }),
    })
  )
  const body = await response.json()
  assert.equal(wrote, 0, 'must not write when the existing day could not be read')
  assert.equal(body.ok, false)
  assert.equal(body.reason, 'read-failed')
})

test('an analytics day that reads successfully is still appended to', async () => {
  const written = []
  const api = load('src/app/api/analytics/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => false },
    '@/lib/blob-path': {
      blobUrlFromToken: () => 'https://store.private.blob.vercel-storage.com/x',
    },
    '@/lib/blob-json': { storageToken: () => 'token' },
    '@vercel/blob': {
      put: async (path, body) => {
        written.push(JSON.parse(body))
        return { url: '', pathname: path }
      },
    },
  })
  process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = 'token'
  global.fetch = async () =>
    new Response(
      JSON.stringify([
        { id: 'old', sessionId: 'other', page: '/cv', timestamp: new Date().toISOString() },
      ]),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )

  const response = await api.POST(
    new Request('https://x/api/analytics', {
      method: 'POST',
      headers: { 'user-agent': 'Mozilla/5.0', 'content-type': 'application/json' },
      body: JSON.stringify({ page: '/', sessionId: 's9' }),
    })
  )
  assert.equal(response.status, 200)
  assert.equal(written.length, 1, 'the day is written once')
  assert.equal(written[0].length, 2, 'the existing visit is preserved alongside the new one')
})

test('a publish can carry an ETag so a stale save is rejected instead of clobbering', async () => {
  let seenPutOptions = null
  const api = load('src/app/api/portfolio-data/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    '@/lib/blob-diagnostics': {
      diagnoseStorage: async () => ({ ok: true, access: 'public', reason: 'ok', message: '' }),
      suspendedMessage: () => 'suspended',
    },
    '@/lib/blob-json': {
      storageError: () => 'x',
      readPublicJson: async () => null,
      storageToken: () => 'token',
    },
    '@/lib/portfolio-server': { PORTFOLIO_CACHE_TAG: 'portfolio-data' },
    'next/cache': { revalidateTag: () => {} },
    '@vercel/blob': {
      put: async (path, body, options) => {
        seenPutOptions = options
        return {
          url: 'https://store.public.blob.vercel-storage.com/p',
          pathname: path,
          etag: 'etag-new',
        }
      },
      head: async () => ({ etag: 'etag-current' }),
      list: async () => ({ blobs: [] }),
      get: async () => null,
      del: async () => {},
      BlobStoreSuspendedError: class extends Error {},
      BlobPreconditionFailedError: class extends Error {},
    },
  })
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'token'
  global.fetch = async () => new Response('{"name":"x"}', { status: 200 })

  const response = await api.POST(
    request('portfolio-data', { key: 'profile', data: { name: 'x' }, expectedEtag: 'etag-current' })
  )
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(seenPutOptions.ifMatch, 'etag-current', 'the precondition reaches put()')
  assert.equal(body.etag, 'etag-new', 'the new ETag is returned for the next save')
})

test('a save without an ETag keeps the previous last-one-wins behaviour', async () => {
  // Opting in must be optional: existing callers must not start failing.
  let seenPutOptions = null
  const api = load('src/app/api/portfolio-data/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    '@/lib/blob-diagnostics': {
      diagnoseStorage: async () => ({ ok: true, access: 'public', reason: 'ok', message: '' }),
      suspendedMessage: () => 'suspended',
    },
    '@/lib/blob-json': {
      storageError: () => 'x',
      readPublicJson: async () => null,
      storageToken: () => 'token',
    },
    '@/lib/portfolio-server': { PORTFOLIO_CACHE_TAG: 'portfolio-data' },
    'next/cache': { revalidateTag: () => {} },
    '@vercel/blob': {
      put: async (path, body, options) => {
        seenPutOptions = options
        return { url: 'https://store.public.blob.vercel-storage.com/p', pathname: path, etag: 'e' }
      },
      head: async () => ({ etag: 'e' }),
      list: async () => ({ blobs: [] }),
      get: async () => null,
      del: async () => {},
      BlobStoreSuspendedError: class extends Error {},
      BlobPreconditionFailedError: class extends Error {},
    },
  })
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'token'
  // Echo exactly what put() received: the route verifies the read-back, so a
  // mismatched body would fail for a different reason than the one under test.
  let writtenBody = null
  global.fetch = async () => new Response(writtenBody, { status: 200 })
  const payload = { name: 'y' }
  writtenBody = JSON.stringify(payload)
  const response = await api.POST(request('portfolio-data', { key: 'profile', data: payload }))
  assert.equal(response.status, 200)
  assert.equal(seenPutOptions.ifMatch, undefined, 'no precondition when the client sends no ETag')
})

test('a conflicting save reports 409 and tells the admin to reload, not retry', async () => {
  class PreconditionFailed extends Error {}
  const api = load('src/app/api/portfolio-data/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    '@/lib/blob-diagnostics': {
      diagnoseStorage: async () => ({ ok: true, access: 'public', reason: 'ok', message: '' }),
      suspendedMessage: () => 'suspended',
    },
    '@/lib/blob-json': {
      storageError: () => 'x',
      readPublicJson: async () => null,
      storageToken: () => 'token',
    },
    '@/lib/portfolio-server': { PORTFOLIO_CACHE_TAG: 'portfolio-data' },
    'next/cache': { revalidateTag: () => {} },
    '@vercel/blob': {
      put: async () => {
        throw new PreconditionFailed('Vercel Blob: Precondition failed: ETag mismatch.')
      },
      head: async () => ({ etag: 'e' }),
      list: async () => ({ blobs: [] }),
      get: async () => null,
      del: async () => {},
      BlobStoreSuspendedError: class extends Error {},
      BlobPreconditionFailedError: PreconditionFailed,
    },
  })
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'token'
  const response = await api.POST(
    request('portfolio-data', { key: 'profile', data: { name: 'z' }, expectedEtag: 'stale' })
  )
  const body = await response.json()
  assert.equal(response.status, 409)
  assert.equal(body.reason, 'conflict')
  assert.match(body.error, /another tab/)
  assert.doesNotMatch(body.error, /safe to retry/)
})

test('blog dates render as the stored calendar day, not shifted by timezone', () => {
  // A bare YYYY-MM-DD parses as UTC midnight. Formatting it without pinning a
  // timezone renders the previous day for anyone behind UTC, which is how a
  // 2026-03-09 post displayed as "March 8".
  const source = fs.readFileSync('src/app/blog/BlogList.tsx', 'utf8')
  assert.match(source, /timeZone: 'UTC'/, 'blog list must pin a timezone when formatting dates')

  const detail = fs.readFileSync('src/app/blog/[slug]/page.tsx', 'utf8')
  assert.match(detail, /timeZone: 'UTC'/, 'post detail must pin a timezone when formatting dates')

  // And the rendered value must equal the stored date.
  const shown = new Date('2026-03-09').toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
  assert.equal(shown, 'March 9, 2026')
})

test('page titles are not duplicated by the root layout template', () => {
  const layout = fs.readFileSync('src/app/layout.tsx', 'utf8')
  assert.match(
    layout,
    /template: '%s \| Emmanuel Inambao'/,
    'layout is expected to append the site name'
  )

  // Only the page-level `title` is templated. OpenGraph titles are emitted
  // verbatim, so they legitimately carry the suffix.
  const offenders = []
  for (const file of ['src/app/blog/page.tsx', 'src/app/blog/[slug]/page.tsx']) {
    const source = fs.readFileSync(file, 'utf8')
    const pageTitle = source.match(/^\s{2}title: '([^']*)'/m)
    if (pageTitle && pageTitle[1].includes('| Emmanuel Inambao'))
      offenders.push(`${file}: ${pageTitle[1]}`)
  }
  assert.deepEqual(offenders, [], 'these page titles would render the site name twice')
})

test('profile save surfaces the server error instead of a generic message', () => {
  // The admin used to replace the server's explanation with "Check storage in
  // Vercel", which is unactionable when the store is fine.
  const dashboard = fs.readFileSync('src/app/admin/dashboard/page.tsx', 'utf8')
  assert.doesNotMatch(dashboard, /Check storage in Vercel and try again/)
  assert.match(dashboard, /setNotification\(\{ type: 'error', message: result\.error \}\)/)

  // updateProfile must return the underlying reason, not just false.
  const profile = fs.readFileSync('src/lib/profile.tsx', 'utf8')
  assert.match(profile, /return \{ ok: false, error: message \}/)
})

test('profile upload handlers do not save a stale draft', () => {
  // Spreading `formData` captured before an await reverts fields edited during
  // the upload. The ref always holds the newest draft.
  const dashboard = fs.readFileSync('src/app/admin/dashboard/page.tsx', 'utf8')
  for (const field of ['image', 'coverImage', 'cv']) {
    assert.match(
      dashboard,
      new RegExp(`const updated = \\{ \\.\\.\\.formDataRef\\.current, ${field}: data\\.url \\}`),
      `${field} upload must merge into the newest draft`
    )
  }
})
