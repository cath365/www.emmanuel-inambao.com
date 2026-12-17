// Google Analytics 4. Set NEXT_PUBLIC_GA_MEASUREMENT_ID (e.g. G-ABC123XYZ) in Vercel to turn it on;
// without it nothing loads. GA only loads for visitors who accept analytics cookies in the banner.

const rawId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || ''
export const GA_MEASUREMENT_ID = /^G-[A-Z0-9]+$/.test(rawId) ? rawId : ''

/** Fired by the cookie banner whenever a visitor makes or changes a choice. */
export const CONSENT_EVENT = 'cookie-consent-changed'

type Gtag = (...args: unknown[]) => void

export function hasAnalyticsConsent(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const saved = JSON.parse(localStorage.getItem('cookie-consent') || 'null') as {
      analytics?: boolean
    } | null
    return saved?.analytics === true
  } catch {
    return false
  }
}

/**
 * Sends a GA event when analytics is allowed. gtag.js may still be loading on the first page
 * of a visit, so the event waits for it (up to about 8 seconds) instead of being lost.
 */
export function trackEvent(name: string, params: Record<string, string | number> = {}) {
  if (!GA_MEASUREMENT_ID || !hasAnalyticsConsent()) return
  let tries = 0
  const send = () => {
    const gtag = (window as unknown as { gtag?: Gtag }).gtag
    if (gtag) gtag('event', name, params)
    else if (tries++ < 16) window.setTimeout(send, 500)
  }
  send()
}
