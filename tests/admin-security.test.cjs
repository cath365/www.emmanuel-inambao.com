const { test, beforeEach, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
const ts = require('typescript')
const { NextRequest } = require('next/server')

// Same isolated loader as submissions.test.cjs: compiles the real modules and
// swaps only storage, cookies and outbound alerts for in-memory fakes.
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
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText
    new Function('require', 'module', 'exports', output)(localRequire, module, module.exports)
    return module.exports
  }
  return visit(relative)
}

const ENV = { ADMIN_EMAIL: 'owner@example.com', ADMIN_PASSWORD: 'correct horse battery', SESSION_SECRET: 'x'.repeat(40) }
let saved, previousError
beforeEach(() => {
  saved = Object.fromEntries([...Object.keys(ENV), 'ADMIN_2FA_RESET'].map((k) => [k, process.env[k]]))
  Object.assign(process.env, ENV)
  delete process.env.ADMIN_2FA_RESET
  previousError = console.error
  console.error = () => {}
})
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v)
  console.error = previousError
})

const totp = () => load('src/lib/totp.ts')

test('TOTP matches the RFC 6238 reference values', () => {
  const { totpCode } = totp()
  const secret = Buffer.from('12345678901234567890')
  assert.equal(totpCode(secret, Math.floor(59 / 30)), '287082')
  assert.equal(totpCode(secret, Math.floor(1111111109 / 30)), '081804')
  assert.equal(totpCode(secret, Math.floor(1234567890 / 30)), '005924')
})

test('base32 secrets round-trip and new secrets are 32 characters', () => {
  const { base32Encode, base32Decode, generateTotpSecret } = totp()
  const buf = Buffer.from('12345678901234567890')
  assert.equal(base32Encode(buf), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  assert.deepEqual(base32Decode('gezd gnbv gy3t qojq gezd gnbv gy3t qojq'), buf)
  assert.match(generateTotpSecret(), /^[A-Z2-7]{32}$/)
})

test('a code is accepted within one 30-second step of drift and refused beyond it', () => {
  const { matchTotp, totpCode, base32Decode, currentCounter } = totp()
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  const now = 1_800_000_000_000
  const c = currentCounter(now)
  const code = (n) => totpCode(base32Decode(secret), n)
  assert.equal(matchTotp(secret, code(c), now), c)
  assert.equal(matchTotp(secret, code(c - 1), now), c - 1)
  assert.equal(matchTotp(secret, code(c + 1), now), c + 1)
  assert.equal(matchTotp(secret, code(c - 3), now), null)
  assert.equal(matchTotp(secret, 'abcdef', now), null)
})

// Login route with in-memory storage, cookies and alerts.
function loginApi({ doc = {}, storageDown = false } = {}) {
  const store = { doc: JSON.parse(JSON.stringify(doc)) }
  const alerts = []
  const cookieJar = {}
  const api = load('src/app/api/auth/login/route.ts', {
    'next/headers': { cookies: async () => ({ set: (name, value) => { cookieJar[name] = value } }) },
    '@/lib/notifications': { sendOwnerAlert: async (text) => { alerts.push(text); return true } },
    '@/lib/blob-json': {
      readPrivateJson: async () => { if (storageDown) throw new Error('down'); return JSON.parse(JSON.stringify(store.doc)) },
      updatePrivateJson: async (_p, _f, update) => { store.doc = update(JSON.parse(JSON.stringify(store.doc))); return store.doc },
    },
  })
  const login = (body, ip = '203.0.113.9') => api.POST(new NextRequest('https://portfolio.example/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip, 'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile', 'x-vercel-ip-city': 'Lusaka', 'x-vercel-ip-country': 'ZM' },
    body: JSON.stringify(body),
  }))
  return { api, login, store, alerts, cookieJar }
}

const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
const codeNow = (offset = 0) => {
  const { totpCode, base32Decode, currentCounter } = totp()
  return totpCode(base32Decode(SECRET), currentCounter() + offset)
}
const twoFactorDoc = () => ({ totp: { secret: SECRET, enabledAt: '2026-12-26T00:00:00.000Z', lastCounter: 0 } })
const good = { email: ENV.ADMIN_EMAIL, password: ENV.ADMIN_PASSWORD }

test('a successful login sends a Telegram alert with device and location', async () => {
  const { login, alerts, cookieJar } = loginApi()
  const res = await login(good)
  assert.equal(res.status, 200)
  assert.ok(cookieJar.portfolio_session)
  assert.equal(alerts.length, 1)
  assert.match(alerts[0], /Admin login to your portfolio/)
  assert.match(alerts[0], /Chrome on Android/)
  assert.match(alerts[0], /Lusaka, ZM/)
  assert.match(alerts[0], /203\.0\.113\.9/)
})

test('with 2FA on, a correct password alone is refused and sends no login alert', async () => {
  const { login, alerts, cookieJar } = loginApi({ doc: twoFactorDoc() })
  const res = await login(good)
  assert.equal(res.status, 401)
  assert.match((await res.json()).error, /authenticator code/)
  assert.equal(cookieJar.portfolio_session, undefined)
  assert.equal(alerts.length, 0)
})

test('with 2FA on, password plus current code logs in, and the same code cannot be replayed', async () => {
  const { login, alerts } = loginApi({ doc: twoFactorDoc() })
  const code = codeNow()
  assert.equal((await login({ ...good, code })).status, 200)
  assert.match(alerts[0], /2FA code used: yes/)
  assert.equal((await login({ ...good, code })).status, 401)
})

test('a right code with a wrong password is refused', async () => {
  const { login } = loginApi({ doc: twoFactorDoc() })
  assert.equal((await login({ ...good, password: 'wrong', code: codeNow() })).status, 401)
})

test('the login page is told when a code is required', async () => {
  assert.equal((await (await loginApi({ doc: twoFactorDoc() }).api.GET()).json()).twoFactorRequired, true)
  assert.equal((await (await loginApi().api.GET()).json()).twoFactorRequired, false)
})

test('five wrong passwords lock the address out, alert the owner, and the lock is stored', async () => {
  const { login, alerts, store } = loginApi()
  for (let i = 0; i < 5; i++) assert.equal((await login({ ...good, password: 'guess' + i })).status, 401)
  assert.equal(alerts.length, 1)
  assert.match(alerts[0], /Admin login blocked/)
  assert.ok(store.doc.failures['203.0.113.9'].lockedUntil > Date.now())
  assert.equal((await login(good)).status, 429)

  // A fresh serverless instance (new module, empty memory) still sees the lock.
  const second = loginApi({ doc: store.doc })
  assert.equal((await second.login(good)).status, 429)
  // Other addresses are not affected.
  assert.equal((await second.login(good, '198.51.100.4')).status, 200)
})

test('ADMIN_2FA_RESET lets the owner in with just the password', async () => {
  process.env.ADMIN_2FA_RESET = 'true'
  const { login } = loginApi({ doc: twoFactorDoc() })
  assert.equal((await login(good)).status, 200)
})

test('login is refused, not waved through, when security settings cannot be read', async () => {
  const { login } = loginApi({ storageDown: true })
  assert.equal((await login(good)).status, 503)
})

test('2FA setup only turns on after a correct code, and off only with a current code', async () => {
  const store = { doc: {} }
  const sec = load('src/lib/admin-security.ts', {
    '@/lib/blob-json': {
      readPrivateJson: async () => store.doc,
      updatePrivateJson: async (_p, _f, update) => { store.doc = update(JSON.parse(JSON.stringify(store.doc))); return store.doc },
    },
  })
  const { totpCode, base32Decode, currentCounter } = totp()
  const secret = await sec.startTwoFactorSetup()
  assert.equal(store.doc.totp, undefined)
  assert.equal(await sec.confirmTwoFactorSetup('000000'), false)
  assert.equal(await sec.confirmTwoFactorSetup(totpCode(base32Decode(secret), currentCounter())), true)
  assert.equal(store.doc.totp.secret, secret)
  assert.equal(store.doc.pending, undefined)
  assert.equal(await sec.disableTwoFactor('123456'), false)
  assert.ok(store.doc.totp)
  assert.equal(await sec.disableTwoFactor(totpCode(base32Decode(secret), currentCounter() + 1)), true)
  assert.equal(store.doc.totp, undefined)
})

test('alert text never contains header-like lines that CallMeBot blocks with 403', () => {
  const { safeAlertText } = load('src/lib/notifications.ts')
  const cleaned = safeAlertText('Name: Helen\nLocation: Lusaka\n  content-type: text/html\nSet-Cookie: a=b\nmy Location: stays mid-line\nIP: 1.2.3.4')
  assert.doesNotMatch(cleaned, /^\s*(location|content-type|set-cookie)\s*:/im)
  assert.match(cleaned, /^Location - Lusaka$/m)
  assert.match(cleaned, /^Name: Helen$/m)
  assert.match(cleaned, /^IP: 1\.2\.3\.4$/m)
  assert.match(cleaned, /my Location: stays mid-line/)
})

test('the login alert actually sent to Telegram has no blocked lines', async () => {
  const sent = []
  process.env.CALLMEBOT_TELEGRAM_USER = '@owner'
  const previousFetch = global.fetch
  global.fetch = async (url) => { sent.push(new URL(String(url)).searchParams.get('text')); return { ok: true, status: 200 } }
  try {
    // Real notifications module this time, with fetch captured.
    const api = load('src/app/api/auth/login/route.ts', {
      'next/headers': { cookies: async () => ({ set: () => {} }) },
      '@/lib/blob-json': { readPrivateJson: async () => ({}), updatePrivateJson: async (_p, _f, u) => u({}) },
    })
    const res = await api.POST(new NextRequest('https://portfolio.example/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.9', 'x-vercel-ip-city': 'Lusaka', 'x-vercel-ip-country': 'ZM' },
      body: JSON.stringify(good),
    }))
    assert.equal(res.status, 200)
    assert.equal(sent.length, 1)
    assert.match(sent[0], /Admin login to your portfolio/)
    assert.match(sent[0], /Place: Lusaka, ZM/)
    assert.doesNotMatch(sent[0], /^\s*location\s*:/im)
  } finally {
    global.fetch = previousFetch
    delete process.env.CALLMEBOT_TELEGRAM_USER
  }
})
