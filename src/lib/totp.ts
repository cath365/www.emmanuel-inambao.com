// Time-based one-time passwords (RFC 6238), the 6-digit codes shown by
// Google Authenticator, Microsoft Authenticator, Authy and similar apps.
// Server-side only. Built on Node's crypto so no extra package is needed.
import crypto from 'crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const TOTP_STEP_SECONDS = 30

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = ''
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i]
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]/g, '')
  let bits = 0, value = 0
  const out: number[] = []
  for (let i = 0; i < clean.length; i++) {
    const idx = ALPHABET.indexOf(clean[i])
    if (idx === -1) throw new Error('Invalid base32 secret')
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

/** A new random 160-bit secret, base32-encoded as authenticator apps expect. */
export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20))
}

export function totpCode(secret: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(counter))
  const hmac = crypto.createHmac('sha1', secret).update(msg).digest()
  const offset = hmac[hmac.length - 1] & 0xf
  const binary = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits
  return String(binary).padStart(digits, '0')
}

export function currentCounter(now = Date.now()) {
  return Math.floor(now / 1000 / TOTP_STEP_SECONDS)
}

/**
 * Checks a 6-digit code against the secret, allowing one 30-second step of
 * clock drift either way. Returns the matching time step (so the caller can
 * refuse a code that was already used) or null.
 */
export function matchTotp(secretBase32: string, code: string, now = Date.now()): number | null {
  const digits = String(code || '').replace(/\s/g, '')
  if (!/^\d{6}$/.test(digits)) return null
  const secret = base32Decode(secretBase32)
  const counter = currentCounter(now)
  for (const c of [counter, counter - 1, counter + 1]) {
    const expected = Buffer.from(totpCode(secret, c))
    if (crypto.timingSafeEqual(expected, Buffer.from(digits))) return c
  }
  return null
}

export function totpUri(secretBase32: string, account: string, issuer = 'Emmanuel Inambao Portfolio') {
  const label = encodeURIComponent(`${issuer}:${account}`)
  const params = new URLSearchParams({ secret: secretBase32, issuer, algorithm: 'SHA1', digits: '6', period: String(TOTP_STEP_SECONDS) })
  return `otpauth://totp/${label}?${params.toString()}`
}
