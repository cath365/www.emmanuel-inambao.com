// The Cloudinary SDK parses CLOUDINARY_URL as soon as it is loaded and throws
// if the value is malformed. A typo in one environment variable then fails the
// whole build ("Failed to collect page data for /api/upload"). Clean the value
// before loading the SDK: fix common paste mistakes, and drop anything still
// invalid so uploads fall back to the three separate variables (or report
// "not configured") instead of breaking the site.

const PREFIX = 'cloudinary://'

/**
 * Returns a usable CLOUDINARY_URL or undefined. Repairs a pasted
 * "CLOUDINARY_URL=" prefix, surrounding quotes and whitespace. Rejects values
 * without a cloud name, key and secret, and unfilled "<your_api_key>" templates.
 */
export function normalizeCloudinaryUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  let value = raw.trim().replace(/^CLOUDINARY_URL\s*=\s*/i, '').trim()
  value = value.replace(/^["'`]+|["'`]+$/g, '').trim()
  if (!value.toLowerCase().startsWith(PREFIX)) return undefined
  value = PREFIX + value.slice(PREFIX.length)

  try {
    const parsed = new URL(value)
    const apiKey = decodeURIComponent(parsed.username)
    const apiSecret = decodeURIComponent(parsed.password)
    if (!parsed.hostname || !apiKey || !apiSecret) return undefined
    if (/[<>]/.test(apiKey + apiSecret)) return undefined
  } catch {
    return undefined
  }
  return value
}

function sanitizeEnvironment() {
  const raw = process.env.CLOUDINARY_URL
  if (raw === undefined) return
  const cleaned = normalizeCloudinaryUrl(raw)
  if (cleaned) {
    if (cleaned !== raw) {
      console.warn('CLOUDINARY_URL had extra characters (name, quotes or spaces); using the cleaned value.')
    }
    process.env.CLOUDINARY_URL = cleaned
  } else {
    // Never log the value itself: it contains the API secret.
    console.warn(
      'CLOUDINARY_URL is set but invalid (it must look like cloudinary://API_KEY:API_SECRET@CLOUD_NAME); ignoring it.'
    )
    delete process.env.CLOUDINARY_URL
  }
}

sanitizeEnvironment()

// Loaded with require so it runs after the clean-up above; a static import
// would be hoisted and evaluated first.
export const cloudinary: typeof import('cloudinary').v2 = require('cloudinary').v2
