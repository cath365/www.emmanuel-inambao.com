// Single source of truth for the canonical site URL.
//
// Resolution order:
//   1. NEXT_PUBLIC_SITE_URL — the explicit, intended production domain.
//      Set this in Vercel (Production + Preview) once the custom domain is
//      connected. This is what .env.example and the CI workflow assume.
//   2. VERCEL_PROJECT_PRODUCTION_URL — injected by Vercel on every deployment.
//      When the custom domain is connected as the primary production domain
//      this resolves to that domain; otherwise it resolves to the working
//      *.vercel.app URL. This is the safety net: canonical tags, og:url,
//      JSON-LD and the sitemap must never point at a host that does not
//      resolve, because that suppresses indexing.
//   3. The intended custom domain, for local development.
//
// Only import this from server code (metadata, sitemap, robots, JSON-LD,
// route handlers) so non-public Vercel variables are available.

function stripTrailingSlash(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

function resolveSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL
  if (explicit?.trim()) return stripTrailingSlash(explicit)

  // Hostname only, no scheme, and possibly without a leading protocol.
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL
  if (vercelHost?.trim()) {
    const host = stripTrailingSlash(vercelHost)
    return host.startsWith('http') ? host : `https://${host}`
  }

  return 'https://emmanuelinambao.com'
}

export const SITE_URL = resolveSiteUrl()

export const SITE_NAME = 'Emmanuel Inambao Engineering Portfolio'
