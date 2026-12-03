// Single source of truth for the canonical site URL.
// Set NEXT_PUBLIC_SITE_URL in Vercel (Production + Preview) to the deployed
// domain. The fallback below must match the production domain so sitemap,
// robots, canonical tags, OG URLs and JSON-LD never disagree.
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://emmanuelinambao.com'

export const SITE_NAME = 'Emmanuel Inambao Engineering Portfolio'
