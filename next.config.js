const PERMISSIONS_POLICY = [
  'camera=(self)',
  'microphone=(self)',
  'geolocation=()',
  'payment=()',
  'usb=()',
  'serial=()',
  'bluetooth=()',
  'hid=()',
  'midi=()',
  'magnetometer=()',
  'gyroscope=()',
  'accelerometer=()',
  'browsing-topics=()',
].join(', ')

const ENFORCED_CSP = ["frame-ancestors 'self'", "object-src 'none'", "base-uri 'self'"].join('; ')

// Every external origin the browser talks to, from a review of the source:
// Web3Forms (contact fallback), Cloudinary (direct uploads), Vercel Blob
// (uploads), simpleicons (skill icons), YouTube (case-study
// embeds). Next.js injects inline scripts without nonces, so 'unsafe-inline'
// is still needed for scripts and styles.
const REPORT_ONLY_CSP = [
  "default-src 'self'",
  // The development server needs eval for hot reloading; production does not.
  `script-src 'self' 'unsafe-inline' https://translate.google.com https://translate.googleapis.com https://translate-pa.googleapis.com https://www.googletagmanager.com${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline' https://www.gstatic.com https://translate.googleapis.com",
  "img-src 'self' data: blob: https:",
  // Admin-added gallery and case-study videos may come from any https host.
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://api.web3forms.com https://api.cloudinary.com https://*.public.blob.vercel-storage.com https://translate.googleapis.com https://translate-pa.googleapis.com https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com",
  "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://translate.google.com",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'report-uri /api/csp-report',
].join('; ')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Type errors and lint errors now fail the build. `tsc --noEmit` and
  // `next lint` were both verified clean (warnings only) before this was enabled.
  images: {
    domains: ['localhost', 'res.cloudinary.com', 'public.blob.vercel-storage.com'],
    dangerouslyAllowSVG: true,
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    unoptimized: false,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        pathname: '/**',
      },
      // Uploads stored in the public Vercel Blob store.
      {
        protocol: 'https',
        hostname: '*.public.blob.vercel-storage.com',
        pathname: '/**',
      },
    ],
  },
  // Security headers
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN',
          },
          // The legacy XSS auditor is removed from modern browsers and could be
          // abused in old ones; "0" is the current recommendation. CSP replaces it.
          {
            key: 'X-XSS-Protection',
            value: '0',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          // Camera and microphone stay available to this site for recorded
          // video testimonials; everything else the site never uses is off.
          {
            key: 'Permissions-Policy',
            value: PERMISSIONS_POLICY,
          },
          // Enforced now: directives that cannot break the site.
          {
            key: 'Content-Security-Policy',
            value: ENFORCED_CSP,
          },
          // Full policy in report-only mode first: violations are reported to
          // /api/csp-report (visible in Vercel logs) without blocking anything.
          // Once the logs are clean, this can become the enforced policy.
          {
            key: 'Content-Security-Policy-Report-Only',
            value: REPORT_ONLY_CSP,
          },
        ],
      },
    ]
  },
}

module.exports = nextConfig
