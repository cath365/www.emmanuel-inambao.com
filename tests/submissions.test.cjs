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
  const response = await api.POST(request('contact', contactForm()))
  assert.equal(response.status, 503)
  assert.equal((await response.json()).success, false)
})

// A contact-form body as the browser sends it, opened 10 seconds ago.
const contactForm = (overrides = {}) => ({
  ...notice,
  subject: 'iot-project',
  _startedAt: Date.now() - 10_000,
  ...overrides,
})
const contactApi = (stored = []) => {
  const writes = []
  const api = load('src/app/api/contact/route.ts', {
    '@/lib/rate-limit': allowed,
    '@/lib/blob-json': {
      updatePrivateJson: async (_path, _fallback, update) => {
        const next = update(stored)
        writes.push(next)
        return next
      },
    },
  })
  return { api, writes }
}

test('contact form rejects submissions made faster than a person could type', async () => {
  const { api, writes } = contactApi()
  for (const _startedAt of [undefined, 'abc', Date.now() - 500, Date.now() + 5 * 60_000]) {
    const response = await api.POST(request('contact', contactForm({ _startedAt })))
    assert.equal(response.status, 400)
  }
  assert.equal(writes.length, 0)
})

test('contact form saves a message even when phone auto-fill fills the hidden trap field', async () => {
  const { api, writes } = contactApi()
  const response = await api.POST(request('contact', contactForm({ _honeypot: 'Emmanuel Inambao' })))
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.saved, true)
  assert.equal(writes.length, 1)
  assert.match(writes[0][0].details, /Possible spam/)
  assert.match(writes[0][0].details, new RegExp(notice.message.slice(0, 20)))
})

test('contact form refuses unknown collaboration types and link-heavy messages', async () => {
  const { api, writes } = contactApi()
  assert.equal((await api.POST(request('contact', contactForm({ subject: 'Test inquiry' })))).status, 400)
  const spam = 'see http://a.example http://b.example http://c.example www.d.example'
  assert.equal((await api.POST(request('contact', contactForm({ message: spam })))).status, 400)
  assert.equal(writes.length, 0)
})

test('contact form stores the readable collaboration type and organisation', async () => {
  const { api, writes } = contactApi()
  const response = await api.POST(request('contact', contactForm({ organisation: 'Example Univ' })))
  const body = await response.json()
  assert.equal(body.saved, true)
  assert.equal(body.emailSent, false, 'no provider configured, so delivery must not be claimed')
  const [lead] = writes[0]
  assert.equal(lead.service, 'Contact Form: IoT / Robotics System')
  assert.match(lead.details, /^Organisation: Example Univ\n\nTest only$/)
})

test('a repeated contact message is acknowledged without being stored or emailed again', async () => {
  const stored = [{ service: 'Contact Form: IoT / Robotics System', email: 'client@example.com',
    details: 'Test only', submittedAt: new Date(Date.now() - 60_000).toISOString() }]
  const { api, writes } = contactApi(stored)
  const response = await api.POST(request('contact', contactForm()))
  const body = await response.json()
  assert.equal(response.status, 200)
  assert.equal(body.duplicate, true)
  assert.equal(body.emailSent, false)
  assert.equal(writes.length, 0)
})

test('a sender over the hourly limit is refused using stored leads, not instance memory', async () => {
  const recent = (i) => ({ service: 'Contact Form: Other', email: 'client@example.com',
    details: `earlier ${i}`, submittedAt: new Date(Date.now() - i * 60_000).toISOString() })
  const { api, writes } = contactApi([recent(1), recent(2), recent(3)])
  assert.equal((await api.POST(request('contact', contactForm()))).status, 429)
  assert.equal(writes.length, 0)
  // Older messages and other forms do not count towards the limit.
  const old = { ...recent(1), submittedAt: new Date(Date.now() - 2 * 3600_000).toISOString() }
  const other = { ...recent(2), service: 'Service Inquiry' }
  const second = contactApi([old, other, recent(3)])
  assert.equal((await second.api.POST(request('contact', contactForm()))).status, 200)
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

test('canonical site URL ignores blank values and falls back to the live production URL', () => {
  // emmanuelinambao.com does not resolve, so it must never be the fallback.
  assert.equal(
    loadSiteUrl({ NEXT_PUBLIC_SITE_URL: '   ', VERCEL_PROJECT_PRODUCTION_URL: '' }),
    'https://emmanuel-inambao-eight.vercel.app'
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

// A PNG signature followed by padding: enough for the content check.
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const pngFile = (name = 'me.png', bytes = 8) => {
  const data = new Uint8Array(Math.max(bytes, PNG_SIGNATURE.length))
  data.set(PNG_SIGNATURE)
  return new File([data], name, { type: 'image/png' })
}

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
  const pdf = new File(['%PDF-1.7\n'], 'cv.pdf', { type: 'application/pdf' })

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
const blobMock = (listImpl) => ({
  '@vercel/blob': {
    list: listImpl,
    get: async () => null,
    put: async () => ({ url: '', pathname: '' }),
    del: async () => {},
    head: async () => null,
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

// ---- Research & publications ----

const research = () => load('src/lib/research.ts')
const publishable = (overrides = {}) => ({
  title: 'Field test of a GSM telemetry link',
  abstract: 'Measured link reliability over four weeks.',
  kind: 'technical-report',
  status: 'self-published',
  authors: ['Emmanuel Inambao'],
  documentUrl: 'https://example.com/report.pdf',
  draft: false,
  ...overrides,
})

test('research validation never fills in authors, DOI, venue or dates', () => {
  const result = research().validateResearchItem({ title: 'Untitled draft' })
  assert.equal(result.ok, true)
  const item = result.item
  assert.deepEqual(item.authors, [])
  assert.equal(item.doi, '')
  assert.equal(item.venue, '')
  assert.equal(item.publicationDate, '')
  assert.equal(item.draft, true, 'new entries are private drafts unless explicitly published')
  assert.equal(item.peerReviewed, false)
})

test('research cannot be published without abstract, authors and a way to read it', () => {
  const { validateResearchItem } = research()
  assert.match(validateResearchItem(publishable({ abstract: '' })).error, /abstract/i)
  assert.match(validateResearchItem(publishable({ authors: [] })).error, /author/i)
  assert.match(validateResearchItem(publishable({ documentUrl: '' })).error, /document, a DOI or an external link/i)
  assert.equal(validateResearchItem(publishable()).ok, true)
})

test('peer review can only be claimed for accepted or published work', () => {
  const { validateResearchItem, researchGroup, isPeerReviewed } = research()
  const preprint = validateResearchItem(publishable({ status: 'preprint', peerReviewed: true }))
  assert.equal(preprint.ok, false)
  const asDraft = validateResearchItem(publishable({ status: 'under-review', peerReviewed: true, draft: true }))
  assert.equal(asDraft.ok, true)
  assert.equal(isPeerReviewed(asDraft.item), false, 'a stray flag on unpublished work is never displayed')
  const journal = validateResearchItem(publishable({ kind: 'journal-article', status: 'published', peerReviewed: true }))
  assert.equal(researchGroup(journal.item), 'peer-reviewed')
  const report = validateResearchItem(publishable())
  assert.equal(researchGroup(report.item), 'reports')
  const docs = validateResearchItem(publishable({ kind: 'project-documentation' }))
  assert.equal(researchGroup(docs.item), 'documentation')
})

test('research DOIs and links are validated, not guessed', () => {
  const { validateResearchItem, normalizeDoi } = research()
  assert.equal(normalizeDoi('https://doi.org/10.1109/ABC.2026.1234'), '10.1109/ABC.2026.1234')
  assert.equal(normalizeDoi('doi: 10.5281/zenodo.123'), '10.5281/zenodo.123')
  assert.equal(normalizeDoi('not-a-doi'), '')
  assert.match(validateResearchItem(publishable({ doi: '12345' })).error, /DOI/)
  assert.match(validateResearchItem(publishable({ links: [{ label: 'ORCID', url: 'javascript:alert(1)' }] })).error, /ORCID/)
  assert.match(validateResearchItem(publishable({ documentUrl: 'ftp://x/y.pdf' })).error, /https/)
  assert.match(validateResearchItem(publishable({ publicationDate: '2026-13' })).error, /YYYY/)
})

function researchApi({ authenticated = true, stored = [], token = 'private-token' } = {}) {
  if (token) process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = token
  const state = { stored, revalidated: 0 }
  const api = load('src/app/api/research/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => authenticated },
    'next/cache': { revalidateTag: () => state.revalidated++, unstable_cache: (fn) => fn },
    '@/lib/blob-json': {
      storageError: () => 'storage unavailable',
      readPrivateJson: async () => state.stored,
      updatePrivateJson: async (_path, _fallback, update) => (state.stored = update(state.stored)),
    },
  })
  return { api, state }
}

test('research admin API requires login for reading and writing', async () => {
  const { api } = researchApi({ authenticated: false })
  assert.equal((await api.GET()).status, 401)
  assert.equal((await api.POST(request('research', { action: 'save', item: publishable() }))).status, 401)
})

test('research saves drafts, publishes, keeps slugs unique and revalidates the public page', async () => {
  const { api, state } = researchApi()
  const first = await (await api.POST(request('research', { action: 'save', item: publishable({ draft: true }) }))).json()
  assert.equal(first.item.draft, true)
  const second = await (await api.POST(request('research', { action: 'save', item: publishable() }))).json()
  assert.notEqual(second.item.slug, first.item.slug)
  assert.equal(state.stored.length, 2)
  assert.equal(state.revalidated, 2)
  const bad = await api.POST(request('research', { action: 'save', item: publishable({ authors: [] }) }))
  assert.equal(bad.status, 400)
  assert.equal(state.stored.length, 2, 'a rejected entry is not stored')
})

test('public research reads exclude drafts', async () => {
  process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = 'private-token'
  const { validateResearchItem } = research()
  const stored = [
    validateResearchItem(publishable({ id: 'a', title: 'Published one' })).item,
    validateResearchItem(publishable({ id: 'b', title: 'Secret draft', draft: true })).item,
  ]
  const store = load('src/lib/research-store.ts', {
    'next/cache': { unstable_cache: (fn) => fn },
    '@/lib/blob-json': { readPrivateJson: async () => stored, updatePrivateJson: async () => {} },
  })
  const published = await store.getPublishedResearch()
  assert.deepEqual(published.map((item) => item.title), ['Published one'])
  assert.equal(await store.getResearchBySlug(stored[1].slug), null)
  assert.equal((await store.getResearchBySlug(stored[1].slug, { includeDrafts: true })).title, 'Secret draft')
})

test('research uploads accept only real PDFs, checked by content', async () => {
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'blob-token'
  let stored = null
  const api = load('src/app/api/upload/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    '@vercel/blob': {
      put: async (pathname, file, options) => {
        stored = { pathname, contentType: options.contentType, random: options.addRandomSuffix }
        return { url: `https://abc.public.blob.vercel-storage.com/${pathname}`, pathname }
      },
      list: async () => ({ blobs: [], cursor: undefined, hasMore: false }),
      get: async () => null,
      del: async () => {},
      head: async () => null,
      BlobPreconditionFailedError: class extends Error {},
    },
  })
  const fake = new File(['<html>not a pdf</html>'], 'paper.pdf', { type: 'application/pdf' })
  assert.equal((await api.POST(uploadRequest(fake, 'research'))).status, 400)
  assert.equal(stored, null)

  const real = new File(['%PDF-1.7\n...'], 'paper.pdf', { type: 'application/pdf' })
  const response = await api.POST(uploadRequest(real, 'research'))
  assert.equal(response.status, 200)
  assert.equal(stored.contentType, 'application/pdf')
  assert.equal(stored.random, true, 'draft PDFs get an unguessable address')
  assert.match(stored.pathname, /^portfolio\/research\//)
})

// ---- Case-study drafts live in private storage ----

function caseStudyStore({ published = [], drafts = [] } = {}) {
  const state = { published, drafts, publicWrites: 0 }
  const store = load('src/lib/case-study-store.ts', {
    '@/lib/portfolio-sections': {
      readPortfolioSection: async () => state.published,
      writePortfolioSection: async (_key, data) => {
        state.publicWrites++
        state.published = data
      },
    },
    '@/lib/blob-json': {
      readPrivateJson: async () => state.drafts,
      updatePrivateJson: async (_path, _fallback, update) => (state.drafts = update(state.drafts)),
    },
  })
  return { store, state }
}
const study = (slug, extra = {}) => ({ slug, title: slug, ...extra })

test('saving a case study as draft writes it privately and takes down the public copy', async () => {
  const { store, state } = caseStudyStore({ published: [study('a'), study('b')] })
  await store.saveStudy(study('a', { overview: 'edited' }), true)
  assert.deepEqual(state.published.map((s) => s.slug), ['b'])
  assert.equal(state.drafts.length, 1)
  assert.equal(state.drafts[0].overview, 'edited')
  assert.equal(state.drafts[0].draft, true)
})

test('publishing a draft moves it to the public file without a draft flag', async () => {
  const { store, state } = caseStudyStore({ drafts: [study('a', { draft: true })] })
  await store.saveStudy(study('a', { draft: true }), false)
  assert.deepEqual(state.drafts, [])
  assert.equal(state.published.length, 1)
  assert.equal('draft' in state.published[0], false)
})

test('drafts left in the public file by older versions are moved to private storage', async () => {
  const { store, state } = caseStudyStore({ published: [study('live'), study('secret', { draft: true })] })
  assert.equal(await store.migratePublicDrafts(), 1)
  assert.deepEqual(state.published.map((s) => s.slug), ['live'])
  assert.deepEqual(state.drafts.map((s) => s.slug), ['secret'])
  assert.equal(await store.migratePublicDrafts(), 0, 'running again changes nothing')
  const all = await store.readAllSaved()
  assert.deepEqual(all.map((s) => [s.slug, s.draft]), [['live', false], ['secret', true]])
})

test('the public portfolio-data endpoint never returns or stores case-study drafts', async () => {
  let written = null
  const api = load('src/app/api/portfolio-data/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    'next/cache': { revalidateTag: () => {} },
    '@/lib/portfolio-server': { PORTFOLIO_CACHE_TAG: 'portfolio-data' },
    '@/lib/portfolio-sections': {
      readPortfolioSection: async () => [study('live'), study('secret', { draft: true })],
      writePortfolioSection: async (_key, data) => (written = data),
      WriteVerificationError: class extends Error {},
    },
  })
  const read = await api.GET(new NextRequest('https://portfolio.example/api/portfolio-data?key=caseStudies'))
  assert.deepEqual((await read.json()).map((s) => s.slug), ['live'])
  await api.POST(request('portfolio-data', { key: 'caseStudies', data: [study('x', { draft: true }), study('y')] }))
  assert.deepEqual(written.map((s) => s.slug), ['y'])
})

test('case-study admin API requires login', async () => {
  const api = load('src/app/api/case-studies/route.ts', {
    '@/lib/auth-helpers': noAuth,
    'next/cache': { revalidateTag: () => {} },
    '@/lib/portfolio-server': { PORTFOLIO_CACHE_TAG: 'portfolio-data' },
  })
  assert.equal((await api.GET()).status, 401)
  assert.equal((await api.POST(request('case-studies', { action: 'delete', slug: 'a' }))).status, 401)
})

// ---- Upload content checks ----

test('file signatures are recognised and mismatches are refused', async () => {
  const { checkFileSignature, detectFamily } = load('src/lib/file-signature.ts')
  const file = (bytes, name, type) => new File([bytes], name, { type })
  assert.equal(detectFamily(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])).format, 'jpeg')
  assert.equal(detectFamily(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')).format, 'webp')
  assert.equal(detectFamily(new TextEncoder().encode('\0\0\0\x18ftypmp42')).family, 'video')
  assert.equal((await checkFileSignature(file(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'a.jpg', 'image/jpeg'))).ok, true)
  // An HTML page renamed to .jpg is refused.
  const disguised = await checkFileSignature(file('<html><script>alert(1)</script>', 'photo.jpg', 'image/jpeg'))
  assert.equal(disguised.ok, false)
  // A PDF labelled as a video is refused.
  assert.equal((await checkFileSignature(file('%PDF-1.7', 'clip.mp4', 'video/mp4'))).ok, false)
  // Plain text types have no signature and are left to the route's allow-list.
  assert.equal((await checkFileSignature(file('a,b\n1,2', 'data.csv', 'text/csv'))).ok, true)
  // WebM recorded as audio is accepted.
  assert.equal((await checkFileSignature(file(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), 'a.webm', 'audio/webm'))).ok, true)
})

test('SVG uploads are accepted only without scripts or event handlers', async () => {
  const { checkFileSignature } = load('src/lib/file-signature.ts')
  const svg = (text) => new File([text], 'logo.svg', { type: 'image/svg+xml' })
  assert.equal((await checkFileSignature(svg('<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>'))).ok, true)
  assert.equal((await checkFileSignature(svg('<svg><script>alert(1)</script></svg>'))).ok, false)
  assert.equal((await checkFileSignature(svg('<svg onload="alert(1)"></svg>'))).ok, false)
  assert.equal((await checkFileSignature(svg('<svg><a href="javascript:alert(1)">x</a></svg>'))).ok, false)
})

test('the admin upload route refuses a file whose content does not match its type', async () => {
  process.env.PUBLIC_BLOB_READ_WRITE_TOKEN = 'blob-token'
  let stored = false
  const api = load('src/app/api/upload/route.ts', {
    '@/lib/auth-helpers': { isAuthenticated: async () => true },
    '@vercel/blob': {
      put: async () => { stored = true; return { url: 'https://x.public.blob.vercel-storage.com/a', pathname: 'a' } },
      list: async () => ({ blobs: [], cursor: undefined, hasMore: false }),
      get: async () => null, del: async () => {}, head: async () => null,
      BlobPreconditionFailedError: class extends Error {},
    },
  })
  const fake = new File(['<html>not an image</html>'], 'me.png', { type: 'image/png' })
  const response = await api.POST(uploadRequest(fake, 'profile'))
  assert.equal(response.status, 400)
  assert.match((await response.json()).error, /does not match/)
  assert.equal(stored, false)
})

test('CSP report endpoint accepts both report formats and never fails', async () => {
  const logged = []
  const previousWarn = console.warn
  console.warn = (...args) => logged.push(args.join(' '))
  try {
    const api = load('src/app/api/csp-report/route.ts', { '@/lib/rate-limit': allowed })
    const post = (body) =>
      api.POST(new NextRequest('https://portfolio.example/api/csp-report', { method: 'POST', body }))
    const legacy = await post(JSON.stringify({ 'csp-report': { 'violated-directive': 'img-src', 'blocked-uri': 'https://evil.example/x.png', 'document-uri': 'https://portfolio.example/' } }))
    assert.equal(legacy.status, 204)
    const modern = await post(JSON.stringify([{ body: { effectiveDirective: 'script-src', blockedURL: 'inline', documentURL: 'https://portfolio.example/hire' } }]))
    assert.equal(modern.status, 204)
    assert.equal((await post('not json')).status, 204)
    assert.equal(logged.length, 2)
    assert.match(logged[0], /img-src/)
    assert.match(logged[1], /script-src/)
  } finally {
    console.warn = previousWarn
  }
})

test('project media: cover matches the cover image and videos go to the gallery', () => {
  const { splitProjectMedia } = load('src/lib/project-catalog.ts')
  const photo = { src: '/a.webp', alt: 'a', type: 'photo' }
  const other = { src: '/b.webp', alt: 'b', type: 'photo' }
  const video = { src: 'https://res.cloudinary.com/x/demo.mp4', alt: 'v', type: 'video' }

  // Catalog shape: first item is the cover.
  let split = splitProjectMedia({ image: '/a.webp', media: [photo, other] })
  assert.equal(split.cover, photo)
  assert.deepEqual(split.gallery, [other])

  // Cover chosen by matching src even when it is not first.
  split = splitProjectMedia({ image: '/b.webp', media: [video, photo, other] })
  assert.equal(split.cover, other)
  assert.deepEqual(split.gallery, [video, photo])

  // A video is never the cover.
  split = splitProjectMedia({ image: '', media: [video] })
  assert.equal(split.cover, undefined)
  assert.deepEqual(split.gallery, [video])

  // No media at all.
  split = splitProjectMedia({ image: '/a.webp' })
  assert.equal(split.cover, undefined)
  assert.deepEqual(split.gallery, [])
})

test('a mistyped CLOUDINARY_URL is repaired or ignored instead of breaking the build', () => {
  const { normalizeCloudinaryUrl } = load('src/lib/cloudinary-client.ts', { cloudinary: { v2: {} } })
  const good = 'cloudinary://123456789012345:AbC_dEf123@wozgqemw'
  assert.equal(normalizeCloudinaryUrl(good), good)
  assert.equal(normalizeCloudinaryUrl('CLOUDINARY_URL=' + good), good)
  assert.equal(normalizeCloudinaryUrl('  "' + good + '"  '), good)
  assert.equal(normalizeCloudinaryUrl('cloudinary://<your_api_key>:<your_api_secret>@wozgqemw'), undefined)
  assert.equal(normalizeCloudinaryUrl('https://api.cloudinary.com'), undefined)
  assert.equal(normalizeCloudinaryUrl('cloudinary://@wozgqemw'), undefined)
  assert.equal(normalizeCloudinaryUrl(''), undefined)
})

test('loading the Cloudinary client with a bad CLOUDINARY_URL removes it before the SDK sees it', () => {
  const previous = process.env.CLOUDINARY_URL
  const previousWarn = console.warn
  console.warn = () => {}
  let seenBySdk = 'unset'
  try {
    process.env.CLOUDINARY_URL = 'CLOUDINARY_URL=cloudinary://<your_api_key>:<your_api_secret>@wozgqemw'
    const sdk = { get v2() { seenBySdk = process.env.CLOUDINARY_URL; return {} } }
    load('src/lib/cloudinary-client.ts', { cloudinary: sdk })
    assert.equal(seenBySdk, undefined)
  } finally {
    if (previous === undefined) delete process.env.CLOUDINARY_URL
    else process.env.CLOUDINARY_URL = previous
    console.warn = previousWarn
  }
})

// In-memory stand-in for the Neon driver that understands the queries document-store issues.
function fakeNeon() {
  const rows = new Map()
  const tick = () => new Promise(resolve => setImmediate(resolve))
  const query = async (text, params = []) => {
    await tick()
    const q = text.replace(/\s+/g, ' ').trim()
    if (/^CREATE /.test(q)) return []
    if (/^SELECT data, version, updated_at/.test(q)) {
      const row = rows.get(params[0])
      return row ? [{ data: JSON.parse(row.data), version: row.version, updated_at: row.updated }] : []
    }
    if (/^INSERT .* DO UPDATE/.test(q)) {
      const prev = rows.get(params[0])
      const version = prev ? prev.version + 1 : 1
      rows.set(params[0], { data: params[1], version, updated: new Date() })
      return [{ version }]
    }
    if (/^INSERT .* DO NOTHING/.test(q)) {
      if (rows.has(params[0])) return []
      rows.set(params[0], { data: params[1], version: 1, updated: new Date() })
      return [{ path: params[0] }]
    }
    if (/^UPDATE /.test(q)) {
      const prev = rows.get(params[0])
      if (!prev || prev.version !== params[2]) return []
      rows.set(params[0], { data: params[1], version: prev.version + 1, updated: new Date() })
      return [{ version: prev.version + 1 }]
    }
    if (/^DELETE /.test(q)) { rows.delete(params[0]); return [] }
    if (/^SELECT path, updated_at/.test(q)) {
      return [...rows.keys()].filter(p => p.startsWith(params[0])).sort().map(p => ({ path: p, updated_at: rows.get(p).updated }))
    }
    if (/^SELECT count/.test(q)) return [{ n: rows.size }]
    throw new Error('fakeNeon: unexpected query ' + q)
  }
  return { rows, module: { neon: () => ({ query }) } }
}

const blobMustNotBeUsed = new Proxy({}, {
  get(_, name) {
    if (name === '__esModule') return false
    return () => { throw new Error(`Vercel Blob was called (${String(name)}) although the database is configured`) }
  },
})

test('document store: saves, reads, and keeps every concurrent update', async () => {
  process.env.DATABASE_URL = 'postgres://fake'
  const db = fakeNeon()
  const store = load('src/lib/document-store.ts', { '@neondatabase/serverless': db.module })

  assert.equal(await store.readDocument('data/a.json'), null)
  await store.writeDocument('data/a.json', { x: 1 })
  assert.deepEqual((await store.readDocument('data/a.json')).data, { x: 1 })

  await Promise.all(Array.from({ length: 15 }, (_, i) => store.updateDocument('data/list.json', [], list => [...list, i])))
  const list = (await store.readDocument('data/list.json')).data
  assert.equal(list.length, 15)
  assert.equal(new Set(list).size, 15)

  assert.equal(await store.insertDocumentIfMissing('data/a.json', { x: 2 }), false)
  assert.deepEqual((await store.readDocument('data/a.json')).data, { x: 1 })
  assert.deepEqual((await store.listDocuments('data/')).map(d => d.path), ['data/a.json', 'data/list.json'])
  assert.deepEqual(await store.checkDatabase(), { ok: true, documents: 2 })
})

test('with DATABASE_URL set, saved JSON never touches Vercel Blob', async () => {
  process.env.DATABASE_URL = 'postgres://fake'
  const db = fakeNeon()
  const mocks = { '@neondatabase/serverless': db.module, '@vercel/blob': blobMustNotBeUsed }
  const blob = load('src/lib/blob-json.ts', mocks)
  const sections = load('src/lib/portfolio-sections.ts', mocks)

  assert.deepEqual(await blob.readPrivateJson('data/leads.json', []), [])
  await blob.updatePrivateJson('data/leads.json', [], leads => [...leads, { id: 'l1' }])
  assert.deepEqual(await blob.readPrivateJson('data/leads.json', []), [{ id: 'l1' }])

  await sections.writePortfolioSection('projects', [{ id: 'p', title: 'T', nested: { b: 1, a: 2 } }])
  assert.deepEqual(await sections.readPortfolioSection('projects'), [{ id: 'p', title: 'T', nested: { b: 1, a: 2 } }])
  assert.equal(await blob.readPublicJson('data/portfolio/missing.json'), null)
})

test('importing from old Blob storage never overwrites data already in the database', async () => {
  process.env.DATABASE_URL = 'postgres://fake'
  process.env.BLOB_READ_WRITE_TOKEN = 'public-token'
  process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = 'private-token'
  const db = fakeNeon()
  const fakeBlob = {
    list: async ({ token }) => token === 'public-token'
      ? { blobs: [
          { pathname: 'data/portfolio/projects.json', url: 'https://blob.test/projects' },
          { pathname: 'data/portfolio/profile.json', url: 'https://blob.test/profile' },
          { pathname: 'data/selftest/1.json', url: 'https://blob.test/selftest' },
          { pathname: 'images/photo.webp', url: 'https://blob.test/photo' },
        ], hasMore: false }
      : { blobs: [{ pathname: 'data/leads.json', url: 'https://blob.test/leads' }], hasMore: false },
    get: async () => ({ statusCode: 200, stream: new Response(JSON.stringify([{ id: 'old-lead' }])).body }),
  }
  const previousFetch = global.fetch
  global.fetch = async url => new Response(JSON.stringify({ from: String(url) }))
  try {
    const mocks = { '@neondatabase/serverless': db.module, '@vercel/blob': fakeBlob }
    const store = load('src/lib/document-store.ts', mocks)
    await store.writeDocument('data/portfolio/profile.json', { edited: 'after the switch' })

    const [pub, priv] = await load('src/lib/storage-migration.ts', mocks).importFromBlob()
    assert.deepEqual(pub.imported, ['data/portfolio/projects.json'])
    assert.equal(pub.skipped, 1)
    assert.equal(pub.found, 2) // selftest probes and non-JSON files are ignored
    assert.deepEqual(priv.imported, ['data/leads.json'])

    const reread = load('src/lib/document-store.ts', mocks)
    assert.deepEqual((await reread.readDocument('data/portfolio/profile.json')).data, { edited: 'after the switch' })
    assert.deepEqual((await reread.readDocument('data/leads.json')).data, [{ id: 'old-lead' }])
  } finally {
    global.fetch = previousFetch
    delete process.env.BLOB_READ_WRITE_TOKEN
    delete process.env.PRIVATE_BLOB_READ_WRITE_TOKEN
    delete process.env.DATABASE_URL
  }
})

test('a suspended Blob store is reported, not thrown, during import', async () => {
  process.env.DATABASE_URL = 'postgres://fake'
  process.env.BLOB_READ_WRITE_TOKEN = 'public-token'
  try {
    const mocks = {
      '@neondatabase/serverless': fakeNeon().module,
      '@vercel/blob': { list: async () => { throw new Error('Vercel Blob: This store has been suspended.') }, get: async () => null },
    }
    const [pub, priv] = await load('src/lib/storage-migration.ts', mocks).importFromBlob()
    assert.match(pub.error, /suspended/)
    assert.match(priv.error, /PRIVATE_BLOB_READ_WRITE_TOKEN/)
  } finally {
    delete process.env.BLOB_READ_WRITE_TOKEN
    delete process.env.DATABASE_URL
  }
})

test('WhatsApp alert is off without CallMeBot settings and sends no request', async () => {
  const { notifyOwnerWhatsApp } = load('src/lib/notifications.ts')
  assert.equal(await notifyOwnerWhatsApp({ subject: 'Contact Form: Test', message: 'Hello' }), false)
})

test('WhatsApp alert calls CallMeBot with phone, key and an encoded summary', async () => {
  process.env.CALLMEBOT_WHATSAPP_PHONE = ' +260973914432 '
  process.env.CALLMEBOT_API_KEY = ' 123456 '
  let requested
  global.fetch = async (url) => { requested = new URL(String(url)); return new Response('Message queued', { status: 200 }) }
  const { notifyOwnerWhatsApp } = load('src/lib/notifications.ts')
  assert.equal(await notifyOwnerWhatsApp({ subject: 'Contact Form: Engineering Contract', message: 'Name: Mwila\n\nNeed an IoT system & dashboard' }), true)
  assert.equal(requested.origin + requested.pathname, 'https://api.callmebot.com/whatsapp.php')
  assert.equal(requested.searchParams.get('phone'), '+260973914432')
  assert.equal(requested.searchParams.get('apikey'), '123456')
  assert.match(requested.searchParams.get('text'), /Engineering Contract/)
  assert.match(requested.searchParams.get('text'), /IoT system & dashboard/)
})

test('A failing WhatsApp alert never fails the submission', async () => {
  process.env.CALLMEBOT_WHATSAPP_PHONE = '+260973914432'
  process.env.CALLMEBOT_API_KEY = '123456'
  global.fetch = async () => { throw new Error('network down') }
  previousError = console.error; console.error = () => {}
  const { submissionResponse } = load('src/lib/notifications.ts')
  const response = await submissionResponse(true, { subject: 'Booking', message: 'x' }, 'ok')
  console.error = previousError
  assert.equal(response.status, 200)
  assert.equal((await response.json()).success, true)
})

test('Telegram alert sends to the configured username, adding @ when missing', async () => {
  process.env.CALLMEBOT_TELEGRAM_USER = 'emmanuelinambao'
  let requested
  global.fetch = async (url) => { requested = new URL(String(url)); return new Response('ok', { status: 200 }) }
  const { notifyOwnerTelegram } = load('src/lib/notifications.ts')
  assert.equal(await notifyOwnerTelegram({ subject: 'Booking request', message: 'Name: Test' }), true)
  assert.equal(requested.origin + requested.pathname, 'https://api.callmebot.com/text.php')
  assert.equal(requested.searchParams.get('user'), '@emmanuelinambao')
  assert.match(requested.searchParams.get('text'), /Booking request/)
})

test('Telegram alert is off without a username', async () => {
  const { notifyOwnerTelegram } = load('src/lib/notifications.ts')
  assert.equal(await notifyOwnerTelegram({ subject: 'x', message: 'y' }), false)
})
